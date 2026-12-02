# L4-viewport-watcher: 화면에 다가오는 블록 감시
모델: Sonnet / effort: medium | 선행: 없음

## 목표
블록 요소를 `IntersectionObserver`로 감시하다가 화면(또는 근처 여백)에 들어오면 약 150ms 모아 한 번에 알려 주는 모듈 `src/content/viewport.ts`를 만든다.

## 완료 조건
- 새 `tests/unit/viewport.test.ts` 통과 (가짜 `IntersectionObserver`와 가짜 타이머):
  - 들어온 블록을 150ms 모아 한 번에 알림, 알린 블록은 감시를 풂
  - 같은 블록을 두 번 감시해도 한 번만 등록, 한 번만 알림
  - 여백: `nearScreens` 1이면 `rootMargin` "100% 0px", 0이면 "0px"; 여백이 바뀌면 감시 중인 블록을 새 여백으로 다시 등록
  - 교차했어도 크기(너비·높이)가 0이면 알리지 않음
  - 알리기 전 페이지에서 빠진(`isConnected`가 아닌) 블록은 알리지 않음, `prune()`은 빠진 블록의 감시를 풀고 돌려줌
  - `stop()`은 감시와 모아 둔 것을 모두 버림
  - `IntersectionObserver`가 없으면 `watch`가 아무것도 하지 않고 `isWatching`은 false
- `npm run typecheck && npm test` 통과

## 수정 가능 범위
- `src/content/viewport.ts`
- `tests/unit/viewport.test.ts`

## 볼 위치
- `src/content/observer.ts`의 `MutationWatcher` (모아서 알리는 방식과 시작·멈춤의 기존 모양)
- 설계 2절, 5.2, 7절 "정해 둔 것"

## 미리 정한 판단
- 모양:
  ```ts
  export class ViewportWatcher {
    constructor(onEnter: (blocks: Element[]) => void, options?: { delayMs?: number }) // 기본 150
    watch(blocks: Iterable<Element>, nearScreens: number): void
    unwatch(block: Element): void
    isWatching(block: Element): boolean
    /** 페이지에서 빠진 블록의 감시를 풀고 그 블록들을 돌려준다 */
    prune(): Element[]
    stop(): void
  }
  ```
  이유: L5가 이 모양으로 쓴다. 버린 대안: 감시 대상마다 콜백(블록이 많으면 무거움)
- 루트는 viewport(기본). `nearScreens`로 `rootMargin` = `${nearScreens * 100}% 0px` (0이면 "0px").
- 알릴 때는 들어온 순서가 아니라 문서 순서로 정렬해 넘긴다(`compareDocumentPosition`).
  이유: 요청 안의 그룹 순서가 위에서 아래가 되게.
- `IntersectionObserver`가 없는 환경(jsdom)에서는 감시를 시작하지 않는다 (설계 7절).

## 체크포인트 (각각 검사 통과 후 커밋)
1. `viewport.ts`와 `viewport.test.ts` → viewport 테스트 통과

## 제약
- 페이지 DOM에는 아무것도 더하지 않는다(관찰만).
- 다른 파일은 바꾸지 않는다(연결은 L5).

## 상위로 올릴 조건
기본 규칙(범위 밖·기대값 변경·두 번 고쳐도 남는 오류는 보고)
