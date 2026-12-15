# 메이플스토리 월드 · 다국어 경매장과 실시간 번역 채팅

메이플스토리 월드(MSW)에서 서로 다른 언어를 쓰는 플레이어가 대화하고 거래할 수 있게 만든 개인 프로젝트입니다. **상대의 말은 내 언어로 읽고, 같은 매물은 각자 익숙한 이름으로 검색합니다.**

**[공개 월드에서 플레이](https://old-maplestoryworlds.nexon.com/ko/play/977c9ca3881f41058633eeac71188c64/)** · **[▶ 플레이 시연 영상 보기 · 1분 45초](https://youtu.be/lFMEwJnMU1A)** · [포트폴리오 PDF](docs/MSW-Portfolio.pdf)

처음 입장하면 **5억 메소와 장비 2종, 소비 아이템 3종**을 받습니다. 헤네시스 시장에서 포털을 타고 자유시장으로 이동해 **에그리치**에게 말을 걸어 보세요. 판매 탭에서 파워 엘릭서를 끌어 놓으면 30개 중 원하는 수량만 등록할 수 있습니다. 같은 계정으로 다시 들어오면 잔액과 가방, 판매 중인 매물과 미수령 내역이 그대로 이어집니다.

[![같은 캐릭터의 안내가 왼쪽에는 한국어로, 오른쪽에는 중국어 번체로 표시되는 두 PC의 플레이 화면](docs/images/chat-demo.jpg)](https://youtu.be/lFMEwJnMU1A)

[00:00 번역 채팅](https://youtu.be/lFMEwJnMU1A?t=0) · [00:38 판매 등록](https://youtu.be/lFMEwJnMU1A?t=38) · [01:03 구매와 수령](https://youtu.be/lFMEwJnMU1A?t=63) · [01:34 판매 대금 정산](https://youtu.be/lFMEwJnMU1A?t=94)

한국어와 중국어 번체를 쓰는 두 플레이어가 파워 엘릭서 30개를 전량 거래합니다. 영상에서는 두 화면의 말풍선 표시 시점을 편집으로 맞췄습니다.

**개인 개발 범위** · mLua로 맵 이동과 NPC 상호작용, 채팅, 인벤토리와 경매장 UI 및 서버 스크립트를 구현했습니다. 거래 서버는 Node.js·TypeScript·PostgreSQL·Redis로, 번역 중계 서버와 데이터 검증 도구는 Python으로 개발했습니다.

[시스템 구조](#클라이언트와-서버의-역할) · [번역 채팅](#실시간-번역-채팅) · [경매장](#다국어-경매장) · [저장 방식 비교](#거래-정합성과-저장-방식-선택) · [장애 대응](#장애-대응과-성능-개선) · [검증 기록](#기능별-검증-기록)

## 프로젝트 배경

[메이플스타의 한국·대만 서버 통합 공지](https://www.maplestar.io/news/notices/d0745f8a-e99e-40cf-9228-d7acfef17d96)를 보고 한 월드에서 처음 만난 두 플레이어를 떠올렸습니다. 메뉴를 각자의 언어로 읽을 수 있어도 상대방의 길 안내를 이해하기 어렵고, 같은 아이템도 지역별 이름이 달라 매물을 찾기 어려울 수 있습니다.

두 문제를 하나의 플레이 흐름으로 연결했습니다. 헤네시스 시장에서 경매장 가는 법을 물으면 상대 캐릭터의 말풍선에 번역된 답이 뜹니다. 안내를 따라 포털로 자유시장에 이동해 [에그리치 NPC](content/RootDesk/MyDesk/Auction/AuctionNPC.mlua)와 대화하면 경매장이 열립니다.

| <sub>기능</sub> | <sub>지원 언어</sub> |
| --- | --- |
| <sub>화면 안내 · 6개</sub> | <sub>한국어, 영어, 중국어 번체·간체, 일본어, 스페인어</sub> |
| <sub>아이템 이름 검색 · 5개</sub> | <sub>한국어, 영어, 중국어 번체·간체, 일본어</sub> |
| <sub>채팅 번역 · 4개</sub> | <sub>한국어, 영어, 중국어 번체·간체</sub> |

## 주요 검증 결과

| <sub>검증한 상황</sub> | <sub>결과</sub> | <sub>환경과 기록</sub> |
| --- | --- | --- |
| <sub>한국어 PC와 중국어 간체 모바일의 대화</sub> | <sub>18줄 모두 번역. 모델을 거친 17줄의 **중계 서버 처리 시간 176~389ms**</sub> | <sub>[공개 월드](docs/validation/09-chat-relay.md)</sub> |
| <sub>같은 언어 사용자에게 원문 우선 전달</sub> | <sub>세 문장 모두 발신자 채팅창에 **51~67ms** 만에 표시</sub> | <sub>[Maker Play](docs/validation/09-chat-relay.md#같은-언어-유저에게-원문-먼저-보내기-추가-측정)</sub> |
| <sub>같은 장비를 5개 언어로 검색</sub> | <sub>모두 **89건** 조회, 첫 페이지 6건의 매물 번호와 순서 일치</sub> | <sub>[개발 DB](docs/validation/msw-auction.md#다섯-언어로-같은-매물-찾기)</sub> |
| <sub>장비 한 개에 동시 구매 요청 100건</sub> | <sub>**1건 결제**, 99건 `SOLD_OUT`</sub> | <sub>[로컬 HTTP](docs/validation/10-auction-consistency.md)</sub> |
| <sub>구매 16건 처리 중 거래 서버 강제 종료</sub> | <sub>종료 요청부터 자동 재시작과 상태 API 정상 응답까지 **1.351초**. 16건 재전송 후 **중복 차감 0건**</sub> | <sub>[로컬 실험 1회](docs/validation/20-auto-restart.md)</sub> |

공개 월드에서 번역문이 화면에 뜨기까지의 전체 시간은 측정하지 않았습니다.

## 클라이언트와 서버의 역할

```mermaid
flowchart LR
    C["MSW 클라이언트<br/>경매장 · 인벤토리 · 채팅"] <-->|RPC| M["MSW 서버<br/>mLua"]
    M <-->|HTTPS| G["공유 프록시"]
    G <-->|"/v1/*"| A["거래 서버<br/>Node.js · Fastify"]
    G <-->|"/translate"| T["번역 중계<br/>Python · FastAPI"]
    A <--> P[("PostgreSQL<br/>소유권 · 메소 장부 · 처리 기록")]
    A <--> R[("Redis<br/>검색 캐시")]
    T <--> L["Ollama<br/>Gemma 4 E2B"]
```

- **호출 권한** · Maker Play에서 [클라이언트의 직접 POST](docs/validation/01-http.md)는 실행 권한 오류(`LEA-3022`)로 실패했습니다. 클라이언트는 RPC로 요청하고, MSW 서버의 [AuctionGateway](content/RootDesk/MyDesk/Auction/AuctionGateway.mlua)가 송신자 ID를 확인한 뒤 서버 전용 키로 외부 API를 호출합니다. [공유 프록시](app/auction/src/msw_proxy.ts)가 경로에 따라 요청을 전달합니다.
- **호출 횟수** · [공개 월드와 Maker Play](docs/validation/08-public-http.md)에서 연속 120회 성공 후 121번째 호출이 차단됐고 약 30초 뒤 풀렸습니다. 채팅은 한 줄에 필요한 언어를 모아 한 번만 요청하고, 판매 등록 응답에는 최신 가방과 판매 목록을 함께 담았습니다.
- **자동 재전송** · 같은 실험에서 응답을 35초 늦추자 요청이 약 16초 간격으로 총 세 번 도착했습니다. 번역에 실패하면 원문을 표시하고, 구매는 동일한 요청 ID로 다시 들어와도 한 번만 결제하도록 설계했습니다.

## 실시간 번역 채팅

### 같은 캐릭터의 말풍선을 사용자마다 다르게 표시하기

처음에는 클라이언트에서 자기 캐릭터의 `ChatBalloonComponent.Message`를 바꿨습니다. Maker에서 확인해 보니 이 값이 서버를 거쳐 모든 사용자에게 전파돼 번역문을 봐야 할 사람에게도 원문이 보였습니다.

[ChatLogic](content/RootDesk/MyDesk/UI/Chat/ChatLogic.mlua)이 수신자별로 문장을 보내도록 바꿨습니다. 각 클라이언트는 문장을 받을 때마다 발신 캐릭터의 자식으로 [말풍선 엔티티](content/RootDesk/MyDesk/Models/ChatBalloonCarrier.model)를 하나씩 만듭니다. 이 엔티티는 해당 클라이언트에만 존재합니다. Maker Play에서 **내 화면에만 다른 문장이 뜨고 5초 뒤 사라지는 것**을 확인했습니다.

### 번역을 기다리는 사람 줄이기

같은 언어를 쓰는 사람에게 원문을 먼저 보내고, 다른 언어를 쓰는 사람에게만 번역 결과를 보냅니다. [두 실험](docs/validation/09-chat-relay.md)에서 각각 전달 순서와 실제 대화를 확인했습니다.

- **Maker Play** · 한국어 발신자와 가상 플레이어 두 명(한국어·번체)으로 세 문장을 시험했습니다. 매번 두 명에게 원문을 먼저 보냈고 번체 사용자만 번역을 기다렸습니다. 발신자의 채팅창 표시는 51~67ms, MSW 서버가 번역을 받기까지는 375~681ms가 걸렸습니다.
- **공개 월드** · 한국어 PC와 간체 모바일이 주고받은 18줄 중 17줄은 모델이, 1줄은 사전이 처리했습니다. 오류와 시간 초과는 없었습니다. 화면에 남은 2차 대화 9줄만 Claude가 평가했습니다. 9줄 모두 뜻이 통했지만, “저랑 ㄱㄱ”는 “따라와”에 가깝게 번역됐습니다.

### 게임 줄임말과 번역 모델 선택

“자시에서 만나요”를 영어로 번역하자 자유시장이 자정으로 바뀌었습니다. 줄임말을 먼저 풀어 쓰고 [용어 사전](docs/glossary.md)에 지역별 지명과 직업명을 연결했습니다. 두 대상 언어에서 모두 의미를 전달한 문장이 [63개 중 14개에서 줄임말 추가 후 51개, 직업명 추가 후 56개](docs/validation/07-ko-slang.md)로 늘었습니다.

[별도 모델 비교](docs/validation/05-vllm.md)에서는 새 문장 28개를 각각 세 언어로 번역했습니다. 84건 중 MADLAD-400은 48건, Gemma 4 E2B는 vLLM에서 68건, Ollama에서 72건이 통과했습니다. 두 실험 모두 Claude가 문장을 작성하고 판정했습니다. 공개 월드에는 GPU 메모리를 더 적게 쓴 Ollama 구성(3.4GB, vLLM 약 5.2GB)을 사용했습니다.

## 다국어 경매장

### 지역별 아이템 이름으로 같은 매물 찾기

원작의 2011년 레전드 업데이트 시기를 기준으로 국내 등장 여부와 교환 조건을 확인해 [무기 119종, 방어구 130종, 소비 아이템 11종으로 총 260종](docs/shop-data.md)을 선정했습니다. 같은 이름의 주문서도 ID에 따라 교환 가능 여부를 따로 확인했습니다.

한국어 **스파타**는 영어로 **Kopis**, 번체로 **紫凌劍**, 간체로 **一刀两断**, 일본어로 **ファルシオン**입니다. [거래 서버](app/auction/src/catalog.ts)는 채팅과 같은 용어 사전에서 다섯 이름을 `item.1302056`에 연결합니다. [검색](app/auction/src/queries.ts)에는 아이템 종류 ID를 쓰고 장비의 옵션과 소유권은 개별 ID로 구분합니다.

| <sub>한국어로 ‘파워 엘릭서’ 검색</sub> | <sub>번체로 ‘超級藥水’ 검색</sub> |
| --- | --- |
| ![한국어로 검색한 파워 엘릭서 매물 5건](docs/images/search-ko.png) | ![번체에서 같은 순서와 가격으로 표시된 매물 5건](docs/images/search-zh-tw.png) |

Maker Play에서 한 클라이언트의 언어를 바꿔 검색했습니다. 두 화면에 나온 매물 5건의 번호와 순서, 단가와 수량이 모두 같았습니다.

### 가방에서 끌어와 판매 등록하기

[판매 탭](content/RootDesk/MyDesk/Auction/AuctionUI.mlua)의 [10열×5행 가방](app/ui_build/build_auction.cjs)에서 아이템을 점선 영역으로 끌어 놓습니다. 장비는 한 개씩 가격만 입력하고, 소비 아이템은 보유 수량 안에서 판매할 개수와 단가를 입력해 총액을 확인합니다.

| <sub>드롭 전 · 주문서가 있는 가방과 등록 영역</sub> | <sub>드롭 후 · 주문서 2개 중 1개를 350만 메소에 등록하기 직전</sub> |
| --- | --- |
| ![판매 탭의 주문서와 점선 영역](docs/images/sell-drag.png) | ![혼돈의 주문서 보유량 2개와 판매 수량 1개, 단가 입력란](docs/images/sell-quantity.png) |

### 부분 구매와 완료 탭 수령

매물에 구매자 한 명만 기록하면 두 번째 구매가 첫 구매자의 수령 기록을 덮어씁니다. [부분 구매](app/auction/migrations/004_stack_trades.sql)마다 구매한 수량을 새 아이템 인스턴스로 분리하고 구매자별 수령 기록을 만들었습니다. 원래 매물에는 잔량을 남겨 계속 판매하고, 취소하거나 만료되면 남은 수량만 돌려줍니다.

- **구매자** · 시연 영상과 별도로 Maker Play에서 파워 엘릭서 168개 중 5개를 개당 4,100메소에 구매했습니다. 20,500메소가 차감됐고 매물에는 163개가 남았습니다. 완료 탭에서 수령하면 [가방](content/RootDesk/MyDesk/Inventory/InventoryUI.mlua)에서 같은 종류의 아이템이 든 칸부터 채웁니다.
- **판매자** · 별도 Maker 실험에서 30개 중 20개를 개당 10만 메소에 등록했습니다. [API 구매자](app/auction/src/verify_msw_buyer.ts) 두 명이 5개와 3개를 사자 12개가 남았습니다. 잔량을 취소하고 완료 탭에서 판매 대금 76만 메소와 12개를 받아 가방에 22개가 남았습니다.
- **수수료** · 매물의 누적 판매액에 5%를 적용해 소수점을 버린 뒤 이미 부과한 수수료를 뺍니다. 110메소씩 두 번 팔면 각각 5메소와 6메소를 부과해 전량 판매와 같은 11메소가 됩니다.

<details>
<summary>Maker Play에서 구매 수량 선택과 판매자 정산 화면 보기</summary>

| <sub>구매자 · 168개 중 5개 선택</sub> | <sub>구매자 · 결제 후 잔량 163개</sub> |
| --- | --- |
| ![구매 수량 5개와 총액 20,500메소](docs/images/buy-quantity.png) | ![구매 성공 안내와 잔량 163개](docs/auction-captures/08-remaining-163.png) |

별도 판매자 실험에서 [판매 대금 2건](docs/auction-captures/05-settlement.png)과 [잔량 회수 후 가방 22개](docs/auction-captures/06-returned-22.png)를 확인했습니다. [부분 거래 실험 전체 기록](docs/validation/13-stack-trades.md)

</details>

## 거래 정합성과 저장 방식 선택

[구매 트랜잭션](app/auction/src/trade.ts)은 매물 행을 `FOR UPDATE`로 잠근 뒤 판매 상태, 만료 시각과 잔량을 다시 확인합니다. 잔액이 충분할 때만 메소를 차감하고, 한 요청의 수량을 채울 수 없으면 주문 전체를 거절합니다.

[로컬 통합 테스트](docs/validation/13-stack-trades.md)에서 재고 100개에 구매자 100명이 동시에 1개씩 주문하면 모두 성공했습니다. 3개씩 주문하면 **33건만 체결되고 1개가 남았습니다.** [정합성 검사](app/auction/src/audit.ts)로 사용자별 잔액과 장부, 소유권, 아이템 총수량과 누적 수수료를 대조했습니다.

### MSW DataStorage로도 같은 거래를 처리할 수 있을까?

PostgreSQL 기반 외부 거래 서버를 먼저 구현했습니다. 이후 외부 서버를 계속 운영할 필요가 있는지 판단하기 위해 같은 경매장 UI에 Maker 실험용 DataStorage 시장을 연결했습니다. 두 시장의 데이터는 독립적입니다.

| <sub>설계와 실험</sub> | <sub>관찰한 문제와 변경 결과</sub> |
| --- | --- |
| <sub>[V1 · 시장 공통 키](docs/validation/15-auction-parity.md)</sub> | <sub>모든 주문이 같은 키를 조건부로 갱신했습니다. 구매자와 매물이 모두 다른 주문 두 건도 한쪽이 다시 읽고 계산해야 했습니다.</sub> |
| <sub>[키를 나누기 전 API 검증](docs/validation/16-datastorage-isolation.md)</sub> | <sub>단일 키의 조건부 갱신은 이전 값에 근거한 쓰기를 거절했습니다. 지갑과 재고를 여러 키에 함께 저장하면 다른 주문이 먼저 바꾼 값을 덮어쓸 수 있었습니다.</sub> |
| <sub>[V2 · 사용자와 매물별 저장](docs/validation/17-auction-split-storage.md)</sub> | <sub>서버 메모리에서 관련된 주문만 잠그자 독립 주문 두 건이 대기 없이 저장을 시작했습니다. 단일 Maker 서버에서 V2와 PostgreSQL 모두 체결 13건, 판매 37개, 장부 40건으로 일치했습니다.</sub> |
| <sub>[V2 · 독립 상태 두 벌](docs/validation/18-auction-stale.md)</sub> | <sub>Maker 서버 한 대에서 메모리와 잠금 표를 분리했습니다. 한쪽의 판매 완료 후에도 다른 쪽은 판매 중으로 기억했습니다. 장비 한 개에 **2억 메소가 차감됐지만 장부에는 1억만** 남아 첫 구매자가 수령 권리를 잃었습니다.</sub> |
| <sub>[V3 · 공유 저장소에서 확정](docs/validation/19-auction-shared.md)</sub> | <sub>구매자·판매자·요청 ID에 해당하는 그룹을 예약하고 준비 기록을 조건부로 확정했습니다. 이미 팔린 장비는 다른 쪽에서 다시 검색해도 나오지 않았고 이전 번호로 주문하면 `SOLD_OUT`을 반환했습니다.</sub> |

### PostgreSQL을 기본 거래 경로로 유지한 이유

**V3와 PostgreSQL 모두 중복 결제를 막았습니다.** 차이는 거래 도중 처리가 멈췄을 때 드러났습니다. V3는 Maker 서버 한 대에서 독립 캐시 두 개로 시험하고, 별도로 Play를 종료해 재시작했습니다. PostgreSQL은 같은 임시 DB에 연결한 [로컬 API 프로세스 두 개](app/auction/src/verify_instances.ts) 중 하나를 강제 종료했습니다.

| <sub>중단 시점</sub> | <sub>DataStorage V3</sub> | <sub>PostgreSQL</sub> |
| --- | --- | --- |
| <sub>거래 확정 직전</sub> | <sub>실험에서 정한 2초가 지난 준비 기록을 취소하고 이전 상태를 복원합니다. 뒤늦은 확정은 거절합니다.</sub> | <sub>연결이 끊기면 DB가 미커밋 변경을 롤백합니다. 같은 요청 ID로 다시 처리합니다.</sub> |
| <sub>확정 직후 응답 유실</sub> | <sub>확정 기록을 찾아 남은 예약을 정리하고 기존 결과를 반환합니다.</sub> | <sub>거래와 함께 커밋한 요청 결과를 조회해 반환합니다.</sub> |

두 방식 모두 체결 5건, 판매 수량 27개, 장부 14건으로 일치했습니다. V3에서는 예약 만료, 중단 복구와 기록 재생을 직접 관리해야 했습니다. PostgreSQL에서는 미확정 변경을 DB가 되돌리고 SQL로 장부와 소유권을 대조할 수 있어 별도 API 운영과 HTTP 호출 제한을 감수했습니다. 공개 월드의 여러 인스턴스 간 거래와 장시간 부하는 아직 검증하지 않았습니다.

## 장애 대응과 성능 개선

### 한 번 누른 구매 버튼에서 요청이 두 번 도착한 경우

Maker Play에서 구매를 커밋한 뒤 첫 응답만 21초 늦추자 **16,001ms 뒤 같은 요청 ID**가 다시 도착했습니다. 거래 서버는 요청 ID와 응답, 장부와 소유권을 한 트랜잭션에 기록합니다. 같은 사용자가 동일한 ID로 같은 작업을 요청하면 저장한 결과를 반환합니다. 이 실험에서 [메소 차감은 1건](docs/auction-incidents.md#4-구매가-커밋된-뒤-첫-http-응답이-늦어짐)이었습니다. 새 ID로 구매하면 별도 주문입니다.

### 저장소 중단과 거래 서버 종료

[로컬 장애 실험](docs/validation/12-auction-failure.md)은 전용 PostgreSQL·Redis와 매물 1만 건으로 진행했습니다.

- **PostgreSQL 중단** · 처음에는 유휴 연결 오류로 거래 서버도 종료됐습니다. 연결 풀 오류를 처리하고 끊긴 연결을 폐기하도록 고친 뒤에는 거래 서버가 계속 실행되며 상태 확인 요청에 503을 반환했습니다. 복구 직후 미완료 구매의 차감은 0건, 같은 ID로 두 번 요청한 뒤에는 1건이었습니다.
- **Redis 중단** · [상태 확인 API](app/auction/src/monitor.ts)가 `degraded`를 반환하고 PostgreSQL로 검색해 구매와 수령을 유지했습니다. 검색 p95는 중단 전 1.80ms, 중단 중 4.90ms, 복구 후 1.73ms였습니다.
- **거래 서버 강제 종료** · 구매 16건 처리 중 서버를 종료했습니다. 재시작 직후 판매·차감·처리 기록이 각각 8건이었고, 기존 ID로 16건을 모두 재전송하자 미완료 8건만 추가됐습니다.

### 서버가 다시 켜지면 내 거래는 어떻게 될까?

종료된 서비스를 다시 켜는 [감시 프로그램](app/auction/src/supervise.ts)을 만들고, [별도 로컬 실험](docs/validation/20-auto-restart.md)에서 구매 16건 중 8건이 확정된 시점에 거래 서버를 종료했습니다. 종료 요청부터 새 서버가 정상 상태를 반환하기까지 1,351ms가 걸렸습니다. 같은 ID로 다시 보낸 주문 중 이미 결제된 8건은 저장된 결과를 돌려받았습니다.

부분 구매 후에는 판매자와 구매자 한 명만 수령한 상태에서 서버를 다시 종료했습니다. 재접속한 판매자에게 **판매 대금 836메소와 매물 잔량 12개**가 남았습니다. 이미 수령한 구매자의 가방에는 파워 엘릭서 35개가 있었고, 다른 구매자는 미수령 3개를 받아 30개에서 33개가 됐습니다. [신규 지급과 서버 운영 방법](docs/server-operations.md)

### 검색 캐시를 넣자 거래가 느려진 이유

매물 10만 건에서 [SQL과 인덱스 효과를 분리해 비교](docs/validation/11-auction-search.md)했습니다. 최신순 인덱스를 빼면 전체 최신 매물 조회 p95가 14.55ms에서 31.33ms로 늘었습니다. 상품별·최신순 인덱스는 유지하고 효과가 일정하지 않은 이름 검색용 GIN은 제거했습니다. Redis 적중 시 첫 페이지 **검색 p95는 1.50~2.28ms**였습니다.

반면 로컬 혼합 HTTP 요청 5,000건의 **거래 p95는 23ms에서 61ms로 늘었습니다.** [검색 캐시](app/auction/src/search_cache.ts)를 무효화하려고 모든 거래가 같은 DB 행을 갱신하면서 서로 다른 매물의 주문도 잠금을 기다렸습니다. 매물 번호에 따라 [갱신할 행을 32개로 분산](app/auction/migrations/002_search_indexes.sql)하자 **23ms**로 돌아왔습니다. [부분 거래 기능 추가 후 별도 측정](docs/validation/13-stack-trades.md)에서는 5,000건 모두 성공했고 p95는 25ms였습니다.

## AI 페어 프로그래밍과 개발 도구

Claude Code와 Codex로 구현과 테스트 초안을 작성하고, 직접 플레이하며 UI 동작을 검토하고 실험 조건을 정했습니다.

- **코드 리뷰** · 판매 기능을 연결하면서 기존 조작이 달라져 [드래그 앤 드롭을 복원](https://github.com/dydals99/MSW-Global-Market/commit/ecdebdd9bf9d5e4c53ec08da0d0a6f77529b23e5)했습니다. 이후 [판매 탭을 10열×5행으로 개편](https://github.com/dydals99/MSW-Global-Market/commit/3213365176f526fc266b452c16520dd6a196f80f)하면서 가방에서 끌어 놓는 동작을 유지했습니다.
- **비교 실험** · 첫 최적화에서 SQL과 인덱스를 함께 바꿔 원인을 구분하기 어려웠습니다. [기존 검색 함수](app/auction/src/fixtures/search_before_optimization.ts)를 보존해 [같은 데이터에서 조건별로 비교](app/auction/src/verify_search_indexes.ts)했습니다.
- **자동화** · [UI 빌더](app/ui_build/build_auction.cjs)로 경매장 화면을 재생성하고 [Python 검사 도구](app/glossary)로 용어·아이템·다국어 안내를 대조합니다. [장애 검증 스크립트](app/auction/src/verify_failure.ts)는 전용 컨테이너 생성부터 중단, 재시작, 장부 대조와 정리까지 수행합니다.

## 기능별 검증 기록

[전체 검증 목록](docs/validation.md) · [거래 서버 장애 보고서](docs/auction-incidents.md) · [거래 규칙과 계산 예시](docs/auction-trade-rules.md)

| <sub>분야</sub> | <sub>실험과 구현 기록</sub> |
| --- | --- |
| <sub>MSW 통신</sub> | <sub>[Maker HTTP 호출](docs/validation/01-http.md) · [공개 월드 호출 제한과 재전송](docs/validation/08-public-http.md)</sub> |
| <sub>다국어 화면과 채팅</sub> | <sub>[UI와 자동 번역](docs/validation/06-autotranslate.md) · [줄임말과 게임 용어](docs/validation/07-ko-slang.md) · [말풍선과 공개 월드 채팅](docs/validation/09-chat-relay.md)</sub> |
| <sub>번역 모델 선택</sub> | <sub>[기초 비교](docs/validation/02-translate.md) · [용어집 적용](docs/validation/03-glossary.md) · [Gemma와 MADLAD](docs/validation/04-gemma4.md) · [실제 사전과 추론 환경](docs/validation/05-vllm.md)</sub> |
| <sub>경매장과 거래 서버</sub> | <sub>[Maker 연동](docs/validation/msw-auction.md) · [동시 구매](docs/validation/10-auction-consistency.md) · [검색과 캐시](docs/validation/11-auction-search.md) · [장애 복구](docs/validation/12-auction-failure.md) · [부분 판매와 수령](docs/validation/13-stack-trades.md) · [자동 재시작과 재접속](docs/validation/20-auto-restart.md)</sub> |
| <sub>저장 방식 비교</sub> | <sub>[예비 실험](docs/validation/14-auction-storage.md) · [V1](docs/validation/15-auction-parity.md) · [동시 변경](docs/validation/16-datastorage-isolation.md) · [V2](docs/validation/17-auction-split-storage.md) · [이중 판매 재현](docs/validation/18-auction-stale.md) · [V3와 PostgreSQL](docs/validation/19-auction-shared.md)</sub> |

## 로컬에서 거래 검증하기

Maker나 번역 모델 없이 거래 서버만 검증할 수 있습니다. 신규 지급과 감시 프로그램을 포함한 테스트 29개와 [거래 정합성 검사 7개](docs/validation/20-auto-restart.md)를 통과했습니다.

<details>
<summary>Windows에서 거래 테스트와 검색 비교 실행하기</summary>

Node.js 24와 WSL Docker를 준비하고 [거래 서버 설정](app/auction/README.md#실행)에 따라 `app/.env`에 `AUCTION_DB_PASSWORD`와 `AUCTION_KEY`를 지정합니다. [번역 중계 서버 설정](app/relay/README.md)은 별도입니다.

저장소 루트에서 PowerShell을 열어 DB를 실행합니다.

```powershell
cd app/auction
npm.cmd ci
npm.cmd run db
```

첫 번째 창을 유지하고 두 번째 PowerShell에서 저장소 루트를 기준으로 실행합니다.

```powershell
cd app/auction
npx.cmd tsc
node --test
node src/verify_consistency.ts
```

같은 창에서 `node src/verify_search_indexes.ts 10000`을 실행하면 [검색 SQL과 인덱스](docs/validation/11-auction-search.md)를 비교합니다. 별도 DB에 매물 1만 건을 만들고 검색 결과와 쓰기 비용을 확인한 뒤 해당 DB를 삭제합니다.

</details>

---

메이플스토리 관련 명칭과 권리는 넥슨에 있습니다. 이 저장소는 개인 포트폴리오이며 넥슨의 공식 프로젝트가 아닙니다.
