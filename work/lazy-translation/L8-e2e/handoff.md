# L8-e2e 인계
커밋: 0c4ad2f | 상태: 완료

## 검사 결과 (실행한 명령과 출력 숫자)
| 명령 | 출력 숫자 |
|---|---|
| 체크포인트 1 `npm run test:e2e` (6a28a24) | 90 passed, 4 skipped |
| `npm run typecheck` | 오류 0 |
| `npm test` | Test Files 29 passed, Tests 571 passed |
| 체크포인트 2 `npm run test:e2e` (0c4ad2f) | 97 passed, 4 skipped |
| `npx playwright test --project=e2e tests/e2e/lazy.spec.ts tests/e2e/m5.spec.ts --repeat-each=3` | 39 passed |

## 브리프에 없던 결정
- `sw-helpers.ts`에 `storeSettings(serviceWorker, settings)`(settings를 통째로 씀)와 `PAGE_SCOPE` 상수를 더했다. `storeApiKey`는 `storeSettings`로 키 + `PAGE_SCOPE`를 쓴다.
- 직접 쓰기 테스트 중 웹 페이지를 번역하는 4곳(`m6.spec.ts` autoTranslateOrigins, `m7.spec.ts` 캐시 정리, `quality.spec.ts` 직접 입력 모델, `openrouter.spec.ts` OpenRouter 번역)에 `translationScope: "page", splitFirstScreen: false`를 더했다. `m3.spec.ts`에는 저장소 직접 쓰기가 없어(옵션 페이지 저장 결과 비교만) 고치지 않았다.
- 기대값 변경: 저장소 전체 비교 기대값은 깨지지 않아 고치지 않았다. 요청 개수·내용 기대값도 깨진 것이 없었다. 고친 기대값은 m5 "화면에 보이는 문단부터"뿐이다: 기본 설정(`storeSettings`로 키만)으로 돌리고, `p1` 없음 검사를 첫 요청의 앞 10그룹에서 첫 요청 전체로 넓혔다. 첫 그룹이 `p120`이라는 검사는 그대로다.
- `lazy.spec.ts` 1번(화면 안 3개 요청)은 화면 안 문단이 든 요청이 정확히 3개이고 그 요청에 다른 문단이 없음을 본다. 근처 문단의 요청 개수는 검사하지 않는다.
- 끝까지 스크롤은 한 화면씩 내리며 그때마다 화면 안 문단 번역을 기다린다(`scrollToEnd`). 한 번에 끝으로 가면 중간 문단이 근처에 들지 않아 "모두 번역"이 성립하지 않기 때문이다.
- "요청하지 않음"(숨은 메뉴 끔, 원문 보기 중 스크롤, 두 번째 방문) 검사는 고정 대기(300~500ms) 뒤 호출 수·내용을 본다. 없는 일을 확인하는 검사라 poll로 쓸 수 없다.

## 발견한 것 (함정, 실패 교훈, 기존 코드의 버그)
- `storeApiKey` 조정만으로 진단에 적힌 `openrouter.spec.ts:100`, `quality.spec.ts:54`·`:84`·`:108` 실패가 모두 풀렸다.
- 새 E2E는 처음부터 제품 동작과 맞았다. 제품 코드 문제는 보지 못했다.

## 상위로 올린 것
없음

## 다음 작업에 영향
- 새 E2E에서 기본 설정이 필요하면 `storeSettings(serviceWorker, { apiKeys: { anthropic: ... } })`를 쓴다. `storeApiKey`는 페이지 전체 + 나눠 보내기 끔을 함께 쓴다.
