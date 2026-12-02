# L4-viewport-watcher 리뷰
결과: 통과
범위 밖 무기록: 0

## 범위 확인
- 검사 명령 재실행: 인계 숫자와 일치 (`npx vitest run tests/unit/viewport.test.ts` Tests 11 passed, `npm run typecheck` 오류 0, `npm test` Test Files 29 passed, Tests 542 passed)
- 범위 밖 판단:
  - 없음 (변경 파일은 수정 가능 범위 2개와 기록 파일뿐. 미추적 `work/lazy-translation/metrics.csv`는 단계 기록 파일)

## Opus 확인
- 브리프에 없던 결정이 인계에 빠짐없이 있는가: 예. 교차 즉시 감시 해제와 기다리는 블록(`pending`), `isWatching`·`watch`·`prune`이 기다리는 블록도 다룸, 교차 아님 무시, `stop()` 뒤 재시작, 같은 여백이면 observer 재사용, 2 이상 곱하기가 모두 적혀 있다.
- 테스트 기대값을 바꾸거나 빼서 통과시키지 않았는가: 예. 새 테스트 파일뿐이고 브리프 완료 조건 7개 항목을 모두 다룬다(150ms 경계 149/150, 문서 순서 `[a, c]`, 중복 등록·알림, 여백 1/0/2와 재등록, 크기 0, 빠진 블록·`prune`, `stop`, observer 없음).
- 제약과 프로젝트 규칙을 지켰는가: 예. 모양·기본 150ms·`rootMargin` 규칙·문서 순서 정렬이 브리프와 같고, DOM은 관찰만 한다. 다른 파일은 바꾸지 않았다.
- 인계가 실제 변경과 맞는가: 예.

## 반려 사유 / 수정 지시 (반려일 때)
- 해당 없음

## 반영한 것 (통과일 때)
- 영구 문서: 루트 `SPEC.md` 13장에 "화면 근처 번역: 다가옴 감시" 행(근거: lazy-translation/L4-viewport-watcher) 추가(`docs/DECISIONS.md`는 13장을 가리킴). `docs/STATE.md` 다시 씀.
- 다음 브리프 확인: L5 브리프의 모양·`onEnter` 처리(받은 블록을 감시 목록에서 지움)·`prune()` 사용이 인계와 맞음. 알리기 전 빠진 블록은 `onEnter`·`prune()` 어느 쪽에도 오지 않아 L5의 블록별 목록에 남을 수 있어 "알려진 함정"에 한 줄 더함.
- 참고(고치지 않음): 크기 0으로 교차한 블록은 계속 감시하지만, 교차 상태가 그대로인 채 크기만 생기면 `IntersectionObserver`가 다시 알리지 않을 수 있다. `display:none`에서 보이게 되는 흔한 경우는 교차 상태가 바뀌어 잡힌다. E2E(L8)에서 문제가 보이면 그때 다룬다.
