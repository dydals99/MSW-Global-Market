// 거래 규칙. 메소나 아이템이 움직이는 일은 모두 여기서 한 트랜잭션으로 한다.
//
// 잠그는 순서는 언제나 매물 → 유저다. 순서가 같으면 두 거래가 서로를 기다리며 멈추는 일(교착)이 생기지 않는다.
// 메소는 "잔액이 충분할 때만 뺀다"는 조건을 UPDATE 한 번에 걸어, 읽고 빼는 사이에 다른 요청이 끼어들 틈을 없앤다.
import type pg from "pg";
import { rules } from "./config.ts";
import { transaction } from "./db.ts";

type Db = pg.PoolClient;

// 유저에게 보여 줄 수 있는 실패. MSW가 코드로 문자열 테이블의 문구를 고른다.
export class TradeError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

// 처음 들어온 유저에게 주는 시험용 아이템(InventoryUI.testItems와 같다)
const STARTER_ITEMS: [string, number][] = [
  ["item.1302012", 1],
  ["item.1002094", 1],
  ["item.2000005", 30],
  ["item.2000004", 50],
  ["item.2049100", 2],
];

async function changeMeso(db: Db, playerId: string, delta: number, reason: string, listingId: number | null) {
  // 잔액이 모자라면 아무 행도 바뀌지 않는다
  const r = await db.query("UPDATE players SET meso = meso + $2 WHERE id = $1 AND meso + $2 >= 0 RETURNING meso", [
    playerId,
    delta,
  ]);
  if (r.rowCount === 0) {
    throw new TradeError("NOT_ENOUGH_MESO");
  }
  const balance: number = r.rows[0].meso;
  await db.query(
    "INSERT INTO meso_ledger (player_id, delta, balance_after, reason, listing_id) VALUES ($1, $2, $3, $4, $5)",
    [playerId, delta, balance, reason, listingId],
  );
  return balance;
}

// 같은 요청 id는 한 번만 처리한다. 처리한 적 있으면 그때의 응답을 돌려준다.
// 요청 id를 트랜잭션 맨 앞에 넣어 두므로, 같은 요청이 동시에 두 번 오면 두 번째는 첫 번째가 끝날 때까지 기다린다.
// 첫 번째가 실패해 되돌려지면 두 번째가 처음부터 다시 처리한다.
async function once<T>(requestId: string, playerId: string, operation: string, work: (db: Db) => Promise<T>) {
  if (!requestId) {
    throw new TradeError("BAD_REQUEST");
  }
  return transaction(async (db) => {
    const fresh = await db.query(
      `INSERT INTO processed_requests (request_id, player_id, operation, response) VALUES ($1, $2, $3, 'null')
       ON CONFLICT (request_id) DO NOTHING RETURNING request_id`,
      [requestId, playerId, operation],
    );
    if (fresh.rowCount === 0) {
      const old = await db.query(
        "SELECT player_id, operation, response FROM processed_requests WHERE request_id = $1",
        [requestId],
      );
      if (old.rows[0].player_id !== playerId || old.rows[0].operation !== operation) {
        throw new TradeError("BAD_REQUEST");
      }
      return { ...(old.rows[0].response as T), replayed: true };
    }
    const response = await work(db);
    await db.query("UPDATE processed_requests SET response = $2 WHERE request_id = $1", [
      requestId,
      JSON.stringify(response),
    ]);
    return response;
  });
}

export async function enter(playerId: string, name: string) {
  // 처음 온 유저는 만들고 시작 메소·아이템을 준다. 다시 오면 이름만 고친다.
  return transaction(async (db) => {
    const created = await db.query(
      "INSERT INTO players (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING RETURNING id",
      [playerId, name],
    );
    if (created.rowCount === 1) {
      await changeMeso(db, playerId, rules.startingMeso, "grant", null);
      await db.query(
        `WITH granted AS (INSERT INTO item_instances (template_id, owner_id, qty, location)
         SELECT t, $1, q, 'inventory' FROM unnest($2::text[], $3::int[]) AS u(t, q)
         RETURNING template_id, qty)
         INSERT INTO item_supply SELECT * FROM granted`,
        [playerId, STARTER_ITEMS.map((s) => s[0]), STARTER_ITEMS.map((s) => s[1])],
      );
    } else {
      await db.query("UPDATE players SET name = $2 WHERE id = $1 AND name <> $2", [playerId, name]);
    }
    const p = await db.query("SELECT meso FROM players WHERE id = $1", [playerId]);
    return { created: created.rowCount === 1, meso: p.rows[0].meso as number };
  });
}

function quantity(requested: number | null, available: number, max: number) {
  const qty = requested ?? available;
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > max || available > max) throw new TradeError("BAD_QTY");
  if (qty > available) throw new TradeError("NOT_ENOUGH_QTY");
  return qty;
}

