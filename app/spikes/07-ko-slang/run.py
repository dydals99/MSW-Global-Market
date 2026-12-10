"""한국어 게임 은어가 든 채팅을 05-vllm과 같은 방식(사전 + Gemma 4 E2B)으로 번역해 본다.

python run.py before   # 은어를 사전에 넣기 전
python run.py after    # 넣은 뒤

Ollama(gemma4:e2b-it-qat)가 켜져 있어야 한다.
"""

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "05-vllm"))

from bench import Llm, translate  # noqa: E402
from glossary import Glossary  # noqa: E402


def main():
    name = sys.argv[1]
    sys.stdout.reconfigure(encoding="utf-8")
    glossary, engine = Glossary(), Llm("ollama")
    rows = []
    for item in json.loads((HERE / "terms.json").read_text(encoding="utf-8"))["terms"]:
        text, lang = item["sentence"], item.get("lang", "ko")
        outputs, _ = translate(engine, glossary, {"id": item["term"], "text": text, "lang": lang})
        row = {"term": item["term"], "lang": lang, "text": text, "modelInput": glossary.expand(text, lang)}
        row |= {out["tgt"]: out["output"] for out in outputs}
        rows.append(row)
        print(item["term"], text, "|", " | ".join(f"{k}: {row[k]}" for k in ("ko", "en", "zhTw") if k in row))
    (HERE / "results").mkdir(exist_ok=True)
    (HERE / "results" / f"{name}.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
