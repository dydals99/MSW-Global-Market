"""경매장 아이템 데이터를 용어 사전, 게임 클라이언트 데이터와 대조한다.

python check_shop.py            저장해 둔 근거(evidence_shop.json)와 대조
python check_shop.py --fetch    게임 데이터를 다시 조회해 근거를 새로 만든 뒤 대조

아이템마다 한 줄이고, 가격·잠재능력처럼 매물마다 다른 값은 넣지 않는다.
설명의 줄바꿈은 \\n, 주황 글씨는 #c…#로 적는다. 공식 설명이 없는 칸은 한국어 설명을 직역해 넣고 descTranslated에 그 언어를 적는다(스페인어는 공식 데이터가 없어 모두 직역).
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
DESC = {"ko": "descKo", "zhTw": "descZhTw", "zhCn": "descZhCn", "en": "descEn", "ja": "descJa", "es": "descEs"}
# 잠재능력 등급과, 매물의 잠재능력에 쓸 능력치. 문자열 테이블에 이름이 있어야 한다.
GRADES = {"normal", "rare", "epic", "unique", "legendary"}
BONUS_STATS = {"critRate", "critDamage", "allStat", "damage", "maxHp", "attack", "magicAttack", "str", "dex", "int", "luk"}
# 클라이언트 데이터의 능력치 이름 → 사전에서 쓰는 이름
STATS = {
    "incSTR": "str", "incDEX": "dex", "incINT": "int", "incLUK": "luk", "incMHP": "maxHp", "incMMP": "maxMp",
    "incPAD": "attack", "incMAD": "magicAttack", "incPDD": "defense", "bdR": "bossDamage", "imdR": "ignoreDefense",
    "success": "successRate", "hp": "hpRecover", "hpR": "hpRecoverRate", "mpR": "mpRecoverRate",
}
# 클라이언트의 착용 조건 → ShopItems 열
REQ_STATS = {"reqSTR": "reqStr", "reqDEX": "reqDex", "reqINT": "reqInt", "reqLUK": "reqLuk", "reqPOP": "reqPop"}
# 클라이언트의 세부 분류 → 필터에 쓰는 종류
TYPES = {
    "weapon": {
        "One-Handed Sword": "oneHandedSword", "One-Handed Axe": "oneHandedAxe", "One-Handed Blunt Weapon": "oneHandedBlunt",
        "Two-Handed Sword": "twoHandedSword", "Two-Handed Axe": "twoHandedAxe", "Two-Handed Blunt": "twoHandedBlunt",
        "Spear": "spear", "Pole Arm": "polearm", "Wand": "wand", "Staff": "staff", "Bow": "bow", "Crossbow": "crossbow",
        "Claw": "claw", "Dagger": "dagger", "Katara": "katara", "Knuckle": "knuckle", "Gun": "gun",
        "Dual Bowgun": "dualBowgun", "Hand Cannon": "handCannon", "Magic Arrow": "magicArrow", "Shield": "shield",
    },
    "armor": {"Hat": "hat", "Top": "top", "Bottom": "bottom", "Overall": "overall", "Shoes": "shoes", "Glove": "glove",
              "Cape": "cape"},
    "consume": {
        "Miracle Cube": "cube", "Potion": "potion", "Status Cure": "potion", "Chaos Scroll": "scroll",
        "Clean Slate Scroll": "scroll", "Protection Scroll": "scroll", "Potential Scroll": "scroll",
        "Bonus Potential Scroll": "scroll", "Hammer": "hammer",
    },
}
# 클라이언트의 착용 직업 비트 → 필터에 쓰는 직업. 0은 모든 직업
JOBS = {1: "warrior", 2: "magician", 4: "bowman", 8: "thief", 16: "pirate"}


def clean(text):
    """줄바꿈은 \\n 두 글자로 적고, 원작에서 주황 글씨로 보이는 부분의 표시(#c…#)는 남긴다.
    줄 안의 공백은 하나로 줄이고, 닫는 # 앞의 공백과 빈 #c#는 지운다."""
    text = re.sub(r"\\r\\n|\\n|\\r|\r\n|[\r\n]", "\n", text or "")
    text = "\n".join(re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n"))
    text = re.sub(r"\s+#(?!c)", "#", text)
    text = re.sub(r"#c#", "", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text.replace("\n", "\\n")


def job_names(bits):
    if not bits:
        return "common"
    return "|".join(name for bit, name in JOBS.items() if bits & bit)


def fetch_item(item_id):
    items = {lang: get_json(*CLIENTS[lang], f"item/{item_id}") for lang in LANGS}
    meta = items["ko"]["metaInfo"]
    values = {**meta, **(meta.get("consumeSpec") or {})}
    tab_type = next(((tab, types[items["ko"]["typeInfo"]["subCategory"]]) for tab, types in TYPES.items()
                     if items["ko"]["typeInfo"]["subCategory"] in types), ("consume", ""))
    is_equip = tab_type[0] != "consume"
    return {
        "tab": tab_type[0],
        "type": tab_type[1],
        "job": job_names(meta.get("reqJob") or 0) if is_equip else "",
        "reqLevel": meta.get("reqLevel") or 0,
        # 설명 창의 REQ STR·DEX·INT·LUK·POP(인기도)과 무기의 공격속도(2 빠름 ~ 9 느림). 소비 아이템은 0
        "reqStats": {name: (meta.get(key) or 0) if is_equip else 0 for key, name in REQ_STATS.items()},
        "attackSpeed": (meta.get("attackSpeed") or 0) if tab_type[0] == "weapon" else 0,
        "upgradeSlots": meta.get("tuc") or 0,
        "options": {name: values[key] for key, name in STATS.items() if values.get(key)},
        "tradeBlock": bool(meta.get("tradeBlock") or meta.get("accountSharable")),
        "equipTradeBlock": bool(meta.get("equipTradeBlock")),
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
        if row["tab"] != expected.get(row["id"]) or row["tab"] != found["tab"]:
            errors.append(f"{row['id']}: 탭이 용어 사전이나 클라이언트의 분류와 다름")
        if found["tradeBlock"]:
            errors.append(f"{row['id']}: 클라이언트에 교환 불가로 되어 있음")
        if (row["type"], row["job"]) != (found["type"], found["job"]) or not row["type"]:
            errors.append(f"{row['id']}: 종류나 직업이 클라이언트와 다름 {found['type']} {found['job']}")
        mine = (int(row["reqLevel"]), int(row["upgradeSlots"]), parse_options(row["options"]), row["equipTradeBlock"] == "true")
        if mine != (found["reqLevel"], found["upgradeSlots"], found["options"], found["equipTradeBlock"]):
            errors.append(f"{row['id']}: 레벨, 업그레이드 횟수, 능력치, 장착 시 교환 불가 중 클라이언트와 다른 값이 있음")
        if any(int(row[name] or 0) != found["reqStats"][name] for name in REQ_STATS.values()):
            errors.append(f"{row['id']}: 요구 능력치가 클라이언트와 다름 {found['reqStats']}")
        if int(row["attackSpeed"] or 0) != found["attackSpeed"]:
            errors.append(f"{row['id']}: 공격속도가 클라이언트와 다름 {found['attackSpeed']}")
        errors += check_desc(row, found)
        # 장비는 아바타 아이템 썸네일, 소비 아이템은 스프라이트를 아이콘으로 쓴다.
        icon = "thumbnail://[0-9a-f]{32}" if row["tab"] != "consume" else "[0-9a-f]{32}"
        if not re.fullmatch(icon, row["icon"]):
            errors.append(f"{row['id']}: 아이콘 RUID 형식이 맞지 않음 {row['icon']!r}")
    return errors


def check_desc(row, found):
    """공식 설명은 클라이언트와 같아야 하고, 직역은 공식 설명이 없는 칸에만 넣는다."""
    errors = []
    translated = set(filter(None, row["descTranslated"].split("|")))
    if not translated <= set(DESC) - {"ko"}:
        errors.append(f"{row['id']}: descTranslated에 알 수 없는 언어 {sorted(translated)}")
    for lang in LANGS:
        if lang not in translated and row[DESC[lang]] != found["desc"][lang]:
            errors.append(f"{row['id']} {lang}: 설명이 클라이언트와 다름")
        if lang in translated and (found["desc"][lang] or not row["descKo"] or not row[DESC[lang]]):
            errors.append(f"{row['id']} {lang}: 공식 설명이 있거나 한국어 원문이 없는데 직역으로 표시됨")
    for lang in translated & set(DESC):
        # 직역도 한국어 원문과 같은 자리에서 줄을 바꾸고 주황 글씨를 쓴다.
        if any(row[DESC[lang]].count(mark) != row["descKo"].count(mark) for mark in ("\\n", "#c", "#")):
            errors.append(f"{row['id']} {lang}: 직역의 줄바꿈이나 주황 표시 수가 한국어 원문과 다름")
    if bool(row["descEs"]) != bool(row["descKo"]) or bool(row["descEs"]) != ("es" in translated):
        errors.append(f"{row['id']} es: 스페인어 직역은 한국어 설명이 있는 아이템에만 넣고 descTranslated에 es를 적음")
    return errors


def summary(rows, terms):
    """UI에서 시험할 극단값과 필터별 개수를 보여 준다."""
    names = {t["id"]: t for t in terms}
    lines = [f"탭별: {dict(Counter(r['tab'] for r in rows))}",
             f"종류별: {dict(Counter(r['type'] for r in rows))}",
             f"직업별(장비): {dict(Counter(r['job'] for r in rows if r['job']))}"]
    lines += [f"가장 긴 이름 {lang}: {max((names[r['id']][lang] for r in rows), key=len)}" for lang in LANGS]
    lines += [f"가장 긴 설명 {lang}: {max(len(r[DESC[lang]]) for r in rows)}자" for lang in DESC]
    count = {r["id"]: len(parse_options(r["options"])) for r in rows}
    item = max(count, key=count.get)
    lines.append(f"능력치 최대: {names[item]['ko']} {count[item]}줄")
    lines.append(f"능력치 없음: {sum(not c for c in count.values())}개")
    lines.append(f"장착 시 교환 불가: {sum(r['equipTradeBlock'] == 'true' for r in rows)}개")
    for lang in DESC:
        lines.append(f"설명 없음 {lang}: {sum(not r[DESC[lang]] for r in rows)}개")
    for lang in DESC:
        lines.append(f"직역한 설명 {lang}: {sum(lang in r['descTranslated'].split('|') for r in rows)}개")
    partial = [names[r["id"]]["ko"] for r in rows if 0 < sum(bool(r[DESC[lang]]) for lang in DESC) < len(DESC)]
    lines.append(f"일부 언어에만 설명 있음: {partial}")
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
    print(f"경매장 아이템 {len(rows)}개, 오류 {len(errors)}개")
    sys.exit(bool(errors))


if __name__ == "__main__":
    main()
