# auction: 경매장 거래 서버

경매장의 메소와 아이템을 PostgreSQL에 두고, 판매 등록·구매·수령을 트랜잭션으로 처리하는 서버다. MSW 서버 스크립트만 이 서버를 부르고, 클라이언트는 받은 결과를 보여 주기만 한다.

```
MSW 클라이언트 → MSW 서버 스크립트 → 공유 HTTPS 주소 → 로컬 프록시(8792) → auction (8791)
                                                     ├ PostgreSQL: 지갑, 아이템 인스턴스, 매물, 거래 기록, 찜
                                                     └ Redis: 검색 캐시
```

번역 중계 서버(`app/relay`)는 번역 모델 생태계 때문에 Python으로 두고, 거래 서버는 Node.js로 따로 만들었다.

| 경로 | 역할 |
| --- | --- |
| `compose.yaml` | PostgreSQL 17, Redis 7 |
| `migrations/` | 스키마. `src/migrate.ts`가 이름 순서로 한 번씩 적용한다 |
| `src/catalog.ts` | 아이템 종류를 MSW 데이터셋(`ShopItems.csv`, `GameTerms.csv`)에서 읽는다 |
| `src/seed_listings.ts` | 시험용 매물 생성기. `AuctionMarket.mlua`를 옮겼고, 첫 바퀴는 게임 안에서 만들던 매물 3,720건과 같다 |
| `src/seed.ts` | DB를 비우고 아이템 260종, 시드 판매자 300명, 매물 10,000건을 넣는다 |
| `src/trade.ts` | 메소·아이템이 움직이는 일(입장, 판매 등록, 구매, 등록 취소, 만료, 수령). 모두 한 트랜잭션이다 |
| `src/queries.ts` | 읽기 전용 조회(검색, 가방, 판매 중, 완료 탭, 찜목록) |
| `src/app.ts`, `src/server.ts` | HTTP API(Fastify). 1분마다 기간이 지난 매물을 닫는다 |
| `src/audit.ts` | 정합성 검사. 메소 총량, 유저별 장부, 아이템 위치를 DB 전체에서 따진다 |
| `test/trade.test.ts` | 실행마다 새 PostgreSQL 테스트 DB를 만들고 종료할 때 정리한다 |
| `src/verify_instances.ts` | 두 API 프로세스와 임시 DB에서 [거래 중단과 재요청](../../docs/validation/19-auction-shared.md)을 검증한다. `node src/verify_instances.ts`로 실행한다. |

## 데이터 설계

- **기본 거래 서버에서는 메소와 아이템의 원본을 PostgreSQL에 둔다.** 여러 매물에서 공유하는 지갑과 소유권을 트랜잭션으로 갱신하고 장부를 SQL로 대조한다. Maker에서는 같은 화면을 별도 DataStorage 시장에 연결할 수 있다. [저장 방식 전환과 동일 거래 비교](../../docs/validation/17-auction-split-storage.md)에 실험 방법을 기록했다.
- **장비는 개별 ID, 소비는 수량으로 추적한다.** 소비 아이템은 분할하거나 합칠 수 있어 `item_supply`의 지급 합계와 인스턴스 총수량을 종류별로 대조한다. 흡수된 행은 수량 0의 `merged`로 남긴다.
- **메소가 움직일 때마다 `meso_ledger`에 한 줄을 남긴다.** 총량 검사가 이 표로 메소의 출처를 따진다.
- **같은 요청은 한 번만 처리한다(`processed_requests`).** MSW는 16초 안에 응답이 없으면 같은 요청을 다시 보낸다. 요청 id를 거래와 같은 트랜잭션에 저장해, 거래가 되면 기록도 반드시 남는다.
- [검색 비용 검증](../../docs/validation/11-auction-search.md) 후 판매 중인 매물의 부분 인덱스 2개를 유지했다.

## 거래 규칙

