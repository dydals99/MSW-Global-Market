import { createServer, request, type IncomingHttpHeaders } from "node:http";

const HOST = "127.0.0.1";
const HOP_HEADERS = [
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];

function forwardHeaders(headers: IncomingHttpHeaders) {
  // 연결 단위 헤더는 제거하고 두 서비스의 키 헤더와 본문 메타데이터는 전달한다.
  const forwarded = { ...headers };
  const connectionHeaders = (headers.connection ?? "").split(",");
  for (const name of [...HOP_HEADERS, ...connectionHeaders]) {
    delete forwarded[name.trim().toLowerCase()];
  }
  return forwarded;
}

export function createMswProxy(relayPort = 8790, auctionPort = 8791) {
  return createServer((incoming, outgoing) => {
    const target = incoming.url ?? "";
    const path = target.split("?", 1)[0];
    let port: number;
    if (path === "/translate") {
      port = relayPort;
    } else if (path === "/health" || path.startsWith("/v1/")) {
      port = auctionPort;
    } else {
      incoming.resume();
      outgoing.writeHead(404, { "Content-Type": "application/json" });
      outgoing.end(JSON.stringify({ ok: false, code: "NOT_FOUND" }));
      return;
    }

    const headers = forwardHeaders(incoming.headers);
    delete headers.host;
    const upstream = request({ hostname: HOST, port, method: incoming.method, path: target, headers }, (reply) => {
      reply.on("error", (error) => outgoing.destroy(error));
      outgoing.writeHead(reply.statusCode ?? 502, forwardHeaders(reply.headers));
      reply.pipe(outgoing);
    });
    upstream.on("error", (error) => {
      if (outgoing.destroyed) return;
      if (outgoing.headersSent) {
        outgoing.destroy(error);
        return;
      }
      incoming.resume();
      outgoing.writeHead(502, { "Content-Type": "application/json" });
      outgoing.end(JSON.stringify({ ok: false, code: "UPSTREAM_UNAVAILABLE" }));
    });
    incoming.on("error", (error) => upstream.destroy(error));
    outgoing.on("close", () => {
      if (!outgoing.writableFinished) upstream.destroy();
    });
    incoming.pipe(upstream);
  });
}

if (import.meta.main) {
  const port = 8792;
  createMswProxy().listen(port, HOST, () => console.log(`MSW 프록시 http://${HOST}:${port}`));
}
