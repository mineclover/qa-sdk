---
def:
  id: verification-rule-lifecycle
  type: knowledge
  knowledge_kind: concept
  tier: component
  scope: constraint
  aspect: tech_constraint
  depth: specification
  lifecycle: approved
  layer: operation
  tags: [structural, concept, governance, cross-scope]
  links:
    - target: system-specs-rules-index
      type: refs
    - target: control-plane-terminology
      type: refs
    - target: evidence-flow-interop-boundary
      type: refs
    - target: federated-architecture-governance
      type: refs
sources:
  - packages/core/src/types/scenario.ts
  - packages/core/src/types/constraint.ts
  - packages/core/src/catalog/dkg-config.types.ts
  - packages/spec-transition/src/transition.types.ts
  - packages/quality-ledger/src/types.ts
---

# 5단계 규칙 · 검증 생명주기 규약 (Verification & Rule Lifecycle)

## 목적 ^purpose

`Scenario`, `Transition`, `Constraint`, `Obligation`, `QualityGate` 등 "규칙과 검증"을 가리키는 개념들이 각각 어느 시점(설계/정적/스펙/런타임/릴리즈)을 책임지는지 구분하고, `@qa-sdk/core` 내부의 `ConstraintDef` 명칭 충돌을 해소한다.

## 1. 5단계 규칙 · 검증 생명주기 ^lifecycle

| 시점 | 대표 개념 / 산출물 | 소유 패키지 / 클러스터 | 검증 질문 및 출력 |
|---|---|---|---|
| **1. Design-Time** (설계·좌표) | `DkgConstraintDef`, `DecisionGate`, `5Q Checklist` | `decision-flow`, `dkg`, `convergence` (Cluster D) | 축 직교성(Cramér's V)과 코어 gate 변경 영향도가 안전한가? |
| **2. Static-Time** (정적 모델) | `.flow` `Obligation`(17종), `@control`, `@register`, `RespectTransitions` | `evidence-flow` (Cluster A) | 정적 데이터·민감도·제어 레지스터 흐름이 선언된 의무를 위반하지 않는가? |
| **3. Spec-Time** (기대 행동·전이) | `ScenarioSpec` (`StepConstraint`), `PipeConstraintDef`, `TransitionSpec` | `@qa-sdk/core`, `spec-transition` (Cluster C) | 기대 실행 경로(`SpecGraph`)와 좌표 기반 상태 전이 규칙(`input -> output`)이 무엇인가? |
| **4. Runtime / Post-Run** (관측·2단 판정) | `matchViaPathMatcher`, `Observed Transition`, `Exact-Pin`, `ProtocolEnvelope` | `engine`, `@qa-sdk/evidence-flow-bridge`, `artifact-gateway` (C/F/A) | 실제 트레이스가 기대 시나리오(`Match Verdict`)와 정적 의무(`Conformance Verdict`)를 통과했는가? |
| **5. Release / Gate-Time** (품질 원장) | `QualityGate`, `GateRunEntry`, `BundleVerification`, `ReviewLedger` | `quality-ledger`, `review-ledger` (Cluster D) | 최신 `docVersion` 기준으로 필수 커맨드/테스트/리뷰 게이트가 `verified`인가(`stale` 아닌가)? |

## 2. `ConstraintDef` 3층 분리 규약 ^constraint-disambiguation

`@qa-sdk/core` 내부에서 서로 다른 추상화 층위를 갖는 제약 타입이 동일 이름으로 충돌하지 않도록 아래 한정어 역할을 고정한다.

| 코드 위치 | 채택 구분명 | 구조 및 소유 대상 |
|---|---|---|
| `packages/core/src/types/constraint.ts` | **`PipeConstraintDef`** | `{ constraintId, specId, subject, predicate, context, evidence, severity }` — `PipeGraph`/`DataSchema`/`FieldLineage` 증명 단위 |
| `packages/core/src/catalog/dkg-config.types.ts` | **`DkgConstraintDef`** | `{ id, rule, formal?, scope, lifecycle }` — 카탈로그 축/prefix 불변식 및 DKG 거버넌스 규칙 |
| `packages/core/src/types/scenario.ts` | **`StepConstraint`** | `{ field, op, value? }` — `ScenarioStep` / `BranchDef` 단위의 런타임 필드 매칭 조건 |

## 3. 해석 · 실행 · 검증 비대체 불변식 ^invariants

1. **실행 ≠ 검증**: `TransitionEngine` 또는 외부 execution adapter의 `Execute` 성공만으로 `verified`를 선언하지 않는다. 반드시 재조회(`Re-fetch`)와 `Verify` 증거가 뒤따라야 한다.
2. **2단 판정 분리**: `Match Verdict` (`qa-sdk` 시나리오 일치)와 `Conformance Verdict` (`evidence-flow` 정적 의무 적합)를 단일 불리언이나 단일 배지로 뭉개지 않는다.
3. **선언 독립성**: 런타임 `ObservationBindingSpec`은 `evidence-flow`의 `obligations` 목록을 역참조해 정답지를 맞추지 않고, 관측 사실(`observed_inputs`, `observed_outputs`, `observed_transitions`)만 독립 보고한다.
4. **Gate 신선도 준수**: `QualityGate`의 `docVersion`이 변경되었거나 `VerdictEvidencePin`이 불일치하면 즉시 `stale`로 전환해 승인 근거에서 제외한다.

## 관련 문서

- [control-plane-terminology](./control-plane-terminology.spec.md) — `Gate`/`Verdict`/`Transition` 표준 명칭 분리
- [evidence-flow-interop-boundary](./evidence-flow-interop-boundary.rule.md) — 2단 판정 및 선언·관측 독립 원칙
- [federated-architecture-governance](./federated-architecture-governance.rule.md) — `Interpret` ↔ `Execute` ↔ `Verify` 분리 흐름
