// node src/verify_instances.ts — 임시 DB 하나와 별도 거래 API 프로세스 두 개.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import { config, databaseUrlFor, rules } from "./config.ts";

const worker = process.argv[2] === "--worker";
const key = worker ? config.apiKey : randomUUID();
const a = 18794,
  b = 18795;
const live = new Set<ChildProcess>();

if (worker) {
  assert.ok(process.send && [a, b].includes(config.port) && /\/auction_multi_[a-f0-9]{32}$/.test(config.databaseUrl));
  rules.startingMeso = 100_000_000_000; // 검증 19에서 540억 주문 두 건을 비교한 지갑
  process.once("disconnect", () => process.exit(1));
  const { buildApp } = await import("./app.ts");
  const app = buildApp(key, false);
  // 구매 커밋은 끝났으나 응답이 전송되기 직전에 프로세스가 종료되는 경우.
  app.addHook("onSend", async (req, reply, payload) => {
    if (
      config.port === a &&
      req.url === "/v1/listings/buy" &&
      (req.body as { requestId: string }).requestId === "after" &&
      reply.statusCode === 200 &&
      JSON.parse(String(payload)).ok
    )
      process.exit(42);
    return payload;
  });
  await app.listen({ port: config.port, host: "127.0.0.1" });
  process.send?.("ready");
} else {
  await main();
}

async function launch(port: number) {
  const child = spawn(process.execPath, [process.argv[1], "--worker"], {
    windowsHide: true,
    stdio: ["ignore", "ignore", "inherit", "ipc"],
    env: { ...process.env, AUCTION_KEY: key, AUCTION_PORT: String(port), AUCTION_DATABASE_URL: config.databaseUrl },
  });
  live.add(child);
  child.once("exit", () => live.delete(child));
  await Promise.race([
    once(child, "message", { signal: AbortSignal.timeout(10000) }),
    once(child, "exit").then(() => {
      throw Error("거래 서버 시작 실패");
    }),
  ]);
  return child;
}
async function stop(child: ChildProcess) {
  if (!live.has(child)) return;
  const exited = once(child, "exit");
  child.kill("SIGKILL");
  await exited;
}

type Result = {
  ok: boolean;
  code?: string;
  replayed?: boolean;
  remaining: number;
  paid: number;
  listingId: number;
  total: number;
  meso: number;
  claimed: number;
  items: { id: number; qty: number; itemId: string }[];
};
async function post(port: number, playerId: string, path: string, data: object = {}): Promise<Result> {
  const res = await fetch("http://127.0.0.1:" + port + "/v1/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Auction-Key": key },
    body: JSON.stringify({ playerId, name: playerId, requestId: randomUUID(), ...data }),
    signal: AbortSignal.timeout(12000),
  });
  assert.equal(res.status, 200);
  const result = (await res.json()) as Result;
  if (path !== "listings/buy") assert.ok(result.ok, result.code);
  return result;
}

async function main() {
  const dbName = "auction_multi_" + randomUUID().replaceAll("-", "");
  config.databaseUrl = databaseUrlFor(dbName);
  const admin = new pg.Client({ connectionString: databaseUrlFor("auction") });
  await admin.connect();
  try {
    await admin.query("CREATE DATABASE " + dbName);
    try {
      const { pool } = await import("./db.ts");
      try {
        await (await import("./migrate.ts")).migrate();
        await (await import("./seed.ts")).seed(0);
        await scenario(pool);
        const report = await (await import("./audit.ts")).audit();
        assert.ok(report.ok, JSON.stringify(report));
        console.log("checks", Object.keys(report.checks).length);
      } finally {
        await Promise.all([...live].map(stop));
        await pool.end();
      }
    } finally {
      await admin.query("DROP DATABASE " + dbName + " WITH (FORCE)");
    }
  } finally {
    await admin.end();
  }
}

