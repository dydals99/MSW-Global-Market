import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";
import { config, databaseUrlFor } from "./config.ts";
import type { SearchQuery } from "./queries.ts";

const indexes = ["item_names_lower_trgm", "listings_active_recent", "listings_active_template_recent"];
const count = Number(process.argv[2] ?? "100000");
assert.ok(Number.isSafeInteger(count) && count >= 10_000 && count <= 100_000);
const readOnly = process.argv[3] === "read-only";
const dbName = `auction_c_index_${randomUUID().replaceAll("-", "")}`;
const key = randomUUID();

function p95(samples: number[]) {
  samples.sort((a, b) => a - b);
  return Number(samples[Math.ceil(samples.length * 0.95) - 1].toFixed(2));
}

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
    const { search } = await import("./queries.ts");
    const { audit } = await import("./audit.ts");
    const folder = mkdtempSync(fileURLToPath(new URL("./.verify-index-", import.meta.url)));
    const legacyPath = `${folder}/legacy.ts`;
    try {
      const baseline = execFileSync("git", ["show", "ca91e12:app/auction/src/queries.ts"], { encoding: "utf8" });
      writeFileSync(legacyPath, baseline.replace('from "./db.ts"', 'from "../db.ts"'));
      const legacy = (await import(pathToFileURL(legacyPath).href)) as { search: typeof search };

      await migrate();
      await seed(count);
      // 비교 도중 시드 매물이 만료되어 질의별 대상 집합이 달라지지 않게 한다.
      await pool.query("UPDATE listings SET expires_at = expires_at + interval '1 day'");
      // 운영에서는 제거한 GIN도 전용 DB에서만 복원해 과거 구성과 비교한다.
      await pool.query(
        "CREATE INDEX IF NOT EXISTS item_names_lower_trgm ON item_names USING gin (lower(name) gin_trgm_ops)",
      );
      await pool.query("VACUUM ANALYZE listings");
      await pool.query("ANALYZE item_names");
      const definitions = await pool.query<{ name: string; ddl: string; bytes: number }>(
        `SELECT indexrelid::regclass::text AS name, pg_get_indexdef(indexrelid) AS ddl, pg_relation_size(indexrelid) AS bytes
         FROM pg_index WHERE indexrelid::regclass::text = ANY($1::text[])`,
        [indexes],
      );
      assert.equal(definitions.rowCount, indexes.length);
      console.log(JSON.stringify({ count, indexes: definitions.rows.map(({ name, bytes }) => ({ name, bytes })) }));

      async function useIndexes(enabled: string[]) {
        for (const index of indexes) await pool.query(`DROP INDEX IF EXISTS ${index}`);
        for (const { name, ddl } of definitions.rows) {
          if (enabled.includes(name)) await pool.query(ddl);
        }
      }

      const cases: Record<string, SearchQuery> = {
        ko: { name: "글로브" },
        en: { name: "glove" },
        zhTw: { name: "手套" },
        category: { tab: "weapon", job: "warrior", minLevel: 70, maxLevel: 110 },
        recent: {},
        wish: { listingIds: Array.from({ length: 100 }, (_, i) => i * Math.floor(count / 100) + 1) },
      };
      const readModes = [
        { name: "old-no-index", search: legacy.search, indexes: [] },
        { name: "old-all-indexes", search: legacy.search, indexes },
        { name: "new-no-index", search, indexes: [] },
        { name: "new-all-indexes", search, indexes },
        ...indexes.map((index) => ({
          name: `without-${index}`,
          search,
          indexes: indexes.filter((name) => name !== index),
        })),
      ];
      const expected = new Map<string, { total: number; ids: number[] }>();
      for (const mode of readModes) {
        await useIndexes(mode.indexes);
        const app = buildApp(key, false, mode.search);
        try {
          const base = await app.listen({ host: "127.0.0.1", port: 0 });
          for (const [name, query] of Object.entries(cases)) {
            const delays: number[] = [];
            for (let run = 0; run < 60; run++) {
              const started = performance.now();
              const res = await fetch(`${base}/v1/search`, {
                method: "POST",
                headers: { "content-type": "application/json", "x-auction-key": key },
                body: JSON.stringify({ query }),
                signal: AbortSignal.timeout(15_000),
              });
              assert.equal(res.status, 200);
              const result = (await res.json()) as { ok: boolean; total: number; listings: { id: number }[] };
              const elapsed = performance.now() - started;
              assert.ok(result.ok && result.total > 0);
              const actual = { total: result.total, ids: result.listings.map((row) => row.id) };
              if (!expected.has(name)) expected.set(name, actual);
              assert.deepEqual(actual, expected.get(name));
              if (run >= 10) delays.push(elapsed);
            }
            console.log(JSON.stringify({ mode: mode.name, name, p95Ms: p95(delays) }));
          }
        } finally {
          await app.close();
        }
      }

      // 카탈로그 GIN은 매물 쓰기로 갱신되지 않는다. 매물 인덱스 두 개의 비용을 각각 잰다.
      const writes = [
        { name: "no-listing-index", indexes: [indexes[0]] },
        { name: "recent-only", indexes: [indexes[0], indexes[1]] },
        { name: "template-only", indexes: [indexes[0], indexes[2]] },
        { name: "both-listing-indexes", indexes },
      ];
      const app = buildApp(key, false);
      try {
        const base = await app.listen({ host: "127.0.0.1", port: 0 });
        type Reply = { ok: boolean; listingId: number; items: { id: number }[] };
        type WritePath = "listings/create" | "listings/buy" | "listings/cancel" | "claim";
        let timings: Record<WritePath, number[]> | undefined;
        async function call(path: WritePath | "enter" | "inventory", playerId: string, args: object = {}) {
          const started = performance.now();
          const res = await fetch(`${base}/v1/${path}`, {
            method: "POST",
            headers: { "content-type": "application/json", "x-auction-key": key },
            body: JSON.stringify({ playerId, requestId: randomUUID(), ...args }),
            signal: AbortSignal.timeout(15_000),
          });
          assert.equal(res.status, 200, path);
          const result = (await res.json()) as Reply;
          assert.ok(result.ok, path);
          if (timings && path !== "enter" && path !== "inventory") timings[path].push(performance.now() - started);
          return result;
        }
        const modes = readOnly ? [] : [...writes, ...writes.toReversed()];
        for (const [run, mode] of modes.entries()) {
          await seed(count);
          await useIndexes(mode.indexes);
          const lanes = [];
          for (let index = 0; index < 16; index++) {
            const seller = `seller-${index}`;
            const buyer = `buyer-${index}`;
            await call("enter", seller, { name: seller });
            await call("enter", buyer, { name: buyer });
            const { items } = await call("inventory", seller);
            lanes.push({ seller, buyer, instanceId: items[0].id });
          }
          await pool.query("ANALYZE listings");
          timings = { "listings/create": [], "listings/buy": [], "listings/cancel": [], claim: [] };
          const started = performance.now();
          const outcomes = await Promise.allSettled(
            lanes.map(async ({ seller, buyer, instanceId }) => {
              let owner = seller;
              let other = buyer;
              for (let cycle = 0; cycle < 20; cycle++) {
                const { listingId } = await call("listings/create", owner, { instanceId, unitPrice: 100_000 });
                if (cycle % 2 === 0) {
                  await call("listings/buy", other, { listingId });
                  await call("claim", other, { listingId });
                  await call("claim", owner, { listingId });
                  [owner, other] = [other, owner];
                } else {
                  await call("listings/cancel", owner, { listingId });
                  await call("claim", owner, { listingId });
                }
              }
            }),
          );
          for (const outcome of outcomes) if (outcome.status === "rejected") throw outcome.reason;
          const elapsed = performance.now() - started;
          console.log(
            JSON.stringify({
              mode: mode.name,
              run: run + 1,
              requests: 1_120,
              elapsedMs: Math.round(elapsed),
              requestsPerSecond: Math.round(1_120_000 / elapsed),
              p95Ms: Object.fromEntries(Object.entries(timings).map(([path, durations]) => [path, p95(durations)])),
            }),
          );
          timings = undefined;
          assert.ok((await audit()).ok, mode.name);
        }
      } finally {
        await app.close();
      }
    } finally {
      await pool.end();
      if (existsSync(legacyPath)) unlinkSync(legacyPath);
      rmdirSync(folder);
    }
  } finally {
    await admin.query(`DROP DATABASE ${dbName}`);
  }
} finally {
  await admin.end();
}
