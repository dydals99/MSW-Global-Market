"""번역 전용 모델에 용어집을 붙였을 때의 지연, 처리량, 번역 결과를 비교한다.

python bench.py madlad400-3b m2m100-1.2b --device cuda
"""

import argparse
import ctypes
import json
import statistics
import sys
import time
from collections import Counter
from pathlib import Path

from glossary import LANGS, Glossary

HERE = Path(__file__).resolve().parent
MODELS_DIR = HERE.parents[1] / "models"
ROUNDS = 10
THROUGHPUT_MESSAGES = {"cuda": 256, "cpu": 64}


def load_cuda_libraries():
    for base in map(Path, sys.path):
        for dll in sorted((base / "nvidia" / "cublas" / "bin").glob("cublas*.dll")):
            ctypes.WinDLL(str(dll))


class Madlad:
    CODES = {"ko": "ko", "zh": "zh_Hant", "en": "en"}

    def __init__(self, path):
        import sentencepiece

        self.sp = sentencepiece.SentencePieceProcessor(str(path / "spiece.model"))

    def encode(self, text, src, tgt):
        return self.sp.encode(f"<2{self.CODES[tgt]}> {text}", out_type=str) + ["</s>"], None

    def decode(self, tokens, tgt):
        return self.sp.decode(tokens)


class M2M100:
    """번체를 따로 지원하지 않아 중국어 결과를 대만 번체로 변환한다."""

    def __init__(self, path):
        import opencc
        import sentencepiece

        self.sp = sentencepiece.SentencePieceProcessor(str(path / "sentencepiece.bpe.model"))
        self.to_taiwan = opencc.OpenCC("s2twp")

    def encode(self, text, src, tgt):
        return [f"__{src}__"] + self.sp.encode(text, out_type=str) + ["</s>"], [f"__{tgt}__"]

    def decode(self, tokens, tgt):
        text = self.sp.decode(tokens[1:])
        return self.to_taiwan.convert(text) if tgt == "zh" else text


class Nllb:
    CODES = {"ko": "kor_Hang", "zh": "zho_Hant", "en": "eng_Latn"}

    def __init__(self, path):
        from tokenizers import Tokenizer

        self.tok = Tokenizer.from_file(str(path / "tokenizer.json"))

    def encode(self, text, src, tgt):
        pieces = self.tok.encode(text, add_special_tokens=False).tokens
        return [self.CODES[src]] + pieces + ["</s>"], [self.CODES[tgt]]

    def decode(self, tokens, tgt):
        ids = [self.tok.token_to_id(t) for t in tokens[1:]]
        return self.tok.decode([i for i in ids if i is not None])


MODELS = {"madlad400-3b": Madlad, "m2m100-1.2b": M2M100, "nllb-1.3b": Nllb}


class Engine:
    def __init__(self, name, device, beam):
        import ctranslate2

        self.adapter = MODELS[name](MODELS_DIR / name)
        self.beam = beam
        self.translator = ctranslate2.Translator(
            str(MODELS_DIR / name), device=device, compute_type="int8_float16" if device == "cuda" else "int8",
            intra_threads=8)

    def translate(self, jobs):
        if not jobs:
            return []
        encoded = [self.adapter.encode(*job) for job in jobs]
        sources = [source for source, _ in encoded]
        results = self.translator.translate_batch(
            sources, target_prefix=[p for _, p in encoded] if encoded[0][1] else None,
            beam_size=self.beam, max_decoding_length=2 * max(map(len, sources)) + 10, max_batch_size=64)
        return [self.adapter.decode(r.hypotheses[0], job[2]).strip() for r, job in zip(results, jobs)]


def gpu_used_mb():
    import pynvml

    pynvml.nvmlInit()
    return pynvml.nvmlDeviceGetMemoryInfo(pynvml.nvmlDeviceGetHandleByIndex(0)).used / 2**20


def translate_raw(engine, messages):
    """용어집 없이 문장을 그대로 모델에 넘긴다."""
    rows = [{"id": m["id"], "src": m["lang"], "tgt": tgt, "text": m["text"]}
            for m in messages for tgt in LANGS if tgt != m["lang"]]
    for row, output in zip(rows, engine.translate([(r["text"], r["src"], r["tgt"]) for r in rows])):
        row["output"] = output
    return rows


