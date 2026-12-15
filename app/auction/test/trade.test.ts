// 실행마다 새 DB에서 실제 마이그레이션과 거래 API를 검증한다.
// node --test
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import pg from "pg";

const dbName = "auction_test_" + randomUUID().replaceAll("-", "");
const { config, databaseUrlFor, rules } = await import("../src/config.ts");
config.databaseUrl = databaseUrlFor(dbName);

const admin = new pg.Client({ connectionString: databaseUrlFor("auction") });
await admin.connect();
await admin.query("CREATE DATABASE " + dbName);

const { pool } = await import("../src/db.ts");
const { migrate } = await import("../src/migrate.ts");
const { seed } = await import("../src/seed.ts");
const { audit } = await import("../src/audit.ts");
const { buildApp } = await import("../src/app.ts");

const KEY = "test-key";
const app = buildApp(KEY, false);

type Json = Record<string, any>;

async function call(url: string, body: Json, key = KEY): Promise<Json> {
  const res = await app.inject({ method: "POST", url, headers: { "x-auction-key": key }, payload: body });
  return { status: res.statusCode, ...res.json() };
}

async function newPlayer(): Promise<string> {
  const id = `test:${randomUUID()}`;
  const r = await call("/v1/enter", { playerId: id, name: id.slice(5, 13) });
  assert.equal(r.ok, true);
  return id;
}

async function firstItem(playerId: string, itemId: string) {
  const inv = await call("/v1/inventory", { playerId });
  return inv.items.find((i: Json) => i.itemId === itemId);
}

