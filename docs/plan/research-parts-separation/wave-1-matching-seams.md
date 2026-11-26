---
def:
  id: research-parts-wave-1-matching
  type: knowledge
  knowledge_kind: guide
  tier: component
  level: leaf
  scope: flow
  aspect: process_flow
  depth: specification
  lifecycle: draft
  layer: operation
  tags: [structural, roadmap, testing]
  links:
    - target: research-parts-separation-roadmap
      type: refines
    - target: path-matcher-migration
      type: traces_to
  sources:
    - packages/engine/src/matching/candidate-graph.ts
    - packages/engine/src/matching/bipartite-assigner.ts
    - packages/engine/src/matching/bipartite-assigner.test.ts
    - packages/engine/src/matching/diagnostic-selector.ts
    - packages/engine/src/matching/path-matcher-adapter.ts
    - packages/engine/src/matching/path-matcher-adapter.test.ts
    - packages/engine/src/matching/constraint-evaluator.ts
    - packages/engine/src/verdict/compute.ts
    - packages/core/src/pipe/path-matcher.ts
---

# Wave 1 — Spec–Runtime Global Matching Pipeline (#19, P0)

## 목적 ^purpose

이슈 `#19`([Spec–Runtime 전역 매칭의 판정 정확성 검토](https://github.com/mineclover/qa-sdk/issues/19))를 해결하기 위해 `packages/engine/src/matching/path-matcher-adapter.ts`의 탐욕적 소비 루프를 제거하고, **단일 최적화된 2-phase 결정적 이분 매칭 파이프라인**으로 직접 교체한다. 전략 포트(`Greedy` vs `Bipartite`)나 레거시 shim을 남기지 않는다.

## 단일 4-파일 파이프라인 (`packages/engine/src/matching/`)

1. **`candidate-graph.ts` (`C`)** — `buildCandidateGraph(spec, runtime)`
   - 식별 필터(`event_key`, `event_version`, `service_name`, `record_kind`)로 후보 간선 `E_id`를 인덱싱하고, `evaluateConstraints()`를 1회 평가해 유효 간선 `E_valid`와 실패 평가 캐시를 담은 인덱스 기반 이분 그래프를 생성한다.
2. **`bipartite-assigner.ts` (`S`)** — **단일 프로덕션 할당기**
   - **Phase 1 (Required saturation)**: `required: true`인 Spec step의 매칭 수를 최대화하는 결정적 augmenting-path / Hopcroft–Karp 탐색을 수행한다.
   - **Phase 2 (Optional extension)**: Phase 1에서 확정된 required step 집합의 포화(saturation)를 깨뜨리지 않는 범위에서 `required: false` step의 최대 매칭을 확장한다.
   - **결정적 tie-break**: Spec/Runtime 입력 인덱스 순서로 증가 경로를 탐색해 동일 입력에서 항상 동일한 할당(`Map<stepId, nodeId>`)을 보장한다.
3. **`diagnostic-selector.ts` (`S`)** — `selectFailureDiagnostics(unassignedSteps, graph, assignedNodeIds)`
   - 전역 유효 할당 완료 후 **미할당된 step에만** 미사용 실패 후보의 `ConstraintResult`를 연결한다. 실패 진단 후보가 후속 step의 유효 후보를 선점하는 충돌을 원천 차단한다.
4. **`path-matcher-adapter.ts` (`S`)** — 얇은 오케스트레이터
   - `candidate-graph → bipartite-assigner → diagnostic-selector → matchPath` 순서로 `MatchResult`를 생성한다. `matchPath` (`@qa-sdk/core`), `detectOrderingViolations`, `computeVerdict`의 경계는 그대로 유지한다.

> 소규모 완전 탐색 `exhaustive-oracle`은 런타임 모듈이 아닌 `*.test.ts` 내부 검증 헬퍼로만 둔다.

## 핵심 검증 케이스 (반례 및 회귀)

1. **정적 반례 (`S1` 무제한, `S2` `source: 'service-a'`; `R1`=`service-a`, `R2`=`service-b`)**: 단일 기본 경로에서 `S1→R2, S2→R1`로 전역 `PASS` 판정 확인.
2. **Optional vs Required 경합**: optional step이 앞 순서에 있어도 Phase 1 우선으로 required step 후보를 보장하는지 검증.
3. **실패 진단 선점 차단**: 앞 step의 `firstFailed` 노드가 뒤 step의 유일한 유효 후보인 경우, 뒤 step이 정상 매칭되고 앞 step만 적절히 missing/fail 처리되는지 검증.
4. **소규모 전수 Oracle 일치**: 임의 이분 그래프 + required/optional 조합에서 `bipartite-assigner`가 `exhaustive-oracle`과 동일한 `(requiredMatched, totalMatched)` 최적값을 달성하는지 검증.
5. **기존 의미 보존**: `sequence` ordering 위반의 `WARN`, `timeout_ms` 초과의 `DEGRADED`, 기존 `path-matcher-adapter.test.ts` 기대 결과 갱신 통과.

## 완료 조건 및 검증

- [x] `candidate-graph`, `bipartite-assigner`, `diagnostic-selector`, `path-matcher-adapter` 4-파일 분리 구현 완료
- [x] `exhaustive-oracle` 테스트 헬퍼와 최적성·반례·경합 케이스 일치 확인
- [x] `@qa-sdk/engine` 테스트 및 소비자 기대 결과 갱신 전수 통과

```bash
pnpm --filter @qa-sdk/engine test
pnpm arch:check
```
