"""MSW 서버가 읽을 중계 서버 주소와 키를 서버 전용 데이터셋(RelayConfig)에 쓴다.

python write_msw_config.py https://....trycloudflare.com

RelayConfig는 serveronly라 클라이언트에 내려가지 않는다. 키가 들어가므로 RelayConfig.csv는 Git에 올리지 않는다.
쓴 뒤에는 Maker에서 Refresh하고, 공개 월드라면 다시 출시해야 반영된다.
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
    if parsed.scheme != "https" or not parsed.hostname or parsed.username is not None or parsed.query or parsed.fragment:
        raise SystemExit("설정에는 인증 정보와 쿼리가 없는 HTTPS 주소를 사용한다")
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
    parser.add_argument("url", help="중계 서버의 바깥 주소. 비우려면 빈 문자열")
    parser.add_argument("--auction-url", help="거래 서버의 별도 HTTPS 주소")
    parser.add_argument("--maker-mcp", help="두 CSV를 쓴 뒤 Refresh할 MakerMCP 실행 파일")
    args = parser.parse_args()
    if args.maker_mcp and args.auction_url is None:
        parser.error("--maker-mcp는 --auction-url과 함께 사용한다")

    keys = read_keys()
    relay = validate_config(args.url, keys, "RELAY_KEY")
    if args.auction_url is None:
        write_config(RELAY_CSV, *relay)
        return

    auction = validate_config(args.auction_url, keys, "AUCTION_KEY")
    if relay[0] and urlsplit(relay[0]).netloc == urlsplit(auction[0]).netloc:
        parser.error("중계 서버와 거래 서버는 서로 다른 터널 주소를 사용한다")
    write_config(RELAY_CSV, *relay)
    write_config(AUCTION_CSV, *auction)
    if args.maker_mcp:
        refresh_maker(args.maker_mcp)


if __name__ == "__main__":
    main()