// 판매자가 가방의 아이템 하나를 올리고 매물 id를 돌려준다
async function listOne(seller: string, itemId = "item.1302012", unitPrice = 1_000_000): Promise<number> {
  const item = await firstItem(seller, itemId);
  const r = await call("/v1/listings/create", {
    requestId: randomUUID(),
    playerId: seller,
    instanceId: item.id,
    unitPrice,
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.listingId;
}

const meso = async (playerId: string) => (await call("/v1/inventory", { playerId })).meso as number;
const buy = (playerId: string, listingId: number, requestId = randomUUID()) =>
  call("/v1/listings/buy", { requestId, playerId, listingId });

before(async () => {
  await migrate();
  await seed(300);
});

after(async () => {
  await app.close();
  await pool.end();
  try {
    await admin.query("DROP DATABASE " + dbName);
  } finally {
    await admin.end();
  }
});

describe("장애 관측", () => {
  test("Redis가 응답하지 않아도 DB가 정상이면 검색 가능 상태로 표시한다", async () => {
    const probe = { status: "ready", ping: async () => "PONG" };
    const server = buildApp(KEY, false, undefined, probe);
    try {
      const health = async () => (await server.inject({ method: "GET", url: "/health" })).json();
      assert.deepEqual(await health(), { ok: true, status: "healthy", postgres: "up", redis: "up" });
      probe.ping = async () => {
        throw new Error("timeout");
      };
      assert.deepEqual(await health(), { ok: true, status: "degraded", postgres: "up", redis: "down" });
      probe.status = "reconnecting";
      assert.equal((await health()).status, "degraded");
    } finally {
      await server.close();
    }
  });

  test("인증한 지표 조회에서만 거래 거절, 잘못된 요청, 서버 오류를 구분한다", async () => {
    const server = buildApp(KEY, false, async () => {
      throw new Error("unavailable");
    });
    try {
      assert.equal((await server.inject({ method: "GET", url: "/metrics" })).statusCode, 401);
      const headers = { "x-auction-key": KEY };
      const send = (url: string, payload: Json) => server.inject({ method: "POST", url, headers, payload });
      await send("/v1/listings/buy", { playerId: "probe", listingId: -1, requestId: randomUUID() });
      await send("/v1/listings/buy", {});
      await send("/v1/search", {});
      const metrics = (await server.inject({ method: "GET", url: "/metrics", headers })).json();
      const buy = metrics["/v1/listings/buy"];
      assert.deepEqual([buy.requests, buy.refused, buy.invalid, buy.errors, buy.errorRate], [2, 1, 1, 0, 0]);
      const search = metrics["/v1/search"];
      assert.equal(search.errorRate, 1);
      assert.ok(search.p95Ms >= 0);
    } finally {
      await server.close();
    }
  });
});

describe("입장", () => {
  test("동일 계정의 동시 입장 10건에도 시작 장부와 판매용 아이템은 한 번만 생성한다", async () => {
    const playerId = randomUUID();
    const results = await Promise.all(Array.from({ length: 10 }, () => call("/v1/enter", { playerId, name: "new" })));
    assert.equal(results.filter((r) => r.created).length, 1);
    assert.ok(results.every((r) => r.ok && r.meso === 500_000_000));
    const grants = await pool.query("SELECT delta FROM meso_ledger WHERE player_id=$1 AND reason='grant'", [playerId]);
    assert.deepEqual(grants.rows, [{ delta: 500_000_000 }]);
    const inv = await call("/v1/inventory", { playerId });
    assert.equal(inv.items.length, 5);
    assert.deepEqual(Object.fromEntries(inv.items.map((i: Json) => [i.itemId, i.qty])), {
      "item.1302012": 1,
      "item.1002094": 1,
      "item.2000005": 30,
      "item.2000004": 50,
      "item.2049100": 2,
    });
    for (const item of inv.items) await listOne(playerId, item.itemId);
    assert.equal((await call("/v1/inventory", { playerId })).items.length, 0);
  });

  test("처음 온 유저는 시작 메소와 아이템 5개를 받고, 다시 와도 또 받지 않는다", async () => {
    const id = await newPlayer();
    const again = await call("/v1/enter", { playerId: id, name: "renamed" });
    assert.equal(again.created, false);
    const inv = await call("/v1/inventory", { playerId: id });
    assert.equal(inv.meso, rules.startingMeso);
    assert.equal(inv.items.length, 5);
  });

  test("키가 틀리면 401", async () => {
    const r = await call("/v1/inventory", { playerId: "x" }, "wrong");
    assert.equal(r.status, 401);
  });
});

describe("판매·구매·수령", () => {
  test("올린 매물을 다른 언어 이름으로 찾고, 사고, 양쪽이 수령한다", async () => {
    const seller = await newPlayer();
    const buyer = await newPlayer();
    const listingId = await listOne(seller, "item.1302012", 2_000_000);

    // 한국어로 올린 아이템을 영어 이름 일부로 찾는다
    const names = await pool.query("SELECT name FROM item_names WHERE item_id = 'item.1302012' AND lang = 'en'");
    const found = await call("/v1/search", { query: { name: names.rows[0].name.slice(0, 6), pageSize: 100 } });
    assert.ok(found.listings.some((l: Json) => l.id === listingId));

    const before = await meso(buyer);
    const r = await buy(buyer, listingId);
    assert.equal(r.ok, true);
    assert.equal(r.paid, 2_000_000);
    assert.equal(await meso(buyer), before - 2_000_000);

    // 판매자: 수수료를 뺀 대금, 구매자: 아이템
    const s = await call("/v1/claim", { requestId: randomUUID(), playerId: seller });
    assert.equal(s.meso, 2_000_000 - Math.floor(2_000_000 * rules.feeRate));
    const b = await call("/v1/claim", { requestId: randomUUID(), playerId: buyer });
    assert.equal(b.items.length, 1);
    assert.ok(await firstItem(buyer, "item.1302012"));
    assert.equal(await firstItem(seller, "item.1302012"), undefined);

    const done = await call("/v1/completed", { playerId: buyer });
    assert.equal(done.records[0].side, "buy");
    assert.equal(done.records[0].claimable, false);
  });

  test("소비 아이템은 개당 가격 × 수량을 낸다", async () => {
    const seller = await newPlayer();
    const buyer = await newPlayer();
    const listingId = await listOne(seller, "item.2000005", 3_000); // 30개
    const r = await buy(buyer, listingId);
    assert.equal(r.paid, 90_000);
  });

  test("등록 취소한 아이템은 완료 탭에서 돌려받는다", async () => {
    const seller = await newPlayer();
    const listingId = await listOne(seller);
    const c = await call("/v1/listings/cancel", { requestId: randomUUID(), playerId: seller, listingId });
    assert.equal(c.ok, true);
    assert.equal(await firstItem(seller, "item.1302012"), undefined);
    const r = await call("/v1/claim", { requestId: randomUUID(), playerId: seller, listingId });
    assert.equal(r.items.length, 1);
    assert.ok(await firstItem(seller, "item.1302012"));
  });

  test("거절: 내 매물, 팔린 매물, 메소 부족, 가방에 없는 아이템, 가격 범위", async () => {
    const seller = await newPlayer();
    const buyer = await newPlayer();
    const listingId = await listOne(seller);
    assert.equal((await buy(seller, listingId)).code, "OWN_LISTING");
    await buy(buyer, listingId);
    assert.equal((await buy(await newPlayer(), listingId)).code, "SOLD_OUT");

    // 개당 상한 가격 × 50개는 시작 메소보다 많다
    const pricey = await listOne(await newPlayer(), "item.2000004", rules.maxPrice);
    const left = await meso(buyer);
    assert.equal((await buy(buyer, pricey)).code, "NOT_ENOUGH_MESO");
    assert.equal(await meso(buyer), left);

    const item = await firstItem(seller, "item.1002094");
    const twice = { playerId: seller, instanceId: item.id, unitPrice: 100 };
    assert.equal((await call("/v1/listings/create", { requestId: randomUUID(), ...twice })).ok, true);
    assert.equal((await call("/v1/listings/create", { requestId: randomUUID(), ...twice })).code, "NOT_IN_INVENTORY");
    const other = await firstItem(seller, "item.2000004");
    const tooHigh = { requestId: randomUUID(), playerId: seller, instanceId: other.id, unitPrice: rules.maxPrice + 1 };
    assert.equal((await call("/v1/listings/create", tooHigh)).code, "BAD_PRICE");
  });
});

describe("검색", () => {
  test("부분 검색에서 LIKE 특수 문자를 아이템 이름 그대로 찾는다", async () => {
    const seller = await newPlayer();
    const matching = await listOne(seller);
    const other = await listOne(seller, "item.1002094");
    await pool.query("UPDATE item_names SET name = 'Literal %_! Name' WHERE item_id = 'item.1302012' AND lang = 'en'");
    const listingIds = [matching, other];
    const partial = await call("/v1/search", { query: { name: "%_!", listingIds } });
    assert.deepEqual(
      partial.listings.map((listing: Json) => listing.id),
      [matching],
    );
    const exact = await call("/v1/search", { query: { name: "LITERAL %_! NAME", exact: true, listingIds } });
    assert.deepEqual(
      exact.listings.map((listing: Json) => listing.id),
      [matching],
    );
  });
});

describe("동시성과 중복 요청", () => {
  test("20명이 같은 매물을 동시에 사면 한 명만 성공하고 나머지는 SOLD_OUT", async () => {
    const listingId = await listOne(await newPlayer());
    const buyers = await Promise.all(Array.from({ length: 20 }, newPlayer));
    const results = await Promise.all(buyers.map((b) => buy(b, listingId)));
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.equal(results.filter((r) => r.code === "SOLD_OUT").length, 19);
    const paid = await Promise.all(buyers.map(meso));
    assert.equal(paid.filter((m) => m < rules.startingMeso).length, 1);
  });

  test("같은 요청 id를 다시 보내면 거래는 한 번이고 같은 응답을 돌려받는다", async () => {
    const listingId = await listOne(await newPlayer());
    const buyer = await newPlayer();
    const requestId = randomUUID();
    const first = await buy(buyer, listingId, requestId);
    const retry = await buy(buyer, listingId, requestId);
    assert.equal(first.ok, true);
    assert.equal(retry.ok, true);
    assert.equal(retry.replayed, true);
    assert.equal(retry.paid, first.paid);
    assert.equal(await meso(buyer), rules.startingMeso - first.paid);
  });

  test("같은 요청 id가 동시에 5번 와도 거래는 한 번이다", async () => {
    const listingId = await listOne(await newPlayer());
    const buyer = await newPlayer();
    const requestId = randomUUID();
    const results = await Promise.all(Array.from({ length: 5 }, () => buy(buyer, listingId, requestId)));
    assert.ok(
      results.every((r) => r.ok),
      JSON.stringify(results),
    );
    assert.equal(await meso(buyer), rules.startingMeso - results[0].paid);
  });

  test("다른 유저의 요청 id를 재사용하면 거절한다", async () => {
    const listingId = await listOne(await newPlayer());
    const requestId = randomUUID();
    await buy(await newPlayer(), listingId, requestId);
    assert.equal((await buy(await newPlayer(), listingId, requestId)).code, "BAD_REQUEST");
  });
});

describe("묶음 거래", () => {
  const potion = "item.2000005";
  const slots = async (playerId: string) =>
    (await call("/v1/inventory", { playerId })).items.filter((i: Json) => i.itemId === potion).map((i: Json) => i.qty);
  const register = async (playerId: string, qty: number, unitPrice = 110, itemId = potion) =>
    call("/v1/listings/create", {
      playerId,
      instanceId: (await firstItem(playerId, itemId)).id,
      qty,
      unitPrice,
      requestId: randomUUID(),
    });
  const purchase = (playerId: string, listingId: number, qty: number, requestId = randomUUID()) =>
    call("/v1/listings/buy", { playerId, listingId, qty, requestId });
  const receive = (playerId: string, listingId?: number) =>
    call("/v1/claim", { playerId, listingId, requestId: randomUUID() });
  async function stock(seller: string, amount: number) {
    const item = await firstItem(seller, potion);
    await pool.query("UPDATE item_instances SET qty=$2 WHERE id=$1", [item.id, amount]);
    await pool.query("INSERT INTO item_supply VALUES ($1,$2)", [potion, amount - item.qty]);
  }
  test("장비 복수 수량과 소비 초과 수량은 서버와 DB에서 거절한다", async () => {
    const s = await newPlayer(),
      b = await newPlayer();
    for (const id of ["item.1302012", "item.1002094"]) {
      assert.equal((await register(s, 2, 110, id)).code, "BAD_QTY");
      const item = await firstItem(s, id);
      await assert.rejects(pool.query("UPDATE item_instances SET qty=2 WHERE id=$1", [item.id]), { code: "23514" });
      const l = await listOne(s, id);
      await assert.rejects(pool.query("UPDATE listings SET qty=2 WHERE id=$1", [l]), { code: "23514" });
      assert.equal((await purchase(b, l, 2)).code, "BAD_QTY");
    }
    assert.equal((await register(s, 31)).code, "NOT_ENOUGH_QTY");
    assert.equal((await register(s, 0)).code, "BAD_QTY");
    assert.equal((await register(s, 1.1)).status, 400);
    const { listingId } = await register(s, 5);
    assert.equal((await purchase(b, listingId, -1)).code, "BAD_QTY");
    assert.equal((await purchase(b, listingId, 6)).code, "NOT_ENOUGH_QTY");
    assert.equal(await meso(b), rules.startingMeso);
  });
  test("20개 등록, 5개와 3개 체결, 판매 중 정산, 취소 후 12개만 반환", async () => {
    const s = await newPlayer(),
      a = await newPlayer(),
      b = await newPlayer();
    const { listingId } = await register(s, 20, 100000);
    assert.deepEqual(await slots(s), [10]);
    const request = randomUUID();
    const [first, retry] = await Promise.all([purchase(a, listingId, 5, request), purchase(a, listingId, 5, request)]);
    assert.equal(first.receiptId, retry.receiptId);
    assert.equal(first.remaining, 15);
    assert.equal((await receive(s, first.receiptId)).meso, 475000);
    const second = await purchase(b, listingId, 3);
    assert.equal((await call("/v1/search", { query: { listingIds: [listingId] } })).listings[0].qty, 12);
    assert.equal((await receive(b, first.receiptId)).code, "NOTHING_TO_CLAIM");
    await receive(a, first.receiptId);
    await receive(b, second.receiptId);
    assert.deepEqual(await slots(a), [35]);
    assert.deepEqual(await slots(b), [33]);
    assert.equal((await call("/v1/listings/cancel", { playerId: s, listingId, requestId: randomUUID() })).ok, true);
    assert.equal((await receive(s)).meso, 285000);
    assert.deepEqual(await slots(s), [22]);
    assert.equal((await receive(s)).claimed, 0);
    assert.equal(await meso(s), rules.startingMeso + 760000);
  });
  test("누적 수수료와 가방 칸 상한, 동시 수령을 보존한다", async () => {
    const s = await newPlayer(),
      b = await newPlayer();
    await stock(b, 299);
    const { listingId } = await register(s, 2);
    const a = await purchase(b, listingId, 1),
      z = await purchase(b, listingId, 1);
    assert.equal(z.remaining, 0);
    assert.equal((await receive(s)).meso, 209);
    await Promise.all([receive(b, a.receiptId), receive(b, z.receiptId)]);
    assert.deepEqual((await slots(b)).sort(), [1, 300]);
  });
  test("부분 판매 후 만료하면 남은 수량과 대금만 받는다", async () => {
    const s = await newPlayer(),
      b = await newPlayer();
    const { listingId } = await register(s, 30);
    await purchase(b, listingId, 3);
    await pool.query("UPDATE listings SET expires_at=now() WHERE id=$1", [listingId]);
    const { expireDue } = await import("../src/trade.ts");
    await expireDue();
    assert.equal((await receive(s)).meso, 314);
    assert.deepEqual(await slots(s), [27]);
  });
  test("구매와 취소가 겹쳐도 구매한 수량과 반환 수량은 일치한다", async () => {
    const s = await newPlayer(),
      b = await newPlayer();
    const { listingId } = await register(s, 20);
    await purchase(b, listingId, 2);
    const [order, cancel] = await Promise.all([
      purchase(b, listingId, 3),
      call("/v1/listings/cancel", { playerId: s, listingId, requestId: randomUUID() }),
    ]);
    assert.equal(cancel.ok, true);
    if (!order.ok) assert.equal(order.code, "SOLD_OUT");
    const sold = order.ok ? 5 : 2;
    assert.equal((await receive(s)).meso, 110 * sold - Math.floor((110 * sold) / 20));
    await receive(b);
    assert.deepEqual(await slots(s), [30 - sold]);
    assert.deepEqual(await slots(b), [30 + sold]);
  });
  test("한 번의 수령이 기존 칸 상한을 넘으면 남은 수량으로 새 칸을 만든다", async () => {
    const s = await newPlayer(),
      b = await newPlayer();
    await stock(b, 297);
    const { listingId } = await register(s, 10);
    await purchase(b, listingId, 10);
    const received = await receive(b, listingId);
    assert.equal(received.items.length, 2);
    assert.deepEqual(await slots(b), [300, 7]);
  });
  test("잔액 부족으로 부분 구매가 실패하면 매물 잔량과 수령 기록을 되돌린다", async () => {
    const s = await newPlayer(),
      b = await newPlayer();
    const { listingId } = await register(s, 20, rules.maxPrice);
    assert.equal((await purchase(b, listingId, 11)).code, "NOT_ENOUGH_MESO");
    assert.equal((await call("/v1/selling", { playerId: s })).listings[0].qty, 20);
    assert.equal((await receive(b)).claimed, 0);
    assert.equal((await receive(s)).claimed, 0);
  });
  for (const amount of [1, 3, 0])
    test("재고 100개 동시 구매 100명, 요청 수량 " + (amount || "혼합"), async () => {
      const s = await newPlayer();
      await stock(s, 100);
      const { listingId } = await register(s, 100);
      const buyers = await Promise.all(Array.from({ length: 100 }, () => newPlayer()));
      const results = await Promise.all(buyers.map((b, i) => purchase(b, listingId, amount || 1 + (i % 7))));
      const sales = results.filter((r) => r.ok);
      assert.ok(results.every((r) => r.ok || ["NOT_ENOUGH_QTY", "SOLD_OUT"].includes(r.code)));
      if (amount) assert.equal(sales.length, Math.floor(100 / amount));
      const sold = sales.reduce((sum, r) => sum + r.qty, 0);
      const remaining = (await call("/v1/selling", { playerId: s })).listings[0]?.qty ?? 0;
      assert.equal(sold + remaining, 100);
      assert.equal((await receive(s)).meso, sold * 110 - Math.floor((sold * 110) / 20));
      console.log({ amount, success: sales.length, sold, remaining });
    });
});

describe("정합성", () => {
  test("구매자가 수령한 아이템을 재판매하면 마지막 구매자가 소유한다", async () => {
    const seller = await newPlayer();
    const reseller = await newPlayer();
    const buyer = await newPlayer();
    const listingId = await listOne(seller);
    assert.equal((await buy(reseller, listingId)).ok, true);
    const receipt = await call("/v1/claim", { requestId: randomUUID(), playerId: reseller, listingId });
    assert.equal(receipt.ok, true);
    const resale = await call("/v1/listings/create", {
      requestId: randomUUID(),
      playerId: reseller,
      instanceId: receipt.items[0],
      unitPrice: 1_500_000,
    });
    assert.equal(resale.ok, true);
    assert.equal((await buy(buyer, resale.listingId)).ok, true);
    const result = await audit();
    assert.deepEqual(result.checks.soldOwner, { ok: true, detail: { broken: 0 } });
  });

  test("모든 테스트가 끝난 뒤 메소 총량과 아이템 위치가 맞는다", async () => {
    const result = await audit();
    assert.ok(result.ok, JSON.stringify(result, null, 2));
  });
});
