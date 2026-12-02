# L6-controller: 컨트롤러와 진입점 연결
모델: Sonnet / effort: medium | 선행: L2, L5 통과

## 목표
웹 페이지의 컨트롤러가 번역을 시작할 때 범위 설정을 받아 오고, `PageTranslator`의 화면 안·캐시만 찾기 표시를 백그라운드 메시지에 싣고, 다가온 블록을 같은 기록 건으로 번역하게 한다.

## 완료 조건
- `tests/unit/controller.test.ts`에 추가한 테스트 통과:
  - 범위 설정 함수가 없으면 보내는 메시지가 지금과 같음(새 필드 없음)
  - 있으면 `translate()`·`retranslate()` 때마다 다시 받아 오고, 메시지에 `screenIds`·`cacheOnlyIds`가 실림
  - `translate()`를 부른 직후 `state().status`가 "translating" (설정을 기다리는 동안 포함)
  - 진행률: 전체 = 요청 그룹 − 캐시만 찾을 그룹 + 캐시만 찾기에서 찾은 그룹
  - 한 번의 실행에서 두 번째 요청(숨은 텍스트 미리 번역)은 `newTurn: false`
  - 다가온 블록의 요청은 같은 기록 id, `newTurn: false`; "이 품질로 다시 번역" 뒤면 `retranslate: true`, 다음 `translate()`나 원문 보기 뒤면 false; 동적 콘텐츠 요청은 지금처럼 false
  - 원문 보기 중에는 다가온 블록을 번역하지 않음; `dispose()`와 번역 전체 오류(`fail`)는 감시를 멈춤
- `npm run typecheck && npm test` 통과

## 수정 가능 범위
- `src/content/controller.ts`
- `src/content/index.ts`
- `tests/unit/controller.test.ts`
- `tests/unit/chrome-mock.ts`

## 볼 위치
- `src/content/controller.ts`의 `translate`, `retranslate`, `showOriginal`, `dispose`, `translateChanges`, `run`, `request`, `fail`
- `src/content/commands.ts`의 `listenForCommands` ("translate" 명령은 `translate()`를 부른 바로 뒤 상태를 응답한다)
- `src/content/page-translator.ts` (L5의 `translate` 세 번째 인자, `onEnter`, `stopWatching`, `TranslateOptions`)
- `src/shared/messages.ts`의 `get-scope-settings`(L1)와 `translate` 메시지의 새 필드(L2)
- `src/pdf/viewer.ts`의 `new TranslationController` (바꾸지 않음, 범위 설정 함수를 넘기지 않는 것만 확인)
- 설계 3절, 5.5, 6절

## 미리 정한 판단
- 생성자 옵션에 `scopeSettings?: () => Promise<ScopeSettings>`를 더한다. 없으면 범위 없음(예전 동작). `src/content/index.ts`만 `() => sendMessage({ type: "get-scope-settings" })`를 넘긴다. 받아 오지 못하면 `DEFAULT_SCOPE_SETTINGS`(L1)로 진행한다.
  이유: 설계 7절 "저장된 설정을 넘기는 곳은 웹 페이지의 `index.ts` 경로뿐". PDF 뷰어는 고치지 않는다.
- 설정은 `translate()`·`retranslate()` 시작에만 받아 오고, 동적 콘텐츠·다가온 블록 실행은 마지막에 받은 값을 쓴다.
- 설정을 기다리는 동안에도 `state()`는 "translating"이어야 한다(시작·실행 수를 기다리기 전에 올림). 기다리는 사이 원문 보기가 오면 그 실행은 시작하지 않는다.
  이유: "translate" 명령은 `translate()`를 부른 바로 뒤 상태를 팝업에 응답한다. 지금은 `page.translate`가 동기로 모드를 바꿔 "translating"이 나온다.
- 다가옴: `PageTranslator`의 `onEnter`에서 확장과 끊겼으면 `dispose()`, 번역 보기가 아니면 무시, 아니면 `run`을 `entered`로 부른다. 새 턴·새 기록 건 규칙은 동적 콘텐츠와 같다(주소가 바뀌었을 때만 새로).
- 다시 번역 표시: `retranslate()`가 켜고 `translate()`·`showOriginal()`이 끈다. 다가온 블록 실행은 이 값을 따르고, 동적 콘텐츠 실행은 지금처럼 false. (PLAN의 큰 결정)
- `request()`: `TranslateOptions`를 받아 값이 있을 때만 메시지에 `screenIds`·`cacheOnlyIds`를 싣는다. 진행률 전체는 요청 그룹 수에서 캐시만 찾을 그룹 수를 빼서 더하고, 결과가 올 때 캐시만 찾을 그룹의 결과 수만큼 전체에도 더한다. 한 실행 안에서 `newTurn`은 첫 요청에만 그 실행의 값, 이후 요청은 false.
- `fail()`과 `dispose()`는 `page.stopWatching()`도 부른다. 다시 "번역"하면 다시 분류·감시한다.

## 체크포인트 (각각 검사 통과 후 커밋)
1. 설정 받아 오기·상태·메시지 필드·진행률·`newTurn` (`controller.ts`, `index.ts`) → 해당 테스트 통과
2. 다가온 블록 실행·다시 번역 표시·감시 멈춤 → 나머지 추가 테스트 통과

## 제약
- 기존 테스트의 기대값은 바꾸지 않는다.
- 콘텐츠 스크립트는 저장소를 직접 읽지 않는다(SPEC 7.1).

## 알려진 함정
- 메시지 객체에 `undefined` 값 필드를 넣지 말고 필드를 빼라(기존 테스트가 메시지를 비교한다).
- 숨은 텍스트 미리 번역의 두 번째 요청도 같은 실행이라 `running`이 그동안 0이 되지 않는다. 이것이 맞다(요청 중이면 "번역 중").
- (L5 인계) 범위가 있으면 `PageTranslator`는 `screenIds`를, "near"·"visible"이고 `entered`가 아니면 `cacheOnlyIds`도 빈 배열이어도 항상 넘긴다. 범위를 준 실행에서 이 둘을 메시지에 그대로 싣는다(빈 배열도 "값 있음"). 숨은 텍스트 미리 번역의 두 번째 호출과 범위 없는 실행은 셋째 인자가 없다.
- (L5 인계) jsdom에는 `IntersectionObserver`가 없어 범위를 주면 먼 곳·숨음 블록이 감시 목록에만 들어가고 다가옴이 오지 않는다. 다가옴을 시험하려면 가짜 `IntersectionObserver`를 `globalThis`에 넣는다(`tests/unit/page-translator.test.ts`의 `FakeObserver` 참고). jsdom `getBoundingClientRect`는 0이라 위치를 목으로 정하지 않으면 모든 블록이 "hidden"이다.
- (L5 인계) `onEnter`로 온 블록은 이미 감시 목록에서 빠져 있다. 캐시 결과보다 다가옴이 먼저 오면 `entered` 번역이 그 노드를 다시 요청한다(의도된 동작).

## 상위로 올릴 조건
기본 규칙(범위 밖·기대값 변경·두 번 고쳐도 남는 오류는 보고) + PDF 뷰어(`src/pdf/`)를 고쳐야 하는 경우
