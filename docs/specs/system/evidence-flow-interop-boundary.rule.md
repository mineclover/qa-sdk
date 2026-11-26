---
def:
  id: evidence-flow-interop-boundary
  type: spec
  tier: layout
  scope: constraint
  aspect: tech_constraint
  depth: specification
  lifecycle: approved
  layer: operation
  tags: [structural, architecture, governance, cross-scope, observability]
  links:
    - target: system-specs-rules-index
      type: refs
    - target: federated-architecture-governance
      type: refines
    - target: evidence-flow-observation-bridge
      type: refs
    - target: core-math-and-pinning-guide
      type: refs
sources:
  - packages/core/src/evidence-pin/evidence-pin-read-view.ts
  - packages/evidence-flow-bridge/src/index.ts
  - packages/evidence-flow-bridge/src/runtime-observation-bridge.ts
  - packages/evidence-flow-bridge/src/observation-binder.ts
  - packages/evidence-flow-bridge/src/gateway-client.ts
  - packages/engine/src/matching/path-matcher-adapter.ts
  - packages/decision-flow/src/relation-graph.ts
  - packages/decision-flow/src/orthogonality.ts
  - packages/spec-transition/src/transition-state-model.ts
---

# Evidence-Flow 상호운용 경계 규칙

## 목적 ^purpose

`evidence-flow`(정적 데이터플로우·정책·의무 도출·적합성 검증)와 `qa-sdk`(런타임 관측·전역 매칭·좌표/의사결정/직교성·Exact-Pin 증거 원장) 사이의 책임 경계와 4대 중복 개념 해소 규칙을 고정한다.

## 역할 분담 ^responsibility

두 시스템은 정적 선언과 동적 관측으로 역할이 나뉘며 소유권 충돌을 허용하지 않는다.

| 영역 | `evidence-flow` 소유 | `qa-sdk` 소유 | 의도적 비목표 (공동 금지) |
|---|---|---|---|
| 정적 모델·정책 | `.flow` DSL, `GraphDocument`, `SemanticFingerprint`, 민감도 격자, `MatrixPayload` | 스펙/시나리오 정의, 좌표 축/prefix 카탈로그 | `qa-sdk` 내 정적 정보흐름 격자 재구현 금지 |
| 의무·적합성 | `derive_obligations`(17종 `ObligationKind`), `evaluate_conformance` | `RuntimeObservationPayload` 생성에 필요한 런타임 증거 공급 | `evidence-flow` 코어의 직접 런타임 I/O/수집 금지 |
| 동적 관측·매칭 | `runtime.observation` 외부 주입 슬롯만 선언 | `EventRecord`/`RuntimeGraph` 수집, 2-phase `assignBipartite` 매칭, 진단 분리 | `evidence-flow`의 자체 트레이스 수집기 구현 금지 |
| 좌표·의사결정·검증 | `ProtocolEnvelope` 이중 버전(`schemaVersion`/`semanticVersion`) | `WeightedIndex`, `TypedRelationGraph`, 직교성, `FiniteStateModel`, `resolveVerdictEvidencePin()` | 원본 ERP/CRM 업무 상태·권한 재구현 금지 |

## 4대 중복·경계 해소 규칙 ^constraint

전체 관제 및 외부 도입 이전에 아래 4가지 영역을 단일 개념으로 고정한다.

### 1. FSM / 상태 전이 모델 분리

- `evidence-flow`의 `.flow` `@register` / `.goto`가 제어 레지스터의 정적 선언과 `RespectTransitions` 의무의 단일 진실 공급원(SSOT)이다.
- `qa-sdk`(`spec-transition` + `FiniteStateModel`)는 N차원 축 좌표 상태 공간의 런타임 전이 추적, 도달성·불변식 검사, `observed_transitions` 발행을 담당한다.
- 동일 상태를 두 곳에서 다루면 `.flow` `@register` enum 값을 `qa-sdk` 축 엔트리로 단방향 파생하며 이중 정의를 금지한다.

