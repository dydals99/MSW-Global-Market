"""공개 월드 HTTP 검증용 echo 서버.

01-http의 echo 서버에 세 가지를 더했다.

- X-Relay-Key 헤더(없으면 본문의 relayKey)를 app/.env의 SPIKE_HTTP_KEY와 비교한다. 다르면 401을 돌려준다.
- ?delayMs=N 이면 N밀리초 뒤에 응답한다. MSW의 타임아웃을 잴 때 쓴다.
- POST /report 로 MSW 서버가 보낸 측정 결과를 results/reports.jsonl에 저장한다.

요청마다 results/requests.jsonl에 한 줄을 남긴다. 키와 IP는 남기지 않는다.
"""

import argparse
import hmac
import json
import sys
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.parse import parse_qs, urlparse

HERE = Path(__file__).resolve().parent
ENV_PATH = HERE.parents[1] / ".env"
RESULTS = HERE / "results"
MAX_BODY_BYTES = 1024 * 1024
MAX_DELAY_MS = 120_000

write_lock = Lock()


def read_key():
    for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
        name, _, value = line.partition("=")
        if name.strip() == "SPIKE_HTTP_KEY" and value.strip():
            return value.strip()
    sys.exit(f"{ENV_PATH}에 SPIKE_HTTP_KEY가 없다")


def append(name, row):
    with write_lock, open(RESULTS / name, "a", encoding="utf-8") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")


class EchoHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True
    key = ""

    def do_POST(self):
        received = time.time()
        url = urlparse(self.path)
        query = parse_qs(url.query)

        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            length = -1
        if length < 0 or length > MAX_BODY_BYTES:
            self.close_connection = True
            return self.reply(413 if length > 0 else 411, {"error": "bad length"})
        body = self.rfile.read(length)

        try:
            payload = json.loads(body)
        except ValueError:
            payload = None
        if not isinstance(payload, dict):
            payload = {}
        # 헤더가 MSW에서 안 붙을 때를 대비해 본문의 relayKey도 받는다. 어느 쪽으로 왔는지 기록한다.
        body_key = str(payload.pop("relayKey", ""))
        header_ok = hmac.compare_digest(self.headers.get("X-Relay-Key", ""), self.key)
        key_ok = header_ok or hmac.compare_digest(body_key, self.key)

        delay_ms = 0
        if url.path == "/echo" and key_ok and "delayMs" in query:
            delay_ms = min(max(int(query["delayMs"][0]), 0), MAX_DELAY_MS)

        append("requests.jsonl", {
            "at": datetime.fromtimestamp(received, timezone.utc).isoformat(timespec="milliseconds"),
            "path": url.path,
            "source": payload.get("source"),
            "seq": payload.get("seq"),
            "keyOk": key_ok,
            "keyIn": "header" if header_ok else ("body" if key_ok else None),
            "bytes": length,
            "delayMs": delay_ms,
            "userAgent": self.headers.get("User-Agent"),
            "country": self.headers.get("Cf-Ipcountry"),
        })
        print(f"  {url.path} source={payload.get('source')!r} seq={payload.get('seq')!r} "
              f"keyOk={key_ok} delayMs={delay_ms}", flush=True)

        if not key_ok:
            return self.reply(401, {"error": "bad key"})
        if url.path == "/report":
            append("reports.jsonl", {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), **payload})
            return self.reply(200, {"ok": True})
        if url.path != "/echo":
            return self.reply(404, {"error": "not found"})

        if delay_ms:
            time.sleep(delay_ms / 1000)
        self.reply(200, {"echo": payload, "serverMs": round((time.time() - received) * 1000, 3)})

    def reply(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            if self.close_connection:
                self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            # 타임아웃 시험에서는 상대가 먼저 끊는다.
            print("  client closed before reply", flush=True)

    def log_message(self, format, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8787)
    args = parser.parse_args()

    sys.stdout.reconfigure(encoding="utf-8")
    RESULTS.mkdir(exist_ok=True)
    EchoHandler.key = read_key()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), EchoHandler)
    print(f"echo server: http://127.0.0.1:{args.port} (Ctrl+C로 종료)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