- **구매 시 매물을 먼저 잠그고 구매자 잔액을 갱신한다.** 같은 매물에 구매가 몰리면 앞선 거래가 끝난 뒤 상태와 잔량을 다시 검사한다. 장비는 한 명만 살 수 있고, 소비 아이템은 남은 수량 안에서 여러 명이 살 수 있다.
- **메소는 `meso + delta >= 0`일 때만 바꾼다.** 조건을 UPDATE 한 번에 걸어, 잔액을 읽고 빼는 사이에 다른 요청이 끼어들 틈이 없다.
- **요청 id는 트랜잭션 맨 앞에 넣는다.** 같은 요청이 동시에 두 번 오면 두 번째는 첫 번째가 끝날 때까지 기다렸다가 그 응답을 돌려받는다. 첫 번째가 실패해 되돌려지면 두 번째가 처음부터 처리한다. 실패한 요청은 기록하지 않는다.
- 장비는 1개씩, 소비 아이템은 한 칸의 일부 또는 전체를 등록하고 구매한다. 수량 생략 시 기존처럼 전량을 사용한다. 주문량이 남은 수량보다 크면 거절한다.
- 부분 구매는 원래 매물에 잔량을 남기고 체결별 완료 행을 추가한다. 수령할 때는 완료 행 번호(`receiptId`)를 `listingId`로 전송한다. 수수료는 누적 판매액의 5%에서 이전 수수료를 뺀다. [거래 예시와 검증](../../docs/validation/13-stack-trades.md)
- 판 아이템, 산 아이템, 취소·만료된 아이템은 곧바로 가방에 들어가지 않고 완료 탭에서 수령한다(`pending`).
- 처음 들어온 유저는 5억 메소와 레드 카타나·브론즈 플레닛 각 1개, 파워 엘릭서 30개, 엘릭서 50개, 혼돈의 주문서 60% 2개를 받는다. 기존 계정은 재접속해도 잔액과 아이템이 초기화되지 않는다.

## API

모두 `POST`, JSON 본문이고 헤더에 `X-Auction-Key: <AUCTION_KEY>`를 붙인다. 상태 확인만 `GET /health`다.

성공하면 `{"ok": true, ...}`, 유저에게 보여 줄 실패는 `{"ok": false, "code": "SOLD_OUT"}`를 **200으로** 보낸다. MSW 스크립트는 상태 코드를 알 수 없고, 401을 받았을 때 빈 문자열만 돌아왔다([08-public-http](../../docs/validation/08-public-http.md)). 키가 틀리면 401, 형식이 틀리면 400이다.

| 경로 | 본문 | 응답 |
| --- | --- | --- |
| `/v1/enter` | `playerId`, `name` | `created`, `meso` |
| `/v1/search` | `query`: `tab`, `job`, `type`, `minLevel`, `maxLevel`, `name`, `exact`, `grade`, `addGrade`, `minPrice`, `maxPrice`, `stats`, `statAnd`, `listingIds`, `page`, `pageSize` | `total`, `listings` (최근 등록순) |
| `/v1/inventory` | `playerId` | `meso`, `items` |
| `/v1/selling` | `playerId` | `listings` |
| `/v1/completed` | `playerId` | `records` (`side`: sell·buy, `claimable`) |
| `/v1/wishlist`, `/v1/wishlist/set` | `playerId` (+ `listingId`, `on`) | `listingIds` |
| `/v1/listings/create` | `requestId`, `playerId`, `instanceId`, `unitPrice`, 선택 `qty` | `listingId`, `qty` |
| `/v1/listings/buy` | `requestId`, `playerId`, `listingId`, 선택 `qty` | `listingId`, `receiptId`, `qty`, `remaining`, `paid`, `meso` |
| `/v1/listings/cancel` | `requestId`, `playerId`, `listingId` | `listingId` |
| `/v1/claim` | `requestId`, `playerId`, `listingId`(없으면 모두) | `claimed`, `meso`, `items` |

수량 범위를 벗어나면 `BAD_QTY`, 잔량이 모자라면 `NOT_ENOUGH_QTY`를 반환한다. 그 밖의 실패 코드로 `SOLD_OUT`(이미 팔렸거나 닫힘), `OWN_LISTING`, `NOT_ENOUGH_MESO`, `NOT_IN_INVENTORY`, `BAD_PRICE`, `NOT_FOUND`, `NOTHING_TO_CLAIM`, `BAD_REQUEST`가 있다.

