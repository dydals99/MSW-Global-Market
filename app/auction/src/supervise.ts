import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

// 빠른 종료가 반복되면 간격을 늘리고, 1분 이상 유지된 뒤에는 다시 1초부터 시작한다.
export function nextDelay(previous: number, uptime: number) {
  return uptime >= 60_000 ? 1000 : Math.min(30_000, Math.max(1000, previous * 2));
}

export async function supervise(name: string, launch: () => ChildProcess, signal: AbortSignal) {
  const log = (message: string) => console.log(new Date().toISOString(), name, message);
  let delay = 0;
  while (!signal.aborted) {
    const started = performance.now();
    const child = launch();
    const stop = () => child.kill();
    signal.addEventListener("abort", stop, { once: true });
    try {
      const exited = once(child, "exit");
      if (child.pid) log("started pid=" + child.pid);
      const [code, reason] = await exited;
      log("exit=" + (reason ?? code));
    } catch (error) {
      // 실행 파일 누락, 권한 오류 등은 설정을 수정한 후 직접 다시 켠다.
      throw new Error(name + " launch failed: " + (error as NodeJS.ErrnoException).code);
    } finally {
      signal.removeEventListener("abort", stop);
    }
    if (signal.aborted) break;
    delay = nextDelay(delay, performance.now() - started);
    log("restart in " + delay + "ms");
    try {
      await sleep(delay, undefined, { signal });
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }
}
