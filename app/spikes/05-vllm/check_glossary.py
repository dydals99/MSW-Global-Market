"""dev 문장이 사전 처리를 어떻게 거치는지 모델 없이 보여 준다."""

import json
import sys
from pathlib import Path

from glossary import CHINESE, LANGS, Glossary

sys.stdout.reconfigure(encoding="utf-8")
g = Glossary()
for m in json.loads((Path(__file__).parent / "sentences.json").read_text(encoding="utf-8"))["dev"]:
    print(m["id"], m["text"])
    for fixed, sentence in g.split(m["text"], m["lang"]):
        if fixed:
            print("   사전", {lang: fixed[lang] for lang in LANGS if lang != m["lang"]})
        else:
            masked, slots = g.mask(g.expand(sentence, m["lang"]), m["lang"])
            print("   모델", g.reshape(masked, m["lang"]), [{k: s["values"][k] for k in LANGS} for s in slots])
    if m["lang"] in CHINESE:
        print("   변환", g.between_chinese(m["text"], m["lang"], *(CHINESE - {m["lang"]})))
