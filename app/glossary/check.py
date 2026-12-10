"""용어 사전의 이름이 한국·대만·중국·글로벌·일본 클라이언트 데이터와 같은지 대조한다.

python check.py            저장해 둔 근거(evidence.json)와 대조. 인터넷이 필요 없다
python check.py --fetch    게임 데이터를 다시 조회해 근거를 새로 만든 뒤 대조
"""

import argparse
import csv
import datetime
import json
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE.parents[1] / "content" / "RootDesk" / "MyDesk" / "Glossary"
EVIDENCE = HERE / "evidence.json"
API = "https://maplestory.io/api"
CLIENTS = {"ko": ("KMS", "389"), "zhTw": ("TWMS", "256"), "zhCn": ("CMS", "202"), "en": ("GMS", "270"),
           "ja": ("JMS", "444")}
LANGS = list(CLIENTS)
# 채팅 번역은 아직 네 언어만 지원한다. 일본어는 이름에만 있다.
CHAT_LANGS = ["ko", "zhTw", "zhCn", "en"]
KINDS = {"chat", "term", "phrase", "pattern", "unit", "keep"}
# 중국 클라이언트는 수식어가 붙은 이름만 있어(暗黑龙王的灵魂, 时间的宠儿－品克缤) 그 안의 보스 이름만 쓴다.
# 일본 클라이언트의 리스항구는 맵 이름이 港口뿐이라 지역 이름(リス港口)을 쓴다.
# 노틸러스(노틸러스 선착장)와 자유시장(자유시장입구)은 맵 이름 중 유저가 부르는 앞부분만 쓴다.
PARTIAL_NAMES = {("boss.horntail", "zhCn"), ("boss.pinkbean", "zhCn"), ("town.lith", "ja"),
                 *((f"town.{town}", lang) for town in ("nautilus", "freemarket") for lang in ("ko", "zhTw", "zhCn", "en", "ja"))}


