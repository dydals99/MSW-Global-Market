import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { config } from "./config.ts";

type Item = { id: number; itemId: string; qty: number };
type Inventory = { meso: number; items: Item[] };
type Record = {
  id: number;
  itemId: string;
  qty: number;
  unitPrice: number;
  fee: number;
  side: string;
  status: string;
  claimable: boolean;
};

// 격리된 Maker 테스트에서만 임시 서버 키를 읽는다. 외부 주소로 전송하지 않는다.
function flowKey() {
  const file = new URL("../../../content/RootDesk/MyDesk/Auction/AuctionConfig.csv", import.meta.url);
  const match = readFileSync(file, "utf8").match(/\r?\nurl,http:\/\/127\.0\.0\.1:18792\r?\napiKey,([\da-f-]{36})\s*$/);
  if (!match) throw new Error("격리된 Maker 테스트 설정이 필요합니다");
  return match[1];
}
const key = config.port === 18792 ? flowKey() : config.apiKey;
async function post<Result>(operation: string, playerId: string, args: object = {}): Promise<Result> {
  const response = await fetch(`http://127.0.0.1:${config.port}/v1/${operation}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Auction-Key": key },
    body: JSON.stringify({ ...args, playerId }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`${operation}: HTTP ${response.status}`);
  const body = (await response.json()) as { ok: boolean; code?: string } & Result;
  if (!body.ok) throw new Error(`${operation}: ${body.code}`);
  return body;
}

async function verify(listingId: number, qty?: number) {
  // 매번 Maker 판매자와 다른 신규 계정으로 시작해 기존 인벤토리와 비교한다.
  const playerId = `verify-buyer-${randomUUID()}`;
  const enter = await post<{ created: boolean; meso: number }>("enter", playerId, { name: "MSW API Buyer" });
  assert.equal(enter.created, true);
  const before = await post<Inventory>("inventory", playerId);
  console.log(`[VRF] API buyer playerId=${playerId} listingId=${listingId}`);

  const buy = await post<{ listingId: number; receiptId: number; paid: number; meso: number }>(
    "listings/buy",
    playerId,
    {
      qty,
      listingId,
      requestId: randomUUID(),
    },
  );
  assert.equal(buy.listingId, listingId);
  assert.equal(buy.meso, before.meso - buy.paid);
  const completed = await post<{ records: Record[] }>("completed", playerId);
  const record = completed.records.find((entry) => entry.id === buy.receiptId);
  assert.ok(record);
  assert.equal(record.side, "buy");
  assert.equal(record.status, "sold");
  assert.equal(record.claimable, true);
  assert.equal(buy.paid, record.unitPrice * record.qty);
  const pending = await post<Inventory>("inventory", playerId);
  assert.deepEqual(pending.items, before.items);

  const claim = await post<{ claimed: number; items: number[]; inventory: Inventory }>("claim", playerId, {
    listingId: buy.receiptId,
    requestId: randomUUID(),
    includeInventory: true,
  });
  assert.equal(claim.claimed, 1);
  assert.ok(claim.items.length >= 1);
  assert.equal(claim.inventory.meso, buy.meso);
  const count = (inv: Inventory) => inv.items.filter((i) => i.itemId === record.itemId).reduce((n, i) => n + i.qty, 0);
  assert.equal(count(claim.inventory) - count(before), record.qty);
  if (qty !== undefined) assert.equal(record.qty, qty);
  console.log(
    `[VRF] API buyer purchase=${buy.paid} quantity=${record.qty} fee=${record.fee} sellerProceeds=${buy.paid - record.fee} inventory=${before.items.length}->${claim.inventory.items.length}`,
  );
}

const listingId = Number(process.argv[2]);
if (!Number.isSafeInteger(listingId) || listingId < 1) {
  throw new Error("사용법: node src/verify_msw_buyer.ts <Maker 판매 매물 번호>");
}
const qty = process.argv[3] === undefined ? undefined : Number(process.argv[3]);
if (qty !== undefined && (!Number.isSafeInteger(qty) || qty < 1)) throw new Error("구매 수량은 양의 정수입니다");
await verify(listingId, qty);
