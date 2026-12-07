# 03-glossary: 번역 전용 모델에 게임 용어집 붙이기

한국어·중국어(번체)·영어 채팅에서, 메모리에 올린 용어집이 번역 전용 모델의 약점을 얼마나 메우는지 잰다. 결과와 결론은 [docs/validation.md](../../../docs/validation.md)에 있다.

| 파일 | 역할 |
| --- | --- |
| `glossary.json` | 용어 19개와 언어별 은어 |
| `glossary.py` | 은어 바로 번역, 용어·금액을 기호로 바꾸고 되돌리기 |
| `bench.py` | 용어집이 있을 때와 없을 때의 지연, 처리량, 번역문 비교 |
| `sentences.json` | `dev`는 규칙을 다듬을 때 쓴 10문장, `test`는 규칙을 고정한 뒤 잰 24문장 |
| `judgments.json` | `test` 번역문의 통과 기준과 실패 목록 |
| `results/` | 측정값과 번역문 전체 |

중국어 용어는 초안이다. 보스 이름 殘暴炎魔, 闇黑龍王, 皮卡啾가 대만에서 쓰인다는 것만 웹 검색으로 확인했다. 한국어 이름과의 짝과 나머지 용어는 대만 서버 자료로 확인해야 한다.

## 실행

모델은 [02-translate](../02-translate/README.md)와 같은 것을 `app/models/`에 받아 쓴다. GPU 메모리를 정확히 재려면 모델을 하나씩 실행한다.

```
cd app/spikes/03-glossary
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python bench.py madlad400-3b
.venv\Scripts\python bench.py m2m100-1.2b --device cpu
```