export function createListing(
  requestId: string,
  playerId: string,
  instanceId: number,
  unitPrice: number,
  requested: number | null = null,
) {
  return once(requestId, playerId, "createListing", async (db) => {
    if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0 || unitPrice > rules.maxPrice) {
      throw new TradeError("BAD_PRICE");
    }
    const item = await db.query(
      `SELECT i.template_id, i.qty, i.grade, i.add_grade, t.max_stack FROM item_instances i
       JOIN item_templates t ON t.id=i.template_id
       WHERE i.id = $1 AND owner_id = $2 AND location = 'inventory' FOR UPDATE OF i`,
      [instanceId, playerId],
    );
    if (item.rowCount === 0) {
      throw new TradeError("NOT_IN_INVENTORY");
    }
    const i = item.rows[0];
    const qty = quantity(requested, i.qty, i.max_stack);
    let listedId = instanceId;
    if (qty === i.qty) {
      await db.query("UPDATE item_instances SET location = 'listed' WHERE id = $1", [instanceId]);
    } else {
      await db.query("UPDATE item_instances SET qty=qty-$2 WHERE id=$1", [instanceId, qty]);
      const split = await db.query(
        "INSERT INTO item_instances(template_id,owner_id,qty,location) VALUES($1,$2,$3,'listed') RETURNING id",
        [i.template_id, playerId, qty],
      );
      listedId = split.rows[0].id;
    }
    const l = await db.query(
      `INSERT INTO listings (instance_id, seller_id, template_id, unit_price, qty, grade, add_grade, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(days => $8)) RETURNING id`,
      [listedId, playerId, i.template_id, unitPrice, qty, i.grade, i.add_grade, rules.listingDays],
    );
    return { listingId: l.rows[0].id as number, qty };
  });
}

export function buy(requestId: string, playerId: string, listingId: number, requested: number | null = null) {
  // 매물 행을 잠근 뒤 앞선 거래가 남긴 잔량과 상태로 구매 여부를 판단한다.
  return once(requestId, playerId, "buy", async (db) => {
    const r = await db.query(
      `SELECT l.*, t.max_stack, l.expires_at > clock_timestamp() AS open
       FROM listings l JOIN item_templates t ON t.id=l.template_id WHERE l.id=$1 FOR UPDATE OF l`,
      [listingId],
    );
    const l = r.rows[0];
    if (!l || l.status !== "active" || !l.open) {
      throw new TradeError("SOLD_OUT");
    }
    if (l.seller_id === playerId) {
      throw new TradeError("OWN_LISTING");
    }
    const qty = quantity(requested, l.qty, l.max_stack);
    const total = l.unit_price * qty;
    // 정수 메소 단위로 누적 수수료 차액만 부과한다.
    const cumulativeFee = (n: number) => Math.floor((l.unit_price * n * Math.round(rules.feeRate * 100)) / 100);
    const fee = cumulativeFee(l.split_qty + qty) - cumulativeFee(l.split_qty);
    if (qty < l.qty) {
      // 일부만 팔리면 판매 중인 매물 번호는 그대로 두고 체결별 수령 번호를 발급한다.
      const receipt = await db.query(
        `WITH part AS (
        INSERT INTO item_instances(template_id,owner_id,qty,location) VALUES($1,$2,$3,'pending') RETURNING id)
        INSERT INTO listings(instance_id,seller_id,template_id,unit_price,qty,grade,add_grade,expires_at,
          status,buyer_id,fee,closed_at,source_listing_id)
        SELECT id,$4,$1,$5,$3,0,0,$6,'sold',$2,$7,now(),$8 FROM part RETURNING id`,
        [l.template_id, playerId, qty, l.seller_id, l.unit_price, l.expires_at, fee, listingId],
      );
      const receiptId = receipt.rows[0].id as number;
      const meso = await changeMeso(db, playerId, -total, "buy", receiptId);
      await db.query("UPDATE listings SET qty=qty-$2,split_qty=split_qty+$2 WHERE id=$1", [listingId, qty]);
      await db.query("UPDATE item_instances SET qty=qty-$2 WHERE id=$1", [l.instance_id, qty]);
      return { listingId, receiptId, qty, remaining: l.qty - qty, paid: total, meso };
    }
    const meso = await changeMeso(db, playerId, -total, "buy", listingId);
    await db.query("UPDATE listings SET status = 'sold', buyer_id = $2, fee = $3, closed_at = now() WHERE id = $1", [
      listingId,
      playerId,
      fee,
    ]);
    // 아이템은 구매자 것이 되고, 완료 탭에서 수령할 때까지 pending에 있다
    await db.query("UPDATE item_instances SET owner_id = $2, location = 'pending' WHERE id = $1", [
      l.instance_id,
      playerId,
    ]);
    return { listingId, receiptId: listingId, qty, remaining: 0, paid: total, meso };
  });
}

