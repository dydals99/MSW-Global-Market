"""오픈소스 번역 모델의 지연, 처리량, 번역 결과를 비교한다.

python bench.py                      모든 모델
python bench.py madlad400-3b --beam 4
"""

import argparse
import ctypes
import json
import statistics
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODELS_DIR = HERE.parents[1] / "models"
LANGS = ["ko", "en", "ja", "de", "th"]
WARMUP_ROUNDS = 3
LATENCY_ROUNDS = 10
THROUGHPUT_MESSAGES = 256
BATCH_MESSAGES = [1, 8, 32, 64]
MAX_SEQUENCES = 64  # GPU에 한 번에 올리는 문장 수. 넘으면 나눠서 처리한다
PLACEHOLDERS = {"<T0>": "<T{}>", "[0]": "[{}]", "X0X": "X{}X"}


def load_cuda_libraries():
    """pip로 설치한 cuBLAS를 CTranslate2가 찾을 수 있게 미리 불러온다."""
    for base in map(Path, sys.path):
        for dll in sorted((base / "nvidia" / "cublas" / "bin").glob("*.dll")):
            if dll.name.startswith("cublas"):
                ctypes.WinDLL(str(dll))


class Madlad:
    """원문 앞에 <2언어> 토큰을 붙여 목표 언어를 정한다."""

    def __init__(self, path):
        import sentencepiece

        self.sp = sentencepiece.SentencePieceProcessor(str(path / "spiece.model"))

    def encode(self, text, src, tgt):
        return self.sp.encode(f"<2{tgt}> {text}", out_type=str) + ["</s>"], None

    def decode(self, tokens):
        return self.sp.decode(tokens)


class M2M100:
    """원문 언어는 입력의 첫 토큰, 목표 언어는 출력의 첫 토큰으로 정한다."""

    def __init__(self, path):
        import sentencepiece

        self.sp = sentencepiece.SentencePieceProcessor(str(path / "sentencepiece.bpe.model"))

    def encode(self, text, src, tgt):
        return [f"__{src}__"] + self.sp.encode(text, out_type=str) + ["</s>"], [f"__{tgt}__"]

    def decode(self, tokens):
        return self.sp.decode(tokens[1:])


class Nllb:
    CODES = {"ko": "kor_Hang", "en": "eng_Latn", "ja": "jpn_Jpan", "de": "deu_Latn", "th": "tha_Thai"}

    def __init__(self, path):
        from tokenizers import Tokenizer

        self.tok = Tokenizer.from_file(str(path / "tokenizer.json"))

    def encode(self, text, src, tgt):
        pieces = self.tok.encode(text, add_special_tokens=False).tokens
        return [self.CODES[src]] + pieces + ["</s>"], [self.CODES[tgt]]

    def decode(self, tokens):
        ids = [self.tok.token_to_id(t) for t in tokens[1:]]
        return self.tok.decode([i for i in ids if i is not None])


MODELS = {"madlad400-3b": Madlad, "m2m100-1.2b": M2M100, "nllb-1.3b": Nllb}


class Engine:
    def __init__(self, name, compute_type, beam):
        import ctranslate2

        path = MODELS_DIR / name
        self.adapter = MODELS[name](path)
        self.translator = ctranslate2.Translator(str(path), device="cuda", compute_type=compute_type)
        self.beam = beam

    def translate(self, jobs):
        """jobs: (문장, 원문 언어, 목표 언어) 목록. 한 번에 묶어 번역한다."""
        encoded = [self.adapter.encode(*job) for job in jobs]
        prefixes = [prefix for _, prefix in encoded]
        sources = [source for source, _ in encoded]
        # 모델이 같은 말을 반복하며 멈추지 않을 때가 있어 원문 길이에 맞춰 출력을 끊는다.
        max_length = 2 * max(map(len, sources)) + 10
        results = self.translator.translate_batch(
            sources,
            target_prefix=prefixes if prefixes[0] else None,
            beam_size=self.beam,
            max_decoding_length=max_length,
            max_batch_size=MAX_SEQUENCES,
        )
        return [self.adapter.decode(r.hypotheses[0]).strip() for r in results]


def jobs_for(message):
    """메시지 하나를 나머지 네 언어로 번역하는 작업 목록."""
    return [(message["text"], message["lang"], tgt) for tgt in LANGS if tgt != message["lang"]]


def percentile(values, q):
    return sorted(values)[min(len(values) - 1, int(len(values) * q))]