### 2. 행렬·그래프 대수 도메인 격리

- `evidence-flow`의 `MatrixPayload`(`adjacency`, `boundary_transfer`, `coordinate_flux`)는 데이터플로우 경계 전이 행렬이다.
- `qa-sdk`의 `TypedRelationGraph`(`decision-flow`)는 의사결정 게이트·DKG 관계의 Warshall 추이 폐포, 공기 행렬, 축 직교성 계산이다.
- 도메인이 다르므로 단일 행렬 스키마로 억지 합병하지 않고, 전체 관제 뷰에서 두 분석 렌즈로 나란히 소비한다.

### 3. 5종 그래프 단일 질문 분리

저장소 통합을 이유로 의미가 다른 그래프를 한 노드로 합치지 않으며, 전체 관제는 공통 키 `(documentId/scenarioId, revision, fingerprint, traceId)` 기반 **Read-Only Projection**으로만 교차 조회한다.

| 그래프 | 답하는 단일 질문 | 소유권 |
|---|---|---|
| Flow `GraphDocument` | 데이터가 어떤 포트·가드·민감도 정책을 타고 흐르는가? | `evidence-flow` |
| Runtime / Spec Graph | 실제 실행 트레이스가 선언된 시나리오와 전역 매칭되는가? | `qa-sdk` (`engine`) |
| Definition Graph | 시스템의 스펙·문서·계약이 어떻게 구성되는가? | `qa-sdk` (`definition-catalog`) |
| DKG / Decision Graph | 어떤 설계 결정·축·제약이 서로 의존하는가? | `qa-sdk` (`dkg`, `decision-flow`) |
| Federation Relation Graph | 외부 원본 시스템 레코드 간 매핑·전파는 어떻게 연결되는가? | `qa-sdk` (`federated-connection`) |

### 4. 2계층 관제 표면 위계 (Control Plane Surface Hierarchy)

- **상위 관제 (`evidence-flow` Portal)**: Data Flow `SemanticFingerprint`, `model.obligation`·`model.conformance`, `artifact-gateway` (`/api/v1/protocols`) 와이어 타임라인을 소유한다.
- **하위 전문 콘솔 (`qa-sdk` Runtime & Governance Sub-Console)**: 상위 Portal이 노출한 `evidenceRefs`로 드릴다운되는 Execution Trace 전역 매칭, `ObservedTransition`, Exact-Pin 해시 검증, `Decision Relation & Orthogonality` 진단 화면을 담당한다.
- 브릿지·바인더·게이트웨이 어댑터는 최하위 `@qa-sdk/core`에 두지 않고 Tier 4 전용 `@qa-sdk/evidence-flow-bridge` 패키지에 격리한다.

## 비목표 ^non-goals

- `evidence-flow` 순수 정적 코어(`flow-core`, `flow-syntax`, `flow-codec`)에 네트워크·DB·런타임 콜백 추가 금지.
- `qa-sdk`의 `VerdictStore`/`QualityLedger`/`RecordStore` 원본을 `evidence-flow` 저장소로 복제 금지.
- Exact-Pin 검증 실패 시 `latest` 판정·스냅샷으로 폴백하거나 외부 도메인 승인(`externalAuthorityStatus`)을 임의 주장하는 행위 금지.

## 관련 문서

- [federated-architecture-governance](./federated-architecture-governance.rule.md) — 연합형 중간 연결 시스템 책임 경계
- [evidence-flow-observation-bridge](./evidence-flow-observation-bridge.spec.md) — `runtime.observation` 와이어 매핑 및 Fail-Closed Crosswalk
- [control-plane-terminology](./control-plane-terminology.spec.md) — `qa-sdk ↔ evidence-flow` 통합 관제 표준 용어 및 네이밍 규약
- [core-math-and-pinning-guide](../guides-system/core-math-and-pinning-guide.md) — Wave 1–3 전역 매칭·관계 대수·상태 모델·Exact-Pin 가이드
