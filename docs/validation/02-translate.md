# 02-translate: 오픈소스 모델로 채팅 번역

[검증 목록](../validation.md) · [프로젝트 소개](../../README.md)

> 번역 전용 모델 3종은 시험한 게임 표현 6개를 모두 잘못 옮겼다. 다음 실험에서 게임 용어집을 추가했다.

## 코드

- [`app/spikes/02-translate/`](../../app/spikes/02-translate/) (실행 방법은 폴더의 README, 번역문 전체는 `results/`)

## 목적

- 외부 API 없이 직접 돌리는 모델로 목표 2초 안에 번역할 수 있는지 확인한다.
- 5개 언어, 게임 용어, 은어의 번역 품질을 비교해 모델을 정한다.
- GPU 한 대가 감당하는 메시지 수를 잰다.

## 방법

- 시험 문장 20개(한국어 14, 영어 2, 일본어 2, 독일어 1, 태국어 1)를 각각 나머지 4개 언어로 번역한다.
- 지연은 메시지 하나를 4개 언어로 옮기는 시간이다. 문장마다 10회씩 200회를 잰다.
- 처리량은 메시지 64개를 묶어서 잰다.
- 번역 전용 모델은 원문 길이에 비례해 출력 길이를 제한한다. 제한이 없을 때 MADLAD가 같은 말을 반복해 한 건에 3.5초가 걸렸다.

## 결과

- 측정일: 2026-12-07
- 환경: RTX 5060 Ti 8GB, Ryzen 7 9700X, CTranslate2 4.9.2(int8_float16)

| 모델 | 지연 중앙값 | 지연 p95 | 초당 메시지 | GPU 메모리 |
| --- | --- | --- | --- | --- |
| MADLAD-400 3B (beam 4) | 241ms | 857ms | 20.0 | 6.3GB |
| M2M-100 1.2B (beam 4) | 153ms | 489ms | 43.2 | 2.4GB |
| NLLB-200 1.3B (beam 4) | 135ms | 510ms | 41.3 | 2.9GB |

beam 1은 조금 더 빠르지만(NLLB 중앙값 118ms, 초당 63.8건) 아래의 품질 문제는 같았다.

게임 용어·은어가 든 한국어 6문장의 영어 번역:

| 원문 | MADLAD-400 | NLLB-200 |
| --- | --- | --- |
| 350만 메소에 팔아요. | It's 3.5 million pesos. | Sell it to 3.5 million people. |
| 자쿰 같이 잡으실 분 두 명 구해요. | I need two people to catch him with me. | I need two of you to catch up with me. |
| 주문서 실패해서 장비가 파괴됐어요. | The order failed and the equipment was destroyed. | The order failed and the equipment was destroyed. |
| 자쿰 ㄱㄱ | Yeah, yeah, yeah. | What is it? |
| ㄱㄷ 물약 사고 감 | I'm afraid of a drug accident. | How to Stop a Water Pill Accident |
| ㅇㅈ ㅋㅋㅋ | I don't know. | Oh, my God. |

- 번역 전용 모델 3종은 6문장 모두 뜻이 틀렸다(M2M-100 포함).
- 번역 전용 모델의 용어를 기호로 바꿔 보호하는 방식은 기호와 모델에 따라 20건 중 0\~20건이 살아남았다. `X0X` 기호가 가장 나았다(beam 4에서 M2M-100 20건, NLLB 18건, MADLAD 12건).

## 한계

- 문장이 20개뿐이고 품질은 Claude가 번역문을 읽고 판단했다. 일본어·독일어·태국어는 원어민 확인이 필요하다.
- 번역 전용 모델에는 은어 풀이를 주지 않았다.

## 결론

- **번역 전용 모델 3종은 그대로는 쓰지 않는다.** 빠르지만 거래와 파티 모집의 뜻이 바뀐다.
- 원문을 먼저 띄우고 번역이 오면 교체하는 UI, 번역 실패 때 원문 유지가 반드시 필요하다.
- 다음은 언어를 3개로 줄이고 번역 전용 모델에 용어집을 붙여 다시 확인한다. → [03-glossary](03-glossary.md)

---

**관련 검증** · [용어집 적용 효과](03-glossary.md) · [실제 사전과 추론 환경 비교](05-vllm.md)
