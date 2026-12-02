# L5-page-translator 리뷰
결과: 통과
범위 밖 무기록: 0

## 범위 확인
- 검사 명령 재실행: 인계 숫자와 일치 (`npm run typecheck && npm test` exit 0, Test Files 29 passed, Tests 557 passed; `tests/unit/page-translator.test.ts` 38 passed)
- 범위 밖 판단:
  - 없음 (바뀐 파일은 `src/content/page-translator.ts`, `tests/unit/page-translator.test.ts`와 기록 파일뿐. 추적 안 된 `work/lazy-translation/metrics.csv`는 run의 측정 파일)

## Opus 확인
- 브리프에 없던 결정이 인계에 빠짐없이 있는가: 예. `PageTranslateOptions` 이름, 캐시만 찾을 그룹을 요청 그룹 뒤에 이어 한 배열로 보냄, `remember`가 받아들인 그룹만 감시 해제, 빈 id 배열도 항상 넘김, `entered`+범위 없음은 범위 없음 경로, 미리 번역 대상·실패 처리 모두 인계에 있고 diff와 같다.
- 테스트 기대값을 바꾸거나 빼서 통과시키지 않았는가: 예. 기존 테스트 파일에서 지운 줄은 import 두 줄뿐이고 기대값은 그대로. 추가 15개가 완료 조건 항목을 모두 덮는다.
- 제약과 프로젝트 규칙을 지켰는가: 예. 페이지 DOM에 더하는 것 없음(감시는 `IntersectionObserver`, 목록은 메모리), 컨트롤러 손대지 않음. L4 리뷰 함정대로 `isConnected`가 아닌 블록도 감시 목록에서 지운다. 빈 `screenIds`·`cacheOnlyIds`는 백그라운드(`batchesOf`, `idSetOf`)에서 없는 것과 같게 처리돼 문제없다.
- 인계가 실제 변경과 맞는가: 예.

## 남는 점 (반려 사유 아님)
- 미리 번역의 두 번째 요청이 실패하면 그 숨음 그룹은 감시에서 빠진 채로 남는다. 다음 전체 번역에서 다시 모이므로 그대로 둔다.
- 캐시 결과보다 다가옴이 먼저 오면 같은 노드를 다시 요청할 수 있다(인계 "발견한 것"). 비용은 캐시 적중 한 번 정도라 그대로 둔다.

## 반영한 것 (통과일 때)
- 영구 문서: 루트 `SPEC.md` 13장에 "화면 근처 번역: 페이지 번역기" 줄 추가(근거: lazy-translation/L5-page-translator). `docs/STATE.md` 다시 씀(L5 추가, "아직 없는 것"을 L6·L7로). `docs/DECISIONS.md`는 SPEC 13장을 가리키는 한 줄이라 그대로.
- 다음 브리프 확인: L6 브리프의 `PageTranslator` 모양(`translate` 셋째 인자, `onEnter`, `stopWatching`, `TranslateOptions`)은 구현과 맞다. "알려진 함정"에 빈 id 배열도 싣기, jsdom 가짜 `IntersectionObserver`·위치 목, `onEnter` 블록이 이미 감시 해제됨을 더했다.
