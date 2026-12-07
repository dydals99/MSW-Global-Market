"""메모리에 올린 용어집으로 번역 모델의 앞뒤를 처리한다.

1. 은어는 사전으로 바로 옮긴다. 은어와 용어뿐인 메시지는 모델을 쓰지 않는다.
2. 나머지 문장의 용어와 금액은 기호로 바꿔 모델에 넘기고, 번역문에서 되돌린다.
"""

import re

LANGS = ["ko", "zh", "en"]
MARK = "X{}X"
UNITS = {"천만": 10**7, "백만": 10**6, "천": 10**3, "만": 10**4, "억": 10**8,
         "千萬": 10**7, "百萬": 10**6, "萬": 10**4, "億": 10**8, "k": 10**3, "m": 10**6, "b": 10**9}
NUMBER = r"\d[\d,]*(?:\.\d+)?"
AMOUNT = {
    "ko": rf"{NUMBER}\s?(?:억|천만|백만|만|천)(?:\s?{NUMBER}\s?(?:천만|백만|만|천))*",
    "zh": rf"{NUMBER}\s?(?:億|千萬|百萬|萬)(?:\s?{NUMBER}\s?(?:千萬|百萬|萬))*",
    "en": rf"\b{NUMBER}\s?[kmb]\b",
}
UNIT_PATTERN = re.compile(rf"({NUMBER})\s?({'|'.join(sorted(UNITS, key=len, reverse=True))})")
SENTENCE_END = re.compile(r"(?<=[.!?])\s+|(?<=[。！？])")
JOSA = {"을": "을를", "를": "을를", "은": "은는", "는": "은는", "이": "이가", "가": "이가", "과": "과와", "와": "과와"}


def parse_amount(text):
    return round(sum(float(n.replace(",", "")) * UNITS[unit] for n, unit in UNIT_PATTERN.findall(text.lower())))


def format_amount(value, lang):
    if lang == "en":
        return f"{value:,}"
    eok, rest = divmod(value, 10**8)
    man, ones = divmod(rest, 10**4)
    units = "억만" if lang == "ko" else "億萬"
    parts = [f"{eok}{units[0]}" if eok else "", f"{man}{units[1]}" if man else "", str(ones) if ones else ""]
    return (" " if lang == "ko" else "").join(filter(None, parts)) or "0"


def fix_josa(term, josa):
    """모델은 기호 뒤의 조사를 아무거나 고르므로 용어의 받침에 맞춘다."""
    code = ord(term[-1]) - 0xAC00
    if josa not in JOSA or not 0 <= code < 11172:
        return josa
    return JOSA[josa][0 if code % 28 else 1]


class Glossary:
    """서버가 켜질 때 한 번 만들고 계속 쓴다."""

    def __init__(self, data):
        self.slang = data["slang"]
        self.terms = {lang: {t[lang].lower(): t for t in data["terms"]} for lang in LANGS}
        self.chat, self.inline, self.whole, self.pattern = {}, {}, {}, {}
        for lang in LANGS:
            inline = [word for word, row in self.slang[lang].items() if "plain" in row]
            chat = self.any_of([word for word in self.slang[lang] if word not in inline], lang)
            terms = self.any_of(self.terms[lang], lang)
            currency = self.any_of([word for word, t in self.terms[lang].items() if t.get("currency")], lang)
            self.chat[lang] = re.compile(f"({chat})", re.IGNORECASE)
            self.inline[lang] = re.compile(self.any_of(inline, lang), re.IGNORECASE) if inline else None
            self.whole[lang] = re.compile(terms, re.IGNORECASE)
            self.pattern[lang] = re.compile(
                rf"(?P<amount>{AMOUNT[lang]})(?:\s?(?P<currency>{currency}))?|(?P<term>{terms})", re.IGNORECASE)

    @staticmethod
    def any_of(words, lang):
        """긴 단어부터 찾는다. 영어는 단어 단위와 복수형까지, ㅋㅋㅋ 같은 반복은 하나로 본다."""
        parts = []
        for word in sorted(words, key=len, reverse=True):
            if word in ("ㅋㅋ", "ㅎㅎ", "ㅠㅠ"):
                parts.append(word[0] + "{2,}")
            elif lang == "zh" and word.isascii():
                parts.append(rf"(?<![A-Za-z0-9]){re.escape(word)}(?![A-Za-z0-9])")
            else:
                parts.append(rf"\b{re.escape(word)}s?\b" if lang == "en" else re.escape(word))
        return "|".join(parts)

    @staticmethod
    def look_up(table, word):
        word = word if word in table else word.lower()
        for key in (word, word.upper(), word[:-1], word[:2]):
            if key in table:
                return table[key]
        raise KeyError(word)

    def split(self, text, src, tgt):
        """메시지를 (사전 번역, None) 또는 (None, 모델에 넘길 문장) 조각으로 나눈다."""
        parts = []
        for i, piece in enumerate(self.chat[src].split(text)):
            if i % 2:
                parts.append((self.look_up(self.slang[src], piece)[tgt], None))
                continue
            for sentence in SENTENCE_END.split(piece):
                sentence = sentence.strip(" ,~")
                if not re.search(r"\w", sentence):
                    continue
                if self.whole[src].fullmatch(sentence):
                    parts.append((self.look_up(self.terms[src], sentence)[tgt], None))
                else:
                    parts.append((None, sentence))
        return parts or [(text, None)]

    def mask(self, text, src, tgt, marks=True):
        """용어와 금액을 기호로 바꾼다. marks가 False면 기호 대신 고정 번역을 바로 넣는다."""
        if self.inline[src]:
            text = self.inline[src].sub(lambda m: self.look_up(self.slang[src], m[0])["plain"], text)
        values = []

        def replace(match):
            if match["amount"]:
                value = format_amount(parse_amount(match["amount"]), tgt)
                if match["currency"]:
                    value += ("" if tgt == "zh" else " ") + self.look_up(self.terms[src], match["currency"])[tgt]
            else:
                value = self.look_up(self.terms[src], match["term"])[tgt]
            values.append(value)
            return MARK.format(len(values) - 1) if marks else value

        return self.pattern[src].sub(replace, text), values

    @staticmethod
    def unmask(text, values, tgt):
        """기호를 고정 번역으로 되돌린다. 기호가 빠지거나 겹치면 None."""
        for i, value in enumerate(values):
            mark = re.compile(re.escape(MARK.format(i)) + r"([을를은는이가과와](?![가-힣]))?", re.IGNORECASE)
            if len(mark.findall(text)) != 1:
                return None
            text = mark.sub(lambda m: value + (fix_josa(value, m[1]) if m[1] and tgt == "ko" else m[1] or ""), text)
        if tgt == "zh":
            text = re.sub(r"(?<=[一-鿿]) +| +(?=[一-鿿，。？！])", "", text)
        return text[:1].upper() + text[1:] if tgt == "en" else text
