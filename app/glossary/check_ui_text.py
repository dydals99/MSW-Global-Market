"""문자열 테이블(UIText)의 빈칸, 자리 표시, 용어를 검사한다.

python check_ui_text.py            저장해 둔 근거(evidence_ui_text.json)와 대조
python check_ui_text.py --fetch    게임 데이터를 다시 조회해 근거를 새로 만든 뒤 대조

Note 열의 "근거 item/…"는 그 아이템의 이름이나 설명에, "용어 system.…"은 용어 사전에 같은 표기가 있어야 한다.
스페인어는 대조할 클라이언트 데이터가 없어 빈칸과 자리 표시만 검사한다.
"""

import argparse
import csv
import json
import re
import sys
from pathlib import Path

from check import build_evidence, read_csv
from check_shop import BONUS_STATS, GRADES, STATS

HERE = Path(__file__).resolve().parent
TABLE = HERE.parents[1] / "content" / "RootDesk" / "MyDesk" / "Localization" / "UIText.csv"
EVIDENCE = HERE / "evidence_ui_text.json"
# 용어 사전의 언어 이름 → 문자열 테이블의 열 이름
LOCALES = {"ko": "ko", "en": "en", "zhTw": "zh-tw", "zhCn": "zh-cn", "ja": "ja"}
COLUMNS = ["Key", "Source", "Note", *LOCALES.values(), "es"]
# 일반 등급은 대만과 글로벌 클라이언트의 같은 아이템 설명에 나오지 않는다.
NO_EVIDENCE = {("grade_normal", "zhTw"), ("grade_normal", "en")}
TABS = {"weapon", "armor", "consume"}


def required_keys():
    """상점 데이터의 값마다 이름이 있어야 한다."""
    stats = set(STATS.values()) | BONUS_STATS
    return {f"stat_{s}" for s in stats} | {f"grade_{g}" for g in GRADES} | {f"tab_{t}" for t in TABS}


def check_table(rows):
    errors = [f"없는 키: {key}" for key in sorted(required_keys() - {row["Key"] for row in rows})]
    seen = set()
    for row in rows:
        key = row["Key"]
        if key in seen:
            errors.append(f"키 중복: {key}")
        seen.add(key)
        if row["Source"] != row["ko"]:
            errors.append(f"{key}: Source와 ko가 다름")
        marks = sorted(re.findall(r"\{\d+\}", row["ko"]))
        for locale in COLUMNS[3:]:
            if not row[locale] or row[locale] != row[locale].strip():
                errors.append(f"{key} {locale}: 빈칸이거나 앞뒤에 공백이 있음")
            if sorted(re.findall(r"\{\d+\}", row[locale])) != marks:
                errors.append(f"{key} {locale}: 자리 표시가 한국어와 다름")
    return errors


def check_terms(rows, terms, evidence):
    errors = []
    meso = terms["system.meso"]
    for row in rows:
        key = row["Key"]
        term_id = re.search(r"용어 (\S+)", row["Note"])
        for lang, locale in LOCALES.items():
            text = row[locale].lower()
            if term_id and text != terms[term_id[1]][lang].lower():
                errors.append(f"{key} {locale}: 용어 사전은 '{terms[term_id[1]][lang]}'")
            if meso["ko"] in row["ko"] and meso[lang].lower() not in text:
                errors.append(f"{key} {locale}: '{meso[lang]}'이 없음")
            if "근거" in row["Note"] and (key, lang) not in NO_EVIDENCE:
                found = [texts[lang] for texts in evidence.get(key, {}).values()]
                if not any(text in f"{t['name']} {t['excerpt']}".lower() for t in found):
                    errors.append(f"{key} {locale}: '{row[locale]}'의 근거가 없음 {[t['name'] for t in found]}")
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")

    with open(TABLE, encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        rows = list(reader)
    if sorted(reader.fieldnames) != sorted(COLUMNS) or reader.fieldnames[:3] != COLUMNS[:3]:
        sys.exit(f"열이 다름: {reader.fieldnames}")
    if args.fetch:
        sourced = [{"id": row["Key"], "#source": " ".join(re.findall(r"item/\d+", row["Note"])),
                    **{lang: row[locale] for lang, locale in LOCALES.items()}} for row in rows]
        EVIDENCE.write_text(json.dumps(build_evidence(sourced), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    evidence = json.loads(EVIDENCE.read_text(encoding="utf-8"))["entries"]
    terms = {term["id"]: term for term in read_csv("GameTerms")}

    errors = check_table(rows) + check_terms(rows, terms, evidence)
    print("\n".join(errors) or "문제 없음")
    backed = sum("근거" in row["Note"] or "용어" in row["Note"] for row in rows)
    print(f"문자열 {len(rows)}개(게임 표기와 대조 {backed}개), 오류 {len(errors)}개")
    sys.exit(bool(errors))


if __name__ == "__main__":
    main()
