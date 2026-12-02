# L6-controller 리뷰
결과: 통과
범위 밖 무기록: 0

## 범위 확인
- 검사 명령 재실행: 인계 숫자와 일치 (`npm run typecheck` 오류 0, `npm test` Test Files 29 passed, Tests 571 passed; `tests/unit/controller.test.ts` 46 passed)
- 범위 밖 판단:
  - 없음 (바뀐 파일은 `src/content/controller.ts`, `src/content/index.ts`, `tests/unit/controller.test.ts`와 기록 파일뿐. 추적 안 된 `work/lazy-translation/metrics.csv`는 run의 측정 파일)

## Opus 확인
- 브리프에 없던 결정이 인계에 빠짐없이 있는가: 예. 체크포인트 한 커밋, `loading` 표시로 대기 중 "번역 중", 설정 함수 없으면 동기 요청, `undefined`·거부 시 기본값, `chrome-mock.ts` 안 고침, 테스트 헬퍼 복제가 인계에 있고 diff와 같다.
- 테스트 기대값을 바꾸거나 빼서 통과시키지 않았는가: 예. 테스트 파일에서 지운 줄 없음. 추가 14개가 완료 조건 항목을 모두 덮는다(동적 콘텐츠 false는 기존 테스트가 덮음).
- 제약과 프로젝트 규칙을 지켰는가: 예. 콘텐츠 스크립트는 `get-scope-settings` 메시지로만 설정을 받는다. `src/pdf/viewer.ts`는 고치지 않았고 `scopeSettings`를 넘기지 않는다. 메시지에 `undefined` 필드를 넣지 않는다. 캐시만 찾을 그룹은 같은 `groups` 안에 있어(L5) 진행률 계산 `groups.length - cacheOnly.size`가 맞다.
- 인계가 실제 변경과 맞는가: 예.

## 남는 점 (반려 사유 아님)
- 설정을 기다리는 중 `dispose()`가 와도 그 시작은 진행한다. `dispose()`는 확장과 끊겼을 때 불리므로 이어진 요청은 연결 실패로 `fail()`에 가고 감시도 멈춘다. 그대로 둔다.
- "원문 보기 중 다가옴 무시"는 단위 테스트에서 `PageTranslator.stopWatching()`이 먼저 막아 컨트롤러의 모드 검사까지 가지 않는다(인계 "발견한 것"). 코드상 모드 검사는 있다.
- 기다리던 시작이 취소돼도 받아 온 설정은 `scope`에 남는다. 다음 동적 콘텐츠 실행은 원문 보기 중이라 일어나지 않으므로 영향 없다.

## 반영한 것 (통과일 때)
- 영구 문서: 루트 `SPEC.md` 13장에 "화면 근처 번역: 컨트롤러" 줄 추가(근거: lazy-translation/L6-controller). `docs/STATE.md` 다시 씀(L6 추가, 지금 동작, "아직 없는 것"을 L7·L8·L9로). `docs/DECISIONS.md`는 SPEC 13장을 가리키는 한 줄이라 그대로.
- 다음 브리프 확인: L7은 컨트롤러와 무관. L8 브리프는 인계("다음 작업에 영향")와 맞고, "알려진 함정"에 번역 시작 때 설정을 비동기로 받아 온 뒤 요청한다는 점을 더했다.
