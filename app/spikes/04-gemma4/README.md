# 04-gemma4: Gemma 4 E2B로 채팅 번역

Gemma 4 E2B를 [03-glossary](../03-glossary/README.md)와 같은 문장, 같은 용어집으로 재서 MADLAD-400 3B와 비교한다. 결과와 결론은 [docs/validation.md](../../../docs/validation.md)에 있다.

| 파일 | 역할 |
| --- | --- |
| `bench.py` | 용어집이 있을 때와 없을 때의 지연, 동시 처리량, 번역문 비교 |
| `judgments.json` | 통과 기준과 실패 목록 |
| `results/` | 측정값과 번역문 전체 |

문장, 용어집, 기호 처리 코드는 `03-glossary`의 것을 그대로 읽는다. `dev` 10문장으로 프롬프트를 고정한 뒤 `test` 24문장을 쟀다.

## 실행

Python 환경은 `03-glossary`의 `requirements.txt`와 같다. 모델은 `ollama pull gemma4:e2b-it-qat`로 받는다(4.3GB, Apache 2.0).

Ollama를 동시 요청 16개로 켠다(PowerShell).

```
$env:OLLAMA_NUM_PARALLEL=16; $env:OLLAMA_CONTEXT_LENGTH=1024; ollama serve
```

GPU 메모리를 정확히 재려면 `ollama stop gemma4:e2b-it-qat`로 모델을 내린 뒤 실행한다.

```
cd app/spikes/04-gemma4
..\03-glossary\.venv\Scripts\python bench.py --set test
```

OpenAI 호환 API만 쓰므로 `--url`, `--model`, `--server vllm`을 바꾸면 vLLM도 잴 수 있게 만들었다. vLLM으로는 아직 실행하지 않았다.
