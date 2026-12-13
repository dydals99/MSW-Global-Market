// 거래 API 통합 테스트. 실제 PostgreSQL에 auction_test DB를 만들어 쓰고, 개발용 DB(auction)는 건드리지 않는다.
// node --test
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import pg from "pg";

process.env.AUCTION_DB_NAME = "auction_test";
const { databaseUrlFor, rules } = await import("../src/config.ts");

// DB가 없으면 만든다
const admin = new pg.Client({ connectionString: databaseUrlFor("auction") });
await admin.connect();
if ((await admin.query("SELECT 1 FROM pg_database WHERE datname = 'auction_test'")).rowCount === 0) {
  await admin.query("CREATE DATABASE auction_test");
}
await admin.end();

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
