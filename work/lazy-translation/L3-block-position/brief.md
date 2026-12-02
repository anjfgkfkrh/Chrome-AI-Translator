# L3-block-position: 블록 분류와 그룹의 블록 요소
모델: Sonnet / effort: medium | 선행: 없음

## 목표
수집한 그룹마다 블록 요소와 위치 분류(화면 안·근처·먼 곳·숨음)를 붙인다. 지금의 `visible`을 이 분류로 바꾼다.

## 완료 조건
- `tests/unit/collect.test.ts`에 추가한 테스트 통과: 여백 0과 한 화면에서 네 분류의 경계(화면 위·아래 끝, 한 화면 거리 바로 안·밖, 너비 0·높이 0), 그룹의 `block`이 블록 요소임
- `npm run typecheck && npm test` 통과

## 수정 가능 범위
- `src/content/collect.ts`
- `src/content/page-translator.ts`
- `tests/unit/collect.test.ts`

## 볼 위치
- `src/content/collect.ts`의 `Group`, `collectGroups`, `collectGroupsAround`, `isOnScreen`
- 설계 4절

## 미리 정한 판단
- 이름: `type BlockPosition = "screen" | "near" | "far" | "hidden"`. `Group`에서 `visible`을 빼고 `position: BlockPosition`과 `block: Element`(그룹을 만든 블록 요소)를 더한다. `export function positionOf(element: Element, nearScreens: number): BlockPosition`.
  이유: 뒤 작업(L5)이 이 이름을 쓴다. 감시(`IntersectionObserver`)에는 블록 요소가 필요하다. 버린 대안: `visible`을 남기고 옆에 더하기(같은 뜻이 두 곳)
- `collectGroups(root, isHandled?, nearScreens = 0)`, `collectGroupsAround(nodes, isHandled?, nearScreens = 0)`. `nearScreens`는 화면 위아래로 몇 화면 높이까지 근처로 볼지(지금은 0 또는 1).
  이유: 기존 호출과 테스트를 그대로 둔다.
- 분류 규칙(`innerHeight`를 h, `innerWidth`를 w, 여백 m = `nearScreens` × h): 너비나 높이가 0이면 `hidden`. 아니면 화면과 겹치면(지금 `isOnScreen` 조건) `screen`. 아니면 `bottom > -m && top < h + m && right > 0 && left < w`이면 `near`. 그 밖은 `far`.
  이유: 감시의 `rootMargin`이 "`100% 0px`"(위아래만 넓힘)이라 가로는 화면과 겹쳐야 한다. 같은 기준이어야 분류와 감시가 어긋나지 않는다.
- 기존 테스트 "블록이 화면 안에 있으면 visible이다"는 같은 뜻으로 `position` 값을 보게 고쳐도 된다(`[true, false, false]` → `["screen", "far", "hidden"]`). 이 테스트 말고는 기대값을 바꾸지 않는다.
- `page-translator.ts`는 `group.visible`을 `group.position === "screen"`으로만 바꾼다. 다른 동작 변경은 L5.

## 체크포인트 (각각 검사 통과 후 커밋)
1. `collect.ts` 분류·`block`, `page-translator.ts` 한 줄 → collect 테스트와 전체 단위 테스트 통과

## 제약
- 이 모듈은 DOM을 읽기만 한다. 페이지에 아무것도 더하지 않는다.

## 상위로 올릴 조건
기본 규칙(범위 밖·기대값 변경·두 번 고쳐도 남는 오류는 보고)
