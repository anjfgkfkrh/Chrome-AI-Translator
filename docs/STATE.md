> 읽는 때: 지금 진행 중인 단계와 배포 상태가 필요할 때.

- 배포: v0.4.0 (원문 찾기). 기본 브랜치 `main`, 작업 브랜치 `mvp`.
- 진행 중: `lazy-translation` (화면 근처 번역, v0.5.0 예정). 계획 `work/lazy-translation/PLAN.md`, 설계 `docs/superpowers/specs/2026-12-02-lazy-translation-design.md`.
- 끝난 작업:
  - L1-scope-settings: `Settings`에 세 설정(`translationScope`·`splitFirstScreen`·`pretranslateHidden`)과 `ScopeSettings`·`DEFAULT_SCOPE_SETTINGS`·`setScopeSettings`(`src/shared/storage.ts`), 콘텐츠 스크립트용 `get-scope-settings` 메시지(`src/background/index.ts`).
  - L2-background-batches: `translate` 메시지의 선택 필드 `screenIds`·`cacheOnlyIds`(`src/shared/messages.ts`). 백그라운드가 화면 안 그룹을 따로(켜져 있으면 나눠) 먼저 보내고, `Limiter`는 `"screen"`·`"normal"` 두 단계 우선순위, 캐시만 찾을 그룹은 API를 부르지 않음(`src/background/translator.ts`). 기록 건 전체 수에 캐시만 찾기에서 찾은 수를 더함(`RequestStats.cacheOnlyHits`, `onCacheHits(count, cacheOnlyCount)`).
  - L3-block-position: `Group`의 `visible`을 `position: BlockPosition`(`"screen"`·`"near"`·`"far"`·`"hidden"`)과 `block: Element`로 바꿈. `positionOf(element, nearScreens)` export, `collectGroups`·`collectGroupsAround`의 셋째 인자 `nearScreens`(기본 0) (`src/content/collect.ts`). `PageTranslator`는 `position === "screen"`인 그룹을 앞에 둠(동작은 예전과 같음).
  - L4-viewport-watcher: 새 `src/content/viewport.ts`의 `ViewportWatcher`(`watch(blocks, nearScreens)`·`unwatch`·`isWatching`·`prune`·`stop`). 교차한 블록을 150ms 모아 문서 순서로 `onEnter`에 알림. 아직 어디서도 쓰지 않음.
- 아직 없는 것: 콘텐츠 스크립트가 범위별로 요청하고 두 필드를 보내는 코드와 `nearScreens` 넘기기(L5·L6), 옵션 화면(L7). 지금은 두 필드를 보내는 곳이 없고 `near` 분류도 나오지 않아 동작은 예전과 같다.
