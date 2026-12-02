# L1-scope-settings: 세 설정 저장과 설정 받아 오기 메시지
모델: Sonnet / effort: medium | 선행: 없음

## 목표
`Settings`에 번역 범위·첫 화면 나눠 보내기·숨은 텍스트 미리 번역을 더하고, 콘텐츠 스크립트가 백그라운드에 메시지로 이 세 값만 받아 오게 한다.

## 완료 조건
- `tests/unit/storage.test.ts`에 추가한 테스트 통과: 기본값, 저장·읽기, 기본값으로 저장하면 저장값이 지워짐
- `tests/unit/background.test.ts`에 추가한 테스트 통과: 콘텐츠 스크립트(탭이 있는 sender)가 보낸 `get-scope-settings`에 세 값만 돌려줌(키 등 다른 값 없음)
- `npm run typecheck && npm test` 통과

## 수정 가능 범위
- `src/shared/storage.ts`
- `src/shared/messages.ts`
- `src/background/index.ts`
- `tests/unit/storage.test.ts`
- `tests/unit/background.test.ts`

## 볼 위치
- `src/shared/storage.ts`의 `Settings`, `defaultSettings`, `setCacheCleanup`
- `src/shared/messages.ts`의 `Message`, `Responses`
- `src/background/index.ts`의 `chrome.runtime.onMessage` 처리기(`find-source`가 확장 페이지 검사 앞에서 처리되는 곳)
- 설계 `docs/superpowers/specs/2026-12-02-lazy-translation-design.md` 3절

## 미리 정한 판단
- 이름: `type TranslationScope = "visible" | "near" | "page"`, 필드 `translationScope`(기본 `"near"`), `splitFirstScreen`(기본 `true`), `pretranslateHidden`(기본 `false`). `type ScopeSettings = Pick<Settings, "translationScope" | "splitFirstScreen" | "pretranslateHidden">`, 기본값 상수 `DEFAULT_SCOPE_SETTINGS: ScopeSettings`를 storage.ts에서 export.
  이유: 뒤 작업(L2·L5·L6·L7)이 이 이름을 그대로 쓴다. 버린 대안: 구현자가 이름 정하기(작업이 나뉘어 어긋남)
- 저장 함수 `setScopeSettings(values: ScopeSettings)`: `setCacheCleanup`처럼 기본값인 항목은 저장값을 지운다.
  이유: 저장소에는 바꾼 값만 둔다는 기존 규칙. 기존 E2E가 저장소 전체를 `toEqual`로 비교한다.
- 메시지 `{ type: "get-scope-settings" }` → 응답 `ScopeSettings`. 확장 페이지 검사(`isExtensionPage`) 앞에서 처리해 콘텐츠 스크립트도 받는다. 응답에는 세 값만 담는다.
  이유: 콘텐츠 스크립트는 저장소를 직접 읽지 않는다(키가 같은 저장소에 있음, SPEC 7.1). 버린 대안: 콘텐츠 스크립트가 `chrome.storage`를 직접 읽기

## 체크포인트 (각각 검사 통과 후 커밋)
1. `storage.ts` 세 설정·기본값·`setScopeSettings` → storage 테스트 통과
2. `messages.ts`·`index.ts`의 `get-scope-settings` → background 테스트 통과

## 제약
- 기존 테스트의 기대값은 바꾸지 않는다.
- 옵션 페이지는 이 작업에서 고치지 않는다(L7).

## 상위로 올릴 조건
기본 규칙(범위 밖·기대값 변경·두 번 고쳐도 남는 오류는 보고)
