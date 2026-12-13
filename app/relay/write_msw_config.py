"""하나의 프록시 HTTPS 주소와 서비스별 키를 MSW 서버 전용 데이터셋에 쓴다.

python write_msw_config.py https://....trycloudflare.com

RelayConfig와 AuctionConfig의 CSV는 Git에서 제외한다.
--maker-mcp를 주면 두 CSV를 쓴 뒤 Maker에서 Refresh한다.
"""

import argparse
import csv
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
ENV_PATH = ROOT / "app" / ".env"
MY_DESK = ROOT / "content" / "RootDesk" / "MyDesk"
RELAY_CSV = MY_DESK / "Relay" / "RelayConfig.csv"
AUCTION_CSV = MY_DESK / "Auction" / "AuctionConfig.csv"


def read_keys():
    keys = {}
    for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
        name, _, value = line.partition("=")
        if name.strip() in {"RELAY_KEY", "AUCTION_KEY"}:
            keys[name.strip()] = value.strip()
    return keys


def validate_config(url, keys, key_name):
    url = url.rstrip("/")
    if not url:
        return "", ""
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username is not None or parsed.path or parsed.query or parsed.fragment:
        raise SystemExit("설정에는 경로, 인증 정보, 쿼리가 없는 HTTPS 주소를 사용한다")
    key = keys.get(key_name)
    if not key:
        raise SystemExit(f"{ENV_PATH}에 {key_name}가 없다")
    return url, key


def write_config(path, url, key):
    with open(path, "w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file, lineterminator="\r\n")
        writer.writerow(["key", "value"])
        writer.writerow(["url", url])
        writer.writerow(["apiKey", key])
    print(f"{path.relative_to(ROOT)} 갱신")


def refresh_maker(executable):
    with subprocess.Popen([executable], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8") as maker:
        with ThreadPoolExecutor(max_workers=1) as reader:
            def send(method, params, request_id=None):
                message = {"jsonrpc": "2.0", "method": method, "params": params}
                if request_id is not None:
                    message["id"] = request_id
                maker.stdin.write(json.dumps(message) + "\n")
                maker.stdin.flush()
                if request_id is None:
                    return None
                response = json.loads(reader.submit(maker.stdout.readline).result(timeout=30))
                if response.get("id") != request_id or "error" in response:
                    raise ValueError("Maker MCP 요청 실패")
                return response["result"]

            try:
                send("initialize", {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {},
                    "clientInfo": {"name": "msw-config", "version": "1.0"},
                }, 1)
                send("notifications/initialized", {})
                result = send("tools/call", {"name": "maker_refresh_workspace", "arguments": {}}, 2)
                if result.get("isError") or json.loads(result["content"][0]["text"]).get("status") != "ok":
                    raise ValueError("Maker가 Refresh를 완료하지 못했다")
            except (OSError, ValueError, KeyError, IndexError, TimeoutError):
                raise SystemExit("CSV는 갱신했다. 대상 월드를 Maker 편집 모드로 열고 Refresh를 다시 실행한다.") from None
            finally:
                maker.kill()
    print("Maker Refresh 완료")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("url", help="두 서버가 공유하는 프록시 HTTPS 주소. 비우려면 빈 문자열")
    parser.add_argument("--maker-mcp", help="두 CSV를 쓴 뒤 Refresh할 MakerMCP 실행 파일")
    args = parser.parse_args()
    keys = read_keys()
    relay = validate_config(args.url, keys, "RELAY_KEY")
    auction = validate_config(args.url, keys, "AUCTION_KEY")
    write_config(RELAY_CSV, *relay)
    write_config(AUCTION_CSV, *auction)
    if args.maker_mcp:
        refresh_maker(args.maker_mcp)


if __name__ == "__main__":
    main()
