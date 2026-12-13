// Maker 편집 모드에서 실행한다. 실험 동안만 로컬 주소와 임시 키를 쓰고 원래 CSV를 복원한다.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import { config, databaseUrlFor } from "./config.ts";

const key = randomUUID();
const dbName = "auction_d_" + randomUUID().replaceAll("-", "");
const admin = new pg.Client({ connectionString: databaseUrlFor("auction") });
const files = ["Auction", "Relay"].map((area) => {
  const path = new URL(`../../../content/RootDesk/MyDesk/${area}/${area}Config.csv`, import.meta.url);
  return {
    path,
    original: readFileSync(path),
    temporary: Buffer.from(
      `\uFEFFkey,value\r\nurl,http://127.0.0.1:18793\r\napiKey,${area === "Auction" ? key : randomUUID()}\r\n`,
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
    const { pool } = await import("./db.ts");
    const { migrate } = await import("./migrate.ts");
    const { seed } = await import("./seed.ts");
    const { audit } = await import("./audit.ts");
    const { buildApp } = await import("./app.ts");
    const app = buildApp(key, false);
    try {
      await migrate();
      await seed(10);
      await pool.query("UPDATE listings SET expires_at=now()+interval '1 day', unit_price=1000 WHERE id=1");
      const attempts: { time: number; requestId: string; replayed: boolean }[] = [];
      app.addHook("onSend", async (req, reply, payload) => {
        if (req.url !== "/v1/listings/buy" || reply.statusCode !== 200) return payload;
        const result = JSON.parse(String(payload));
        if (!result.ok) return payload;
        const { requestId } = req.body as { requestId: string };
        attempts.push({ time: Date.now() - reply.elapsedTime, requestId, replayed: !!result.replayed });
        console.log("buy", attempts.length, "replayed", !!result.replayed);
        // 트랜잭션이 커밋된 다음 첫 응답만 지연한다. 두 번째 요청은 Maker가 보내야 한다.
        if (attempts.length === 1) await sleep(21000);
        return payload;
      });
      await app.listen({ host: "127.0.0.1", port: 18793 });
      process.once("exit", restore);
      let stopped = false;
      process.once("SIGINT", () => {
        stopped = true;
      });
      for (const f of files) writeFileSync(f.path, f.temporary);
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
