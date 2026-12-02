> 읽는 때: 지금 진행 중인 단계와 배포 상태가 필요할 때.

- 배포: v0.4.0 (원문 찾기). 기본 브랜치 `main`, 작업 브랜치 `mvp`.
- 진행 중: `lazy-translation` (화면 근처 번역, v0.5.0 예정). 계획 `work/lazy-translation/PLAN.md`, 설계 `docs/superpowers/specs/2026-12-02-lazy-translation-design.md`.
- 끝난 작업: L1-scope-settings. `Settings`에 세 설정(`translationScope`·`splitFirstScreen`·`pretranslateHidden`)과 `ScopeSettings`·`DEFAULT_SCOPE_SETTINGS`·`setScopeSettings`(`src/shared/storage.ts`), 콘텐츠 스크립트용 `get-scope-settings` 메시지(`src/background/index.ts`). 아직 이 설정을 쓰는 코드와 옵션 화면은 없음(L5·L6·L7).
