"""실제 용어 사전(content의 CSV)으로 번역 모델의 앞뒤를 처리한다.

03-glossary의 방식을 네 언어와 실제 사전의 kind(chat, term, phrase, pattern, unit)에 맞게 넓혔다.
중국어는 모델이 한 번만 번역하고, 번체와 간체는 글자와 용어를 바꿔 각각 만든다.
"""

import csv
import re
from pathlib import Path

import opencc

LANGS = ["ko", "zhTw", "zhCn", "en"]
CHINESE = {"zhTw", "zhCn"}
DATA = Path(__file__).resolve().parents[3] / "content" / "RootDesk" / "MyDesk" / "Glossary"
MARK = "X{}X"
CONVERT = {"zhCn": opencc.OpenCC("tw2sp").convert, "zhTw": opencc.OpenCC("s2twp").convert}

NUMBER = r"\d[\d,]*(?:\.\d+)?"
UNITS = {
    "ko": {"천만": 10**7, "백만": 10**6, "억": 10**8, "만": 10**4, "천": 10**3},
    "zhTw": {"千萬": 10**7, "百萬": 10**6, "億": 10**8, "萬": 10**4},
    "zhCn": {"千万": 10**7, "百万": 10**6, "亿": 10**8, "万": 10**4},
    "en": {},
}
SENTENCE_END = re.compile(r"(?<=[.!?])\s+|(?<=[。！？])")
JOSA = {"을": "을를", "를": "을를", "은": "은는", "는": "은는", "이": "이가", "가": "이가", "과": "과와", "와": "과와"}
REPEATED = {"ㅋㅋ": "ㅋ{2,}", "ㅎㅎ": "ㅎ{2,}", "ㅠㅠ": "ㅠ{2,}", "233": "23{2,}", "666": "6{3,}"}


