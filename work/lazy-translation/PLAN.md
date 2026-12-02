# lazy-translation 계획
목표: 웹 페이지는 화면 근처만 먼저 번역하고, 스크롤해서 다가오는 부분을 이어서 번역한다 (v0.5.0)

> 상태 값: 대기 / 진행 / 질문 / 되돌리기 / 통과 / 반려 / 보고 / 사람
> 시도: 작업을 worker에게 맡긴 횟수(숫자)

설계: `docs/superpowers/specs/2026-12-02-lazy-translation-design.md` (승인됨). 결정 기록: 루트 `SPEC.md` 13장 "화면 근처 번역"으로 시작하는 항목.
검사 명령(모든 작업): `npm run typecheck && npm test`. E2E가 완료 조건에 있는 작업은 `npm run test:e2e`도.

| 작업 | 목표 | 완료 조건 | 모델/effort | 선행 | 상태 | 시도 |
|---|---|---|---|---|---|---|
| L1-scope-settings | 세 설정 저장과 콘텐츠 스크립트용 설정 받아 오기 메시지 | storage·background 단위 테스트 추가분 통과, 검사 명령 통과 | Sonnet / medium | 없음 | 통과 | 1 |
| L2-background-batches | 화면 안 배치 분리·나누기, `Limiter` 우선순위, 캐시만 찾기 | translator·background 단위 테스트 추가분 통과, 검사 명령 통과 | Sonnet / medium | L1 | 통과 | 1 |
| L3-block-position | 블록 분류(화면 안·근처·먼 곳·숨음)와 그룹의 블록 요소 | collect 단위 테스트 추가분 통과, 검사 명령 통과 | Sonnet / medium | 없음 | 통과 | 1 |
| L4-viewport-watcher | `IntersectionObserver` 감시와 150ms 모으기 모듈 | viewport 단위 테스트 통과, 검사 명령 통과 | Sonnet / medium | 없음 | 통과 | 1 |
| L5-page-translator | `PageTranslator`의 범위별 요청·캐시만 찾기·감시 | page-translator 단위 테스트 추가분 통과, 기존 테스트 기대값 그대로, 검사 명령 통과 | Sonnet / medium | L1, L3, L4 | 진행 | 1 |
| L6-controller | 컨트롤러·진입점: 설정 받아 오기, 메시지 필드, 진행률, 스크롤 요청 | controller 단위 테스트 추가분 통과, 검사 명령 통과 | Sonnet / medium | L2, L5 | 대기 | 0 |
| L7-options | 옵션 페이지 고급 설정의 세 항목 | 새 E2E `tests/e2e/scope-options.spec.ts` 통과, 검사 명령 통과 | Sonnet / medium | L1 | 대기 | 0 |
| L8-e2e | 화면 근처 번역 E2E와 기존 E2E 맞추기 | `npm run test:e2e` 전체 통과, 검사 명령 통과 | Sonnet / medium | L6, L7 | 대기 | 0 |
| L9-docs-version | 버전 0.5.0, README·GUIDE 갱신 | 버전 세 곳 0.5.0, 검사 명령 통과 | Sonnet / medium | L8 | 대기 | 0 |

## 사람이 승인한 큰 결정
- 설계 문서 전체(방식 B, `IntersectionObserver`, 세 설정과 기본값, 진행률·기록 규칙, 범위 제외): 2026-12-02 사용자 승인.
- 작업 방식: agentflow, 브랜치 `af/lazy-translation`, push 없음. `docs/SPEC.md`·`docs/DECISIONS.md`는 루트 `SPEC.md`를 가리키는 한 줄만 둔다 (SPEC 13장 "화면 근처 번역: 작업 방식").
- (2026-12-02 사용자 승인) 범위를 넘겨받지 않은 컨트롤러는 예전 그대로 동작한다: 화면 안 그룹 id를 보내지 않으므로 백그라운드는 지금처럼 배치 한도까지 채워 묶는다. 사용자가 고르는 "페이지 전체"는 이것과 다른 값으로, 설계 5.3대로 화면 안 그룹을 따로 보낸다. 이유: PDF 뷰어가 지금 방식 그대로여야 한다(성공 기준 6). 버린 대안: 범위 없음 = "페이지 전체"(PDF의 화면 안 오버레이가 3개 요청으로 나뉨).
- (2026-12-02 사용자 승인) 기존 E2E는 "페이지 전체 + 첫 화면 나눠 보내기 끔"으로 돌린다. 이유: "페이지 전체"만으로는 화면 안 그룹이 3개 요청으로 나뉘어 `apiCalls` 개수 기대값(예: m5의 `spa.html` 1개)이 깨진다. 끔이어도 한 화면보다 긴 픽스처는 화면 안과 나머지가 두 요청이 되며, 이런 테스트는 L8에서 개수 기대값만 고칠 수 있게 미리 허용한다.
- (2026-12-02 사용자 승인) "이 품질로 다시 번역" 뒤 스크롤로 번역하는 요청에도 다시 번역 표시(`retranslate`)를 붙인다. 다음 번역 시작·원문 보기에서 해제한다. 페이지가 바꾼 텍스트(동적 콘텐츠)의 요청에는 지금처럼 붙이지 않는다. 이유: 다시 번역을 고른 내용의 대부분이 스크롤로 들어오므로, 직접 입력한 모델이면 다른 모델의 캐시를 쓰면 안 된다.
