// 거래 서버를 켠다.
// node src/server.ts
import { buildApp } from "./app.ts";
import { config } from "./config.ts";
import { cachedSearch, openSearchRedis } from "./search_cache.ts";
import { expireDue } from "./trade.ts";

const redis = openSearchRedis();
const app = buildApp(config.apiKey, true, cachedSearch(redis));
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
