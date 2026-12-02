# L9-docs-version: 버전 0.5.0과 README·GUIDE
모델: Sonnet / effort: medium | 선행: L8 통과

## 목표
버전을 0.5.0으로 올리고, README와 GUIDE에 번역 범위(화면 근처 번역)와 고급 설정의 세 항목을 적는다.

## 완료 조건
- `manifest.json`, `package.json`, `package-lock.json`(최상위와 `packages[""]`)의 버전이 0.5.0
- `README.md`, `GUIDE.md`에 번역 범위 동작과 세 설정이 SPEC 13장 문구 그대로 들어감
- `npm run typecheck && npm test` 통과

## 수정 가능 범위
- `manifest.json`
- `package.json`
- `package-lock.json`
- `README.md`
- `GUIDE.md`

## 볼 위치
- `README.md`, `GUIDE.md`에서 원문 찾기(0.4.0)를 더할 때 고친 곳 (`git show a102e1b`)
- 루트 `SPEC.md` 13장 "화면 근처 번역"으로 시작하는 항목과 "화면 근처 번역 화면 문구"
- 설계 1절 "범위에서 제외" (알려진 한계: 따로 스크롤되는 영역은 보일 때 번역)

## 미리 정한 판단
- 가이드 PDF(`docs/AITranslator-가이드.pdf`)와 배포 zip(`release/`)은 만들지 않는다.
  이유: 사용자 결정(SPEC 13장 "화면 근처 번역: 세부").
- `SPEC.md`는 고치지 않는다(상위가 리뷰에서 고침).

## 체크포인트 (각각 검사 통과 후 커밋)
1. 버전 세 파일, README·GUIDE → 검사 명령 통과

## 제약
- 문서의 기존 말투(한국어, 짧은 문장)를 따른다.

## 상위로 올릴 조건
기본 규칙(범위 밖·기대값 변경·두 번 고쳐도 남는 오류는 보고)
