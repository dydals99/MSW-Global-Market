# 같은 장비를 서로 다른 서버가 판매 중으로 기억하면

2026-12-14 · [V2 설계](17-auction-split-storage.md) · [재현 스크립트](../../app/spikes/16-auction-instances/stale.lua) · [저장 코드](../../content/RootDesk/MyDesk/Auction/AuctionSplitStorage.mlua)

## 확인한 환경

[넥슨의 월드 인스턴스 설명](https://maplestoryworlds-creators.nexon.com/en/docs/?postId=984)에 따르면 인스턴스는 독립적으로 실행되며 같은 월드의 DataStorage를 공유한다. [월드 인스턴스 간 통신 예제](https://maplestoryworlds-creators.nexon.com/en/docs?postId=999)는 Maker에서 모든 사용자가 같은 인스턴스에 들어간다고 설명한다.

Maker에서 `play -virtual_player 2`를 실행했다. `list_contexts`에 `server_main`과 `client`만 표시됐다. 별도 방 생성도 시도했으나 Maker가 시험용 맵을 인스턴스 맵으로 인식하지 않았다. 방은 생성되더라도 월드 인스턴스와 구분된다. 시험용 변경은 복원했다.

실험은 한 Maker 서버에서 같은 시험 시장을 두 차례 독립적으로 불러왔다. A와 B의 메모리 상태와 잠금 표가 다른 객체인지 확인한 뒤, 각 호출 직전에 V2가 사용할 상태만 교체했다. 실제 저장과 조회에는 Maker의 GlobalDataStorage와 기존 거래 코드를 썼다. 공개 월드 두 곳을 띄워 얻은 실측으로 해석할 수 없다.

## 동시 요청 없이도 재현된 이중 판매

1. 판매자가 장비 한 개를 1억 메소에 등록했다. A와 B는 모두 판매 중인 매물을 읽었다.
2. A에서 구매자 a가 결제했다. 저장이 끝날 때까지 기다렸다.
3. B에서 검색을 새로 요청했지만 메모리에 매물이 한 개 남아 있었다. 구매자 b가 같은 장비를 구매했다.
4. B의 저장이 끝난 뒤 메모리를 버리고 저장소를 다시 읽었다.

| 대조 항목 | 관찰값 |
| --- | ---: |
| A와 B의 성공 응답 | 2건 |
| 두 지갑의 실제 차감 합계 | 200,000,000메소 |
| 저장된 구매 장부 합계 | 100,000,000메소 |
| 장비 수령 권리가 남은 구매자 | b 한 명 |

두 서버 상태가 같은 매물과 같은 다음 장부 번호를 갖고 있었다. B는 a의 지갑을 건드리지 않고 b의 지갑만 차감하면서 매물과 같은 번호의 장부를 덮어썼다. 두 번의 저장이 각각 성공해도 지갑과 장부를 전체로 보면 1억 메소가 어긋난다. 장비 두 개가 실제 지급된 상황은 관찰하지 않았다.

이 결과는 단일 서버를 전제로 한 V2를 독립된 두 처리기에 적용했을 때의 문제다. V2가 단일 서버에서 수행한 검증은 여전히 유효하다. [이후 검증](19-auction-shared.md)에서 변경한 저장 방식과 PostgreSQL을 비교했다.

## 재현

Maker를 Refresh하고 Play를 시작한 뒤 MCP의 `server_main`에서 [stale.lua](../../app/spikes/16-auction-instances/stale.lua)를 한 번 실행한다. `[V2race]` 로그에서 `cached=1`, `debits=200000000`, `ledger=100000000`, `owner=b`, `cleanup=0 empty=true`를 확인했다. 스크립트는 실행마다 새 시장을 만들고 해당 시장의 키만 삭제한다.
