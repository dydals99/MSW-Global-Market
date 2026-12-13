# AGENTS.md

Codex 같은 에이전트가 이 저장소 루트에서 일할 때 읽는 파일이다. 규칙은 한곳에만 둔다.

- 이 저장소의 규칙(폴더 구조, app 규칙, 검증 규칙, 커밋 규칙)은 `CLAUDE.md`에 있다. 시작할 때 `CLAUDE.md`를 읽고 그대로 따른다. 여기에 규칙을 복사하지 않는다.
- `content/` 안의 파일(`.mlua`, `.ui`, `.map`, `.model`, 데이터셋)을 다루기 전에는 `content/AGENTS.md`를 읽고 따른다. 거기서 요구하는 MSW 스킬은 `.agents/skills/`(= `content/.agents/skills/`)에 있다.
- 사용자에게는 한국어로 답한다.
- 진행 중인 작업의 인계 문서가 `docs/codex-handoff.md`에 있으면 먼저 읽는다(개인 문서라 Git에는 없다).