async function scenario(pool: pg.Pool) {
  let first = await launch(a);
  await launch(b);
  for (const who of ["s", "a", "b", "w"]) await post(a, who, "enter");
  const bag = (await post(a, "s", "inventory")).items;
  const list = async (index: number, qty: number, unitPrice: number) =>
    (await post(a, "s", "listings/create", { instanceId: bag[index].id, qty, unitPrice })).listingId;
  const buy = (port: number, who: string, listingId: number, qty: number, requestId: string) =>
    post(port, who, "listings/buy", { listingId, qty, requestId });
  const gear = await list(0, 1, 100000000);
  assert.equal((await post(b, "b", "search", { query: {} })).total, 1);
  assert.equal((await buy(a, "a", gear, 1, "first")).paid, 100000000);
  assert.equal((await post(b, "b", "search", { query: {} })).total, 0);
  assert.equal((await buy(b, "b", gear, 1, "stale")).code, "SOLD_OUT");
  console.log("stale visible=0 SOLD_OUT");
  const pot = await list(2, 20, 110);
  const pair = await Promise.all([buy(a, "a", pot, 12, "potA"), buy(b, "b", pot, 12, "potB")]);
  assert.deepEqual(pair.map((r) => r.code ?? "ok").sort(), ["NOT_ENOUGH_QTY", "ok"]);
  console.log(
    "same listing",
    pair.map((r) => r.code ?? r.paid),
  );

  // 임시 DB에서 구매 결과 UPDATE 후, COMMIT 직전에 멈춘다. 재시도에는 대기하지 않는다.
  await pool.query(`CREATE SEQUENCE pause_once;
    CREATE FUNCTION pause_order() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.request_id='before' AND nextval('pause_once')=1 THEN PERFORM pg_sleep(2); END IF;
      RETURN NEW;
    END; $$;
    CREATE TRIGGER pause_request AFTER UPDATE ON processed_requests FOR EACH ROW EXECUTE FUNCTION pause_order()`);
  const interrupted = assert.rejects(buy(a, "a", pot, 3, "before"), TypeError);
  const deadline = Date.now() + 1500;
  while (true) {
    const wait = await pool.query(
      "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event='PgSleep'",
    );
    if (wait.rowCount) break;
    assert.ok(Date.now() < deadline, "커밋 직전 대기 미확인");
    await sleep(15);
  }
  await stop(first);
  await interrupted;
  const before = await buy(b, "a", pot, 3, "before");
  assert.ok(before.ok && !before.replayed && before.remaining === 5);
  console.log("before retry fresh, remaining=5");
  first = await launch(a);
  const exit = once(first, "exit");
  await assert.rejects(buy(a, "b", pot, 5, "after"), TypeError);
  assert.equal((await exit)[0], 42);
  const after = await buy(b, "b", pot, 5, "after");
  assert.ok(after.ok && after.replayed && after.remaining === 0);
  console.log("after replay, remaining=0");
  await launch(a);
  const x = await list(3, 6, 9000000000);
  const other = (await post(b, "b", "inventory")).items[3];
  const y = (await post(b, "b", "listings/create", { instanceId: other.id, qty: 6, unitPrice: 9000000000 })).listingId;
  const wallet = await Promise.all([buy(a, "w", x, 6, "wx"), buy(b, "w", y, 6, "wy")]);
  assert.deepEqual(wallet.map((r) => r.code ?? "ok").sort(), ["NOT_ENOUGH_MESO", "ok"]);
  console.log(
    "same wallet",
    wallet.map((r) => r.code ?? r.paid),
  );
  await post(b, wallet[0].ok ? "b" : "s", "listings/cancel", { listingId: wallet[0].ok ? y : x });
  for (const who of ["a", "b", "w", "s"]) await post(b, who, "claim");
  assert.equal((await post(b, "s", "claim")).claimed, 0);
  assert.ok((await post(a, "a", "inventory")).items.some((i) => i.id === bag[0].id));
  const { rows } =
    await pool.query(`SELECT count(*) sales,sum(qty) qty,sum(unit_price*qty)::bigint paid,sum(fee)::bigint fees,
    (SELECT count(*) FROM meso_ledger) ledger FROM listings WHERE status='sold'`);
  assert.deepEqual(rows[0], { sales: 5, qty: 27, paid: 54100002200, fees: 2705000110, ledger: 14 });
  console.log("PASS", rows[0]);
}
