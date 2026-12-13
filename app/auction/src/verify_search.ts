import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import pg from "pg";
import { config, databaseUrlFor } from "./config.ts";

const count = Number(process.argv[2] ?? "10000");
assert.ok(Number.isSafeInteger(count) && count >= 1_000 && count <= 100_000);
const mode = process.argv[3] ?? "indexed";
assert.ok(mode === "indexed" || mode === "cached");
const dbName = `auction_c_${randomUUID().replaceAll("-", "")}`;
const admin = new pg.Client({ connectionString: databaseUrlFor("auction") });
await admin.connect();
try {
  await admin.query(`CREATE DATABASE ${dbName}`);
  try {
    config.databaseUrl = databaseUrlFor(dbName);
    const { pool } = await import("./db.ts");
    const { migrate } = await import("./migrate.ts");
    const { seed } = await import("./seed.ts");
    const { buildApp } = await import("./app.ts");
    const key = randomUUID();
    const { cachedSearch, openSearchRedis } = await import("./search_cache.ts");
    const redis = mode === "cached" ? openSearchRedis() : undefined;
    const app = buildApp(key, false, redis ? cachedSearch(redis) : undefined);
    try {
      await migrate();
      await seed(count);
      if (redis) await redis.connect();
      const playerId = "search-benchmark";
      await pool.query("INSERT INTO players (id, name) VALUES ($1, $1)", [playerId]);
      await pool.query(
        "INSERT INTO wishlist (player_id, listing_id) SELECT $1, id FROM listings WHERE (id - 1) % $2 = 0 LIMIT 100",
        [playerId, Math.floor(count / 100)],
      );
      await pool.query("ANALYZE");
      const base = await app.listen({ host: "127.0.0.1", port: 0 });
      const cases = [
        { name: "partial-ko", path: "search", query: { name: "글로브" } },
        { name: "partial-en", path: "search", query: { name: "glove" } },
        { name: "partial-zhTw", path: "search", query: { name: "手套" } },
        {
          name: "category-job-level",
          path: "search",
          query: { tab: "weapon", job: "warrior", minLevel: 70, maxLevel: 110 },
        },
        { name: "wishlist", path: "wishlist", query: {} },
      ];
      for (const { name, path, query } of cases) {
        const delays: number[] = [];
        let total: number | undefined;
        const body = JSON.stringify(
          path === "search" ? { query: { ...query, page: 1, pageSize: 6 } } : { playerId, page: 1, pageSize: 6 },
        );
        for (let run = 0; run < 110; run++) {
          const started = performance.now();
          const res = await fetch(`${base}/v1/${path}`, {
            method: "POST",
            headers: { "content-type": "application/json", "x-auction-key": key },
            body,
            signal: AbortSignal.timeout(15_000),
          });
          assert.equal(res.status, 200, name);
          const result = (await res.json()) as { ok: boolean; total: number; listings: unknown[] };
          const elapsed = performance.now() - started;
          assert.ok(result.ok && result.total > 0 && result.listings.length === 6, name);
          total ??= result.total;
          assert.equal(result.total, total, name);
          if (run >= 10) delays.push(elapsed);
        }
        delays.sort((a, b) => a - b);
        console.log(
          JSON.stringify({
            count,
            mode,
            name,
            total,
            repetitions: delays.length,
            p50Ms: Number(delays[49].toFixed(2)),
            p95Ms: Number(delays[94].toFixed(2)),
            maxMs: Number(delays[99].toFixed(2)),
          }),
        );
      }
      if (redis) {
        type Reply = {
          ok: boolean;
          listingId: number;
          meso: number;
          total: number;
          listings: unknown[];
          items: { id: number }[];
        };
        async function call(path: string, body: object): Promise<Reply> {
          const response = await fetch(`${base}/v1/${path}`, {
            method: "POST",
            headers: { "content-type": "application/json", "x-auction-key": key },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(15_000),
          });
          assert.equal(response.status, 200, path);
          const reply = (await response.json()) as Reply;
          assert.equal(reply.ok, true, path);
          return reply;
        }
        const seller = "cache-seller";
        const buyer = "cache-buyer";
        await call("enter", { playerId: seller, name: seller });
        await call("enter", { playerId: buyer, name: buyer });
        const { items } = await call("inventory", { playerId: seller });
        const create = (index: number) =>
          call("listings/create", {
            requestId: randomUUID(),
            playerId: seller,
            instanceId: items[index].id,
            unitPrice: 100_000,
          });
        const get = (id: number) => call("search", { query: { listingIds: [id] } });
        const { rows } = await pool.query("SELECT max(id) + 1 AS id FROM listings");
        const nextId = rows[0].id as number;
        assert.equal((await get(nextId)).total, 0);
        assert.equal((await create(0)).listingId, nextId);
        assert.equal((await get(nextId)).total, 1);
        assert.equal((await get(nextId)).total, 1);
        await call("listings/buy", { requestId: randomUUID(), playerId: buyer, listingId: nextId });
        assert.equal((await get(nextId)).total, 0);
        const cancelled = (await create(1)).listingId;
        assert.equal((await get(cancelled)).total, 1);
        await call("listings/cancel", { requestId: randomUUID(), playerId: seller, listingId: cancelled });
        assert.equal((await get(cancelled)).total, 0);
        const expired = (await create(2)).listingId;
        await pool.query("UPDATE listings SET expires_at = clock_timestamp() + interval '1 second' WHERE id = $1", [
          expired,
        ]);
        assert.equal((await get(expired)).total, 1);
        await pool.query("SELECT pg_sleep(1.1)");
        assert.equal((await get(expired)).total, 0);
        redis.disconnect();
        assert.equal((await get(nextId)).total, 0);
        console.log("cache checks: create, buy, cancel, expiry and disconnected Redis passed");
      }
    } finally {
      redis?.disconnect();
      await app.close();
      await pool.end();
    }
  } finally {
    await admin.query(`DROP DATABASE ${dbName}`);
  }
} finally {
  await admin.end();
}
