// 거래 서버를 켠다.
// node src/server.ts
import { buildApp } from "./app.ts";
import { config } from "./config.ts";
import { pool } from "./db.ts";
import { cachedSearch, openSearchRedis } from "./search_cache.ts";
import { expireDue } from "./trade.ts";

const redis = openSearchRedis();
const app = buildApp(config.apiKey, true, cachedSearch(redis), redis);
// 유휴 연결에 발생한 오류는 요청 핸들러로 전달되지 않는다. pg가 해당 연결을 풀에서 제거한다.
pool.on("error", (error) => app.log.error({ err: error }, "idle PostgreSQL connection lost"));
redis.on("ready", () => {
  app.log.info("Redis ready");
  // 재접속을 반복하는 동안 같은 중단 경고가 쌓이지 않게 한다.
  redis.once("close", () => app.log.warn("Redis disconnected"));
});
void redis.connect().catch(() => {
  app.log.warn("Redis unavailable; search is using PostgreSQL");
});
app.addHook("onClose", async () => {
  redis.disconnect();
});

// 기간이 지난 매물을 1분마다 닫는다
setInterval(() => {
  expireDue()
    .then((n) => n > 0 && app.log.info({ expired: n }, "listings expired"))
    .catch((error) => app.log.error(error));
}, 60_000).unref();

await app.listen({ host: "127.0.0.1", port: config.port });
