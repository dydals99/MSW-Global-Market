# auction: 경매장 거래 서버

경매장의 메소와 아이템을 PostgreSQL에 두고, 판매 등록·구매·수령을 트랜잭션으로 처리하는 서버다. MSW 서버 스크립트만 이 서버를 부르고, 클라이언트는 받은 결과를 보여 주기만 한다.

```
MSW 클라이언트 → MSW 서버 스크립트 → 터널(HTTPS) → auction (Node.js + TypeScript)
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

## 데이터 설계

- **메소와 아이템의 원본은 이 DB다.** MSW 서버는 유저마다 따로 돌고 재시작될 수 있어, 여러 지역 유저가 같은 시장을 쓰려면 밖에 원본이 하나 있어야 한다.
- **아이템마다 고유 id가 있다(`item_instances`).** 경매장에 올리고, 팔리고, 수령하는 동안 같은 행의 `owner_id`와 `location`(`inventory` → `listed` → `pending` → `inventory`)만 바뀐다. 아이템이 복사되거나 사라지면 행 수로 바로 드러난다.
- **메소가 움직일 때마다 `meso_ledger`에 한 줄을 남긴다.** 총량 검사가 이 표로 메소의 출처를 따진다.
- **같은 요청은 한 번만 처리한다(`processed_requests`).** MSW는 16초 안에 응답이 없으면 같은 요청을 다시 보낸다. 요청 id를 거래와 같은 트랜잭션에 저장해, 거래가 되면 기록도 반드시 남는다.
- 검색용 인덱스는 아직 넣지 않았다. 11-auction-search에서 전후를 잰다.

## 실행

Node.js 24 이상이 필요하다. TypeScript를 빌드 없이 `node`로 바로 실행한다.

1. `app/.env`에 `AUCTION_DB_PASSWORD`와 `AUCTION_KEY`를 넣는다(임의의 긴 문자열).
2. DB를 띄운다. Windows에서는 WSL 안의 Docker Engine으로 띄운다. 이 PC의 5432는 Windows에 설치된 PostgreSQL이 쓰고 있어 5433으로 연다.

   ```
   npm install
   wsl docker compose --env-file ../.env up -d --wait
   ```

3. 스키마와 시드 데이터를 넣는다. 매물 수를 주면 그만큼 만든다(기본 10,000).

   ```
   node src/migrate.ts
   node src/seed.ts
   ```
