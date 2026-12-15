// app/auction에서 node src/verify_failure.ts. WSL Docker의 개발용 프로젝트와 분리한다.
import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { config, databaseUrlFor, rules } from "./config.ts";
import { supervise } from "./supervise.ts";

const project = "auction-d-" + randomUUID();
const dir = fileURLToPath(new URL("../", import.meta.url));
function compose(...args: string[]) {
  execFileSync(
    "wsl",
    [
      "docker",
      "compose",
      "--env-file",
      "../.env",
      "-p",
      project,
      "-f",
      "compose.yaml",
      "-f",
      "compose.failure.yaml",
      ...args,
    ],
    { cwd: dir, windowsHide: true, timeout: 90000 },
  );
}

const key = randomUUID();
const url = new URL(databaseUrlFor("auction_failure"));
url.port = "15433";
config.databaseUrl = url.href;
config.redisUrl = "redis://127.0.0.1:16379";
const base = "http://127.0.0.1:18791";
const { pool } = await import("./db.ts");
const { migrate } = await import("./migrate.ts");
const { seed } = await import("./seed.ts");
const { audit } = await import("./audit.ts");
pool.on("error", () => console.log("검증용 DB 유휴 연결 종료"));

let server: ChildProcess | undefined;
const automatic = process.argv.includes("--auto");
const control = new AbortController();
let watching: Promise<void> | undefined;
let ready: ChildProcess | undefined;
let crashTime = 0;
async function until(check: () => Promise<boolean>) {
  const start = Date.now();
  while (!(await check())) {
    assert.ok(Date.now() - start < 15000, "검증 조건 대기 시간 초과");
    await sleep(50);
  }
}
async function health(status: string) {
  let data;
  await until(async () => {
    assert.equal(server?.exitCode, null, "거래 서버 종료");
    const res = await fetch(base + "/health", { signal: AbortSignal.timeout(4500) });
    data = await res.json();
    return res.status === (status === "unavailable" ? 503 : 200) && data.status === status;
  });
  console.log("health", data);
}
function launch() {
  const child = spawn(process.execPath, ["src/server.ts"], {
    cwd: dir,
    windowsHide: true,
    env: {
      ...process.env,
      AUCTION_KEY: key,
      AUCTION_PORT: "18791",
      AUCTION_DATABASE_URL: config.databaseUrl,
      AUCTION_REDIS_URL: config.redisUrl,
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  server = child;
  child.stdout.on("data", (buf) => {
    if (buf.toString().includes("Server listening")) ready = child;
  });
  return child;
}
async function start() {
  if (automatic) {
    watching = supervise("auction", launch, control.signal);
  } else launch();
  await waitHealthy();
}
async function waitHealthy() {
  await until(async () => {
    return !!server && ready === server && server.exitCode === null && !server.signalCode;
  });
  await health("healthy");
}
async function resume() {
  if (!automatic) return start();
  // 복구를 기다린다. 새 프로세스를 실행할 권한은 감시 루프에만 있다.
  await waitHealthy();
  console.log("kill to healthy (ms)", Math.round(performance.now() - crashTime));
}
async function kill() {
  if (server && server.exitCode === null && !server.signalCode) {
    const exited = once(server, "exit");
    crashTime = performance.now();
    server.kill("SIGKILL");
    await exited;
  }
}
type Reply = {
  ok: boolean;
  code?: string;
  replayed?: boolean;
  total: number;
  claimed: number;
  receiptId: number;
  remaining: number;
};
async function post(path: string, body: object, expected = 200) {
  const res = await fetch(base + "/v1/" + path, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "x-auction-key": key, "content-type": "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(res.status, expected, path);
  const result = (await res.json()) as Reply;
  assert.equal(result.ok, expected === 200, path);
  return result;
}
const buyPath = "listings/buy";
function order(listingId: number) {
  return { listingId, playerId: "buyer-" + listingId, requestId: randomUUID() };
}
async function verify(label: string) {
  const report = await audit();
  assert.ok(report.ok, JSON.stringify(report));
  console.log(label, "audit", Object.keys(report.checks).length);
}
async function search(expectedTotal = 10000) {
  const times = [];
  for (let i = 0; i < 55; i++) {
    const start = performance.now();
    const result = await post("search", { query: { pageSize: 6 } });
    assert.equal(result.total, expectedTotal);
    if (i >= 5) times.push(performance.now() - start);
  }
  return times.sort((a, b) => a - b)[47].toFixed(2);
}
async function redisOutage() {
  const before = await search();
  // 중단 직전 캐시한 결과가 복구 시점까지 살아 있어도 거래된 매물이 노출되면 안 된다.
  const query = { query: { listingIds: [1] } };
  assert.equal((await post("search", query)).total, 1);
  compose("stop", "redis");
  await health("degraded");
  const during = await search();
  const purchase = order(1);
  await post(buyPath, purchase);
  assert.equal((await post("search", query)).total, 0);
  assert.equal((await post("claim", { ...purchase, requestId: randomUUID() })).claimed, 1);
  const startTime = Date.now();
  compose("start", "redis");
  await health("healthy");
  assert.equal((await post("search", query)).total, 0);
  const recoveryMs = Date.now() - startTime;
  const after = await search(9999);
  console.log("Redis", { before, during, after, recoveryMs });
  await verify("redis");
}

// 구매의 마지막 아이템 UPDATE를 막아 잔액·장부·매물 변경이 아직 커밋되지 않은 시점을 고정한다.
async function block(ids: number[]) {
  const lock = new pg.Client({ connectionString: config.databaseUrl });
  lock.on("error", () => {});
  await lock.connect();
  await lock.query("BEGIN");
  await lock.query(
    "SELECT id FROM item_instances WHERE id IN (SELECT instance_id FROM listings WHERE id=ANY($1)) FOR UPDATE",
    [ids],
  );
  return lock;
}
async function waitForPurchases(n: number) {
  await until(
    async () =>
      (
        await pool.query(`SELECT count(*) AS n FROM pg_stat_activity
    WHERE datname=current_database() AND state='active' AND wait_event_type='Lock'
    AND query LIKE 'UPDATE item_instances SET owner_id%'`)
      ).rows[0].n === n,
  );
  console.log("구매 마지막 UPDATE 대기", n);
}

async function postgresOutage() {
  const purchase = order(2);
  const lock = await block([2]);
  try {
    const pending = Promise.allSettled([post(buyPath, purchase, 500)]);
    await waitForPurchases(1);
    // 진행 중인 거래와 별개로 풀에 유휴 연결도 남겨 초기 종료 문제를 함께 검증한다.
    await health("healthy");
    compose("stop", "postgres");
    const [outcome] = await pending;
    if (outcome.status === "rejected") throw outcome.reason;
    assert.equal(outcome.value.code, "SERVER_ERROR");
    await health("unavailable");
    assert.equal((await post(buyPath, purchase, 500)).code, "SERVER_ERROR");
  } finally {
    await lock.end();
  }
  const startTime = Date.now();
  compose("start", "postgres");
  await health("healthy");
  console.log("PostgreSQL", { recoveryMs: Date.now() - startTime });
  assert.equal((await pool.query("SELECT status FROM listings WHERE id=2")).rows[0].status, "active");
  assert.equal((await pool.query("SELECT 1 FROM meso_ledger WHERE listing_id=2")).rowCount, 0);
  assert.equal(
    (await pool.query("SELECT 1 FROM processed_requests WHERE request_id=$1", [purchase.requestId])).rowCount,
    0,
  );
  await verify("postgres rollback");
  assert.ok(!(await post(buyPath, purchase)).replayed);
  assert.equal((await post(buyPath, purchase)).replayed, true);
  const metrics = await (await fetch(base + "/metrics", { headers: { "x-auction-key": key } })).json();
  console.log("buy", metrics["/v1/listings/buy"]);
  assert.equal(metrics["/v1/listings/buy"].errors, 2);
  assert.equal((await pool.query("SELECT 1 FROM meso_ledger WHERE listing_id=2 AND reason='buy'")).rowCount, 1);
  await verify("postgres retry");
}

async function crash() {
  const orders = Array.from({ length: 16 }, (_, i) => order(3 + i));
  const ids = orders.map((o) => o.listingId);
  const lock = await block(ids.slice(8));
  const pending = Promise.allSettled(orders.map((o) => post(buyPath, o)));
  try {
    await waitForPurchases(8);
    await until(
      async () =>
        (await pool.query("SELECT count(*) AS n FROM listings WHERE id=ANY($1) AND status='sold'", [ids])).rows[0].n ===
        8,
    );
    await kill();
    const results = await pending;
    console.log("종료 시 응답 수신", results.filter((r) => r.status === "fulfilled").length);
  } finally {
    await lock.end();
  }
  await resume();
  async function check(expected: number) {
    const counts = (
      await pool.query(
        `SELECT
      (SELECT count(*) FROM listings WHERE id=ANY($1) AND status='sold') AS sold,
      (SELECT count(*) FROM meso_ledger WHERE listing_id=ANY($1) AND reason='buy') AS debits,
      (SELECT count(*) FROM processed_requests WHERE request_id=ANY($2)) AS processed`,
        [ids, orders.map((o) => o.requestId)],
      )
    ).rows[0];
    console.log(counts);
    assert.deepEqual(counts, { sold: expected, debits: expected, processed: expected });
    await verify("crash");
  }
  await check(8);
  const retried = await Promise.all(orders.map((o) => post(buyPath, o)));
  assert.deepEqual(
    retried.map((r) => !!r.replayed),
    orders.map((_, i) => i < 8),
  );
  await check(16);
}

async function partialCrash() {
  const playerId = "partial-seller";
  await post("enter", { playerId, name: "partial" });
  const instanceId = (
    await pool.query("SELECT id FROM item_instances WHERE owner_id=$1 AND template_id='item.2000005'", [playerId])
  ).rows[0].id;
  const created = (await post("listings/create", {
    playerId,
    instanceId,
    qty: 20,
    unitPrice: 110,
    requestId: randomUUID(),
  })) as Reply & { listingId: number };
  const listingId = created.listingId;
  const query = { query: { listingIds: [listingId] } };
  async function stock() {
    const found = (await post("search", query)) as Reply & { listings: { qty: number }[] };
    return found.listings[0].qty;
  }
  assert.equal(await stock(), 20);
  const first = { ...order(1), listingId, qty: 5 };
  const second = { ...order(2), listingId, qty: 3 };
  const sold = await post(buyPath, first);
  assert.equal(await stock(), 15);
  const lock = await block([listingId]);
  const pending = Promise.allSettled([post(buyPath, second)]);
  try {
    await until(
      async () =>
        (
          await pool.query(`SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
      AND wait_event_type='Lock' AND query LIKE 'UPDATE item_instances SET qty=qty-%'`)
        ).rowCount === 1,
    );
    await kill();
    const [result] = await pending;
    assert.equal(result.status, "rejected");
  } finally {
    await lock.end();
  }
  await resume();
  assert.equal(await stock(), 15);
  const replay = await post(buyPath, first);
  assert.equal(replay.replayed, true);
  assert.equal(replay.receiptId, sold.receiptId);
  assert.equal((await post(buyPath, second)).remaining, 12);
  assert.equal(await stock(), 12);
  const counts = await pool.query(
    `SELECT count(*) n,sum(qty) qty,sum(fee)::bigint fee FROM listings WHERE source_listing_id=$1`,
    [listingId],
  );
  assert.deepEqual(counts.rows[0], { n: 2, qty: 8, fee: 44 });
  await verify("partial crash");
  if (automatic) {
    // 첫 구매자는 수령하고 두 번째 구매자는 수령을 미룬 채 재접속한다.
    const claimAll = (id: string) => post("claim", { playerId: id, requestId: randomUUID() });
    // buyer-1과 buyer-2는 이 모드에서 다른 구매에 참여하지 않는다.
    assert.equal((await claimAll(first.playerId)).claimed, 1);
    assert.equal((await claimAll(playerId)).claimed, 2);
    await kill();
    await resume();
    async function reenter(id: string, change: number, qty: number) {
      const entry = (await post("enter", { playerId: id, name: "return" })) as Reply & {
        created: boolean;
        meso: number;
      };
      assert.equal(entry.created, false);
      assert.equal(entry.meso, rules.startingMeso + change);
      const bag = (await post("inventory", { playerId: id })) as Reply & {
        meso: number;
        items: { itemId: string; qty: number }[];
      };
      assert.equal(bag.meso, entry.meso);
      const count = bag.items.filter((i) => i.itemId === "item.2000005").reduce((n, i) => n + i.qty, 0);
      assert.equal(count, qty);
      console.log("reentry", id, entry.meso, count);
    }
    await reenter(playerId, 836, 10);
    await reenter(first.playerId, -550, 35);
    await reenter(second.playerId, -330, 30);
    assert.equal(await stock(), 12);
    assert.equal((await claimAll(playerId)).claimed, 0);
    assert.equal((await claimAll(first.playerId)).claimed, 0);
    assert.equal((await claimAll(second.playerId)).claimed, 1);
    await reenter(second.playerId, -330, 33);
    await verify("reentry");
  }
}

console.log(project);
try {
  compose("up", "-d", "--pull", "never", "--wait");
  assert.equal((await pool.query("SELECT current_database() AS db")).rows[0].db, "auction_failure");
  await migrate();
  await seed(10000);
  await pool.query("UPDATE listings SET expires_at=now()+interval '1 day',unit_price=1000");
  await start();
  for (let i = 1; i <= 18; i++) await post("enter", { playerId: order(i).playerId, name: "buyer" });
  if (!automatic) {
    await redisOutage();
    await postgresOutage();
  }
  await crash();
  await partialCrash();
} finally {
  control.abort();
  if (watching) await watching;
  else await kill();
  await pool.end();
  compose("down", "-v");
}
