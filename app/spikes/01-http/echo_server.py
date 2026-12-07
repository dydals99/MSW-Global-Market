"""MSW HTTP 검증용 echo 서버.

POST /echo 로 받은 JSON을 그대로 돌려주고, 요청마다 로그를 한 줄 남긴다.
"""

import argparse
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BODY_BYTES = 1024 * 1024


class EchoHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    # 헤더와 본문을 나눠 보낼 때 생기는 TCP 대기 시간이 측정값에 섞이지 않게 한다.
    disable_nagle_algorithm = True

    def do_POST(self):
        started = time.perf_counter()

        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            length = -1
        if length < 0:
            self.close_connection = True
            return self.reply(411, {"error": "Content-Length required"})
        if length > MAX_BODY_BYTES:
            self.close_connection = True
            return self.reply(413, {"error": "body too large"})

        body = self.rfile.read(length)
        if self.path != "/echo":
            return self.reply(404, {"error": "not found"})
        try:
            payload = json.loads(body)
        except ValueError:
            return self.reply(400, {"error": "invalid JSON"})

        server_ms = round((time.perf_counter() - started) * 1000, 3)
        self.reply(200, {"echo": payload, "serverMs": server_ms})

        if isinstance(payload, dict):
            print(
                f"  source={payload.get('source')!r} seq={payload.get('seq')!r} "
                f"bytes={length} serverMs={server_ms}",
                flush=True,
            )

    def reply(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if self.close_connection:
            self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8787)
    args = parser.parse_args()

    sys.stdout.reconfigure(encoding="utf-8")
    server = ThreadingHTTPServer(("127.0.0.1", args.port), EchoHandler)
    print(f"echo server: http://127.0.0.1:{args.port}/echo (Ctrl+C로 종료)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