Maker는 화면에 필요한 데이터를 한 번에 받을 수 있다. `/v1/search`에 `playerId`와 `includeWishlist: true`를 보내면 찜한 번호도 돌아온다. `/v1/wishlist`에 `page`, `pageSize`를 보내면 판매 중인 찜 매물과 전체 건수를 함께 반환한다. `/v1/selling`, `/v1/listings/create`, `/v1/claim`에 `includeInventory: true`를 보내면 `inventory`에 최신 가방과 잔액이 포함된다. 판매 등록 응답에는 판매 중 목록도 포함된다.

## 실행

기존 공개 월드를 다시 켤 때는 [운영 방법](../../docs/server-operations.md)을 따른다. [자동 재시작과 재접속 검증](../../docs/validation/20-auto-restart.md)은 별도 DB에서 실행한다.

Node.js 24 이상이 필요하다. TypeScript를 빌드 없이 `node`로 바로 실행한다.

1. `app/.env`에 `AUCTION_DB_PASSWORD`와 `AUCTION_KEY`를 넣는다(임의의 긴 문자열).
2. DB를 띄운다. Windows에서는 WSL 안의 Docker Engine으로 띄운다. 이 PC의 5432는 Windows에 설치된 PostgreSQL이 쓰고 있어 5433으로 연다.

   ```
   npm install
   npm run db
   ```

   `npm run db`는 창을 붙잡고 실행한다. WSL은 붙어 있는 프로세스가 없으면 곧 꺼지고 컨테이너도 함께 내려가므로, 개발하는 동안 이 창을 켜 둔다. 끄면 DB도 내려간다.

3. 기존 DB는 `node src/migrate.ts`만 실행한다. 아래 두 번째 명령은 **기존 데이터를 초기화**하므로 새 DB에 시험 매물을 만들 때만 사용한다.

   ```
   node src/migrate.ts
   node src/seed.ts
   ```
4. 서버를 켠다(`127.0.0.1:8791`).

   ```
   node src/server.ts
   ```

## 검사

번역 서버(8790)와 거래 서버(8791)를 실행한 뒤 저장소 루트에서 로컬 프록시를 켠다. 공유 HTTPS 주소의 연결 대상은 이 프록시의 `127.0.0.1:8792`다.

```powershell
node app/auction/src/msw_proxy.ts
```

프록시는 `/translate`를 번역 서버로, `/v1/*`와 `/health`를 거래 서버로 보낸다. `X-Relay-Key`와 `X-Auction-Key`를 각각 받은 값 그대로 전달한다.

Maker 편집 모드에서 공유 HTTPS 주소를 아래 명령에 넘기면 동일한 주소와 각자 키를 서버 전용 CSV 두 개에 쓰고 Refresh한다. 공개 월드에는 다시 출시한 뒤 반영된다.

```powershell
py -3.12 app/relay/write_msw_config.py "https://proxy.example.com" --maker-mcp 'C:/Nexon/MapleStory Worlds/MakerMCP/MakerMCP.exe'
```

WSL Python 3.12를 사용할 때는 `py -3.12`를 `wsl python3`로, 실행 파일 경로의 `C:/`를 `/mnt/c/`로 바꾼다.

```
npx tsc          # 타입
node --test      # 통합 테스트 (실행마다 별도 DB)
node src/audit.ts  # 정합성 검사 (개발용 DB)
```

두 유저의 거래를 확인하려면 Maker에서 판매를 등록하고 로그의 매물 번호를 `app/auction`에서 실행하는 `node src/verify_msw_buyer.ts 10002`의 인자로 넣는다. 스크립트는 실행할 때마다 별도 구매 계정을 만들고 로컬 거래 API로 구매·수령한다. Maker 판매자 쪽에서 완료 탭을 새로 열거나 갱신한 뒤 대금을 받으면 `node src/audit.ts`로 개발 DB를 검사할 수 있다.
