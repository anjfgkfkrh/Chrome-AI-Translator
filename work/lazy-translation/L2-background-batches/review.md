# L2-background-batches 리뷰
결과: 통과
범위 밖 무기록: 0

## 범위 확인
- 검사 명령 재실행: 인계 숫자와 일치 (`npm run typecheck` 오류 0, `npm test` Test Files 28 passed, Tests 517 passed)
- 범위 밖 판단:
  - 없음 (변경 파일은 수정 가능 범위 6개와 기록 파일뿐. 미추적 `work/lazy-translation/metrics.csv`는 단계 기록 파일)

## Opus 확인
- 브리프에 없던 결정이 인계에 빠짐없이 있는가: 예. `spans` 신설(`halves`는 그대로), `Assembler.ownerOf`, `Priority`·`Limiter` export, `idSetOf`·`TranslateOptions`, 오류 때 `failed` 식, 테스트 도우미 옵션 추가가 모두 적혀 있다.
- 테스트 기대값을 바꾸거나 빼서 통과시키지 않았는가: 예. 기존 테스트는 `run()` 도우미에 선택 옵션 두 개를 더했을 뿐이고 기대값 변경은 없다.
- 제약과 프로젝트 규칙을 지켰는가: 예. `BATCH_MAX_CHARS`·`batchMaxNodes`·`halves`는 그대로다. `screenIds`가 없으면 모든 조각이 `rest`로 가 예전처럼 `pack` 한 번이다. `Limiter`는 자리 넘김(`active` 유지)과 중단 때 해당 단계 큐에서 빼기를 둘 다 맞췄고 테스트가 확인한다. 화면 안 판단은 `ownerOf`로 원래 그룹 ID를 쓴다. 캐시만 찾을 그룹의 캐시 미스는 `misses`·`keyById`에 들어가지 않아 실패로 세지 않는다. 기록은 `beginLog`에 캐시만 찾을 것을 뺀 수, `finishLog`가 `cacheOnlyHits`를 `total`에 더한다.
- 인계가 실제 변경과 맞는가: 예.
- 참고(문제 아님): 캐시를 못 읽으면 캐시만 찾을 그룹은 결과 없이 조용히 빠진다. 설계 6절의 "캐시 없이 진행"과 맞고, 콘텐츠 쪽은 감시를 계속하므로 다가오면 다시 요청된다(L5 브리프 그대로).

## 반려 사유 / 수정 지시 (반려일 때)
- 해당 없음

## 반영한 것 (통과일 때)
- 영구 문서: 루트 `SPEC.md` 13장에 "화면 근처 번역: 백그라운드 배치" 행(근거: lazy-translation/L2-background-batches) 추가(`docs/DECISIONS.md`는 13장을 가리킴). `docs/STATE.md` 다시 씀.
- 다음 브리프 확인: L5(`TranslateOptions`의 `screenIds`·`cacheOnlyIds`는 그룹 ID 문자열), L6(메시지에 값이 있을 때만 두 필드, 캐시만 찾을 그룹의 결과 수만큼 진행률 전체에 더함)이 인계의 "다음 작업에 영향"과 맞음. 고칠 것 없음.
