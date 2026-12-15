import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { test } from "node:test";
import { nextDelay, supervise } from "../src/supervise.ts";

test("빠른 종료는 최대 30초까지 대기하고 1분 유지 후 초기화한다", () => {
  let delay = 0;
  for (const expected of [1, 2, 4, 8, 16, 30, 30]) {
    delay = nextDelay(delay, 100);
    assert.equal(delay, expected * 1000);
  }
  assert.equal(nextDelay(delay, 60_000), 1000);
});

test("재시작 대기 중 감시를 종료하면 다시 켜지지 않는다", async () => {
  const controller = new AbortController();
  let launches = 0;
  await supervise(
    "test",
    () => {
      launches++;
      const child = spawn(process.execPath, ["-e", "process.exit(1)"], { windowsHide: true });
      child.once("exit", () => setImmediate(() => controller.abort()));
      return child;
    },
    controller.signal,
  );
  assert.equal(launches, 1);
});

test("실행 파일을 찾지 못하면 반복하지 않는다", async () => {
  const controller = new AbortController();
  await assert.rejects(
    supervise("missing", () => spawn("msw-missing-exe-test-842", { windowsHide: true }), controller.signal),
    /ENOENT/,
  );
});
