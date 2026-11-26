---
def:
  id: control-plane-terminology
  type: knowledge
  knowledge_kind: convention
  tier: component
  scope: meta
  aspect: proposal_design
  depth: overview
  lifecycle: approved
  layer: operation
  tags: [structural, convention, cross-scope, observability]
  links:
    - target: system-specs-rules-index
      type: refs
    - target: evidence-flow-interop-boundary
      type: refs
    - target: evidence-flow-observation-bridge
      type: refs
    - target: multi-cluster-topology
      type: refs
    - target: core-logic-cheatsheet
      type: refs
sources:
  - packages/core/src/evidence-pin/evidence-pin-read-view.ts
  - packages/engine/src/matching/path-matcher-adapter.ts
  - packages/decision-flow/src/relation-graph.ts
  - packages/spec-transition/src/transition-state-model.ts
---

# 통합 관제 표준 용어 규약 (`qa-sdk ↔ evidence-flow`)

## 목적 ^purpose

`qa-sdk`와 `evidence-flow`(`evidence-flow:docs/10-terminology-and-concept-matrix.md`)가 같은 단어를 서로 다른 의미로 쓰는 8대 충돌 용어를 분리하고, 전체 관제 UI·API·코드에서 사용할 단일 표준 용어(Canonical Term)를 고정한다.

## 1. 8대 충돌 용어 분리표 ^disambiguation

동일 단어를 단독으로 쓰지 않고 아래 채택 표준 용어로 구분해 사용한다.

| 충돌 단어 | `evidence-flow` 의미 (정적) | `qa-sdk` 의미 (동적 / 거버넌스) | ★ 통합 관제 채택 용어 |
|---|---|---|---|
| **Flow** | `.flow` 데이터·정책 흐름 (`FlowDefinition`) | 의사결정 분기 흐름 (`FlowSchema`) / 기대 경로 (`ScenarioSpec`) | **Data Flow** / **Decision Flow** / **Scenario** |
| **Trace** | 정적 데이터 경로 추적 (`Pathway Trace`, `flow.slice`) | 실제 런타임 실행 트레이스 (`trace_id`, `RuntimeGraph`) | **Pathway Trace** (정적) / **Execution Trace** (동적) |
| **Pin** | 시뮬레이션 조건 고정 (`Branch`/`Global Pin`, `ControlOverrides`) | 대상·버전·해시 무폴백 고정 (`SemanticInputPin`, `EvidencePin`) | **Control Pin** (조건) / **Evidence Pin** (증거·입력) |
| **Gate** | 데이터 흐름 조건문 (`@control`, `when` 가드) | 의사결정 분기 (`GateSchema`) / 품질 관문 (`QualityGate`) | **Flow Guard** / **Decision Gate** / **Quality Gate** |
| **Verdict** | 17종 의무 ↔ 관측 적합성 판정 (`ConformanceVerdict`) | 시나리오 ↔ 실행 매칭 판정 (`VerdictReport.overall_verdict`) | **Conformance Verdict** / **Match Verdict** |
| **Transition** | 제어 레지스터 허용 전이 (`@register`, `.goto`, `RespectTransitions`) | 축 좌표 전이 추적·검증 (`TransitionInstance`, `FiniteStateModel`) | **Register Transition** (선언) / **Observed Transition** (실행) |
| **Matrix** | 데이터 경계 전이 행렬 (`MatrixPayload`: `A(c)`, `H(c)`, `v(c)`) | 결정/DKG 관계·공기·직교성 행렬 (`TypedRelationGraph`, `ContingencyTable`) | **Transfer Matrix** / **Decision Relation Matrix** |
| **Envelope** | 표준 와이어 봉투 (`ProtocolEnvelope`) / 전 공간 정책 스윕 (`EnvelopeVerify`) | SDK→Ingest 수집 전송 봉투 (`TransmissionEnvelope`) | **Protocol Envelope** / **Policy Sweep** / **Ingest Envelope** |

## 2. 식별 · 좌표 · 증거 6종 어휘 계층 ^identity

각 식별자는 대체 관계가 아니며 서로 다른 권위 층을 가진다.

