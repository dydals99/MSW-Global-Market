# MSW DataStorage와 외부 거래 API 비교

이 문서는 한 매물에 시험 지갑을 넣은 첫 실험이다. 이후 [공통 경매장 화면에서 공유 지갑과 수령, 재시작까지 검증한 기록](15-auction-parity.md)을 추가했다.

2026-12-14 · Maker Play 단일 월드 인스턴스 · [비교 코드](../../app/spikes/13-auction-storage/compare.lua) · [격리 서버](../../app/auction/src/verify_maker_retry.ts)

처음에는 Node.js와 PostgreSQL로 거래 정합성과 장애 복구를 검증하려고 거래 서버를 분리했다. 이후 MSW의 저장 기능으로 같은 매물의 부분 구매를 처리할 때 어떤 차이가 생기는지 확인했다. MSW는 [월드 인스턴스 사이에 저장소를 공유](https://maplestoryworlds-creators.nexon.com/ko/docs/?postId=984)하고 [여러 키를 원자적으로 저장하는 기능](https://maplestoryworlds-creators.nexon.com/ko/docs/?postId=692)도 제공한다.

## 비교 조건

- 양쪽에서 엘릭서 가격 110~260메소의 매물 16개를 준비했다. 단가 110메소인 매물에 20개를 넣고, 나머지는 한 개씩 넣었다. 시험 구매자 8명에게 각 1,000억 메소를 배정했다.
- DataStorage는 `TransactSetAndWait`로 16개 키를 함께 저장했다. 구매 대상 키에 매물, 시험 지갑 8개, 요청별 결과를 한데 저장했다. `GetAndWait`로 읽은 값이 그대로일 때만 `UpdateAndWait`로 갱신했다. 이전 값이 다르면 오류 2000000을 확인한 뒤 다시 읽었다. 시도 횟수는 요청당 최대 12회다. 실험 후 시험 키를 삭제했다.
- 외부 API는 [MSW 서버](../../content/RootDesk/MyDesk/Auction/AuctionGateway.mlua)에서 루프백 HTTP로 호출했다. 매물 1만 건을 넣은 격리 DB에 추가한 매물 16개의 ID로 대상을 제한했다. [PostgreSQL 거래](../../app/auction/src/trade.ts)는 매물 잠금과 구매자 잔액 변경, 장부, 수령 대기 아이템, 재전송 응답 저장을 포함한다. Redis는 사용하지 않았다.
- 검색은 알려진 16개 중 소비 탭, 가격 130~200메소 조건으로 8개를 찾고 가격순으로 대조했다. DataStorage는 일괄 조회 후 스크립트에서 걸렀고 PostgreSQL은 SQL로 걸렀다. 각각 준비 요청 1회를 제외하고 10회 측정했다.
- 구매는 Maker 서버에서 8개 타이머를 같은 지연 50ms로 예약해 각각 3개씩 요청했다. 8개 작업이 끝나면 2개를 추가로 구매하고 같은 요청 ID로 한 번 더 보냈다. 실제 접속자 8명을 동원한 실험은 아니다.

## 측정 결과

| 확인 항목 | MSW DataStorage | 외부 HTTP와 PostgreSQL |
| --- | ---: | ---: |
| 조건 검색 10회 중앙값 | 17ms | 35ms |
| 조건 검색 범위 | 16~18ms | 33~37ms |
| 구매 8건 종료까지 걸린 시간, 예약 지연 포함 | 273ms | 137ms |
| 3개씩 구매 성공 / 잔량 부족 | 6건 / 2건 | 6건 / 2건 |
| 마지막 2개 구매와 동일 요청 재전송 후 체결 | 7건 | 7건 |
| 총 판매량 / 결제액 / 수수료 | 20개 / 2,200메소 / 110메소 | 20개 / 2,200메소 / 110메소 |

최종 실행에서 DataStorage의 조건부 갱신 충돌은 25회였다. 재시도 후 성공한 요청도 포함한다. 검색 시간 원자료는 다음과 같다.

```text
DataStorage (ms)  18 16 18 17 16 17 17 16 17 18
HTTP + PG (ms)    34 35 35 35 34 37 33 35 34 35
```

## 판단과 한계

작은 후보 목록을 읽을 때는 DataStorage 경로가 짧았다. 한 매물에 주문이 겹칠 때는 조건부 갱신 충돌이 반복됐다. 실행 순서, 타이머 지연, 응답 크기, HTTP 비용, 저장하는 데이터가 서로 다르다. 구매 시간은 한 번의 작업 묶음에 대한 관측값이다. 두 저장소 자체의 성능 순위를 뜻하지 않는다.

DataStorage 예제에서 물품과 지갑을 한 키에 묶으면 해당 매물 안에서 부분 구매와 중복 요청을 제어할 수 있다. 여러 매물이 지갑 하나를 공유하는 거래, 인벤토리 수령, 전체 매물 검색, 인스턴스 간 경합과 장애 복구는 이 예제에서 검증하지 않았다. 실제 프로젝트는 지갑과 소유권을 여러 거래에서 공유하고 SQL로 장부를 대조할 수 있도록 PostgreSQL을 유지한다. 별도 서버 운영과 HTTP 호출 제한은 이 선택의 비용이다.

## 재현

1. Maker를 편집 모드로 두고 [거래 서버 설정](../../app/auction/README.md)을 준비한다. 기존 서버 전용 CSV 두 개가 있어야 한다. `app/auction`에서 `node src/verify_maker_retry.ts --storage`를 실행한다.
2. Maker Refresh 후 Play를 시작한다. Maker MCP의 `server_main`에서 `_HttpService.httpEnabled = true`를 실행한다. 공개 월드용 설정을 변경하지 않는다.
3. 같은 실행 공간에서 [compare.lua](../../app/spikes/13-auction-storage/compare.lua) 전체를 한 번 실행한다. 콘솔에서 `[Storage] PASS`와 `cleanup=0`을 모두 확인한다.
4. Node 검증기가 별도 DB의 판매 합계와 정합성을 확인한 뒤 원래 CSV를 복원한다. 복원 로그를 확인하고 Maker를 편집 모드로 돌려 Refresh한다. 실험 제한 시간은 4분이다.
