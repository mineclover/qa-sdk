---
def:
  tier: component
  id: core-math-and-pinning-guide
  type: knowledge
  knowledge_kind: guide
  scope: flow
  aspect: user_scenario
  depth: overview
  lifecycle: approved
  layer: mediation
  tags: [entry-point, structural, testing]
  links:
    - target: guides-system
      type: traces_to
    - target: path-matcher-migration
      type: traces_to
    - target: df-vector-analysis
      type: traces_to
    - target: wi-math
      type: traces_to
    - target: data-model-guide
      type: traces_to
sources:
  - packages/engine/src/matching/path-matcher-adapter.ts
  - packages/engine/src/matching/bipartite-assigner.ts
  - packages/decision-flow/src/relation-graph.ts
  - packages/decision-flow/src/orthogonality.ts
  - packages/weighted-index/src/math/finite-state-model.ts
  - packages/spec-transition/src/transition-state-model.ts
  - packages/core/src/evidence-pin/evidence-pin-read-view.ts
---

# 핵심 매칭 · 관계 대수 · 상태 모델 · Exact-Pin 사용 가이드

## 목적 ^purpose

Wave 1–3(`#15`–`#20`)에서 통합 구현한 5가지 핵심 기능(전역 이분 매칭, 관계 대수, 분할표/직교성, 유한 상태 모델 검증, strict exact-pin 증거 조회)의 실사용 방법과 검증 명령을 안내한다.

## 구성 ^overview

| 이슈 | 패키지 | 핵심 진입 API | 주요 역할 |
| --- | --- | --- | --- |
| `#19` | `@qa-sdk/engine` | `matchViaPathMatcher`, `computeVerdict` | 2-phase Hopcroft–Karp 전역 매칭 + 후행 진단 |
| `#18` | `decision-flow` | `projectFlowRelationGraph`, `composeBoolean` | Bitset 기반 방향성 도달성 · 관계 합성 · `X^T X` |
| `#20` | `decision-flow` | `buildContingencyTable`, `checkOrthogonality` | 구조적 `0` 분리 분할표 + strict union 직교성 |
| `#17` | `weighted-index`, `spec-transition` | `createBinder`, `checkFiniteStateModel`, `verifyTransitionSpecs` | 경계 가드 + bitset 상태 모델 및 반례 추적 |
| `#16`, `#15` | `@qa-sdk/core` | `resolveSemanticInputPin`, `resolveVerdictEvidencePin`, `resolveGateRunEvidencePin` | 무폴백 4단 exact-pin 및 readback 검증 |

## 1. 전역 이분 매칭 (#19, `@qa-sdk/engine`)

```ts
import { matchViaPathMatcher, computeVerdict } from '@qa-sdk/engine';

const match = matchViaPathMatcher(specGraph, runtimeGraph);
const report = computeVerdict(match, specGraph, runtimeGraph, 'qa_session_1');
```

- Phase 1이 `required: true` step 매칭을 포화시킨 뒤, Phase 2가 required 포화를 깨지 않고 `optional` step을 확장한다.
- 실패 진단은 전역 할당 완료 후 미할당 step에만 연결되므로 실패 후보가 정상 후보를 선점하지 않는다.

## 2. 관계 대수 · 분할표 · 직교성 (#18, `#20`, `decision-flow`)

```ts
import {
  projectFlowRelationGraph,
  buildContingencyTable,
  checkOrthogonality,
} from 'decision-flow';

const rel = projectFlowRelationGraph(schema);
const impacted = rel.reachableFrom('merge-split', ['invalidates']);

const table = buildContingencyTable(pairs, {
  rowCategories: ['perceive', 'decide'],
  colCategories: ['data', 'rule'],
  cellUpperBounds: [10, 0, 10, 10], // u_ij=0: 구조적 금지 셀
});

const ortho = checkOrthogonality('cognitive_phase', 'evidence_kind', pairs);
if (ortho.status === 'evaluated') {
  console.log(ortho.isOrthogonal, ortho.cramersV, ortho.warning);
} else {
  console.log(ortho.status, ortho.reason); // 'insufficient_sample' | 'degenerate_axis'
}
```

## 3. 경계 안전 인덱스 & 유한 상태 모델 (#17, `weighted-index` + `spec-transition`)

```ts
import { createBinder, checkFiniteStateModel } from 'weighted-index';
import { verifyTransitionSpecs } from 'spec-transition';

const binder = createBinder(codec, 'full', { namespace: 'shop', name: 'payment' });
const addr = binder.resolveId({ env: 'prod', device: 'web', region: 'asia', shard: 's0', resource: 'orders', action: 'GET' });

const modelCheck = verifyTransitionSpecs({
  axes: [{ axis: 'lifecycle_state', values: ['active'] }, { axis: 'flow_step', values: ['entry', 'complete'] }],
  specs,
  init: [{ lifecycle_state: null, flow_step: 'entry' }],
  invariant: (snap) => snap.flow_step !== 'complete' || snap.lifecycle_state === 'active',
});
// modelCheck.status: 'verified' | 'counterexample' | 'budget_exceeded'
```

## 4. Strict Exact-Pin 증거 검증 (#16, `#15`, `@qa-sdk/core`)

```ts
import {
  resolveSemanticInputPin,
  computeVerdictDigest,
  resolveVerdictEvidencePin,
  resolveGateRunEvidencePin,
} from '@qa-sdk/core';

const inputPin = resolveSemanticInputPin({
  alias: '결제 완료',
  concreteEntityId: 'entity:order:123',
  sourceRevision: 'git:f2731bd',
  catalogPin: 'cat:v3',
}); // 필수 pin 누락 시 status: 'blocked'

const verdictPin = await resolveVerdictEvidencePin(
  {
    requesterScope: 'team-a',
    ownerScope: 'team-a',
    traceId: 'tr_001',
    scenarioId: 'sc_checkout',
    expectedScenarioVersion: '1.0.0',
    expectedStoredVerdictId: 'vd_1',
    expectedDigest: computeVerdictDigest(report),
  },
  { verdictRead, scenarioRead, authorizer },
); // status: 'verified' | 'stale' | 'evidence-unavailable' | 'unauthorized'
```

- `resolveGateRunEvidencePin()`은 `docVersion`과 `gitSha`가 일치하는 `pass` 기록만 `verified`로 판정하며, `externalAuthorityStatus`는 항상 `'unclaimed'`로 유지된다.

## 검증 명령 ^validation

```bash
pnpm --filter @qa-sdk/engine test
pnpm --filter decision-flow test
pnpm --filter weighted-index test -- src/math/ src/vocab/
pnpm --filter spec-transition test
pnpm --filter @qa-sdk/core test -- src/evidence-pin/
node packages/cli/dist/index.js def validate
```
