# L3-block-position 인계
커밋: 98b4c01 | 상태: 완료

> 넣지 않는 것: 코드 설명(커밋이 기억함), 작업 경위, 고생한 과정.

## 검사 결과 (실행한 명령과 출력 숫자)
| 명령 | 출력 숫자 |
|---|---|
| `npx vitest run tests/unit/collect.test.ts` | Test Files 1 passed (1), Tests 62 passed (62) |
| `npm run typecheck` | 오류 0 |
| `npm test` | Test Files 28 passed (28), Tests 531 passed (531) |

## 브리프에 없던 결정
- `isOnScreen`은 `positionOf` 안으로 합쳐 지웠다(다른 호출처 없음).
- 그룹을 만들 때 `position` 초깃값은 `"hidden"`으로 두고 블록 순회 끝에 `positionOf`로 채운다(기존 `visible: false` 자리).
- 테스트에 `place()` 도우미(위치·크기 지정)를 더했다. 기존 `placeOnScreen`은 그대로 둔다.
- `collectGroups`가 `nearScreens`를 넘기는지 보는 테스트 하나를 더했다.
- 범위 밖 변경 없음.

## 발견한 것 (함정, 실패 교훈, 기존 코드의 버그)
- jsdom의 `innerHeight`·`innerWidth`는 768·1024. 테스트는 이 값을 직접 쓰지 않고 `innerHeight`를 읽어 경계를 만든다.

## 상위로 올린 것
없음

## 다음 작업에 영향
- `page-translator.ts`는 아직 `collectGroups`·`collectGroupsAround`에 `nearScreens`를 넘기지 않는다(기본 0). 그래서 `near`는 아직 나오지 않는다. L5에서 정한다.