def read_csv(name):
    # Maker가 저장한 CSV에는 BOM이 붙는다. utf-8-sig는 BOM이 없어도 읽는다.
    with open(DATA / f"{name}.csv", encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def game_sources(row):
    return [s for s in row["#source"].split() if s.split("/")[0] in ("item", "mob", "map", "quest")]


def get_json(region, version, path):
    """API가 가끔 500을 돌려줘 몇 번 다시 시도한다. 연달아 실패할 때가 있어 시도마다 조금 더 기다린다."""
    request = urllib.request.Request(f"{API}/{region}/{version}/{path}", headers={"User-Agent": "Mozilla/5.0"})
    for attempt in range(6):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.load(response)
        except (urllib.error.URLError, TimeoutError) as error:
            if attempt == 5:
                raise RuntimeError(f"{region} {path}: {error}") from error
            time.sleep(2 * (attempt + 1))


def fetch(job):
    """이름과 설명을 가져온다. 맵은 설명 대신 지역 이름을, 퀘스트는 진행 문구를 가져온다."""
    source, lang = job
    if source.startswith("quest/"):
        data = get_json(*CLIENTS[lang], source)
        return {"name": data["name"], "description": " ".join(data.get("messages") or [])}
    is_item = source.startswith("item/")
    data = get_json(*CLIENTS[lang], source if is_item else f"{source}/name")
    text = data["description"] if is_item else data
    return {"name": text["name"], "description": text.get("description") or text.get("streetName") or ""}


def excerpt(text, word):
    """설명문은 단어 앞뒤만 남긴다."""
    at = text.lower().find(word.lower())
    return text[max(0, at - 15) : at + len(word) + 15].replace("\r", "").replace("\\r", "").replace("\\n", " ") if at >= 0 else ""


def row_langs(row):
    """은어 행은 채팅 언어만, 공식 명칭 행은 모든 언어를 대조한다."""
    return CHAT_LANGS if "lang" in row else LANGS


def build_evidence(rows):
    jobs = sorted({(source, lang) for row in rows for source in game_sources(row) for lang in row_langs(row)})
    with ThreadPoolExecutor(4) as pool:
        found = dict(zip(jobs, pool.map(fetch, jobs)))
    entries = {}
    for row in rows:
        for source in game_sources(row):
            for lang in row_langs(row):
                text = found[source, lang]
                entries.setdefault(row["id"], {}).setdefault(source, {})[lang] = {
                    "name": text["name"], "excerpt": excerpt(text["description"], row[lang])}
    clients = {lang: " ".join(client) for lang, client in CLIENTS.items()}
    return {"api": API, "fetchedOn": datetime.date.today().isoformat(), "clients": clients, "entries": entries}


def check_duplicates(rows):
    errors = []
    for field in ("id", *LANGS):
        values = [row[field].lower() for row in rows]
        errors += [f"GameTerms {field} 중복: {v}" for v in sorted({v for v in values if values.count(v) > 1})]
    return errors


def check_terms(rows, evidence):
    errors = []
    for row in rows:
        # 웹 출처가 함께 있는 은어는 번역이 유저 표현일 수 있어 원문만 게임 데이터와 대조한다.
        langs = [row["lang"]] if "lang" in row and "http" in row["#source"] else row_langs(row)
        for lang in langs:
            found = [texts[lang] for texts in evidence.get(row["id"], {}).values()]
            word = row[lang].lower()
            # 시스템 용어와 직업 이름은 자체 ID가 없어 아이템 설명(직업 : 비숍)이나 전직 퀘스트(클레릭의 길) 안에 있는지 본다.
            if row["category"] in ("system", "job") or (row["id"], lang) in PARTIAL_NAMES:
                ok = any(word in (t["name"] + " " + t["excerpt"]).lower() for t in found)
            else:
                # 클라이언트 이름 끝에 공백이 붙은 경우가 있어(블랙 비스크 등) 앞뒤 공백은 지우고 비교한다.
                ok = any(row[lang] == t["name"].strip() for t in found)
            if not word or not ok:
                errors.append(f"{row['id']} {lang}: '{row[lang]}'의 근거가 없음 {[t['name'] for t in found]}")
    return errors


def check_slang(rows):
    errors, seen = [], set()
    for row in rows:
        key = (row["lang"], row["text"].lower())
        if key in seen:
            errors.append(f"ChatSlang 중복: {key}")
        seen.add(key)
        if row["lang"] not in CHAT_LANGS or row["kind"] not in KINDS:
            errors.append(f"ChatSlang 잘못된 값: {key}")
        elif row["kind"] in ("chat", "term"):
            errors += [f"ChatSlang {key}: {lang} 번역 없음" for lang in CHAT_LANGS if lang != row["lang"] and not row[lang]]
        elif row["kind"] != "keep" and not row["plain"]:
            errors.append(f"ChatSlang {key}: plain 없음")
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")

    terms, slang = read_csv("GameTerms"), read_csv("ChatSlang")
    # 은어 중 게임 데이터에 근거가 있는 행도 함께 대조한다.
    slang_terms = [{**row, "id": f"slang.{row['lang']}.{row['text']}", "category": "system", row["lang"]: row["text"]}
                   for row in slang if game_sources(row)]
    if args.fetch:
        evidence = build_evidence(terms + slang_terms)
        EVIDENCE.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    entries = json.loads(EVIDENCE.read_text(encoding="utf-8"))["entries"]

    errors = check_duplicates(terms) + check_terms(terms + slang_terms, entries) + check_slang(slang)
    print("\n".join(errors) or "문제 없음")
    print(f"용어 {len(terms)}개, 은어 {len(slang)}개(출처 없음 {sum(not r['#source'] for r in slang)}개), 오류 {len(errors)}개")
    sys.exit(bool(errors))


if __name__ == "__main__":
    main()
