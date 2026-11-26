---
def:
  id: research-parts-wave-2-relation-orthogonality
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
    - target: df-analysis-group
      type: traces_to
    - target: df-model-group
      type: traces_to
    - target: decision-definition-bridge
      type: traces_to
  sources:
    - packages/decision-flow/src/relation-graph.ts
    - packages/decision-flow/src/relation-graph.test.ts
    - packages/decision-flow/src/core-analysis.ts
    - packages/decision-flow/src/core-analysis.test.ts
    - packages/decision-flow/src/observation-extractor.ts
    - packages/decision-flow/src/contingency-table.ts
    - packages/decision-flow/src/orthogonality.ts
    - packages/decision-flow/src/orthogonality.test.ts
    - packages/decision-flow/src/table-sampler.ts
    - packages/decision-flow/src/comparison.ts
    - packages/dkg/src/skills/analyze-impact.ts
    - packages/taxonomy-engine/src/query/walk-relation.ts
---

# Wave 2 — Unified RelationGraph & Strict Orthogonality (#18, #20)

## 목적 ^purpose

`packages/decision-flow`에서 다중 백엔드 포트(`BFS` vs `Bitset` vs `Sparse`)와 레거시 boolean 래퍼를 제거하고, `#18`(Relation Algebra)은 **인덱스 기반 `TypedRelationGraph`**, `#20`(P1, 관측 공간 통계)은 **인덱스 기반 `ContingencyTable` + strict discriminated-union `OrthogonalityResult`**라는 단일 최적 개념으로 직진 구현한다.

## Part A (#18) — 단일 `TypedRelationGraph` (`core-analysis.ts`)

기존 `analyzeGateStructure()`·`analyzeImpact()`의 반복적인 per-node `Map`/BFS 할당과 미사용 `_constrainsOrEnables` 코드를 제거하고 아래 2-파일 구조로 통합한다.

1. **`relation-graph.ts` (`C + S`)** — `TypedRelationGraph`
   - gate ID를 연속 정수 인덱스 `0..n-1`로 매핑하고, 엣지 유형(`invalidates` / `constrains` / `enables`)별 희소 인접 배열을 구축한다(미등록 대상 제외, self-loop·순환 보존).
   - 도달성·전이 폐쇄(cascade)·역방향 의존(`dependents`)은 `Uint32Array` bitset 워드 연산(`OR`/popcount)으로 단일 구현해 반복 BFS 할당 없이 처리한다.
   - 범주 동시 출현 incidence 집계(`X^T X`) 연산을 제공해 `#20` 분할표 구성을 지원한다.
2. **`core-analysis.ts` (`S`)** — 얇은 도메인 스코어러
   - `TypedRelationGraph` 위에서 `GateProfile`, `ImpactAnalysis`, `CoreDecisionTrace`를 산출한다.

> `dkg/analyze-impact.ts` 및 `taxonomy-engine/walk-relation.ts`로의 확장은 `decision-flow` 검증이 닫힌 뒤 후속 평가한다(공통 패키지 조기 추출 금지; $\omega = 9/4$ 지수 가정 금지).

## Part B (#20) — 엄격한 분할표 및 직교성 파이프라인 (`orthogonality.ts`)

표본 부족(0건/1~4건)과 단일 범주 축(`k <= 1`)을 `isOrthogonal: true`로 뭉개던 레거시 boolean 결과를 폐기하고, 아래 단일 파이프라인으로 교체한다.

1. **`observation-extractor.ts` (`S`)**: `FlowInstance`에서 관측 단위(instance/selection/evidence), gate phase 누락 건너뛰기, `'none'`, 동일 selection 내 반복 evidence 메타를 명시적으로 추출한다.
2. **`contingency-table.ts` (`C`)**: 정렬된 `rowKeys`/`colKeys`, 2D 카운트 배열, 주변합 `rowTotals`/`colTotals`, 선택적 셀 상한 `u_ij`를 표현해 구조적 금지 셀(`u_ij = 0`)과 관측 `0`건을 구별한다(`#18` 동시 출현 집계와 연결).
3. **`orthogonality.ts` (`S`)**: `OrthogonalityResult`를 **strict discriminated union**으로 교체한다.
   - `{ status: 'evaluated', cramersV: number, isOrthogonal: boolean, ... }`
   - `{ status: 'insufficient_sample' | 'degenerate_axis', cramersV: null, isOrthogonal: null, reason: string, ... }`
4. **`table-sampler.ts` (테스트/연구 격리 유틸리티)**: 소규모 분할표 $T(r, c, u)$ 전수 열거 oracle, 균등 표본 생성기, 고정 주변합 귀무분포 샘플러를 런타임 export와 분리해 유지한다.

## 완료 조건 및 검증

- [x] `TypedRelationGraph` 기반 `core-analysis` 구현 + 희소/밀집/DAG/순환/self-loop fixture 및 `core-analysis.test.ts` 통과
- [x] strict `OrthogonalityResult` 교체 및 `decision-flow` 내 모든 호출자·테스트 갱신 통과
- [x] 소규모 전수 열거 oracle로 $T(r, c, u)$ 가능/불가능 경계 및 구조적 zero vs 관측 0건 검증

```bash
pnpm --filter decision-flow test
pnpm arch:check
```
