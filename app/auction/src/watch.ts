// 저장소 루트에서 node app/auction/src/watch.ts auction (서비스마다 별도 터미널)
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parse } from "csv-parse/sync";
import { supervise } from "./supervise.ts";

const auction = fileURLToPath(new URL("../", import.meta.url));
const relay = join(auction, "../relay");
function tunnelUrl() {
  // Maker에 저장된 주소만 재사용한다. ngrok이 다른 도메인을 자동 선택하지 않게 한다.
  const urls = ["Auction", "Relay"].map((group) => {
    const file = join(auction, "../../content/RootDesk/MyDesk", group, group + "Config.csv");
    const rows: string[][] = parse(readFileSync(file), { bom: true });
    return rows.find(([key]) => key === "url")?.[1];
  });
  if (!urls[0] || urls[0] !== urls[1] || !/^https:\/\/[a-z0-9-]+\.ngrok-free\.(dev|app)\/?$/.test(urls[0])) {
    throw new Error("Check the two MSW ngrok URLs");
  }
  return urls[0];
}

function service(name: string): [string, string[], string, number] {
  switch (name) {
    case "auction":
      return [process.execPath, ["src/server.ts"], auction, 8791];
    case "proxy":
      return [process.execPath, ["src/msw_proxy.ts"], auction, 8792];
    case "relay":
      return [
        join(relay, ".venv/Scripts/python.exe"),
        ["-m", "uvicorn", "server:app", "--host", "127.0.0.1", "--port", "8790"],
        relay,
        8790,
      ];
    case "ollama":
      return [process.env.OLLAMA_EXE || "ollama", ["serve"], relay, 11434];
    case "ngrok":
      return ["ngrok", ["http", "8792", "--url", tunnelUrl()], auction, 4040];
    default:
      throw new Error("Usage: node app/auction/src/watch.ts auction|proxy|relay|ollama|ngrok");
  }
}

const control = new AbortController();
for (const event of ["SIGINT", "SIGTERM", "SIGBREAK"] as const) process.on(event, () => control.abort());

async function watch(spec: string) {
  const [name, pidText] = spec.split(":");
  const [exe, args, cwd, port] = service(name);
  // 운영 중 도입할 때는 기존 프로세스를 건드리지 않고 첫 종료를 기다린다.
  if (pidText) {
    const pid = Number(pidText);
    if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error("Invalid PID");
    console.log(name, "following pid=" + pid);
    while (!control.signal.aborted) {
      try {
        process.kill(pid, 0);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ESRCH") break;
        throw error;
      }
      await sleep(500);
    }
  }
  if (control.signal.aborted) return;
  // 이미 실행 중인 서버 옆에 두 번째 감시 루프를 만들지 않는다.
  await new Promise<void>((resolve, reject) => {
    const probe = createServer();
    probe.once("error", () => reject(new Error("Port unavailable: " + port)));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve()));
  });
  await supervise(
    name,
    () =>
      spawn(exe, args, {
        cwd,
        stdio: name === "ngrok" ? ["ignore", "ignore", "inherit"] : "inherit",
        windowsHide: true,
      }),
    control.signal,
  );
}

const specs = process.argv.slice(2);
if (!specs.length) throw new Error("Specify a service: auction, relay, proxy, ollama or ngrok");
await Promise.all(
  specs.map((spec) =>
    watch(spec).catch((error: Error) => {
      console.error(spec.split(":")[0], error.message);
      process.exitCode = 1;
    }),
  ),
);
