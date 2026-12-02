# L1-scope-settings 리뷰
결과: 통과
범위 밖 무기록: 0

## 범위 확인
- 검사 명령 재실행: 인계 숫자와 일치 (`npm run typecheck` 오류 0, `npm test` Test Files 28 passed, Tests 504 passed)
- 범위 밖 판단:
  - 없음 (변경 파일은 수정 가능 범위 5개와 기록 파일뿐. 미추적 `work/lazy-translation/metrics.csv`는 작업 전부터 있던 단계 기록 파일)

## Opus 확인
- 브리프에 없던 결정이 인계에 빠짐없이 있는가: 예. 기본값 펼치기, 항목별 if/else, type-only import, sender 검사 없음이 모두 적혀 있다.
- 테스트 기대값을 바꾸거나 빼서 통과시키지 않았는가: 예. `storage.test.ts`의 기본값 `toEqual`에 세 키를 더했을 뿐 기존 키·값은 그대로다. 브리프가 정한 필드가 `Settings`에 들어가면 꼭 필요한 변경이고 인계에 기록됐다.
- 제약과 프로젝트 규칙을 지켰는가: 예. 옵션 페이지는 건드리지 않았고, 응답은 세 값만 골라 키가 콘텐츠 스크립트로 가지 않는다(SPEC 7.1). 테스트가 키 미포함을 확인한다. 기본값이면 저장값을 지우는 규칙도 지켰다.
- 인계가 실제 변경과 맞는가: 예.

## 반려 사유 / 수정 지시 (반려일 때)
- 해당 없음

## 반영한 것 (통과일 때)
- 영구 문서: 루트 `SPEC.md` 6장 `Settings`에 세 필드와 기본값 추가, 13장에 "화면 근처 번역: 설정 저장과 전달" 행(근거: lazy-translation/L1-scope-settings) 추가(`docs/DECISIONS.md`는 13장을 가리킴). `docs/STATE.md` 다시 씀.
- 다음 브리프 확인: L2(`settings.splitFirstScreen`), L5(`TranslationScope`), L6(`get-scope-settings`, `DEFAULT_SCOPE_SETTINGS`), L7(`setScopeSettings`, `ScopeSettings`), L8이 L1이 export한 이름과 맞음. 고칠 것 없음.
