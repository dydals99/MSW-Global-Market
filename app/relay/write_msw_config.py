"""MSW 서버가 읽을 중계 서버 주소와 키를 서버 전용 데이터셋(RelayConfig)에 쓴다.

python write_msw_config.py https://....trycloudflare.com

RelayConfig는 serveronly라 클라이언트에 내려가지 않는다. 키가 들어가므로 RelayConfig.csv는 Git에 올리지 않는다.
쓴 뒤에는 Maker에서 Refresh하고, 공개 월드라면 다시 출시해야 반영된다.
"""

import argparse
import csv
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ENV_PATH = ROOT / "app" / ".env"
CSV_PATH = ROOT / "content" / "RootDesk" / "MyDesk" / "Relay" / "RelayConfig.csv"


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("url", help="중계 서버의 바깥 주소. 비우려면 빈 문자열")
    args = parser.parse_args()

    key = ""
    for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
        name, _, value = line.partition("=")
        if name.strip() == "RELAY_KEY":
            key = value.strip()
    if args.url and not key:
        raise SystemExit(f"{ENV_PATH}에 RELAY_KEY가 없다")
    url = args.url.rstrip("/")
    if url and not url.startswith("https://"):
        raise SystemExit("공개 월드에서는 https 주소만 쓴다")

    with open(CSV_PATH, "w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file, lineterminator="\r\n")
        writer.writerow(["key", "value"])
        writer.writerow(["url", url])
        writer.writerow(["apiKey", key if url else ""])
    print(f"{CSV_PATH.relative_to(ROOT)}: url={url or '(비움)'}")


if __name__ == "__main__":
    main()