export function cancelListing(requestId: string, playerId: string, listingId: number) {
  return once(requestId, playerId, "cancelListing", async (db) => {
    const r = await db.query("SELECT seller_id, instance_id, status FROM listings WHERE id = $1 FOR UPDATE", [
      listingId,
    ]);
    const l = r.rows[0];
    if (!l || l.seller_id !== playerId) {
      throw new TradeError("NOT_FOUND");
    }
    if (l.status !== "active") {
      throw new TradeError("SOLD_OUT");
    }
    await db.query("UPDATE listings SET status = 'cancelled', closed_at = now() WHERE id = $1", [listingId]);
    await db.query("UPDATE item_instances SET location = 'pending' WHERE id = $1", [l.instance_id]);
    return { listingId };
  });
}

export async function expireDue() {
  // 기간이 지난 매물을 닫는다. 아이템은 판매자가 완료 탭에서 돌려받는다.
  return transaction(async (db) => {
    const r = await db.query(
      `WITH due AS (
         UPDATE listings SET status = 'expired', closed_at = now()
         WHERE status = 'active' AND expires_at <= now() RETURNING instance_id)
       UPDATE item_instances SET location = 'pending' WHERE id IN (SELECT instance_id FROM due)`,
    );
    return r.rowCount ?? 0;
  });
}

// 같은 유저의 수령은 직렬화한다. 먼저 기존 칸을 채우고 남은 양만 원래 행으로 돌려준다.
async function receiveItem(db: Db, playerId: string, id: number) {
  const {
    rows: [item],
  } = await db.query(
    `SELECT i.qty,i.template_id,t.max_stack FROM item_instances i
    JOIN item_templates t ON t.id=i.template_id
    WHERE i.id=$1 AND i.owner_id=$2 AND i.location='pending' FOR UPDATE OF i`,
    [id, playerId],
  );
  if (!item) throw new TradeError("NOTHING_TO_CLAIM");
  let left = item.qty;
  const ids: number[] = [];
  if (item.max_stack > 1) {
    const bag = await db.query(
      `SELECT id,qty FROM item_instances WHERE owner_id=$1 AND template_id=$2
       AND location='inventory' AND qty<$3 ORDER BY id FOR UPDATE`,
      [playerId, item.template_id, item.max_stack],
    );
    for (const slot of bag.rows) {
      const add = Math.min(left, item.max_stack - slot.qty);
      await db.query("UPDATE item_instances SET qty=qty+$2 WHERE id=$1", [slot.id, add]);
      ids.push(slot.id);
      left -= add;
      if (!left) break;
    }
  }
  await db.query("UPDATE item_instances SET qty=$2,location=$3 WHERE id=$1", [id, left, left ? "inventory" : "merged"]);
  if (left) ids.push(id);
  return ids;
}

export function claim(requestId: string, playerId: string, listingId: number | null) {
  // 완료 탭의 수령. listingId가 없으면 받을 수 있는 것을 모두 받는다.
  //  판매자: 팔린 매물은 대금(수수료를 뺀 값), 취소·만료된 매물은 아이템
  //  구매자: 산 아이템
  return once(requestId, playerId, "claim", async (db) => {
    const r = await db.query(
      `SELECT id, seller_id, buyer_id, instance_id, unit_price, qty, status, fee FROM listings
       WHERE (seller_id = $1 AND status <> 'active' AND seller_claimed_at IS NULL
              OR buyer_id = $1 AND buyer_claimed_at IS NULL)
         AND ($2::bigint IS NULL OR id = $2)
       ORDER BY id FOR UPDATE`,
      [playerId, listingId],
    );
    if (r.rows.length) await db.query("SELECT id FROM players WHERE id=$1 FOR NO KEY UPDATE", [playerId]);
    let meso = 0;
    const items: number[] = [];
    for (const l of r.rows) {
      if (l.seller_id === playerId) {
        if (l.status === "sold") {
          const proceeds = l.unit_price * l.qty - l.fee;
          await changeMeso(db, playerId, proceeds, "proceeds", l.id);
          meso += proceeds;
        } else {
          items.push(...(await receiveItem(db, playerId, l.instance_id)));
        }
        await db.query("UPDATE listings SET seller_claimed_at = now() WHERE id = $1", [l.id]);
      } else {
        items.push(...(await receiveItem(db, playerId, l.instance_id)));
        await db.query("UPDATE listings SET buyer_claimed_at = now() WHERE id = $1", [l.id]);
      }
    }
    if (listingId !== null && r.rowCount === 0) {
      throw new TradeError("NOTHING_TO_CLAIM");
    }
    return { claimed: r.rowCount ?? 0, meso, items: [...new Set(items)] };
  });
}
