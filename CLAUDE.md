<!-- agentflow:start -->
## agentflow 작업 방식

| 역할 | 모델 | 하는 일 |
|---|---|---|
| 사람 | — | 무엇을 만들지, 작업 목록 승인, 큰 결정, 단계 결과 승인 |
| 상위 | Opus(기본) | 계획, 브리프, 진단, 리뷰, 영구 문서 수정 |
| 하위 | Sonnet medium(기본) | 구현, 사실 수집, 인계 기록. 설계 판단·영구 문서 수정은 하지 않음 |

- 영구 문서(`docs/`)는 상위만 고친다. 하위는 자기 작업 폴더(`work/<단계>/<작업>/`)만 쓴다.
- 문서 찾기: `grep -r -m1 "^> 읽는 때" <폴더> | sort`. 문서는 통째로 읽지 말고 필요한 장만 본다.
- 역할별 모델·effort와 단계 올림 순서는 `.agentflow/models.json` 한 파일에서 고친다.
- 세션 시작: `/agentflow:plan <단계>` → `/agentflow:run <단계>` → `/agentflow:close <단계>`. 사람이 직접 입력한다.
- 과거 설계 조사는 `.agentflow/config.json`의 `archive_root` 보관소에서 한다. 하위가 기록을 모으고 상위가 지금도 유효한지 판단한다.
- 역할별 절차는 스킬 `agentflow:plan`·`run`·`work`·`review`·`diagnose`·`close`를 따른다.
<!-- agentflow:end -->
