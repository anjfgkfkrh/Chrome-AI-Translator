# L3-block-position 리뷰
결과: 통과
범위 밖 무기록: 0

## 범위 확인
- 검사 명령 재실행: 인계 숫자와 일치 (`npx vitest run tests/unit/collect.test.ts` Tests 62 passed, `npm run typecheck` 오류 0, `npm test` Test Files 28 passed, Tests 531 passed)
- 범위 밖 판단:
  - 없음 (변경 파일은 수정 가능 범위 3개와 기록 파일뿐. 미추적 `work/lazy-translation/metrics.csv`는 단계 기록 파일)

## Opus 확인
- 브리프에 없던 결정이 인계에 빠짐없이 있는가: 예. `isOnScreen`을 `positionOf`로 합침, `position` 초깃값 `"hidden"` 뒤 채움, 테스트 도우미 `place()`, `nearScreens` 전달 테스트가 모두 적혀 있다.
- 테스트 기대값을 바꾸거나 빼서 통과시키지 않았는가: 예. 바뀐 기대값은 브리프가 허용한 "화면 안이면 screen" 테스트(`[true, false, false]` → `["screen", "far", "hidden"]`) 하나뿐이다.
- 제약과 프로젝트 규칙을 지켰는가: 예. 이름·시그니처·분류 규칙이 브리프와 같다(가로는 화면과 겹쳐야 근처, `rootMargin` "100% 0px"과 같은 기준). 경계 테스트가 여백 0·한 화면의 위아래 끝, 한 화면 거리 바로 안·밖, 너비 0·높이 0, 가로 밖을 다룬다. DOM은 읽기만 한다. `page-translator.ts`는 `visible` 비교 한 줄만 바꿨다.
- 인계가 실제 변경과 맞는가: 예.

## 반려 사유 / 수정 지시 (반려일 때)
- 해당 없음

## 반영한 것 (통과일 때)
- 영구 문서: 루트 `SPEC.md` 13장에 "화면 근처 번역: 블록 분류" 행(근거: lazy-translation/L3-block-position) 추가(`docs/DECISIONS.md`는 13장을 가리킴). `docs/STATE.md` 다시 씀.
- 다음 브리프 확인: L5 브리프가 이미 "near"면 `nearScreens` 1, "visible"·"page"면 0으로 정해 인계의 "다음 작업에 영향"(아직 `nearScreens`를 넘기지 않음)과 맞음. `Group.position`·`block` 이름도 같음. 고칠 것 없음.
