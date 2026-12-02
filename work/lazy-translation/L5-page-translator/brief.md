# L5-page-translator: 범위에 따른 요청, 캐시만 찾기, 감시
모델: Sonnet / effort: medium | 선행: L1, L3, L4 통과

## 목표
`PageTranslator`가 번역 범위에 따라 화면 근처는 요청하고, 먼 곳·숨음은 캐시에서만 찾으며 감시하고, 다가오면 알리게 한다. 범위를 넘겨받지 않으면 지금과 똑같이 동작한다.

## 완료 조건
- `tests/unit/page-translator.test.ts`에 추가한 테스트 통과 (화면 위치는 `getBoundingClientRect` 목, 감시는 가짜 `IntersectionObserver`):
  - 범위 없음: 지금과 같은 요청(세 번째 인자 없음)
  - "near": 화면 안 + 근처만 요청 그룹에, 화면 안이 앞, `screenIds`는 화면 안 그룹; 먼 곳·숨음은 `cacheOnlyIds`; 먼 곳·숨음 블록을 감시
  - "visible": 근처가 없음(여백 0)
  - "page": 모든 그룹 요청, 화면 안이 앞, `screenIds` 있음, `cacheOnlyIds` 없음, 감시 없음
  - 캐시만 찾기에서 결과가 온 그룹은 번역문이 들어가고 그 블록의 감시를 풂
  - 감시 중인 노드는 다시 수집하지 않음(같은 블록을 두 번 요청·감시하지 않음)
  - 블록이 다가오면 `onEnter`로 알림; `entered`로 번역하면 그 블록들을 모두 요청하고 화면 안 것은 `screenIds`
  - `pretranslateHidden`: 첫 요청이 끝난 뒤 캐시에서 못 찾은 숨음 그룹을 두 번째 요청으로 보냄
  - 원문 보기·`reset()`·`stopWatching()`은 감시를 모두 풂, 다시 번역하면 다시 분류·감시
- 기존 테스트 기대값 그대로, `npm run typecheck && npm test` 통과

## 수정 가능 범위
- `src/content/page-translator.ts`
- `tests/unit/page-translator.test.ts`

## 볼 위치
- `src/content/page-translator.ts`의 `translate`, `pending`, `remember`
- `src/content/collect.ts`의 `Group.position`·`block`, `collectGroups`, `collectGroupsAround` (L3)
- `src/content/viewport.ts`의 `ViewportWatcher` (L4)
- `src/shared/storage.ts`의 `TranslationScope` (L1)
- 설계 4절, 5.1, 5.2, 5.4, 5.5, 7절 "정해 둔 것"

## 미리 정한 판단
- 모양:
  ```ts
  export interface TranslateOptions { screenIds?: readonly string[]; cacheOnlyIds?: readonly string[] }
  export type TranslateGroups = (groups: RequestGroup[], deliver: (results: SegmentGroup[]) => void, options?: TranslateOptions) => Promise<void>;
  constructor(root: Element, options?: { onEnter?: (blocks: Element[]) => void })
  translate(translateGroups, changed?: Iterable<Node>, options?: { scope?: TranslationScope; pretranslateHidden?: boolean; entered?: boolean }): Promise<void>
  stopWatching(): void
  ```
  이유: 기존 호출 `translate(fn)`·`translate(fn, changed)`와 테스트를 그대로 둔다. L6이 이 모양을 쓴다.
- 범위 없음(`scope` undefined): 지금 코드 그대로(화면 안이 앞, 세 번째 인자 없이 호출). "page"와 다르다.
  이유: PDF 뷰어와 범위 없는 컨트롤러는 예전 배치 그대로여야 한다(PLAN의 큰 결정). 버린 대안: 범위 없음 = "page"
- 분류 여백: "near"면 `nearScreens` 1, "visible"·"page"면 0.
- "near"·"visible"이고 `entered`가 아닐 때(번역 시작과 동적 콘텐츠 둘 다): 요청 = 화면 안 + 근처(화면 안이 앞), `cacheOnlyIds` = 먼 곳 + 숨음. 먼 곳·숨음 그룹은 결과를 기다리지 않고 바로 감시를 시작하고, 캐시 결과가 오면 그 그룹의 노드를 감시 목록에서 빼고 블록에 남은 노드가 없으면 감시를 푼다.
  이유: 캐시 결과가 끝날 때(`done`)까지 기다리면 그사이 스크롤한 블록을 놓친다. 결과적으로 설계 5.1의 "캐시에 없던 것만 감시"와 같다. 버린 대안: 캐시 결과를 받은 뒤 감시 시작
- 감시 중인 노드는 `isHandled`에 넣는다(`Map<Element, Set<Text>>`로 블록별 보관). 요청 그룹의 노드만 `pending`에 넣는다.
- 다가옴: `ViewportWatcher`의 알림을 받으면 그 블록들을 감시 목록에서 지우고 `onEnter(blocks)`를 부른다. 번역은 호출한 쪽이 `translate(fn, blocks, { scope, entered: true })`로 한다. `entered`면 분류와 상관없이 모은 그룹을 모두 요청하고, 지금 화면 안인 것은 `screenIds`.
  이유: 설계 5.2 "이 요청 중 화면 안은 화면 안 요청, 나머지는 근처 요청".
- 숨은 텍스트 미리 번역: 첫 `translateGroups` 호출이 성공한 뒤, 이번에 모은 숨음 그룹 중 아직 번역문도 없고 요청 중도 아닌 것을 감시에서 빼고 두 번째 `translateGroups` 호출로 보낸다(옵션 없음). 첫 호출이 실패하면 보내지 않는다.
- 매 `translate` 시작에 `watcher.prune()`이 돌려준 블록을 감시 목록에서 지운다(SPA에서 빠진 요소).
- 요청 그룹이 없어도 캐시만 찾을 그룹이 있으면 `translateGroups`를 부른다. 둘 다 없으면 지금처럼 바로 끝낸다.
- `showOriginal()`·`reset()`은 감시를 모두 푼다(`stopWatching`).

## 체크포인트 (각각 검사 통과 후 커밋)
1. 범위별 요청과 캐시만 찾기 → 범위 없음·near·visible·page 테스트 통과
2. 감시, 다가옴, 미리 번역, 감시 해제 → 나머지 추가 테스트 통과

## 제약
- 기존 테스트의 기대값은 바꾸지 않는다.
- 페이지 DOM에는 아무것도 더하지 않는다. 1.2절 원칙(DOM 구조·속성 불변)을 지킨다.
- 컨트롤러는 이 작업에서 고치지 않는다(L6).

## 알려진 함정
- jsdom은 `getBoundingClientRect`가 0이라 범위를 주면 모든 블록이 "hidden"이다. 테스트마다 위치를 목으로 정한다.
- jsdom에는 `IntersectionObserver`가 없다. 감시를 시험할 때는 테스트에서 가짜를 `globalThis`에 넣고 끝나면 지운다.
- 리뷰(2026-12-02, L4-viewport-watcher): 교차 뒤 알리기 전에 페이지에서 빠진 블록은 `ViewportWatcher`가 조용히 버린다(`onEnter`에도 `prune()`에도 오지 않음). 블록별 감시 목록(`Map`)은 `prune()` 결과만 믿지 말고 `isConnected`가 아닌 블록도 함께 지운다. `onEnter`로 온 블록은 이미 감시가 풀려 있다.

## 상위로 올릴 조건
기본 규칙(범위 밖·기대값 변경·두 번 고쳐도 남는 오류는 보고)