| 용어 | 형태 / 생성원 | 권위 및 비고 |
|---|---|---|
| `SourceRef` | 외부 원본 `(sourceSystem, entityType, localId, revision)` | 최종 업무 상태의 유일한 권위 (대체 불가) |
| `ConnectionRef` | `qa-sdk` 중간 연결 식별자 | 원본 간 관계 매핑용 식별자 (`SourceRef` 대체 아님) |
| `Coordinate Address` | `prefix:vN:int` (`WeightedIndex`) | 유한 분류 좌표; 전역 entity ID로 해석 금지 |
| `SemanticFingerprint` | `evidence-flow` 정적 모델 의미 해시 (`sha256:...`) | UI·레이아웃 변경에 불변 |
| `VerdictDigest` | `qa-sdk` `computeVerdictDigest()` canonical SHA-256 | 저장 판정 무결성 검증용; `stale` 시 재사용 금지 |
| `EvidenceAssuranceLevel` | `record_verified` \| `self_reported` \| `unverified` | Exact-Pin 통과 여부에 따른 증거 신뢰 등급 |

## 2.5 내부 중복 명칭 분리 규칙 ^internal-disambiguation

`qa-sdk` 다중 클러스터 내부에서도 동일 단어 충돌을 피하기 위해 아래 한정어 명칭을 고정한다.

| 충돌 명칭 | 채택 표준 명칭 (클러스터 / 위치별) |
|---|---|
| `TransitionResult` (5종) | `ObservedTransition` (`spec-transition`/`evidence-flow`), `ScopeNestingTransitionResult` (`core`), `HarnessStateTransition` (`definition-catalog`), `DkgLifecycleResult` (`dkg`), `SimServiceStateChange` (`sim-service-catalog`) |
| `Policy` (4종) | `Dataflow Policy` (`evidence-flow`), `Authorization Policy` (`authorization-ontology`), `Decision Autoplan Rule` (`decision-flow`), `AddressRule` / `ResilienceConfig` / `ContextStopRule` (`index-meta`/`core`/`context-runtime`) |
| `Envelope` (4종) | `ProtocolEnvelope` (`evidence-flow`), `TransmissionEnvelope` (`core`/`codec-proto`), `DocumentEnvelope` (`doc-envelope`), `EventEnvelope` (`nest-service-kit`) |
| `Gate` (5종) | `Flow Guard` (`evidence-flow`), `Decision Gate` (`decision-flow`), `Quality Gate` (`quality-ledger`), `Address Range Filter` (`gate-service`/`index-meta`) |
| `ConstraintDef` (3층) | `PipeConstraintDef` (`core/types/constraint.ts`), `DkgConstraintDef` (`core/catalog/dkg-config.types.ts`), `StepConstraint` (`core/types/scenario.ts`) |

## 3. 프로토타입 (UI · API · 타입) 네이밍 규칙 ^naming

1. **단독 명칭 금지**: `Flow`, `Trace`, `Pin`, `Gate`, `Verdict`, `Envelope`를 단독으로 쓰지 않고 반드시 한정어(`Data Flow`, `Execution Trace`, `Evidence Pin`, `Match Verdict`, `Conformance Verdict` 등)를 붙인다.
2. **2단 판정 배지 분리**: 관제 UI에서 `Match Verdict`(`qa-sdk`)와 `Conformance Verdict`(`evidence-flow`)를 단일 상태로 합치지 않고 별도 배지로 병렬 표기한다.
3. **정적/동적 맥락 병기**: 정적 분석 결과(`Pathway Trace`, `Policy Sweep`)에는 `static`/`planned`를, 런타임 결과(`Execution Trace`, `Observed Transition`)에는 `observed`와 `assurance_level`을 함께 노출한다.
4. **와이어 vs 대면 분리**: `evidence-flow:contracts/main.tsp`의 와이어 필드명은 그대로 유지하되, 사용자 대면 UI·문서·프로토타입 라벨은 본 규약의 채택 표준 용어를 우선 사용한다.

## 관련 문서

- [evidence-flow-interop-boundary](./evidence-flow-interop-boundary.rule.md) — 소유권 경계 및 4대 중복 해소 규칙
- [evidence-flow-observation-bridge](./evidence-flow-observation-bridge.spec.md) — `runtime.observation` 브릿지 및 Fail-Closed Crosswalk
- [identity-hierarchy](./identity-hierarchy.spec.md) — 6종 식별·해시 계층 및 카디널리티 규약
- [graph-taxonomy](./graph-taxonomy.spec.md) — 7종 그래프 소유권 및 수렴 규칙
- [verification-rule-lifecycle](./verification-rule-lifecycle.spec.md) — 5단계 규칙·검증 생명주기 및 `ConstraintDef` 분리
- [core-logic-cheatsheet](../guides-system/core-logic-cheatsheet.md) — 핵심 패키지 · API 치트시트
