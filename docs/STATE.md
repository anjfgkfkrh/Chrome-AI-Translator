> 읽는 때: 지금 진행 중인 단계와 배포 상태가 필요할 때.

- 배포: v0.4.0 (원문 찾기). 기본 브랜치 `main`, 작업 브랜치 `mvp`.
- 진행 중: `lazy-translation` (화면 근처 번역, v0.5.0). 모든 작업 통과, 사람의 단계 승인을 기다림. 계획 `work/lazy-translation/PLAN.md`, 설계 `docs/superpowers/specs/2026-12-02-lazy-translation-design.md`.
- 끝난 작업:
  - L1-scope-settings: `Settings`에 세 설정(`translationScope`·`splitFirstScreen`·`pretranslateHidden`)과 `ScopeSettings`·`DEFAULT_SCOPE_SETTINGS`·`setScopeSettings`(`src/shared/storage.ts`), 콘텐츠 스크립트용 `get-scope-settings` 메시지(`src/background/index.ts`).
  - L2-background-batches: `translate` 메시지의 선택 필드 `screenIds`·`cacheOnlyIds`(`src/shared/messages.ts`). 백그라운드가 화면 안 그룹을 따로(켜져 있으면 나눠) 먼저 보내고, `Limiter`는 `"screen"`·`"normal"` 두 단계 우선순위, 캐시만 찾을 그룹은 API를 부르지 않음(`src/background/translator.ts`). 기록 건 전체 수에 캐시만 찾기에서 찾은 수를 더함(`RequestStats.cacheOnlyHits`, `onCacheHits(count, cacheOnlyCount)`).
  - L3-block-position: `Group`의 `visible`을 `position: BlockPosition`(`"screen"`·`"near"`·`"far"`·`"hidden"`)과 `block: Element`로 바꿈. `positionOf(element, nearScreens)` export, `collectGroups`·`collectGroupsAround`의 셋째 인자 `nearScreens`(기본 0) (`src/content/collect.ts`).
  - L4-viewport-watcher: 새 `src/content/viewport.ts`의 `ViewportWatcher`(`watch(blocks, nearScreens)`·`unwatch`·`isWatching`·`prune`·`stop`). 교차한 블록을 150ms 모아 문서 순서로 `onEnter`에 알림.
  - L5-page-translator: `PageTranslator`(`src/content/page-translator.ts`)가 `translate(fn, changed?, { scope, pretranslateHidden, entered })`로 범위별 요청(화면 안 + 근처)과 캐시만 찾기(먼 곳·숨음, `cacheOnlyIds`)를 하고, 먼 곳·숨음 블록을 감시해 다가오면 생성자 옵션 `onEnter`로 알림. `TranslateOptions`(`screenIds`·`cacheOnlyIds`), `stopWatching()`.
  - L6-controller: `TranslationController`(`src/content/controller.ts`) 생성자 옵션 `scopeSettings`. 웹 페이지 진입점(`src/content/index.ts`)이 `get-scope-settings`로 받아 오는 함수를 넘겨, 번역 시작마다 설정을 받아 오고 메시지에 `screenIds`·`cacheOnlyIds`를 실으며 다가온 블록을 같은 기록 건으로 번역함. 진행률은 캐시만 찾을 그룹을 찾았을 때만 전체에 더함. PDF 뷰어는 범위 없이 예전과 같음.
  - L7-options: 옵션 페이지 고급 설정("최대 출력 토큰" 아래)에 `#scope`(번역 범위)·`#split-first-screen`·`#pretranslate-hidden`. "저장" 버튼이 `setTranslationOptions` 다음에 `setScopeSettings`로 함께 저장(`src/options/options.ts`). E2E `tests/e2e/scope-options.spec.ts`.
  - L8-e2e: 화면 근처 번역 E2E `tests/e2e/lazy.spec.ts`(새 픽스처 `tests/fixtures/menu.html`). `sw-helpers.ts`의 `storeApiKey`는 키 + `PAGE_SCOPE`(페이지 전체, 나눠 보내기 끔)를 쓰고, 기본 설정이 필요한 E2E는 `storeSettings`를 씀. m5 "화면에 보이는 문단부터"는 기본 설정 기준. E2E 97 passed, 4 skipped.
  - L9-docs-version: 버전 0.5.0(`manifest.json`·`package.json`·`package-lock.json`). README에 "번역 범위" 동작과 고급 설정 세 항목(저장해야 적용), GUIDE 4장에 "긴 페이지" 문단. 가이드 PDF·배포 zip은 만들지 않음(0.4.0 내용 그대로).
- 지금 동작: 웹 페이지는 기본 설정(화면 근처)으로 화면 근처만 먼저 번역한다. 옵션 페이지 고급 설정에서 세 설정을 바꿔 저장할 수 있다.
- 아직 없는 것: 단계 승인과 merge·배포(사람이 정함). 가이드 PDF·배포 zip(이번 단계에서 만들지 않기로 함). "보통 속도로 스크롤하면 원문이 보이기 전에 번역문이 들어간다"는 사람이 실제 사용으로 확인할 일.
