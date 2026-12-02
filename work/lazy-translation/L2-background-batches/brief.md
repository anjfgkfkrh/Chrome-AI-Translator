# L2-background-batches: 화면 안 배치, 요청 우선순위, 캐시만 찾기
모델: Sonnet / effort: medium | 선행: L1 통과

## 목표
번역 요청에 "화면 안 그룹"과 "캐시만 찾을 그룹"을 표시할 수 있게 하고, 백그라운드가 화면 안 그룹을 따로(설정에 따라 나눠) 먼저 보내며, 캐시만 찾을 그룹은 API를 부르지 않게 한다.

## 완료 조건
- `tests/unit/translator.test.ts`에 추가한 테스트 통과:
  - 화면 안 그룹은 다른 그룹과 같은 배치에 섞이지 않음
  - 나눠 보내기 켬: 화면 안 그룹이 `maxConcurrentRequests`개 배치로 나뉨 / 그룹 수가 더 적으면 그 수만큼 / 큰 그룹 하나는 그대로(필요하면 기존 규칙대로 조각) / 배치 한도(9,000자·`batchMaxNodes`)를 넘지 않음
  - 나눠 보내기 끔: 화면 안 그룹은 한 배치(한도를 넘을 때만 나뉨)
  - `screenIds`가 없으면 지금과 같은 배치 결과
  - 우선순위: 자리가 찬 상태에서 기다리던 일반 배치보다 늦게 들어온 화면 안 배치가 먼저 자리를 얻음
  - 캐시만 찾기: 캐시에 없는 그룹은 API를 부르지 않고 실패로 세지 않음, 있는 그룹은 결과로 넘김
- `tests/unit/background.test.ts`에 추가한 테스트 통과: 메시지의 두 필드를 번역에 넘김, 기록 건의 전체 수 = 요청한 그룹 + 캐시만 찾기에서 찾은 그룹
- `npm run typecheck && npm test` 통과

## 수정 가능 범위
- `src/background/translator.ts`
- `src/background/index.ts`
- `src/background/log-recorder.ts`
- `src/shared/messages.ts`
- `tests/unit/translator.test.ts`
- `tests/unit/background.test.ts`
- `tests/unit/translation-log.test.ts`

## 볼 위치
- `src/background/translator.ts`의 `translateGroups`, `useCache`, `pack`, `halves`, `Assembler`, `Limiter`
- `src/background/index.ts`의 `onConnect` 처리기와 `handleTranslate`
- `src/background/log-recorder.ts`의 `RequestStats`, `beginLog`, `finishLog`
- 설계 5.1(3번), 5.3, 6절

## 미리 정한 판단
- 메시지: `ContentToBackground`의 `translate`에 선택 필드 `screenIds?: string[]`(요청 그룹 중 지금 화면 안에 있는 것), `cacheOnlyIds?: string[]`(캐시에서만 찾을 것)를 더한다. 같은 `groups` 배열에 함께 담는다. 백그라운드는 문자열 배열이 아니면 없는 것으로 본다.
  이유: 한 포트·한 요청이면 캐시 턴과 기록 건이 한 번만 열리고, 캐시 결과는 API 호출 전에 바로 나간다. 버린 대안: 캐시만 찾기를 따로 보내는 메시지(새 턴을 여는 요청과 순서가 엇갈릴 수 있음)
- `TranslationJob`에 `screenIds?: ReadonlySet<string>`, `cacheOnlyIds?: ReadonlySet<string>`. `useCache`에서 캐시만 찾을 그룹 중 없는 것은 `misses`와 `keyById`에 넣지 않는다.
- 배치 만들기: 캐시에 없는 그룹으로 `Assembler`를 만든 뒤 조각을 "원래 그룹이 화면 안인 것"과 나머지로 나눈다. 나머지는 지금처럼 `pack`. 화면 안 조각은 `settings.splitFirstScreen`이면 k = min(`maxConcurrentRequests`, 조각 수)개로, 문서 순서를 유지한 채 연속 구간으로 글자 수가 비슷하게 자른 뒤(`halves`를 k개로 넓힌 방식) 구간마다 `pack`. 끔이면 화면 안 조각 전체를 `pack`. 화면 안 배치를 목록 앞에 둔다.
  이유: 화면 위쪽부터 오고, 이웃 문단끼리 같은 요청에 있어야 용어가 맞는다. 버린 대안: 큰 것부터 채우는 균등 분배(순서가 섞임)
- 우선순위는 두 단계: `"screen"`과 `"normal"`. `Limiter.run(task, signal, priority = "normal")`. 자리가 나면 기다리는 `"screen"`을 먼저 깨우고, 같은 단계끼리는 들어온 순서. 이미 보낸 요청은 취소하지 않는다. 시험을 위해 `Limiter`를 export해도 된다.
  이유: 설계는 화면 안 > 근처·숨음만 정했고 근처와 숨음 사이 순서는 들어온 순서다.
- 기록: `beginLog`에 넘기는 수는 요청 그룹 중 캐시만 찾을 것을 뺀 수. `RequestStats`에 `cacheOnlyHits`를 더하고 `finishLog`가 그 수를 건의 `total`에도 더한다. 오류로 끝날 때의 `failed`도 캐시만 찾을 그룹을 빼고 센다. `onCacheHits`는 캐시만 찾기에서 찾은 수를 따로 알 수 있게 넓힌다(예: `onCacheHits(count, cacheOnlyCount)`).
  이유: 설계 6절 "캐시에서만 찾은 그룹은 찾은 것만 센다"를 기록에도 같게.
- `screenIds`·`cacheOnlyIds`가 없으면 지금 동작과 완전히 같아야 한다(PDF 뷰어와 범위 없는 컨트롤러가 이렇게 보낸다).

## 체크포인트 (각각 검사 통과 후 커밋)
1. `Limiter` 우선순위 → 우선순위 테스트 통과
2. 화면 안 배치 분리·나누기, 캐시만 찾기(`translator.ts`) → translator 추가 테스트 통과
3. 메시지 필드·`handleTranslate`·기록 수 → background·translation-log 테스트 통과

## 제약
- 기존 테스트의 기대값은 바꾸지 않는다.
- 배치 한도(`BATCH_MAX_CHARS`, `batchMaxNodes`)와 잘린 응답 처리(`halves`로 차례로)는 바꾸지 않는다.

## 알려진 함정
- `Limiter`는 끝난 작업의 자리를 깨운 대기자에게 그대로 넘긴다(`active`를 줄이지 않음). 큐를 둘로 나눌 때 이 넘김과 중단(`onAbort`) 때 큐에서 빼는 것을 둘 다 맞춰야 한다.
- 화면 안 판단은 조각 ID(`g12#1`)가 아니라 원래 그룹 ID로 한다.

## 상위로 올릴 조건
기본 규칙(범위 밖·기대값 변경·두 번 고쳐도 남는 오류는 보고)