def translate_with_glossary(engine, glossary, messages):
    """모델이 필요한 조각만 한 번에 번역한다. 기호가 사라진 조각은 고정 번역을 직접 넣어 한 번 더 번역한다."""
    rows, pieces = [], []
    for m in messages:
        for tgt in (lang for lang in LANGS if lang != m["lang"]):
            row = {"id": m["id"], "src": m["lang"], "tgt": tgt, "text": m["text"], "route": "dictionary", "parts": []}
            for fixed, sentence in glossary.split(m["text"], m["lang"], tgt):
                part = {"output": fixed}
                if sentence:
                    part["input"], part["values"] = glossary.mask(sentence, m["lang"], tgt)
                    part["sentence"], row["route"] = sentence, "model"
                    pieces.append((row, part))
                row["parts"].append(part)
            rows.append(row)

    raws = engine.translate([(part["input"], row["src"], row["tgt"]) for row, part in pieces])
    retry = []
    for (row, part), raw in zip(pieces, raws):
        part["raw"], part["output"] = raw, glossary.unmask(raw, part["values"], row["tgt"])
        if part["output"] is None:
            part["retryInput"], _ = glossary.mask(part["sentence"], row["src"], row["tgt"], marks=False)
            row["route"] = "retry"
            retry.append((row, part))
    raws = engine.translate([(part["retryInput"], row["src"], row["tgt"]) for row, part in retry])
    for (row, part), raw in zip(retry, raws):
        part["retryRaw"] = raw
        if all(value.lower() in raw.lower() for value in part["values"]):
            part["output"] = raw

    for row in rows:
        outputs = [part["output"] for part in row["parts"]]
        row["output"] = None if None in outputs else " ".join(outputs)
        if row["output"] is None:
            row["route"] = "original"  # 용어를 지키지 못하면 원문을 보여 준다
    return rows


def measure(name, device, beam, glossary, messages):
    before_mb = gpu_used_mb()
    engine = Engine(name, device, beam)
    modes = {
        "raw": lambda batch: translate_raw(engine, batch),
        "glossary": lambda batch: translate_with_glossary(engine, glossary, batch),
    }
    result = {"model": name, "device": device, "beam": beam, "modes": {}}
    stream = [messages[i % len(messages)] for i in range(THROUGHPUT_MESSAGES[device])]
    for mode, translate in modes.items():
        for message in messages * 2:
            translate([message])
        times = []
        for message in messages * ROUNDS:
            started = time.perf_counter()
            translate([message])
            times.append((time.perf_counter() - started) * 1000)
        started = time.perf_counter()
        for i in range(0, len(stream), 32):
            translate(stream[i : i + 32])
        rate = len(stream) / (time.perf_counter() - started)
        rows = translate(messages)
        result["modes"][mode] = {
            "p50Ms": round(statistics.median(times), 1), "p95Ms": round(sorted(times)[int(len(times) * 0.95)], 1),
            "messagesPerSecond": round(rate, 1), "routes": Counter(r.get("route", "model") for r in rows), "rows": rows,
        }
    result["gpuMemoryMb"] = round(gpu_used_mb() - before_mb) if device == "cuda" else 0

    started = time.perf_counter()
    for _ in range(100):
        for m in messages:
            for tgt in (lang for lang in LANGS if lang != m["lang"]):
                for _, sentence in glossary.split(m["text"], m["lang"], tgt):
                    if sentence:
                        glossary.mask(sentence, m["lang"], tgt)
    result["glossaryMsPerMessage"] = round((time.perf_counter() - started) * 1000 / 100 / len(messages), 3)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("models", nargs="+", choices=list(MODELS))
    parser.add_argument("--device", choices=["cuda", "cpu"], default="cuda")
    parser.add_argument("--beam", type=int, default=4)
    parser.add_argument("--set", choices=["dev", "test"], default="test")
    args = parser.parse_args()

    sys.stdout.reconfigure(encoding="utf-8")
    if args.device == "cuda":
        load_cuda_libraries()
    glossary = Glossary(json.loads((HERE / "glossary.json").read_text(encoding="utf-8")))
    messages = json.loads((HERE / "sentences.json").read_text(encoding="utf-8"))[args.set]
    (HERE / "results").mkdir(exist_ok=True)
    for name in args.models:
        result = measure(name, args.device, args.beam, glossary, messages)
        out = HERE / "results" / f"{args.set}-{name}-{args.device}-beam{args.beam}.json"
        out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"\n{name} {args.device} beam{args.beam} GPU {result['gpuMemoryMb']}MB, "
              f"glossary {result['glossaryMsPerMessage']}ms/message")
        for mode, row in result["modes"].items():
            print(f"  {mode:8} p50 {row['p50Ms']}ms p95 {row['p95Ms']}ms {row['messagesPerSecond']} msg/s "
                  f"{dict(row['routes'])}", flush=True)


if __name__ == "__main__":
    main()
