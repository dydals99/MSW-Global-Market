# 메이플스토리 월드 · 다국어 경매장과 실시간 번역 채팅

서로 다른 언어를 쓰는 플레이어가 **각자의 언어로 같은 매물을 찾고 거래하는** 메이플스토리 월드(MSW) 개인 프로젝트입니다.

**mLua**로 게임 화면과 서버 스크립트를, **Node.js · TypeScript · PostgreSQL · Redis**로 거래 서버를, **Python**으로 채팅 번역과 데이터 검증 도구를 구현했습니다.

| <sub>검증한 상황</sub> | <sub>결과</sub> | <sub>근거</sub> |
| --- | --- | --- |
| <sub>테스트 계정 100개로 같은 매물에 동시 구매 요청</sub> | <sub>**1건 결제**, 99건 `SOLD_OUT`</sub> | <sub>[동시 구매와 장부 대조](docs/validation/10-auction-consistency.md)</sub> |
| <sub>매물 10만 건에서 같은 조건으로 반복 검색</sub> | <sub>**p95 1.50~2.28ms** · Redis 적중 시 첫 페이지</sub> | <sub>[SQL·인덱스·캐시 비교](docs/validation/11-auction-search.md)</sub> |
| <sub>구매 16건 중 8건이 처리 중일 때 서버 강제 종료</sub> | <sub>재시작 후 16건 모두 재전송해 **중복 차감 0건**</sub> | <sub>[종료 시점과 복구 기록](docs/auction-incidents.md#3-구매-처리-중-거래-서버-강제-종료)</sub> |

위 수치는 로컬 HTTP와 PostgreSQL에서 측정했습니다. 게임 조작은 [Maker Play](docs/validation/msw-auction.md)에서, 두 언어 간 채팅은 [출시한 공개 월드](docs/validation/09-chat-relay.md)에서 확인했습니다. [기능별 검증 바로가기](#기능별-검증-기록)

## 스파타를 Kopis로 검색하면

한국어로 **스파타**를 올리면 영어 사용자는 **Kopis**로 찾습니다. 같은 무기의 번체 이름은 **紫凌劍**, 간체 이름은 **一刀两断**, 일본어 이름은 **ファルシオン**입니다. 이름을 직역하거나 번체를 간체로 바꾸면 이 관계를 잃습니다.

경매장과 채팅은 [같은 용어 사전](docs/glossary.md)을 읽습니다. [거래 서버](app/auction/src/catalog.ts)는 아이템 종류 ID를 키로 하는 `Map`에 언어별 이름을 모읍니다. 매물에는 종류 ID와 개별 아이템 ID를 함께 저장해 이름이 같아도 잠재능력과 소유자를 구분합니다.

개발 DB에서 다섯 이름으로 각각 [완전 일치 검색](app/auction/src/queries.ts)을 실행했습니다. 모두 `item.1302056`의 매물 89건이 나왔고 [첫 페이지 6건의 번호와 순서](docs/validation/msw-auction.md#다섯-언어로-같은-매물-찾기)도 일치했습니다.

- **아이템 선정** · 2011년 빅뱅 이후 레전드 업데이트 시기를 기준으로 국내 등장 여부와 교환 가능 여부를 확인해 [무기 119종, 방어구 130종, 소비 11종](docs/shop-data.md)을 골랐습니다. 같은 이름의 주문서도 ID별로 교환 조건을 확인했습니다.
- **언어 범위** · 화면 안내는 한국어·영어·번체·간체·일본어·스페인어 6개 언어, 아이템 이름 검색은 위 5개 언어, 채팅 번역은 한국어·영어·번체·간체 4개 언어를 지원합니다.

### 판매부터 수령까지

1. 판매자가 [판매창](content/RootDesk/MyDesk/Auction/AuctionUI.mlua)의 8×7 격자에서 아이템을 등록 영역으로 드래그해 단가를 입력합니다. 등록한 아이템은 [인벤토리](content/RootDesk/MyDesk/Inventory/InventoryUI.mlua)에서 빠집니다.
2. 구매자는 이름·직업·레벨·능력치로 매물을 검색하고 찜하거나 구매합니다. 서버가 매물의 단가와 수량으로 결제액을 계산합니다.
3. 구매자는 완료 탭에서 아이템을, 판매자는 수수료 5%를 뺀 대금을 받습니다. 취소하거나 기간이 지난 매물도 완료 탭에서 돌려받습니다.

Maker에서 파워 엘릭서 30개 중 20개를 개당 10만 메소에 등록했습니다. [두 API 구매자](app/auction/src/verify_msw_buyer.ts)가 5개와 3개를 사자 판매자에게 12개가 남았습니다. 판매를 취소하고 완료 탭에서 대금 **76만 메소**와 남은 아이템을 받은 뒤 [가방에 22개가 있는지 확인](docs/validation/13-stack-trades.md)했습니다.

## 클라이언트와 서버의 역할

```mermaid
flowchart LR
    C["MSW 클라이언트<br/>경매장 · 인벤토리 · 채팅"] <-->|RPC| M["MSW 서버<br/>mLua"]
    M <-->|HTTPS| G["외부 API"]
    G <-->|"/v1/*"| A["거래 서버<br/>Node.js · Fastify"]
    G <-->|"/translate"| T["번역 중계<br/>Python · FastAPI"]
    A <--> P[("PostgreSQL<br/>소유권 · 메소 장부 · 처리 기록")]
    A <--> R[("Redis<br/>검색 캐시")]
    T <--> L["게임 용어 사전<br/>Gemma 4 E2B"]
```

[클라이언트의 외부 POST](docs/validation/01-http.md)는 실행 권한 오류로 실패했습니다. MSW 서버에서는 [연속 요청 실험](docs/validation/08-public-http.md) 중 121번째 호출이 차단됐습니다. [AuctionGateway](content/RootDesk/MyDesk/Auction/AuctionGateway.mlua)가 RPC 송신자의 ID를 확인하고 서버 전용 키로 API를 호출합니다. 판매 등록 응답에 최신 가방과 판매 목록을 함께 실어 추가 호출을 줄였습니다.

### 구매 요청이 겹쳐도 한 번만 결제하기

<table>
  <thead>
    <tr>
      <th width="34%"><sub>실패할 수 있는 상황</sub></th>
      <th><sub>구현한 처리</sub></th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><sub>여러 구매자가 같은 매물을 선택</sub></td>
      <td><sub><a href="app/auction/src/trade.ts">구매 트랜잭션</a>에서 매물 행을 <code>FOR UPDATE</code>로 잠근 뒤 판매 상태와 만료 시각을 검사합니다. 잔액이 충분할 때만 구매자의 메소를 차감합니다.</sub></td>
    </tr>
    <tr>
      <td><sub>결제는 끝났지만 응답이 늦어 재&#8288;전&#8288;송</sub></td>
      <td><sub>요청 ID와 응답, 장부, 소유권을 같은 트랜잭션에 기록합니다. 같은 사용자의 동일 작업이 같은 ID로 다시 오면 저장된 응답을 반환합니다.</sub></td>
    </tr>
    <tr>
      <td><sub>수령·재판매 과정에서 아이템이 중복되거나 사라짐</sub></td>
      <td><sub>장비는 고유 ID를 유지합니다. 소비 아이템은 <a href="app/auction/migrations/004_stack_trades.sql">부분 구매마다 수령 기록</a>을 분리하고 가방에서 다시 합칩니다. <a href="app/auction/src/audit.ts">정합성 검사</a>로 종류별 총수량과 판매 잔량, 수수료를 대조합니다.</sub></td>
    </tr>
  </tbody>
</table>

Maker에서 첫 구매의 커밋 후 응답만 21초 늦추자 MSW가 **16,001ms 뒤 같은 요청 ID**로 재전송했습니다. 클라이언트는 성공 응답을 받았고 구매 차감 기록은 1건이었습니다. [Maker 로그와 재현 절차](docs/auction-incidents.md#4-구매가-커밋된-뒤-첫-http-응답이-늦어짐)

### 검색 속도와 거래 비용을 함께 측정하기

매물 10만 건에서 Redis를 끄고 기존 SQL과 변경한 SQL에 신규 인덱스가 있는 경우와 없는 경우를 각각 비교했습니다. 한국어 부분 검색 p95는 기존 22.82ms에서 SQL만 바꾸면 22.14ms, 인덱스 3개만 추가하면 5.13ms였습니다.

- [인덱스를 하나씩 제거해 비교](app/auction/src/verify_search_indexes.ts)했습니다. 최신순 인덱스를 빼면 전체 최신 매물 조회가 14.55ms에서 31.33ms로 느려졌습니다. [쓰기 처리량 감소](docs/validation/11-auction-search.md#매물-쓰기-비용)를 감수하고 상품별·최신순 인덱스를 유지했습니다. 아이템 260종에서 효과가 일관되지 않은 이름 검색용 GIN은 제거했습니다.
- [검색 캐시](app/auction/src/search_cache.ts)의 무효화 버전을 한 행에서 갱신하자 혼합 거래 5,000건의 p95가 23ms에서 61ms로 늘었습니다. 매물 번호를 기준으로 [갱신 대상을 32개로 분산](app/auction/migrations/002_search_indexes.sql)한 뒤 23ms로 돌아왔습니다.

### 장애를 재현하고 복구 확인하기

PostgreSQL을 중단하자 유휴 연결 오류가 처리되지 않아 거래 서버도 종료됐습니다. 연결 풀 오류를 처리하고 손상된 연결을 폐기하도록 고친 뒤, 구매 도중 DB를 내려도 거래 서버가 살아 있었고 DB 복구 후 미완료 구매의 차감은 0건이었습니다.

Redis만 중단하면 [상태 확인 API](app/auction/src/monitor.ts)가 `degraded`를 반환하고 PostgreSQL로 검색합니다. 매물 1만 건에서 검색 p95는 중단 전 1.80ms, 중단 중 4.90ms, 복구 후 1.73ms였습니다. [장애 보고서](docs/auction-incidents.md)에 네 가지 실험의 원인, 변경 코드, 복구 기준과 한계를 기록했습니다. 다지역 서버 배포와 장기 운영 부하는 검증하지 않았습니다.

## 공개 월드에서 언어가 다른 플레이어끼리 대화하기

[ChatLogic](content/RootDesk/MyDesk/UI/Chat/ChatLogic.mlua)은 같은 언어를 쓰는 사람에게 원문을 먼저 보내고, 번역이 필요한 언어를 모아 한 번에 요청합니다. [번역 중계 서버](app/relay/glossary.py)는 긴 용어부터 찾아 아이템명과 메소 단위를 처리합니다. 번역이 실패하면 원문을 보여 줍니다.

공개 월드에서 한국어 PC와 간체 중국어 모바일로 18줄을 주고받았습니다. 17줄은 모델을 거쳤고 1줄은 사전만으로 처리했습니다. 모델을 거친 요청의 중계 서버 처리 시간은 176~389ms였습니다. [대화 기록](docs/validation/09-chat-relay.md)에는 ‘헤네시스’가 지역 명칭인 ‘射手村’으로 연결된 사례와 직업명·말투가 어색했던 사례를 함께 남겼습니다.

## AI 페어 프로그래밍과 개발 도구

Claude Code와 Codex를 사용해 구현과 테스트 초안을 작성하고, 직접 검토하면서 UI 동작과 성능 비교 조건을 정했습니다.

- **코드 리뷰와 Git** · 판매 기능을 연결하면서 기존 판매창이 달라진 것을 확인해 8×7 격자와 드래그 동작을 복원했습니다([`ecdebdd`](https://github.com/dydals99/MSW-Global-Market/commit/ecdebdd9bf9d5e4c53ec08da0d0a6f77529b23e5)). 첫 검색 최적화([`f15720b`](https://github.com/dydals99/MSW-Global-Market/commit/f15720b1e5f574370a827c031e7e2aa8b6595643))에서는 SQL과 인덱스를 함께 바꿔 각각의 효과를 알 수 없었습니다. [최적화 전 검색 함수](app/auction/src/fixtures/search_before_optimization.ts)와 현재 함수를 같은 데이터로 비교해 불필요한 인덱스를 제거했습니다([`8132ba8`](https://github.com/dydals99/MSW-Global-Market/commit/8132ba85911b4bc5e8c817d2ea31a850b9d8130a)).
- **반복 작업 자동화** · [경매장 UI 빌더](app/ui_build/build_auction.cjs)로 화면을 재생성하고 [Python 검사 도구](app/glossary)로 용어·아이템·다국어 안내를 근거 데이터와 대조합니다. [장애 검증 스크립트](app/auction/src/verify_failure.ts)는 별도 컨테이너 생성부터 장애 주입, 재시작, 장부 대조와 정리까지 수행합니다.
- **모델 선택** · Claude가 작성한 문장 28개를 각각 세 언어로 번역하고 모델명을 가린 채 Claude로 평가했습니다. [방식별 84건 비교](docs/validation/05-vllm.md)에서 MADLAD-400 3B는 48건, Gemma 4 E2B는 vLLM에서 68건, Ollama에서 72건이 통과했습니다. 공개 월드 테스트에는 Ollama를 사용했습니다.

## 기능별 검증 기록

[소비 아이템의 분할 판매와 수령](docs/validation/13-stack-trades.md)을 구현한 뒤 외부 서버를 계속 운영할 이유가 있는지 확인했습니다. [MSW DataStorage의 동시 변경 방식](docs/validation/16-datastorage-isolation.md)을 조사하고 지갑과 매물을 별도 키로 분리했습니다. [같은 경매장 화면에서 V2와 PostgreSQL을 비교](docs/validation/17-auction-split-storage.md)한 결과, 단일 Maker 서버에서 두 방식 모두 잔액 초과와 중복 결제를 막았습니다.

이후 [서로 다른 메모리 상태에 같은 매물을 남겨 두고](docs/validation/18-auction-stale.md) 주문하자 장비 한 개에 2억 메소가 차감됐지만 장부에는 1억만 기록됐습니다. [DataStorage V3와 PostgreSQL의 복구 실험](docs/validation/19-auction-shared.md)에서는 두 방식 모두 중복 결제를 막았습니다. PostgreSQL에서는 거래 서버 프로세스 두 개로 실험하고, 한쪽을 커밋 직전과 직후에 각각 종료했습니다. 거래 확정과 중단 복구를 DB 트랜잭션으로 처리할 수 있어 외부 서버를 기본값으로 유지했습니다.

| <sub>분야</sub> | <sub>실험과 결과</sub> |
| --- | --- |
| <sub>경매장과 거래 서버</sub> | <sub>[Maker 경매장 연동](docs/validation/msw-auction.md) · [동시 구매와 중복 요청](docs/validation/10-auction-consistency.md) · [검색 인덱스와 Redis](docs/validation/11-auction-search.md) · [장애 대응과 복구](docs/validation/12-auction-failure.md)</sub> |
| <sub>MSW 통신</sub> | <sub>[Maker HTTP 호출](docs/validation/01-http.md) · [공개 월드 호출 제한과 재전송](docs/validation/08-public-http.md)</sub> |
| <sub>다국어 화면과 채팅</sub> | <sub>[다국어 UI와 자동 번역](docs/validation/06-autotranslate.md) · [한국어 줄임말과 게임 용어](docs/validation/07-ko-slang.md) · [공개 월드 채팅](docs/validation/09-chat-relay.md)</sub> |
| <sub>번역 모델 선택</sub> | <sub>[번역 모델 기초 비교](docs/validation/02-translate.md) · [용어집 적용 효과](docs/validation/03-glossary.md) · [Gemma와 MADLAD 비교](docs/validation/04-gemma4.md) · [실제 사전과 추론 환경 비교](docs/validation/05-vllm.md)</sub> |

## 로컬에서 거래 검증하기

[거래 서버 설정](app/auction/README.md#실행)과 [번역 중계 서버 설정](app/relay/README.md)을 분리했습니다. 거래 검증은 Maker나 번역 모델 없이 실행할 수 있습니다. Node.js 24와 WSL Docker를 준비하고 `app/.env`에 거래 서버 설정을 넣은 뒤 아래 순서로 실행합니다.

```powershell
cd app/auction
npm.cmd ci
npm.cmd run db
```

DB를 실행한 창을 유지하고 두 번째 PowerShell에서 저장소 루트를 기준으로 실행합니다.

```powershell
cd app/auction
npx.cmd tsc
node --test
node src/verify_consistency.ts
```

[통합 테스트 25개와 정합성 검사 7개](docs/validation/13-stack-trades.md)가 통과했습니다. 부분 거래 도입 후 혼합 거래 5,000건은 모두 성공했고 p95는 25ms였습니다. [전체 기술 검증 기록](docs/validation.md)에서 실험별 환경과 측정 방법을 확인할 수 있습니다.

[검색 SQL과 인덱스 비교](docs/validation/11-auction-search.md)도 같은 창에서 `node src/verify_search_indexes.ts 10000`으로 실행할 수 있습니다. 별도 DB에 매물 1만 건을 만들어 검색 결과와 쓰기 비용을 비교하고 종료 시 DB를 삭제합니다.

---

메이플스토리 관련 명칭과 권리는 넥슨에 있습니다. 이 저장소는 개인 포트폴리오이며 넥슨의 공식 프로젝트가 아닙니다.
