# MSW_PJ

메이플스토리 월드(MSW) 포트폴리오 프로젝트. 다국어 유저가 같은 월드에서 거래하고 대화하는 모습을 보여준다. 2026-12-13부터 경매장 거래 서버(Node.js + PostgreSQL + Redis)에 집중한다. 단계별 계획은 `docs/plan.md`에 있다(개인 문서라 Git에는 올리지 않는다).

## 폴더 구조

| 경로 | 내용 |
| --- | --- |
| `content/` | MSW 프로젝트. MSW 툴이 관리한다 |
| `content/RootDesk/MyDesk/Glossary/` | 용어 사전 (MSW 데이터셋 CSV). 게임, 중계 서버, 에이전트가 함께 읽는다 |
| `content/RootDesk/MyDesk/Localization/` | 문자열 테이블 `UIText` (MSW LocaleDataSet, 6개 언어). 보스·마을·아이템 이름은 넣지 않는다 |
| `content/RootDesk/MyDesk/Shop/` | 경매장 아이템 데이터(폴더 이름은 아직 `Shop`). 아이템 이름은 용어 사전에서 `id`로 찾는다 |
| `app/glossary/` | 데이터 검사. 용어 사전을 고치면 `check.py`, `check_shop.py`, `check_ui_text.py`를, 경매장 아이템 데이터를 고치면 `check_shop.py`를, 문자열 테이블을 고치면 `check_ui_text.py`를 실행한다 |
| `app/ui_build/` | `.ui`를 만드는 UIBuilder 스크립트 (Node.js). 경매장 UI는 Maker에서 고치지 않고 `build_auction.cjs`를 고쳐 다시 만든다 |
| `app/relay/` | 번역 중계 서버 (FastAPI + vLLM) |
| `app/auction/` | 경매장 거래 서버 (Node.js + TypeScript, PostgreSQL, Redis). 메소와 아이템의 원본 |
| `app/agent/` | UI 검사 에이전트 |
| `app/spikes/` | 기술 검증 코드. `NN-이름` 폴더 하나가 검증 하나 |
| `docs/validation.md` | 검증별 목적, 방법, 결과, 결론 |
| `docs/glossary.md`, `docs/ui-text.md`, `docs/shop-data.md` | 용어 사전, 문자열 테이블, 경매장 아이템 데이터의 기준, 출처, 확인 방법 |

채팅 번역 흐름: MSW 클라이언트 → MSW 서버 스크립트 → `app/relay` → 번역 모델 → MSW 서버 → 각 클라이언트

경매장 흐름: MSW 클라이언트 → MSW 서버 스크립트 → `app/auction` → PostgreSQL·Redis → MSW 서버 → 클라이언트

## content 규칙

- `content/` 안의 작업은 `content/CLAUDE.md`와 거기서 불러오는 `AGENTS.md`를 따른다. 여기에 규칙을 복사하지 않는다.
- 폴더 구조를 바꾸지 않는다. 새 스크립트는 `content/RootDesk/MyDesk/<기능>/`에 둔다.
- `.codeblock`과 `.directory`는 Maker Refresh가 만든다. 직접 만들거나 고치지 않고, 생성되면 `.mlua`와 함께 커밋한다.

## app 규칙

- Python 3.12를 쓴다. 파일과 함수는 `snake_case`, 클래스는 `PascalCase`로 쓴다.
- `app/auction`만 Node.js 24 + TypeScript로 쓴다. 빌드 없이 `node`로 실행하므로 타입만 지우면 되는 문법만 쓴다(`enum`, 생성자 매개변수 속성 금지). 파일은 `snake_case`, 함수와 변수는 `camelCase`, 타입은 `PascalCase`로 쓰고, 고친 뒤 `npx tsc`로 타입을 검사한다.
- MSW와 주고받는 JSON 키는 `camelCase`로 쓴다.
- 비밀 값은 `app/.env`에만 둔다. 코드, 로그, 문서에 적지 않는다.
- 검증 코드는 가능한 한 작게 유지하고, `relay`와 `agent`에서 `spikes`를 import하지 않는다.

## 검증 규칙

- 실제로 측정한 값만 `docs/validation.md`에 적는다. 측정 전에는 "미측정"으로 둔다.
- 코드가 `content`와 `app` 양쪽에 있으면 두 위치를 모두 적는다.
- 검증 하나에 커밋 하나를 만들고, 커밋 메시지에 결과를 요약한다.

## 커밋 규칙

`접두어: 한국어 요약` 형식으로 쓴다.

| 접두어 | 용도 |
| --- | --- |
| `init` | 저장소 초기화 |
| `feat` | 새로운 기능 |
| `fix` | 버그 수정 |
| `docs` | 문서 수정 |
| `style` | 포맷팅 등 기능 변화 없는 변경 |
| `refactor` | 리팩토링 |
| `test` | 테스트 코드, 기술 검증 (예: `test: MSW 서버 HTTP POST 왕복 평균 320ms 확인`) |
| `chore` | 빌드 설정, 패키지 관리 등 |
| `perf` | 성능 개선 |
| `ci` | CI 설정 |
