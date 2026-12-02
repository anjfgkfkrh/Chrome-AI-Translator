# L8-e2e: 화면 근처 번역 E2E와 기존 E2E 맞추기
모델: Sonnet / effort: medium | 선행: L6, L7 통과

## 목표
화면 근처 번역을 목 API E2E로 확인하고, 기존 E2E는 "페이지 전체 + 첫 화면 나눠 보내기 끔"으로 돌려 모두 통과시킨다.

## 완료 조건
- 새 `tests/e2e/lazy.spec.ts` 통과 (기본 설정 = 화면 근처, 나눠 보내기 켬):
  1. `long.html`: 첫 요청들에는 화면 근처 문단만 있고(예: `p150` 없음), 화면 안 문단은 근처 문단과 다른 요청에 있으며 3개 요청으로 나뉨(화면 안 문단은 페이지에서 `getBoundingClientRect`로 계산)
  2. 아래로 스크롤하면 새 요청이 나가고 새로 다가온 문단이 번역됨, 끝까지 스크롤하면 `p150`까지 모두 번역됨
  3. 두 번째 방문: 한 번 끝까지 번역한 뒤 새로고침·번역하면 스크롤하지 않아도 `p150`이 번역되고 API 호출 수가 늘지 않음
  4. 숨은 메뉴(새 픽스처): 미리 번역 끔이면 보이게 하기 전에는 요청에 없고 보이게 하면 번역됨, 켬이면 보이게 하지 않아도 번역됨
  5. "페이지 전체": 스크롤 없이 `p150`까지 번역됨
  6. 원문 보기 중 스크롤: API 호출 수가 늘지 않음
- 기존 m5 "화면에 보이는 문단부터 번역을 요청한다"를 기본 설정(화면 근처) 기준으로 고침: `p120`으로 스크롤한 뒤 번역하면 첫 요청이 `p120` 쪽 문단으로 시작하고 `p1`은 없음
- `npm run test:e2e` 전체 통과, `npm run typecheck && npm test` 통과

## 수정 가능 범위
- `tests/e2e/`
- `tests/fixtures/menu.html`

## 볼 위치
- `tests/e2e/sw-helpers.ts`의 `storeApiKey`, `mockTranslationApi`, `apiCalls`, `injectContentScript`
- `tests/e2e/m5.spec.ts`의 `requestedSegments`와 "화면에 보이는 문단부터" 테스트
- `tests/fixtures/long.html`
- 설정을 저장소에 직접 쓰는 기존 테스트: `tests/e2e/m3.spec.ts`(설정 직접 쓰기), `tests/e2e/m6.spec.ts`(`autoTranslateOrigins` 직접 쓰기), `tests/e2e/m7.spec.ts`(캐시 정리 설정 직접 쓰기), `tests/e2e/quality.spec.ts`(직접 입력 모델), `tests/e2e/openrouter.spec.ts`(OpenRouter 제공업체)
- 설계 1절 성공 기준, 8절 E2E

## 미리 정한 판단
- `storeApiKey`가 키와 함께 `translationScope: "page"`, `splitFirstScreen: false`를 저장한다. 새 E2E는 이 값을 넣지 않는 다른 도우미(예: `storeSettings(serviceWorker, partialSettings)`)를 쓴다.
  이유: 기존 E2E는 "페이지 전체"로 돌리고 기대값은 바꾸지 않는다(SPEC 13장). 나눠 보내기가 켜져 있으면 짧은 픽스처도 화면 안 그룹이 3개 요청으로 나뉘어 `apiCalls` 개수 기대값이 깨진다. 버린 대안: 테스트마다 설정 넣기
- 위 "볼 위치"의 직접 쓰기 테스트 중 웹 페이지를 번역하는 것에는 같은 두 값을 함께 쓴다.
- 미리 허용하는 기대값 변경 (이 밖의 기대값 변경은 상위로):
  - 위 두 값 때문에 저장소 전체를 비교하는 기대값이 깨지면 기대 객체에 그 두 값만 더한다.
  - 한 화면보다 긴 픽스처에서 화면 안과 나머지가 두 요청으로 나뉘어 요청 개수·요청 내용 기대값만 깨지면 그 개수·내용만 고친다. 고친 테스트와 이유를 인계 기록에 적는다.
  - m5 "화면에 보이는 문단부터 번역을 요청한다"는 위 완료 조건대로 고친다.
- 숨은 메뉴는 `long.html`을 바꾸지 않고 새 픽스처 `tests/fixtures/menu.html`에 둔다(`display:none` 목록 + 보이게 하는 버튼).
  이유: `long.html`은 기존 m5 테스트가 쓴다.
- "보통 속도로 스크롤하면 원문이 보이기 전에 번역문이 들어간다"(성공 기준 2의 뒷부분)는 E2E로 확인하지 않는다. 사람이 실제 사용으로 확인한다.

## 체크포인트 (각각 검사 통과 후 커밋)
1. `sw-helpers.ts` 도우미와 직접 쓰기 테스트 조정 → 기존 E2E 전체 통과(m5 그 테스트 제외 가능)
2. `lazy.spec.ts`, `menu.html`, m5 테스트 고침 → `npm run test:e2e` 전체 통과

## 제약
- 실제 API는 부르지 않는다(`test:live`는 돌리지 않음).
- `src/`는 고치지 않는다. 제품 코드 문제로 보이면 상위로.

## 알려진 함정
- npm 캐시 폴더 권한 문제로 `npm install`이 EACCES로 실패할 수 있다. 설치가 필요하면 `--cache`를 작업 폴더 밖 임시 폴더로 준다.
- 다가온 블록은 약 150ms 모았다가 요청한다. 스크롤 뒤 요청 수를 셀 때는 고정 대기 대신 `expect.poll`이나 번역문이 나타나기를 기다린다.

## 상위로 올릴 조건
기본 규칙(범위 밖·기대값 변경·두 번 고쳐도 남는 오류는 보고) + 새 E2E가 제품 동작 때문에 실패하는 경우(테스트를 동작에 맞추지 말 것)