def read_csv(name):
    with open(DATA / f"{name}.csv", encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def format_amount(value, lang):
    if lang == "en":
        return f"{value:,}"
    eok, rest = divmod(value, 10**8)
    man, ones = divmod(rest, 10**4)
    units = {"ko": "억만", "zhTw": "億萬", "zhCn": "亿万"}[lang]
    parts = [f"{eok}{units[0]}" if eok else "", f"{man}{units[1]}" if man else "", str(ones) if ones else ""]
    return (" " if lang == "ko" else "").join(filter(None, parts)) or "0"


def fix_josa(term, josa):
    code = ord(term[-1]) - 0xAC00
    return JOSA[josa][0 if code % 28 else 1] if 0 <= code < 11172 else josa


def word_pattern(word, lang, row=None):
    """은어와 용어를 찾는 정규식. 영문과 숫자는 다른 글자나 숫자에 붙어 있으면 찾지 않는다."""
    body = REPEATED.get(word, re.escape(word))
    if lang == "ko" and row and row.get("kind") == "phrase":
        # 한국어 줄임말은 다른 낱말의 끝(자쿰의 쿰)이나 원래 말 안(팔라딘의 팔라)에서는 풀지 않는다.
        rest = row["plain"][len(word):] if row["plain"].startswith(word) else ""
        return rf"(?<![가-힣]){body}" + (rf"(?!{re.escape(rest)})" if rest else "")
    if not word.isascii():
        return body
    if word.isdigit():
        return rf"(?<![\w.,]){body}(?![\w.,%])"
    plural = "s?" if lang == "en" and word[-1].isalpha() else ""
    return rf"(?<![A-Za-z0-9]){body}{plural}(?![A-Za-z0-9])"


class Table:
    """긴 말부터 찾고, 찾은 자리의 사전 행을 돌려준다."""

    def __init__(self, rows, lang):
        rows = sorted(rows, key=lambda item: -len(item[0]))
        self.rows = [row for _, row in rows]
        self.source = "|".join(f"(?P<w{i}>{word_pattern(word, lang, row)})"
                               for i, (word, row) in enumerate(rows)) or r"(?!)"
        self.regex = re.compile(self.source, re.IGNORECASE)

    def row(self, match):
        return next(self.rows[int(k[1:])] for k, v in match.groupdict().items() if k[0] == "w" and v is not None)


class Glossary:
    """서버가 켜질 때 한 번 만들고 계속 쓴다."""

    def __init__(self):
        game, slang = read_csv("GameTerms"), read_csv("ChatSlang")
        meso = next(row for row in game if row["id"] == "system.meso")
        self.meso, self.terms, self.chat, self.phrase, self.shape, self.units, self.amount = meso, {}, {}, {}, {}, {}, {}
        for lang in LANGS:
            mine = {kind: [(r["text"], r) for r in slang if r["lang"] == lang and r["kind"] == kind]
                    for kind in ("chat", "term", "phrase", "pattern", "unit", "keep")}
            # keep은 용어를 품었지만 용어가 아닌 말(리프레시의 리프레)이다. 긴 말부터 찾으므로 용어보다 먼저 잡힌다.
            self.terms[lang] = Table([(r[lang], r) for r in game] + mine["term"] + mine["keep"], lang)
            self.chat[lang] = Table(mine["chat"], lang)
            self.phrase[lang] = Table(mine["phrase"], lang)
            mark = MARK.format(r"\d+")
            self.shape[lang] = [(re.compile(re.escape(text).replace(r"\{term\}", rf"\s?({mark})")),
                                 r["plain"].replace("{term}", r"\1")) for text, r in mine["pattern"]]
            self.units[lang] = UNITS[lang] | {text.lower(): int(r["plain"]) for text, r in mine["unit"]}
            units = "|".join(sorted(map(re.escape, self.units[lang]), key=len, reverse=True))
            one = rf"{NUMBER}\s?(?:{units})(?![A-Za-z])"
            self.amount[lang] = re.compile(rf"(?<![\w.]){one}(?:\s?{one})*(?:\s?(?P<currency>{re.escape(meso[lang])}))?",
                                           re.IGNORECASE)

    def parse_amount(self, text, lang):
        units = "|".join(sorted(map(re.escape, self.units[lang]), key=len, reverse=True))
        total = 0
        for number, unit in re.findall(rf"({NUMBER})\s?({units})", text, re.IGNORECASE):
            size = self.units[lang][unit.lower()]
            if unit == "천" and total >= 10**8:
                size = 10**7  # "8억 5천"의 5천은 5천만이다
            total += round(float(number.replace(",", "")) * size)
        return total

    def split(self, text, src):
        """메시지를 (언어별 고정 번역, None) 또는 (None, 번역할 문장) 조각으로 나눈다."""
        parts, at = [], 0
        for match in [*self.chat[src].regex.finditer(text), None]:
            for sentence in SENTENCE_END.split(text[at : match.start() if match else len(text)]):
                sentence = sentence.strip(" ,，~")
                if not re.search(r"\w", sentence):
                    continue
                term = self.terms[src].regex.fullmatch(sentence)
                row = self.terms[src].row(term) if term else None
                parts.append((row, None) if row and row.get("kind") != "keep" else (None, sentence))
            if match:
                parts.append((self.chat[src].row(match), None))
                at = match.end()
        return parts or [(dict.fromkeys(LANGS, text), None)]

    def expand(self, text, src):
        """모델이 모르는 유저 표현을 풀어 쓴다."""
        return self.phrase[src].regex.sub(lambda m: self.phrase[src].row(m)["plain"], text)

    def mask(self, text, src):
        """용어와 금액을 기호로 바꾼다. slots에는 원래 말과 언어별 고정 번역이 들어간다."""
        slots = []

        def keep(word, values):
            slots.append({"word": word, "values": values})
            return MARK.format(len(slots) - 1)

        def replace(match):
            if match["amount"]:
                value = self.parse_amount(match["amount"], src)
                return keep(match[0], {lang: format_amount(value, lang) + (
                    ("" if lang in CHINESE else " ") + self.meso[lang] if match["currency"] else "") for lang in LANGS})
            row = self.terms[src].row(match)
            return match[0] if row.get("kind") == "keep" else keep(match[0], row)

        both = re.compile(rf"(?P<amount>{self.amount[src].pattern})|{self.terms[src].source}", re.IGNORECASE)
        return both.sub(replace, text), slots

    def reshape(self, masked, src):
        """거래 글의 '收 + 용어'처럼 용어와 함께 나올 때만 뜻이 정해지는 말을 풀어 쓴다."""
        for pattern, plain in self.shape[src]:
            masked = pattern.sub(plain, masked)
        return masked

    @staticmethod
    def unmask(text, slots, tgt):
        """기호를 고정 번역으로 되돌린다. 기호가 빠지거나 겹치면 None."""
        for i, slot in enumerate(slots):
            value = slot["values"][tgt]
            mark = re.compile(re.escape(MARK.format(i)) + r"([을를은는이가과와](?![가-힣]))?", re.IGNORECASE)
            if len(mark.findall(text)) != 1:
                return None
            text = mark.sub(lambda m: value + (fix_josa(value, m[1]) if m[1] and tgt == "ko" else m[1] or ""), text)
        if tgt in CHINESE:
            text = re.sub(r"(?<=[一-鿿]) +| +(?=[一-鿿，。？！])", "", text)
        return text[:1].upper() + text[1:] if tgt == "en" else text

    def between_chinese(self, text, src, tgt):
        """번체와 간체 사이는 모델 없이 글자, 용어, 은어만 바꾼다."""
        chat = self.chat[src]
        slots = []

        def keep(match):
            slots.append({"values": chat.row(match)})
            return f"Y{len(slots) - 1}Y"

        masked, terms = self.mask(chat.regex.sub(keep, text), src)
        out = self.unmask(CONVERT[tgt](masked), terms, tgt)
        for i, slot in enumerate(slots):
            out = out.replace(f"Y{i}Y", slot["values"][tgt])
        return out
