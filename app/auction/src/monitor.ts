import type { FastifyInstance, FastifyRequest } from "fastify";
import { pool } from "./db.ts";

export type RedisProbe = { status: string; ping(): Promise<string> };

export function monitor(app: FastifyInstance, redis?: RedisProbe) {
  const refused = new WeakSet<FastifyRequest>();
  const routes = new Map<
    string,
    { requests: number; errors: number; invalid: number; refused: number; times: number[] }
  >();
  app.addHook("onResponse", async (req, reply) => {
    // 등록된 API 경로만 집계한다. URL 쿼리나 사용자별로 메모리가 늘어나지 않는다.
    const path = req.routeOptions.url;
    if (!path?.startsWith("/v1/")) return;
    const row = routes.get(path) ?? { requests: 0, errors: 0, invalid: 0, refused: 0, times: [] };
    row.times[row.requests % 256] = reply.elapsedTime;
    row.requests++;
    if (reply.statusCode >= 500) row.errors++;
    else if (reply.statusCode >= 400) row.invalid++;
    else if (refused.has(req)) row.refused++;
    routes.set(path, row);
  });

  app.get("/metrics", async () => {
    return Object.fromEntries(
      Array.from(routes, ([path, { times, ...counts }]) => {
        const sorted = times.toSorted((a, b) => a - b);
        return [
          path,
          {
            ...counts,
            errorRate: counts.errors / counts.requests,
            samples: times.length,
            p95Ms: Number(sorted[Math.ceil(times.length * 0.95) - 1].toFixed(2)),
          },
        ];
      }),
    );
  });

  app.get("/health", async (_req, reply) => {
    const probe = { text: "SELECT 1", query_timeout: 1000 };
    const [postgresOk, redisOk] = await Promise.all([
      pool.query(probe).then(
        () => true,
        () => false,
      ),
      redis?.status === "ready"
        ? redis.ping().then(
            (pong) => pong === "PONG",
            () => false,
          )
        : false,
    ]);
    // 원장이 끊기면 서비스를 중단하지만 캐시만 끊기면 DB 검색을 유지한다.
    return reply.code(postgresOk ? 200 : 503).send({
      ok: postgresOk,
      status: !postgresOk ? "unavailable" : redis && !redisOk ? "degraded" : "healthy",
      postgres: postgresOk ? "up" : "down",
      redis: !redis ? "disabled" : redisOk ? "up" : "down",
    });
  });
  return refused;
}
