# MSW 경매장 연결 검증

[검증 목록](../validation.md) · [프로젝트 소개](../../README.md)

> 판매자와 별도 API 구매자가 아이템 30개를 거래했고, 300만 메소 중 판매자가 285만 메소를 수령했다.

[게임 화면과 RPC](../../content/RootDesk/MyDesk/Auction) · [두 번째 구매자](../../app/auction/src/verify_msw_buyer.ts) · [정합성 검사](../../app/auction/src/audit.ts)

## 서버 입장과 설정

- 2026-12-13 Maker Play에서 `AuctionGateway`가 서버 전용 `AuctionConfig`로 거래 서버 HTTPS 터널의 `/v1/enter`를 호출했다. Maker 서버 로그는 `[VRF] AuctionGateway enter ok=true created=true meso=100000000000`이었다.
- 설정 갱신은 [`app/relay/write_msw_config.py`](../../app/relay/write_msw_config.py), 입장 호출은 [`content/RootDesk/MyDesk/Auction/AuctionGateway.mlua`](../../content/RootDesk/MyDesk/Auction/AuctionGateway.mlua)와 [`app/auction/src/app.ts`](../../app/auction/src/app.ts)에 있다. 번역과 거래에 별도 터널 주소를 사용해 CSV 두 개 갱신과 Maker Refresh 완료를 확인했다.

## 검색과 구매 수령

- Maker에서 방어구 검색 1쪽과 2쪽에 각각 6건이 표시됐고 서버가 반환한 전체 매물 수는 4,942건이었다. 인벤토리는 서버에서 인스턴스 5개와 잔액 1,000억 메소를 읽었다. 코드는 [`content/RootDesk/MyDesk/Auction/AuctionUI.mlua`](../../content/RootDesk/MyDesk/Auction/AuctionUI.mlua), [`content/RootDesk/MyDesk/Inventory/InventoryUI.mlua`](../../content/RootDesk/MyDesk/Inventory/InventoryUI.mlua), [`app/auction/src/queries.ts`](../../app/auction/src/queries.ts)에 있다.
- Maker에서 3010번 매물을 24,833,000 메소에 구매했다. 완료 탭에 1건이 표시됐고 개별 수령으로 인벤토리 인스턴스가 5개에서 6개로 늘었다. 이어 모두 받기를 호출하면 0건이 반환됐다. UI는 [`app/ui_build/build_auction.cjs`](../../app/ui_build/build_auction.cjs)로 생성했고 수령 응답은 [`app/auction/src/app.ts`](../../app/auction/src/app.ts)에서 조립한다.

## 다섯 언어로 같은 매물 찾기

2026-12-13에 [아이템 목록](../../app/auction/src/catalog.ts)에서 `item.1302056`의 이름을 읽고 개발 DB의 [검색 함수](../../app/auction/src/queries.ts)를 호출했다. 각 이름에 `exact: true`, `pageSize: 6`을 지정하고 전체 건수와 첫 페이지의 매물 번호를 순서대로 비교했다.

| 한국어 | 영어 | 번체 | 간체 | 일본어 |
| --- | --- | --- | --- | --- |
| 스파타 | Kopis | 紫凌劍 | 一刀两断 | ファルシオン |

다섯 검색 모두 전체 89건, 첫 페이지 매물 번호는 7195, 3804, 3785, 19, 12, 9 순이었다. 첫 페이지의 아이템 종류 ID도 모두 일치했다. 전체 페이지의 매물 번호 일치는 미측정이다.

## 찜과 판매 취소

- Maker에서 1815번 매물을 찜하자 찜목록에 1건이 표시됐고 다시 눌러 해제했다. 가격 0을 입력하면 `BAD_PRICE`가 표시됐다. 10001번 매물을 개당 123,456 메소로 등록한 뒤 취소했고, 완료 탭의 모두 받기로 인벤토리 인스턴스가 5개에서 6개로 돌아왔다. 가격 오류 안내를 Maker에서 한국어·영어·번체·간체·일본어·스페인어로 확인했다. [`app/glossary/check_ui_text.py`](../../app/glossary/check_ui_text.py)는 문자열 189개에서 오류 0개를 보고했다.

## 두 계정 간 거래와 수수료

- Maker 판매자가 10002번 매물에 아이템 30개를 개당 100,000 메소로 등록했다. [`app/auction/src/verify_msw_buyer.ts`](../../app/auction/src/verify_msw_buyer.ts)의 별도 `playerId`가 HTTP API로 3,000,000 메소를 지불했다. 스크립트는 수령 전 인벤토리가 그대로이고 수령 후 인스턴스가 5개에서 6개로 늘었으며, 받은 인스턴스 수량이 30개임을 확인했다.
- Maker 판매자 완료 탭의 대기 금액과 수령 로그는 모두 2,850,000 메소였다. 수수료는 150,000 메소였고, 판매자 잔액은 99,975,167,000에서 99,978,017,000 메소로 늘었다. 이후 개발 DB의 `node src/audit.ts`에서 메소 총량, 유저별 장부, 등록·수령 대기 아이템, 판매 아이템 소유자 검사 5개가 통과했다.

## 기존 판매창 복원 후 재검증

- 판매창의 기존 8×7 인벤토리 격자와 점선 드롭 영역을 복원하고 Maker 마우스 입력으로 첫 아이템을 드래그했다. 드롭 후 가격 0은 거절됐고 10003번 매물은 등록·취소 후 완료 탭에서 돌려받았다. 같은 조작으로 등록한 10004번 매물은 별도 API 구매자가 50개를 5,000,000 메소에 구매·수령했다.
- 복원 후 Maker 판매자는 10004번 매물의 대금 4,750,000 메소를 받았다. 검색은 1·2쪽에 각각 6건을 표시했고, 찜 등록·해제와 1815번 매물 구매 및 개별 수령도 다시 확인했다. 개발 DB audit 5개 항목과 통합 테스트 11개가 통과했다.

---

**관련 검증** · [동시 구매와 중복 요청](10-auction-consistency.md) · [장애 대응과 복구](12-auction-failure.md)