def gpu_used_mb():
    import pynvml

    pynvml.nvmlInit()
    return pynvml.nvmlDeviceGetMemoryInfo(pynvml.nvmlDeviceGetHandleByIndex(0)).used / 2**20


def measure(name, data, compute_type, beam):
    before_mb = gpu_used_mb()
    started = time.perf_counter()
    engine = Engine(name, compute_type, beam)
    load_s = time.perf_counter() - started
    messages = data["messages"]
    for _ in range(WARMUP_ROUNDS):
        for message in messages:
            engine.translate(jobs_for(message))

    latencies = {m["id"]: [] for m in messages}
    for _ in range(LATENCY_ROUNDS):
        for message in messages:
            started = time.perf_counter()
            engine.translate(jobs_for(message))
            latencies[message["id"]].append((time.perf_counter() - started) * 1000)
    flat = [ms for values in latencies.values() for ms in values]

    throughput = {}
    for size in BATCH_MESSAGES:
        stream = [messages[i % len(messages)] for i in range(THROUGHPUT_MESSAGES)]
        batch_ms = []
        started = time.perf_counter()
        for i in range(0, len(stream), size):
            batch_started = time.perf_counter()
            engine.translate([job for m in stream[i : i + size] for job in jobs_for(m)])
            batch_ms.append((time.perf_counter() - batch_started) * 1000)
        total_s = time.perf_counter() - started
        throughput[size] = {
            "messagesPerSecond": round(len(stream) / total_s, 1),
            "batchMsMax": round(max(batch_ms), 1),
        }
    used_mb = gpu_used_mb() - before_mb

    translations = []
    for message in messages:
        jobs = jobs_for(message)
        outputs = dict(zip([job[2] for job in jobs], engine.translate(jobs)))
        translations.append({**message, "outputs": outputs})

    placeholders = {}
    for label, pattern in PLACEHOLDERS.items():
        rows = []
        for item in data["terms"]:
            marks = [pattern.format(i) for i in range(len(item["terms"]))]
            text = item["text"].format(*marks)
            jobs = [(text, "ko", tgt) for tgt in LANGS if tgt != "ko"]
            for (_, _, tgt), output in zip(jobs, engine.translate(jobs)):
                rows.append({
                    "id": item["id"], "tgt": tgt, "input": text, "output": output,
                    "kept": all(output.count(mark) == 1 for mark in marks),
                })
        placeholders[label] = {"kept": sum(r["kept"] for r in rows), "total": len(rows), "rows": rows}

    return {
        "model": name, "computeType": compute_type, "beam": beam,
        "loadSeconds": round(load_s, 1), "gpuMemoryMb": round(used_mb),
        "latencyMs": {
            "p50": round(statistics.median(flat), 1),
            "p95": round(percentile(flat, 0.95), 1),
            "max": round(max(flat), 1),
            "byMessage": {k: round(statistics.median(v), 1) for k, v in latencies.items()},
        },
        "throughput": throughput, "placeholders": placeholders, "translations": translations,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("models", nargs="*", metavar="model", help=", ".join(MODELS))
    parser.add_argument("--compute-type", default="int8_float16")
    parser.add_argument("--beam", type=int, default=1)
    args = parser.parse_args()
    unknown = set(args.models) - set(MODELS)
    if unknown:
        parser.error(f"unknown model: {', '.join(sorted(unknown))}")

    sys.stdout.reconfigure(encoding="utf-8")
    load_cuda_libraries()
    data = json.loads((HERE / "sentences.json").read_text(encoding="utf-8"))
    results_dir = HERE / "results"
    results_dir.mkdir(exist_ok=True)
    for name in args.models or MODELS:
        result = measure(name, data, args.compute_type, args.beam)
        out = results_dir / f"{name}-beam{args.beam}.json"
        out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        latency = result["latencyMs"]
        print(f"\n{name} ({args.compute_type}, beam {args.beam}) GPU {result['gpuMemoryMb']}MB, load {result['loadSeconds']}s")
        print(f"  latency p50 {latency['p50']}ms  p95 {latency['p95']}ms  max {latency['max']}ms")
        for size, row in result["throughput"].items():
            print(f"  batch {size:>2} messages: {row['messagesPerSecond']} msg/s, slowest batch {row['batchMsMax']}ms")
        for label, row in result["placeholders"].items():
            print(f"  placeholder {label}: {row['kept']}/{row['total']} kept")
        print(f"  -> {out.relative_to(HERE)}", flush=True)


if __name__ == "__main__":
    main()
