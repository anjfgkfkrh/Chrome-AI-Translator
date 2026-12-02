# L7-options: 옵션 페이지의 세 설정
모델: Sonnet / effort: medium | 선행: L1 통과

## 목표
옵션 페이지 "고급 설정"(접힌 부분)에 번역 범위·첫 화면 나눠 보내기·숨은 텍스트 미리 번역을 두고, "저장" 버튼으로 함께 저장한다.

## 완료 조건
- 새 `tests/e2e/scope-options.spec.ts` 통과: 처음 열면 기본값(화면 근처, 나눠 보내기 켬, 미리 번역 끔)이 보임 / 바꾸고 "저장"하면 저장소에 바뀐 값만 들어감 / 다시 열면 저장한 값이 보임 / 기본값으로 되돌려 저장하면 저장값이 지워짐
- `npm run test:e2e -- tests/e2e/scope-options.spec.ts tests/e2e/m1.spec.ts tests/e2e/openrouter.spec.ts tests/e2e/quality.spec.ts` 통과 (저장소 전체를 비교하는 기존 테스트)
- `npm run typecheck && npm test` 통과

## 수정 가능 범위
- `src/options/options.html`
- `src/options/options.ts`
- `src/options/options.css`
- `tests/e2e/scope-options.spec.ts`

## 볼 위치
- `src/options/options.html`의 `<details id="advanced">`
- `src/options/options.ts`의 "저장" 버튼 처리기(`setTranslationOptions`를 부르는 곳)와 설정을 화면에 채우는 곳(`modeSelect.value = settings.translationMode`)
- `src/shared/storage.ts`의 `setScopeSettings`, `ScopeSettings` (L1)
- 루트 `SPEC.md` 13장 "화면 근처 번역 화면 문구"
- `tests/e2e/quality.spec.ts` (옵션 페이지 E2E의 기존 모양)

## 미리 정한 판단
- 위치: 고급 설정 안, "최대 출력 토큰" 아래. 번역 범위는 `<select id="scope">`(값 `visible`/`near`/`page`), 두 체크박스는 `id="split-first-screen"`, `id="pretranslate-hidden"`.
  이유: SPEC 13장 "화면 근처 번역: 설정 위치". 다른 고급 설정과 같은 `label` + `.row` 모양.
- 문구는 SPEC 13장 표 그대로: 라벨 "번역 범위", 항목 "보이는 화면만" / "화면 근처 (위아래 한 화면)" / "페이지 전체 (예전 방식)", 체크박스 "첫 화면을 나눠 보내 더 빨리 번역", "숨은 텍스트(메뉴·탭)도 미리 번역".
- 저장: "저장" 버튼 처리기에서 `setTranslationOptions` 다음에 `setScopeSettings`를 부른다. 따로 저장 버튼을 만들지 않는다.
  이유: 설계 3절 "고급 설정의 다른 값과 같은 방식" (설계자 결정).
- 고급 설정을 펼쳐 두는 조건(`advanced.open`)은 바꾸지 않는다.

## 체크포인트 (각각 검사 통과 후 커밋)
1. 화면과 저장 (`options.html`, `options.ts`), `scope-options.spec.ts` → 새 E2E와 저장소 비교 기존 E2E 통과

## 제약
- 기존 테스트의 기대값은 바꾸지 않는다.

## 알려진 함정
- npm 캐시 폴더 권한 문제로 `npm install`이 EACCES로 실패할 수 있다. 설치가 필요하면 `--cache`를 작업 폴더 밖 임시 폴더로 준다. 설치 없이 되면 하지 않는다.

## 상위로 올릴 조건
기본 규칙(범위 밖·기대값 변경·두 번 고쳐도 남는 오류는 보고)
