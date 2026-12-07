# 02-translate: 오픈소스 모델로 채팅 번역

외부 API 없이 직접 돌리는 모델로 게임 채팅을 번역할 때의 지연, 처리량, 품질을 비교한다. 결과와 결론은 [docs/validation.md](../../../docs/validation.md)에 있다.

| 파일 | 역할 |
| --- | --- |
| `sentences.json` | 시험 문장 20개와 용어 기호 시험 문장 5개 |
| `glossary.json` | 용어 4개, 은어 6개의 시험용 사전. 공식 번역 명칭인지는 확인하지 않았다 |
| `bench.py` | 번역 전용 모델 3종 (CTranslate2) |
| `bench_llm.py` | 로컬 LLM (Ollama). 사전을 프롬프트로 준다 |
| `results/` | 측정값과 번역문 전체 |

## 준비

Windows, Python 3.12, NVIDIA GPU 기준이다.

```
cd app/spikes/02-translate
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

아래 저장소의 파일을 `app/models/<폴더>`에 받는다. 모델은 Git에 올리지 않는다.

| 폴더 | Hugging Face 저장소 | 리비전 | 크기 | 라이선스 |
| --- | --- | --- | --- | --- |
| `madlad400-3b` | `Nextcloud-AI/madlad400-3b-mt-ct2-int8` | `aa32bbd` | 3.0GB | Apache 2.0 |
| `m2m100-1.2b` | `jncraton/m2m100_1.2B-ct2-int8` | `e50078d` | 1.3GB | MIT |
| `nllb-1.3b` | `OpenNMT/nllb-200-distilled-1.3B-ct2-int8` | `70f572a` | 1.4GB | CC-BY-NC 4.0 (비상업) |

로컬 LLM은 `ollama pull gemma3:4b`로 받는다. Gemma 이용약관을 따른다.

## 실행

```
.venv\Scripts\python bench.py --beam 1
.venv\Scripts\python bench.py --beam 4
```

동시 요청을 재려면 Ollama를 `OLLAMA_NUM_PARALLEL=8`로 켠다.

```
.venv\Scripts\python bench_llm.py --glossary matched
.venv\Scripts\python bench_llm.py --glossary all
.venv\Scripts\python bench_llm.py --glossary none
```

GPU를 함께 쓰면 수치가 달라지므로 한 번에 하나씩 실행한다.
