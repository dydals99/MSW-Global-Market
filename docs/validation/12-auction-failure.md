# 12-auction-failure: 거래 서버 장애와 복구

[검증 목록](../validation.md) · [프로젝트 소개](../../README.md)

> PostgreSQL·Redis 중단, 구매 중 서버 종료, Maker 재전송을 재현했다. 네 실험 모두 복구 후 정합성 검사를 통과했다.

[장애 보고서](../auction-incidents.md) · [중단 실험](../../app/auction/src/verify_failure.ts) · [Maker 재전송](../../app/auction/src/verify_maker_retry.ts)

## 기존 문제와 변경 이유

기존 서버에서 PostgreSQL을 중단하자 유휴 연결 오류로 거래 서버까지 종료됐다. Redis만 중단하면 검색은 계속됐지만 `/health`는 정상일 때와 같은 응답을 보냈다. 운영자가 의존 서비스별 장애를 구분하고, 복구 후 거래가 한 번만 처리됐는지 확인할 수 있도록 상태 확인과 API별 지표를 추가했다.

## 방법과 결과

2026-12-13, Windows Node.js 24.22.2와 WSL Docker에서 측정했다. 아래는 최종 실행값이다. 중단 실험은 매물 1만 건의 전용 PostgreSQL 17·Redis 7과 실제 거래 서버 프로세스를 사용했다. Maker 실험은 개발용 PostgreSQL 안에 별도 DB를 만들었다.

| 실험 | 관찰 결과 |
| --- | --- |
| PostgreSQL 중단 | 거래 서버 생존, 상태 확인 503. 복구 후 미완료 구매 차감 0건, 같은 ID로 두 번 요청한 뒤 차감 1건 |
| Redis 중단 | 상태 확인 200 degraded. 검색 p95는 중단 전 1.80ms, 중단 중 4.90ms, 복구 후 1.73ms. 중단 중 구매와 수령 성공 |
| 구매 16건 처리 중 서버 강제 종료 | 재시작 직후 판매·차감·처리 기록 각 8건, 같은 요청 16건 재전송 후 각 16건 |
| Maker 구매 응답 지연 | 한 번의 구매 요청이 16,001ms 간격으로 두 번 도착. 동일 요청 ID, 메소 차감 1건, 클라이언트 응답 18,069ms |

## 결론

각 장애에서 복구 후 `audit` 5개 항목을 통과했다. 지표를 추가한 뒤 `node src/verify_consistency.ts`도 다시 실행했다. 같은 매물 구매 100건 중 성공 1건, 혼합 요청 5,000건 모두 성공, p95 23ms, 초당 1,336건이었다. 공개 월드의 장애 복구 시간과 지속 부하는 미측정이다.

[장애 보고서](../auction-incidents.md)에 장애를 만든 방법, 원인 추적, 코드 변경, 로그와 재현 절차를 정리했다. [통합 테스트 15개](../auction-incidents.md#통합-테스트-15개)가 모두 통과했다. [정합성 검사 5개](../auction-incidents.md#정합성-검사-5개)는 장애 실험과 개발 DB를 구분해 기록했다. 개발 DB에서 지급액과 잔액·수수료·미수령 대금 합계의 차이는 0메소였고, 등록 아이템 9,829개와 수령 대기 아이템 169개에서 오류가 발견되지 않았다.

검증 코드는 [`app/auction/src/verify_failure.ts`](../../app/auction/src/verify_failure.ts), [`app/auction/src/verify_maker_retry.ts`](../../app/auction/src/verify_maker_retry.ts)이며, Maker에서는 기존 [`content/RootDesk/MyDesk/Auction/AuctionGateway.mlua`](../../content/RootDesk/MyDesk/Auction/AuctionGateway.mlua)를 호출했다.

---

**관련 검증** · [동시 구매와 중복 요청](10-auction-consistency.md) · [공개 월드 호출 제한과 재전송](08-public-http.md)
