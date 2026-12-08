"""상점 샘플 데이터를 용어 사전, 게임 클라이언트 데이터와 대조한다.

python check_shop.py            저장해 둔 근거(evidence_shop.json)와 대조
python check_shop.py --fetch    게임 데이터를 다시 조회해 근거를 새로 만든 뒤 대조
"""

import argparse
import csv
import datetime
import json
import re
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from check import API, CLIENTS, LANGS, get_json, read_csv

HERE = Path(__file__).resolve().parent
SHOP = HERE.parents[1] / "content" / "RootDesk" / "MyDesk" / "Shop" / "ShopItems.csv"
EVIDENCE = HERE / "evidence_shop.json"
DESC = {"ko": "descKo", "zhTw": "descZhTw", "zhCn": "descZhCn", "en": "descEn", "ja": "descJa"}
GRADES = {"normal", "rare", "epic", "unique", "legendary"}
# 클라이언트 데이터의 능력치 이름 → 사전에서 쓰는 이름
STATS = {
    "incSTR": "str", "incDEX": "dex", "incINT": "int", "incLUK": "luk", "incMHP": "maxHp", "incMMP": "maxMp",
    "incPAD": "attack", "incMAD": "magicAttack", "incPDD": "defense", "bdR": "bossDamage", "imdR": "ignoreDefense",
    "success": "successRate", "hp": "hpRecover", "hpR": "hpRecoverRate", "mpR": "mpRecoverRate",
}
BONUS_STATS = {"critRate", "critDamage", "allStat", "damage", "maxHp", "attack", "magicAttack", "str", "dex", "int", "luk"}


def clean(text):
    """색 표시(#c…#)와 줄바꿈 기호를 지워 한 줄로 만든다."""
    text = re.sub(r"\\r|\\n|[\r\n]", " ", text or "")
    return re.sub(r"\s+", " ", text.replace("#c", "").replace("#", "")).strip()


def fetch_item(item_id):
    items = {lang: get_json(*CLIENTS[lang], f"item/{item_id}") for lang in LANGS}
    meta = items["ko"]["metaInfo"]
    values = {**meta, **(meta.get("consumeSpec") or {})}
    return {
        "reqLevel": meta.get("reqLevel") or 0,
        "options": {name: values[key] for key, name in STATS.items() if values.get(key)},
        "desc": {lang: clean(items[lang]["description"].get("description")) for lang in LANGS},
    }


def parse_options(text):
    return {name: int(value) for name, value in (part.split(":") for part in text.split("|") if part)}


def check(rows, terms, evidence):
    errors = []
    ids = [row["id"] for row in rows]
    expected = {t["id"]: t["category"] for t in terms if t["id"].startswith("item.")}
    if Counter(ids) != Counter(expected.keys()):
        errors.append(f"용어 사전의 아이템과 다름: {sorted(set(ids) ^ set(expected))}")
    for row in rows:
        found = evidence[row["id"]]
        options, bonus = parse_options(row["options"]), parse_options(row["bonusOptions"])
        if row["tab"] != expected.get(row["id"]):
            errors.append(f"{row['id']}: 탭이 용어 사전의 분류와 다름")
        if int(row["reqLevel"]) != found["reqLevel"] or options != found["options"]:
            errors.append(f"{row['id']}: 레벨이나 능력치가 클라이언트와 다름 {found}")
        errors += [f"{row['id']} {lang}: 설명이 클라이언트와 다름" for lang in LANGS if row[DESC[lang]] != found["desc"][lang]]
        if not set(bonus) <= BONUS_STATS or row["grade"] not in GRADES or bool(bonus) != (row["grade"] != "normal"):
            errors.append(f"{row['id']}: 등급이나 추가 옵션이 잘못됨")
        if int(row["price"]) <= 0:
            errors.append(f"{row['id']}: 가격이 0 이하")
    return errors


def summary(rows, terms):
    """UI에서 시험할 극단값이 어느 아이템에 있는지 보여 준다."""
    names = {t["id"]: t for t in terms}
    lines = [f"가장 긴 이름 {lang}: {max((names[r['id']][lang] for r in rows), key=len)}" for lang in LANGS]
    lines += [f"가장 긴 설명 {lang}: {max(len(r[DESC[lang]]) for r in rows)}자" for lang in LANGS]
    count = {r["id"]: len(parse_options(r["options"])) + len(parse_options(r["bonusOptions"])) for r in rows}
    for label, pick in (("옵션 최대", max), ("옵션 최소", min)):
        item = pick(count, key=count.get)
        lines.append(f"{label}: {names[item]['ko']} {count[item]}줄")
    top = max(rows, key=lambda r: int(r["price"]))
    lines.append(f"최고 가격: {names[top['id']]['ko']} {int(top['price']):,}")
    for lang in LANGS:
        lines.append(f"설명 없음 {lang}: {sum(not r[DESC[lang]] for r in rows)}개")
    return lines


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")

    terms = read_csv("GameTerms")
    if args.fetch:
        ids = [t["id"] for t in terms if t["id"].startswith("item.")]
        with ThreadPoolExecutor(3) as pool:
            found = dict(zip(ids, pool.map(lambda i: fetch_item(i.removeprefix("item.")), ids)))
        evidence = {"api": API, "fetchedOn": datetime.date.today().isoformat(),
                    "clients": {lang: " ".join(client) for lang, client in CLIENTS.items()}, "items": found}
        EVIDENCE.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    evidence = json.loads(EVIDENCE.read_text(encoding="utf-8"))["items"]
    with open(SHOP, encoding="utf-8-sig", newline="") as file:
        rows = list(csv.DictReader(file))

    errors = check(rows, terms, evidence)
    print("\n".join(errors or summary(rows, terms)))
    print(f"상점 아이템 {len(rows)}개, 오류 {len(errors)}개")
    sys.exit(bool(errors))


if __name__ == "__main__":
    main()
