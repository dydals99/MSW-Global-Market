// HTTP API. MSW 서버 스크립트만 부른다(X-Auction-Key).
//
// 응답: 성공 {"ok": true, ...}, 유저에게 보여 줄 실패 {"ok": false, "code": "SOLD_OUT"}.
// 실패도 200으로 보낸다. MSW 스크립트는 상태 코드를 알 수 없고, 401을 받았을 때 빈 문자열만 돌아왔다(08-public-http).
// 실패 이유를 화면에 전하려면 본문에 담아 200으로 보내야 한다.
// 키가 틀리면 401, 형식이 틀리면 400, 서버 오류는 500이다.
import { timingSafeEqual } from "node:crypto";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { monitor, type RedisProbe } from "./monitor.ts";
import { completed, inventory, mySelling, search, setWish, wishIds, type SearchQuery } from "./queries.ts";
import { buy, cancelListing, claim, createListing, enter, TradeError } from "./trade.ts";

class BadRequest extends Error {}

type Body = Record<string, unknown>;

function text(body: Body, key: string, max = 64): string {
  const v = body[key];
  if (typeof v !== "string" || v.length === 0 || v.length > max) {
    throw new BadRequest(key);
  }
  return v;
}

function int(body: Body, key: string): number {
  const v = body[key];
  if (typeof v !== "number" || !Number.isSafeInteger(v)) {
    throw new BadRequest(key);
  }
  return v;
}

function optionalInt(body: Body, key: string): number | null {
  return body[key] == null ? null : int(body, key);
}

function sameKey(given: string | undefined, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function buildApp(apiKey: string, logger: boolean | object = true, findListings = search, redis?: RedisProbe) {
  const app = Fastify({ logger, bodyLimit: 16 * 1024 });

  app.addHook("onRequest", async (req: FastifyRequest, reply: FastifyReply) => {
    if (req.url === "/health") return;
    if (!sameKey(req.headers["x-auction-key"] as string | undefined, apiKey)) {
      return reply.code(401).send({ ok: false, code: "UNAUTHORIZED" });
    }
  });

  const refused = monitor(app, redis);
  app.setErrorHandler((error, req, reply) => {
    if (error instanceof TradeError) {
      refused.add(req);
      req.log.info({ code: error.code }, "trade refused");
      return reply.send({ ok: false, code: error.code });
    }
    if (error instanceof BadRequest) {
      return reply.code(400).send({ ok: false, code: "BAD_REQUEST", field: error.message });
    }
    if ((error as { statusCode?: number }).statusCode === 400) {
      return reply.code(400).send({ ok: false, code: "BAD_REQUEST" });
    }
    req.log.error(error);
    return reply.code(500).send({ ok: false, code: "SERVER_ERROR" });
  });

  const post = (url: string, handler: (body: Body) => Promise<object>) =>
    app.post(url, async (req) => ({ ok: true, ...(await handler((req.body ?? {}) as Body)) }));

  post("/v1/enter", (b) => enter(text(b, "playerId"), text(b, "name", 40)));
  post("/v1/search", async (b) => {
    const result = await findListings((b.query ?? {}) as SearchQuery);
    if (b.includeWishlist !== true) return result;
    return { ...result, listingIds: (await wishIds(text(b, "playerId"))).listingIds };
  });
  post("/v1/inventory", (b) => inventory(text(b, "playerId")));
  post("/v1/selling", async (b) => {
    const playerId = text(b, "playerId");
    const result = await mySelling(playerId);
    if (b.includeInventory !== true) return result;
    return { ...result, inventory: await inventory(playerId) };
  });
  post("/v1/completed", (b) => completed(text(b, "playerId")));
  post("/v1/wishlist", async (b) => {
    const result = await wishIds(text(b, "playerId"));
    if (b.page == null) return result;
    const page = int(b, "page");
    const pageSize = int(b, "pageSize");
    return { ...result, ...(await findListings({ listingIds: result.listingIds, page, pageSize })) };
  });
  post("/v1/wishlist/set", (b) => setWish(text(b, "playerId"), int(b, "listingId"), b.on === true));
  post("/v1/listings/create", async (b) => {
    const playerId = text(b, "playerId");
    const result = await createListing(
      text(b, "requestId"),
      playerId,
      int(b, "instanceId"),
      int(b, "unitPrice"),
      optionalInt(b, "qty"),
    );
    if (b.includeInventory !== true) return result;
    const [selling, bag] = await Promise.all([mySelling(playerId), inventory(playerId)]);
    return { ...result, ...selling, inventory: bag };
  });
  post("/v1/listings/buy", (b) =>
    buy(text(b, "requestId"), text(b, "playerId"), int(b, "listingId"), optionalInt(b, "qty")),
  );
  post("/v1/listings/cancel", (b) => cancelListing(text(b, "requestId"), text(b, "playerId"), int(b, "listingId")));
  post("/v1/claim", async (b) => {
    const playerId = text(b, "playerId");
    const result = await claim(text(b, "requestId"), playerId, optionalInt(b, "listingId"));
    if (b.includeInventory !== true) return result;
    return { ...result, inventory: await inventory(playerId) };
  });

  return app;
}
