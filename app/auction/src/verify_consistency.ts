import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import pg from "pg";
import { config, databaseUrlFor, rules } from "./config.ts";
import { SeedRandom } from "./seed_listings.ts";

type Reply = {
  ok: boolean;
  code?: string;
  replayed?: boolean;
  listingId: number;
  paid: number;
  meso: number;
  claimed: number;
  items: number[];
};
type Measurement = { elapsed: number; code: string };
type Inventory = { meso: number; items: { id: number; itemId: string; qty: number }[] };

const dbName = `auction_b_${randomUUID().replaceAll("-", "")}`;
const admin = new pg.Client({ connectionString: databaseUrlFor("auction") });
await admin.connect();
try {
  // 매 실행 전용 DB를 쓰고 기존 개발 DB와 통합 테스트 DB를 보존한다.
  await admin.query(`CREATE DATABASE ${dbName}`);
  try {
    // 풀을 가져오기 전에 이 실행의 접속 주소를 지정한다.
    config.databaseUrl = databaseUrlFor(dbName);
    const { pool } = await import("./db.ts");
    const { audit } = await import("./audit.ts");
    const { migrate } = await import("./migrate.ts");
    const { seed } = await import("./seed.ts");
    const { buildApp } = await import("./app.ts");
    const key = randomUUID();
    const app = buildApp(key, false);
    try {
      await migrate();
      await seed(1_000);
      const base = await app.listen({ host: "127.0.0.1", port: 0 });
      let samples: Measurement[] = [];
      let measuring = false;
      async function call<Result = Reply>(path: string, body: object): Promise<Result> {
        const started = performance.now();
        const response = await fetch(`${base}/v1/${path}`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-auction-key": key },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15_000),
        });
        const result = (await response.json()) as Reply;
        if (measuring) {
          samples.push({
            elapsed: performance.now() - started,
            code: response.ok ? (result.ok ? "OK" : (result.code ?? "UNKNOWN")) : `HTTP_${response.status}`,
          });
        }
        assert.equal(response.status, 200, path);
        return result as Result;
      }

      async function phase(name: string, work: () => Promise<void>) {
        samples = [];
        measuring = true;
        const started = performance.now();
        await work();
        const elapsed = performance.now() - started;
        measuring = false;
        const delays = samples.map((sample) => sample.elapsed).sort((a, b) => a - b);
        const percentile = (p: number) => Math.round(delays[Math.ceil(p * delays.length) - 1]);
        const codes: Record<string, number> = {};
        for (const { code } of samples) codes[code] = (codes[code] ?? 0) + 1;
        console.log(
          JSON.stringify({
            name,
            requests: samples.length,
            elapsedMs: Math.round(elapsed),
            requestsPerSecond: Math.round((samples.length * 1_000) / elapsed),
            p50Ms: percentile(0.5),
            p95Ms: percentile(0.95),
            maxMs: percentile(1),
            codes,
          }),
        );
      }

      const inventory = (playerId: string) => call<Inventory>("inventory", { playerId });
      async function enter(playerId: string) {
        assert.equal((await call("enter", { playerId, name: playerId })).ok, true);
      }
      async function mutate(path: string, playerId: string, args: object, requestId = randomUUID()) {
        return call(path, { playerId, requestId, ...args });
      }
      async function list(playerId: string, instanceId: number, unitPrice: number) {
        const reply = await mutate("listings/create", playerId, { instanceId, unitPrice });
        assert.equal(reply.ok, true, reply.code);
        return reply.listingId;
      }
      const itemId = "item.1302012";
      async function findItem(playerId: string) {
        const item = (await inventory(playerId)).items.find((item) => item.itemId === itemId);
        assert.ok(item);
        return item;
      }
      async function verifySingleBuy(listingId: number, buyer: string, instanceId: number, paid: number) {
        const result = await pool.query(
          `SELECT l.status, l.buyer_id, i.owner_id, i.location,
                  (SELECT count(*) FROM meso_ledger WHERE listing_id = l.id AND reason = 'buy') AS debits,
                  (SELECT sum(delta)::bigint FROM meso_ledger WHERE listing_id = l.id AND reason = 'buy') AS debit
           FROM listings l JOIN item_instances i ON i.id = l.instance_id
           WHERE l.id = $1 AND i.id = $2`,
          [listingId, instanceId],
        );
        assert.deepEqual(result.rows[0], {
          status: "sold",
          buyer_id: buyer,
          owner_id: buyer,
          location: "pending",
          debits: 1,
          debit: -paid,
        });
      }

      const seller = "race-seller";
      const buyers = Array.from({ length: 100 }, (_, index) => `race-buyer-${index}`);
      await enter(seller);
      for (const buyer of buyers) await enter(buyer);
      const { id: instanceId } = await findItem(seller);
      const listingId = await list(seller, instanceId, 100_000);
      const contenders = buyers.map((playerId) => ({ playerId, requestId: randomUUID() }));
      const raceReplies: Reply[] = [];
      await phase("same listing", async () => {
        raceReplies.push(
          ...(await Promise.all(
            contenders.map(({ playerId, requestId }) => mutate("listings/buy", playerId, { listingId }, requestId)),
          )),
        );
      });
      const winner = raceReplies.findIndex((result) => result.ok);
      assert.equal(raceReplies.filter((result) => result.ok).length, 1);
      assert.equal(raceReplies.filter((result) => result.code === "SOLD_OUT").length, 99);
      assert.equal(raceReplies[winner].paid, 100_000);
      await verifySingleBuy(listingId, buyers[winner], instanceId, 100_000);

      await enter("retry-seller");
      await enter("retry-buyer");
      const retryItem = await findItem("retry-seller");
      const retryListing = await list("retry-seller", retryItem.id, 200_000);
      const requestId = randomUUID();
      const retry = () => mutate("listings/buy", "retry-buyer", { listingId: retryListing }, requestId);
      const retryReplies: Reply[] = [];
      await phase("same requestId", async () => {
        retryReplies.push(...(await Promise.all(Array.from({ length: 20 }, retry))));
        retryReplies.push(await retry(), await retry());
      });
      const fresh = retryReplies.filter((reply) => !reply.replayed);
      assert.equal(fresh.length, 1);
      assert.ok(fresh[0].ok);
      assert.equal(fresh[0].paid, 200_000);
      for (const { replayed, ...reply } of retryReplies) assert.deepEqual(reply, fresh[0]);
      await verifySingleBuy(retryListing, "retry-buyer", retryItem.id, 200_000);
      const processed = await pool.query("SELECT count(*) FROM processed_requests WHERE request_id = $1", [requestId]);
      assert.equal(processed.rows[0].count, 1);

      // 각 작업자가 같은 아이템을 반복 판매하고 되사므로 재판매 소유권도 검사할 수 있다.
      const lanes: {
        players: string[];
        item: Inventory["items"][number];
        rng: SeedRandom;
        balances: number[];
        owner: number;
      }[] = [];
      for (let index = 0; index < 25; index++) {
        const players = [`mix-${index}-a`, `mix-${index}-b`];
        for (const player of players) await enter(player);
        lanes.push({
          players,
          item: await findItem(players[0]),
          rng: new SeedRandom(2026 + index),
          balances: [rules.startingMeso, rules.startingMeso],
          owner: 0,
        });
      }
      const itemCount = (await pool.query("SELECT count(*) FROM item_instances")).rows[0].count;
      await phase("mixed transactions", async () => {
        const work = lanes.map(async (lane) => {
          let sales = 32;
          let cancellations = 24;
          while (sales + cancellations > 0) {
            const sell = lane.rng.next() * (sales + cancellations) < sales;
            const owner = lane.players[lane.owner];
            const price = 10_000 + Math.floor(lane.rng.next() * 90_000);
            const id = await list(owner, lane.item.id, price);
            if (sell) {
              sales--;
              const buyerIndex = 1 - lane.owner;
              const buyer = lane.players[buyerIndex];
              const paid = price * lane.item.qty;
              const proceeds = paid - Math.floor(paid * rules.feeRate);
              const buy = await mutate("listings/buy", buyer, { listingId: id });
              assert.equal(buy.ok, true, buy.code);
              assert.equal(buy.paid, paid);
              const itemReceipt = await mutate("claim", buyer, { listingId: id });
              assert.deepEqual(itemReceipt.items, [lane.item.id]);
              const sellerReceipt = await mutate("claim", owner, { listingId: id });
              assert.equal(sellerReceipt.claimed, 1);
              assert.equal(sellerReceipt.meso, proceeds);
              lane.balances[buyerIndex] -= paid;
              lane.balances[lane.owner] += proceeds;
              lane.owner = buyerIndex;
            } else {
              cancellations--;
              assert.equal((await mutate("listings/cancel", owner, { listingId: id })).ok, true);
              assert.deepEqual((await mutate("claim", owner, { listingId: id })).items, [lane.item.id]);
            }
          }
        });
        // 작업 하나가 실패해도 다른 작업자가 끝난 뒤 서버와 DB를 정리한다.
        const outcomes = await Promise.allSettled(work);
        for (const outcome of outcomes) {
          if (outcome.status === "rejected") throw outcome.reason;
        }
      });
      assert.equal(samples.length, 5_000);
      for (const lane of lanes) {
        for (const [index, playerId] of lane.players.entries()) {
          const bag = await inventory(playerId);
          assert.equal(bag.meso, lane.balances[index]);
          assert.deepEqual(
            bag.items.find((item) => item.id === lane.item.id),
            index === lane.owner ? lane.item : undefined,
          );
        }
      }
      assert.equal((await pool.query("SELECT count(*) FROM item_instances")).rows[0].count, itemCount);
      const result = await audit();
      console.log(JSON.stringify(result));
      assert.ok(result.ok, JSON.stringify(result));
    } finally {
      await app.close();
      await pool.end();
    }
  } finally {
    await admin.query(`DROP DATABASE ${dbName}`);
  }
} finally {
  await admin.end();
}
