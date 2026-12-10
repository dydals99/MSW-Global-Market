# 07-ko-slang: 한국어 게임 줄임말을 사전으로 풀어 쓰기

게임 커뮤니티의 용어 정리 글에서 채팅에 나올 줄임말을 골라, 05-vllm과 같은 방식(용어 사전 + Gemma 4 E2B)으로 번역한다. 틀리는 말은 용어 사전에 넣고 다시 번역한다. 결과와 결론은 [docs/validation.md](../../../docs/validation.md)에 있다.

| 파일 | 역할 |
| --- | --- |
| `terms.json` | 시험한 말과 뜻, 출처, 시험 문장 63개 |
| `run.py` | 시험 문장을 번역해 `results/`에 저장한다 |
| `judgments.json` | 사전에 넣기 전(`before`), 줄임말을 넣은 뒤(`after`), 직업 이름까지 넣은 뒤(`afterJobs`), 마을 이름까지 넣은 뒤(`afterTowns`)의 판정 |
| `results/` | 번역문 전체 |

## 실행

05-vllm의 `glossary.py`와 `bench.py`를 그대로 불러 쓴다. Python 환경은 [02-translate](../02-translate/)의 `.venv`를 썼다. Ollama에 `gemma4:e2b-it-qat`가 켜져 있어야 한다.

```
..\02-translate\.venv\Scripts\python run.py after-towns
```

지금 사전으로 돌리면 `after-towns`와 같다. `before`, `after`, `after-jobs`는 각 단계의 `GameTerms.csv`, `ChatSlang.csv`, `glossary.py`로 돌린 결과다.
