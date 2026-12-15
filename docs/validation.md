# 기능별 검증 기록

[프로젝트 소개](../README.md) · [장애 보고서](auction-incidents.md) · [서버 운영 방법](server-operations.md)

각 문서에는 실험 당시의 조건과 판단을 남겼습니다. 모델 선택 과정은 02~05, 공개 월드에서의 사용 결과는 09에서 확인할 수 있습니다.

## 경매장과 거래 서버

| 검증 | 핵심 결과 |
| --- | --- |
| <a name="msw-경매장-연결-검증"></a>[Maker 경매장 연동](validation/msw-auction.md) | 판매자와 별도 API 구매자가 아이템 30개를 거래했고, 300만 메소 중 판매자가 285만 메소를 수령했다. |
| <a name="10-auction-consistency-동시-구매와-재요청-정합성"></a>[10 · 동시 구매와 중복 요청](validation/10-auction-consistency.md) | 같은 매물에 구매 100건이 몰렸을 때 한 건만 결제됐다. 혼합 거래 5,000건 후 정합성 검사도 통과했다. |
| <a name="후속-검증--sql과-인덱스-효과를-분리한-이유"></a><a name="11-auction-search-검색-인덱스와-redis-캐시"></a>[11 · 검색 인덱스와 Redis](validation/11-auction-search.md) | 매물 인덱스 2개를 유지하고 이름 GIN을 제거했다. 매물 10만 건에서 캐시 적중 시 검색 p95는 1.50~2.28ms였다. |
| <a name="12-auction-failure-거래-서버-장애와-복구"></a>[12 · 장애 대응과 복구](validation/12-auction-failure.md) | PostgreSQL·Redis 중단, 구매 중 서버 종료, Maker 재전송을 재현했다. 네 실험 모두 복구 후 정합성 검사를 통과했다. |
| [13 · 부분 판매와 재고](validation/13-stack-trades.md) | 100개에 100명이 3개씩 요청했을 때 33건만 결제되고 1개가 남았다. |
| [14 · MSW DataStorage와 외부 거래 API](validation/14-auction-storage.md) | 같은 매물에 8개 요청을 보냈다. 두 경로 모두 6건을 처리하고 2건은 잔량 부족으로 거절했다. |
| [15 · 같은 경매장 UI에서 두 저장 방식 비교](validation/15-auction-parity.md) | 지갑을 공유하는 동시 주문과 재시작 후 재요청을 검증했다. 각 경로에서 13건이 체결되고 장부 40건이 기록됐다. |
| [16 · DataStorage의 트랜잭션과 동시 변경](validation/16-datastorage-isolation.md) | 단일 키 조건부 갱신은 오래된 값을 거절했다. 두 키를 함께 저장할 때는 이전 버전명을 다시 써도 최신 값이 변경됐다. |
| [17 · DataStorage V2와 PostgreSQL](validation/17-auction-split-storage.md) | 지갑과 매물을 분리한 V2에서 독립 주문 두 건이 대기 없이 진행됐다. 두 방식 모두 체결 13건과 장부 40건이 일치했다. |
| [18 · 독립된 두 메모리 상태에서 V2 이중 판매 재현](validation/18-auction-stale.md) | 한 장비에 결제가 두 번 성공했다. 두 지갑에서 2억 메소가 빠졌지만 장부에는 1억 메소만 남았다. |
| [19 · DataStorage V3와 PostgreSQL의 거래 복구](validation/19-auction-shared.md) | 독립된 캐시 두 개와 거래 API 두 프로세스에서 확정 전후의 중단을 시험했다. 경로별로 체결 5건과 장부 14건이 일치했다. |
| [20 · 자동 재시작과 재접속 후 자산 확인](validation/20-auto-restart.md) | 로컬 거래 서버 강제 종료 후 1,351ms 만에 정상 응답했다. 동일 주문 16건을 재전송해 중복 차감 0건을 확인하고 재입장 후 잔액과 아이템을 대조했다. |

## MSW 통신

| 검증 | 핵심 결과 |
| --- | --- |
| <a name="01-http-msw에서-외부-서버로-http-post"></a>[01 · Maker HTTP 호출](validation/01-http.md) | 클라이언트의 직접 POST는 실패했다. MSW 서버를 거친 로컬 왕복은 평균 57.5ms였다. |
| <a name="08-public-http-공개-월드에서-내-pc-중계-서버까지-http-왕복"></a>[08 · 공개 월드 호출 제한과 재전송](validation/08-public-http.md) | 공개 월드에서 클라이언트 왕복은 평균 176.9ms였다. 121번째 연속 호출이 차단됐고, 응답 지연 시 같은 요청이 약 16초 간격으로 총 3회 도착했다. |

## 다국어 화면과 채팅

| 검증 | 핵심 결과 |
| --- | --- |
| <a name="06-autotranslate-msw-자동-번역을-어디까지-쓸-수-있는가"></a>[06 · 다국어 UI와 자동 번역](validation/06-autotranslate.md) | MSW 자동 번역이 적용된 언어에서는 직접 작성한 UI 번역이 표시되지 않았다. 화면에 쓰는 여섯 언어를 모두 지원 언어로 지정하기로 했다. |
| <a name="07-ko-slang-한국어-게임-줄임말을-사전으로-풀어-쓰기"></a>[07 · 한국어 줄임말과 게임 용어](validation/07-ko-slang.md) | 줄임말을 풀고 직업·마을 이름을 사전에 추가하자 통과한 문장이 63개 중 14개에서 56개로 늘었다. |
| <a name="09-chat-relay-공개-월드에서-두-언어로-채팅-번역"></a>[09 · 공개 월드 채팅](validation/09-chat-relay.md) | 한국어와 간체 중국어로 18줄을 주고받았다. 모델을 거친 17줄의 중계 서버 처리 시간은 176~389ms였고, 1줄은 사전으로 처리했다. |

## 번역 모델 선택

| 검증 | 핵심 결과 |
| --- | --- |
| <a name="02-translate-오픈소스-모델로-채팅-번역"></a>[02 · 번역 모델 기초 비교](validation/02-translate.md) | 번역 전용 모델 3종은 시험한 게임 표현 6개를 모두 잘못 옮겼다. 다음 실험에서 게임 용어집을 추가했다. |
| <a name="03-glossary-번역-전용-모델에-게임-용어집-붙이기"></a>[03 · 용어집 적용 효과](validation/03-glossary.md) | MADLAD-400 3B의 통과 건수가 48건 중 15건에서 36건으로 늘었다. 이후 실제 사전으로 다시 비교해 Gemma 4 E2B를 채택했다. |
| <a name="04-gemma4-gemma-4-e2b로-채팅-번역"></a>[04 · Gemma와 MADLAD 비교](validation/04-gemma4.md) | 같은 48건에서 Gemma는 41건, MADLAD는 36건이 통과했다. Ollama의 처리량이 낮아 추론 환경을 바꿔 다시 측정했다. |
| <a name="05-vllm-실제-사전과-새-문장으로-번역-모델-정하기"></a>[05 · 실제 사전과 추론 환경 비교](validation/05-vllm.md) | 방식별 84건에서 Gemma 4 E2B는 vLLM으로 68건, Ollama로 72건이 통과했다. 최대 처리량은 각각 초당 37.6건과 6.4건이었다. |

## 새 검증 템플릿

[작성 양식](validation/template.md)을 복사해 `docs/validation/`에 기능별 파일을 추가하고, 이 목록과 [루트 README](../README.md#기능별-검증-기록)에 링크합니다.
