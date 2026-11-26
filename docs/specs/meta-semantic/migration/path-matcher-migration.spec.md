---
def:
  tier: component
  id: path-matcher-migration
  type: spec
  scope: flow
  aspect: process_flow
  depth: specification
  lifecycle: approved
  layer: domain
  links:
    - target: meta-semantic-v2-migration
      type: traces_to
    - target: meta-semantic-execution-semantics
      type: traces_to
sources:
  - packages/engine/src/matching/candidate-graph.ts
  - packages/engine/src/matching/bipartite-assigner.ts
  - packages/engine/src/matching/bipartite-assigner.test.ts
  - packages/engine/src/matching/diagnostic-selector.ts
  - packages/engine/src/matching/path-matcher-adapter.ts
  - packages/engine/src/matching/path-matcher-adapter.test.ts
---

# graph-matcher → PathMatcher 전환 (완료)

## 목적 ^purpose

기존 `graph-matcher`(ScenarioSpec 기반 greedy 매칭)를
`PathMatcher`(PipeGraph 기반 경로 모델 매칭)로 전환한다.
~~어댑터 패턴으로 인터페이스를 보존하여 점진 전환.~~
**2026-04-03 전환 완료** — graph-matcher 삭제, PathMatcher 단일 엔진 확정.

## 정의 ^defines

- `matchViaPathMatcher(spec, runtime)` — 유일한 매칭 엔진
  - SpecGraph + RuntimeGraph → PipeGraph + RunResult 변환
  - `matchPath` 호출 후 MatchResult로 역변환

## 소비 ^consumes

- `matchPath` (`@qa-sdk/core`) — PathMatcher 핵심 함수
- `evaluateConstraints` (engine/matching) — constraint 평가 재사용

## 변환 알고리즘

**SpecGraph → PipeGraph:**
- `step_id` → `pipeId`
- `event_key` → `trigger.eventKey`
- edges 없으면 순차 연결 자동 생성 (PathMatcher BFS reachability 확보)

**RuntimeGraph → RunResult (4-파일 전역 할당 파이프라인, #19):**
- `candidate-graph.ts`: `event_key` 버킷팅 + `event_version`/`source`/`record_kind` 식별 필터(`idCandidates`) + `evaluateConstraints` 평가(`validEdges`, `failedCandidates`) 분리
- `bipartite-assigner.ts`: 2-phase 결정적 Hopcroft–Karp (Phase 1 `required` 포화 → Phase 2 `optional` 확장)로 전역 1:1 매칭
- `diagnostic-selector.ts`: 전역 할당 완료 후 미할당 step에만 미사용 실패 후보 연결 (유효 후보 선점 차단)
- constraint 통과 → `status: "ok"`, 실패 진단 → `status: "error"`, 미할당 → `missingPipes`

**PathMatcher → MatchResult 역변환:**
- `matchedPipes` → `step_matches[].verdict = "pass"`
- `errorSteps` → `step_matches[].verdict = "fail"` + constraint_results 복원
- `missingPipes` → `step_matches[].verdict = "fail"|"warn"` + `missing_steps`
- ordering violations: spec.edges 기반 timestamp 검사 (별도 수행)

## 관련 소스

- `packages/engine/src/matching/candidate-graph.ts` — 후보 이분 그래프
- `packages/engine/src/matching/bipartite-assigner.ts` — 2-phase Hopcroft–Karp 할당기
- `packages/engine/src/matching/diagnostic-selector.ts` — 후행 실패 진단 선택기
- `packages/engine/src/matching/path-matcher-adapter.ts` — 매칭 엔진 오케스트레이터
- `packages/engine/src/matching/path-matcher-adapter.test.ts` — 28 tests (+ `bipartite-assigner.test.ts` 6 tests)

## 완료 이력

- 2026-04-03: graph-matcher.ts 삭제, USE_PATH_MATCHER flag 제거, matchViaPathMatcher 단일 경로 확정 (0e50855)
- 2026-11-26: 탐욕적 소비 루프를 `candidate-graph → bipartite-assigner → diagnostic-selector` 전역 이분 매칭 파이프라인으로 교체 (#19)
