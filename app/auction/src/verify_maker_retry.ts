// Maker 편집 모드에서 실행한다. 실험 동안만 로컬 주소와 임시 키를 쓰고 원래 CSV를 복원한다.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import { config, databaseUrlFor, rules } from "./config.ts";

const key = randomUUID();
const compare = process.argv.includes("--storage");
const parity = process.argv.includes("--parity");
const flow = process.argv.includes("--flow");
const port = parity || compare || flow ? 18792 : 18793;
const dbName = "auction_d_" + randomUUID().replaceAll("-", "");
const admin = new pg.Client({ connectionString: databaseUrlFor("auction") });
const files = ["Auction", "Relay"].map((area) => {
  const path = new URL(`../../../content/RootDesk/MyDesk/${area}/${area}Config.csv`, import.meta.url);
  return {
    path,
    original: readFileSync(path),
    temporary: Buffer.from(
      `\uFEFFkey,value\r\nurl,http://127.0.0.1:${port}\r\napiKey,${area === "Auction" ? key : randomUUID()}\r\n`,
    ),
  };
});
function restore() {
  for (const { path, original, temporary } of files) {
    if (readFileSync(path).equals(temporary)) writeFileSync(path, original);
  }
}
await admin.connect();
try {
  await admin.query("CREATE DATABASE " + dbName);
  try {
    config.databaseUrl = databaseUrlFor(dbName);
    if (parity || compare) rules.startingMeso = 100_000_000_000; // DataStorage 실험과 같은 지갑
    const { pool } = await import("./db.ts");
    const { migrate } = await import("./migrate.ts");
    const { seed } = await import("./seed.ts");
    const { audit } = await import("./audit.ts");
    const { buildApp } = await import("./app.ts");
    const app = buildApp(key, false);
    try {
      await migrate();
      await seed(parity ? 0 : compare || flow ? 10000 : 10);
      let finished = false;
      if (parity) {
        // 이 격리 서버에만 등록한다. 인증은 앱의 기존 onRequest 훅에서 처리한다.
        const { expireDue } = await import("./trade.ts");
        let marketKey = "";
        app.post("/v1/test/checkpoint", async (req) => {
          const body = req.body as { marketKey?: string };
          if (body.marketKey !== undefined) {
            const valid = process.argv.includes("--v2") ? /^v2[a-f0-9]{32}$/i : /^[a-f0-9]{32}$/i;
            if (marketKey || !valid.test(body.marketKey)) return { ok: false };
            marketKey = body.marketKey;
          }
          return {
            ok: true,
            marketKey,
            dsFirst: process.argv.includes("--ds-first"),
            split: process.argv.includes("--v2"),
          };
        });
        app.post("/v1/test/expire", async () => {
          await pool.query(
            "UPDATE listings SET expires_at=now()-interval '1 second' WHERE status='active' AND seller_id='expiry'",
          );
          return { ok: (await expireDue()) === 1 };
        });
        app.post("/v1/test/finish", async () => {
          if (!marketKey) return { ok: false };
          finished = true;
          return { ok: true };
        });
      }
      await pool.query("UPDATE listings SET expires_at=now()+interval '1 day', unit_price=1000 WHERE id=1");
      const attempts: { time: number; requestId: string; replayed: boolean }[] = [];
      app.addHook("onSend", async (req, reply, payload) => {
        if (port !== 18793 || req.url !== "/v1/listings/buy" || reply.statusCode !== 200) return payload;
        const result = JSON.parse(String(payload));
        if (!result.ok) return payload;
        const { requestId } = req.body as { requestId: string };
        attempts.push({ time: Date.now() - reply.elapsedTime, requestId, replayed: !!result.replayed });
        console.log("buy", attempts.length, "replayed", !!result.replayed);
        // 트랜잭션이 커밋된 다음 첫 응답만 지연한다. 두 번째 요청은 Maker가 보내야 한다.
        if (attempts.length === 1) await sleep(21000);
        return payload;
      });
      await app.listen({ host: "127.0.0.1", port });
      process.once("exit", restore);
      let stopped = false;
      process.once("SIGINT", () => {
        stopped = true;
      });
      for (const f of files) writeFileSync(f.path, f.temporary);
      if (parity) {
        console.log("Maker 거래 비교 준비. 빈 매물로 시작합니다.");
        const deadline = Date.now() + 360000;
        while (!stopped && !finished && Date.now() < deadline) await sleep(250);
        assert.ok(finished, "비교 미완료");
        const result = await audit();
        assert.ok(result.ok, JSON.stringify(result));
        const { rows } = await pool.query(`SELECT count(*) sales, sum(qty) units, sum(qty*unit_price)::bigint paid,
          sum(fee)::bigint fee, (SELECT count(*) FROM meso_ledger) ledger FROM listings WHERE status='sold'`);
        assert.deepEqual(rows[0], { sales: 13, units: 37, paid: 54000806520, fee: 2700040325, ledger: 40 });
        console.log("parity", rows[0], "checks", Object.keys(result.checks).length);
      } else if (flow) {
        console.log("Maker 부분 판매 테스트 준비. 잔량과 대금을 수령하면 종료합니다.");
        const deadline = Date.now() + 240000;
        let settled = false;
        while (!stopped && Date.now() < deadline) {
          const check = await pool.query(`
            SELECT 1 FROM listings l
            JOIN listings sale ON sale.source_listing_id=l.id
            WHERE l.status='cancelled' AND l.split_qty>0 AND l.seller_claimed_at IS NOT NULL
            GROUP BY l.id
            HAVING bool_and(sale.seller_claimed_at IS NOT NULL AND sale.buyer_claimed_at IS NOT NULL)
          `);
          settled = check.rows.length > 0;
          if (settled) break;
          await sleep(500);
        }
        assert.ok(settled, "부분 판매 후 구매품, 잔량, 대금 수령 미확인");
        await sleep(4000);
        const result = await audit();
        assert.ok(result.ok, JSON.stringify(result));
        console.log("flow audit", Object.keys(result.checks).length);
      } else if (compare) {
        console.log("Maker에서 비교 스크립트를 실행합니다. 완료 탭 조회 후 정합성을 검사합니다.");
        const limit = Date.now() + 240000;
        while (!stopped && Date.now() < limit) {
          const { rowCount } = await pool.query("SELECT 1 FROM listings WHERE status='sold' HAVING count(*)>=7");
          if (rowCount === 1) break;
          await sleep(500);
        }
        await sleep(3000);
        const summary = await pool.query(
          "SELECT count(*) n,sum(qty) qty,sum(unit_price*qty)::bigint paid,sum(fee)::bigint fee FROM listings WHERE status='sold'",
        );
        assert.deepEqual(summary.rows[0], { n: 7, qty: 20, paid: 2200, fee: 110 });
        assert.ok((await audit()).ok);
        console.log("storage comparison", summary.rows[0]);
      } else {
        console.log("Maker Refresh → Play → 서버에서 로컬 HTTP 허용 → 입장 재요청 → set_latency 1000 → 매물 1 구매");
        const deadline = Date.now() + 240000;
        while (!stopped && attempts.length < 2 && Date.now() < deadline) await sleep(200);
        assert.equal(attempts.length, 2, "재전송 미확인");
        await sleep(5000);
        assert.deepEqual(
          attempts.map((a) => a.replayed),
          [false, true],
        );
        assert.equal(attempts[0].requestId, attempts[1].requestId);
        const counts = (
          await pool.query(`SELECT
        (SELECT count(*) FROM processed_requests WHERE operation='buy') AS processed,
        (SELECT count(*) FROM listings WHERE id=1 AND status='sold') AS sold,
        (SELECT count(*) FROM meso_ledger WHERE listing_id=1 AND reason='buy') AS debits`)
        ).rows[0];
        assert.deepEqual(counts, { processed: 1, sold: 1, debits: 1 });
        const report = await audit();
        assert.ok(report.ok);
        console.log({
          intervalMs: Math.round(attempts[1].time - attempts[0].time),
          sameRequestId: true,
          counts,
          audit: Object.keys(report.checks).length,
        });
      }
    } finally {
      restore();
      process.off("exit", restore);
      console.log(
        "원본 CSV 복원 확인",
        files.every((f) => readFileSync(f.path).equals(f.original)),
      );
      await app.close();
      await pool.end();
    }
  } finally {
    await admin.query("DROP DATABASE " + dbName);
  }
} finally {
  await admin.end();
}
