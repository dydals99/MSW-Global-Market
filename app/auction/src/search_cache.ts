import { createHash } from "node:crypto";
import { Redis } from "ioredis";
import { config } from "./config.ts";
import { pool } from "./db.ts";
import { search, searchWithExpiry, type SearchQuery } from "./queries.ts";

type CachedSearch = Awaited<ReturnType<typeof searchWithExpiry>>;

export function openSearchRedis() {
  const redis = new Redis(config.redisUrl, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    commandTimeout: 75,
  });
  redis.on("error", () => {
    // Redis가 준비되지 않았으면 PostgreSQL에서 검색한다.
  });
  return redis;
}

export function cachedSearch(redis: Redis): typeof search {
  return async (query: SearchQuery) => {
    if (redis.status !== "ready") return search(query);
    const { rows } = await pool.query<{ version: string; now: Date }>(
      `SELECT string_agg(version::text, ',' ORDER BY bucket) AS version, clock_timestamp() AS "now"
       FROM market_search_revision`,
    );
    const { version, now } = rows[0];
    const hash = createHash("sha256")
      .update(version)
      .update(JSON.stringify(Object.entries(query).sort()))
      .digest("hex");
    const key = `auction:search:v1:${hash}`;
    try {
      const raw = await redis.get(key);
      if (raw !== null) {
        const entry = JSON.parse(raw) as CachedSearch;
        if (entry.expiresAt === null || entry.expiresAt > now.getTime()) return entry.result;
      }
    } catch {
      return search(query);
    }

    const entry = await searchWithExpiry(query);
    // 거래가 중간에 커밋되면 다음 요청은 다른 버전 키를 읽는다.
    // 만료 처리 배치 전에 검색에서 빠져야 하므로 조회 시점의 DB 시계로도 확인한다.
    try {
      await redis.set(key, JSON.stringify(entry), "EX", 15);
    } catch {
      // 저장 실패가 PostgreSQL 응답을 막지 않게 한다.
    }
    return entry.result;
  };
}
