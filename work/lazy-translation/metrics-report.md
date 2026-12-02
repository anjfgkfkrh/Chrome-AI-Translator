## 역할·모델별
| 역할 | 모델 | 세션 | 입력 토큰 | 출력 토큰 | 비용 | 캐시 없을 때 | 할인율 |
|---|---|---|---|---|---|---|---|
| close | claude-sonnet-5-5 | 1 | 198158 | 1481 | $0.1422 | $0.4111 | 65.4% |
| diagnose | claude-opus-5-5 | 1 | 761328 | 6430 | $0.4987 | $3.1739 | 84.3% |
| plan | claude-opus-5-5 | 1 | 4011114 | 55127 | $3.0806 | $17.1470 | 82.0% |
| review | claude-opus-5-5 | 9 | 7419891 | 58229 | $5.1567 | $30.8443 | 83.3% |
| work | claude-sonnet-5-5 | 10 | 10003708 | 109026 | $3.4161 | $21.0976 | 83.8% |

관리 비용 / 구현 비용: 2.56
닫기 비용: $0.1422

## 최대 컨텍스트
| 역할 | 최소 | 중앙값 | 최대 |
|---|---|---|---|
| close | 51185 | 51185 | 51185 |
| diagnose | 63886 | 63886 | 63886 |
| plan | 233666 | 233666 | 233666 |
| review | 63520 | 70140 | 82862 |
| work | 50924 | 79087 | 151008 |

## 작업별
| 작업 | 시도 | 모델 순서 | 리뷰 결과 | 범위 밖 무기록 | 보고 |
|---|---|---|---|---|---|
| work/lazy-translation/L1-scope-settings | 1 | claude-sonnet-5-5/medium | 통과 | 0 | 0 |
| work/lazy-translation/L2-background-batches | 1 | claude-sonnet-5-5/medium | 통과 | 0 | 0 |
| work/lazy-translation/L3-block-position | 1 | claude-sonnet-5-5/medium | 통과 | 0 | 0 |
| work/lazy-translation/L4-viewport-watcher | 1 | claude-sonnet-5-5/medium | 통과 | 0 | 0 |
| work/lazy-translation/L5-page-translator | 1 | claude-sonnet-5-5/medium | 통과 | 0 | 0 |
| work/lazy-translation/L6-controller | 1 | claude-sonnet-5-5/medium | 통과 | 0 | 0 |
| work/lazy-translation/L7-options | 2 | claude-sonnet-5-5/medium → claude-sonnet-5-5/medium | 통과 | 0 | 1 |
| work/lazy-translation/L8-e2e | 1 | claude-sonnet-5-5/medium | 통과 | 0 | 0 |
| work/lazy-translation/L9-docs-version | 1 | claude-sonnet-5-5/medium | 통과 | 0 | 0 |

반려율: 0/9, 단계 올림: 0회, 올린 뒤 통과: 0건

## 모델별 범위 밖 무기록
| 모델 | 리뷰 | 범위 밖 무기록 |
|---|---|---|
| claude-sonnet-5-5 | 9 | 0 |
