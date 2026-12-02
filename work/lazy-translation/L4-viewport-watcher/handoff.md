# L4-viewport-watcher 인계
커밋: ada2bf2 | 상태: 완료

## 검사 결과 (실행한 명령과 출력 숫자)
| 명령 | 출력 숫자 |
|---|---|
| `npx vitest run tests/unit/viewport.test.ts` | Tests 11 passed (11) |
| `npm run typecheck` | 오류 0 |
| `npm test` | Test Files 29 passed (29), Tests 542 passed (542) |

## 브리프에 없던 결정
- 교차한 블록은 바로 감시를 풀고(`unobserve`) 알리기 전까지 "기다리는 블록"으로 둔다. `isWatching`은 감시 중이거나 기다리는 블록이면 true, `watch`도 기다리는 블록은 다시 등록하지 않는다(설계 7절 "감시 중인 노드는 처리 중", 두 번 알림 방지).
- `prune()`은 감시 중과 기다리는 블록 모두에서 빠진 블록을 풀고 돌려준다.
- `isIntersecting`이 false인 알림은 무시한다.
- `stop()` 뒤 `watch`를 부르면 새 `IntersectionObserver`로 다시 시작한다.
- 여백이 같으면 `IntersectionObserver`를 다시 만들지 않는다. `nearScreens`가 2 이상이면 `200% 0px`처럼 곱한다.
- 범위 밖 변경 없음 (`work/lazy-translation/metrics.csv`는 시작 전부터 추적 안 된 파일).

## 발견한 것 (함정, 실패 교훈, 기존 코드의 버그)
- 테스트 tsconfig에 `noUncheckedIndexedAccess`가 켜져 있어 배열 구조 분해가 `| undefined`가 된다. 테스트 도우미가 고정 길이 튜플을 돌려주게 했다.
- `npx eslint`는 이 저장소에 설정이 없어 돌지 않는다.

## 상위로 올린 것
없음

## 다음 작업에 영향
- L5: `onEnter`로 받은 블록은 이미 감시가 풀린 상태다. 알리기 전 빠진 블록은 `onEnter`에 오지 않고, 감시 목록에서도 빠진다.
- 크기 0으로 교차한 블록은 계속 감시한다(나중에 보이게 되면 다시 교차 알림이 와야 잡힌다).
