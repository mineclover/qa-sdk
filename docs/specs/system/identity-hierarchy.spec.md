---
def:
  id: identity-hierarchy
  type: knowledge
  knowledge_kind: concept
  tier: component
  scope: meta
  aspect: proposal_design
  depth: specification
  lifecycle: approved
  layer: operation
  tags: [structural, concept, cross-scope, observability]
  links:
    - target: system-specs-rules-index
      type: refs
    - target: control-plane-terminology
      type: refs
    - target: federated-architecture-governance
      type: refs
    - target: multi-cluster-topology
      type: refs
sources:
  - packages/federated-connection/src/contract.ts
  - packages/core/src/evidence-pin/evidence-pin-read-view.ts
  - packages/definition-catalog/src/types.ts
  - packages/evidence-flow-bridge/src/runtime-observation-bridge.ts
---

# 식별자 · 해시 계층 규약 (Identity & Digest Hierarchy)

## 목적 ^purpose

생태계 전반에 공존하는 6종 핵심 식별자(`SourceRef`, `ConnectionRef`, `Coordinate Address`, `DefId`, `SemanticFingerprint`, `VerdictDigest`)와 전송 봉투 ID(`EnvelopeId`)의 발급 주체, 카디널리티(`1:1` vs `N:1`), 불변성, 권위 한계를 고정한다.

## 1. 6종 핵심 식별자 + 전송 봉투 ID 매트릭스 ^matrix

| 식별자 | 표준 형태 / 생성원 | 카디널리티 | 불변성 / 변동 조건 | 유일 권위 범위 |
|---|---|---|---|---|
| **`SourceRef`** | `(sourceSystem, entityType, localId, revision)` · 외부 원본 시스템 | 대상 리비전당 `1:1` | 원본 write 시 `revision` 갱신 | 최종 업무 상태 및 local ID의 유일 권위 |
| **`ConnectionRef`** | `(namespace, connectionId, version)` · `federated-connection` | `SourceRef` 대비 `1:1` 또는 `N:1` | `ConnectionMapping` 승격/수명주기로 버전 전이 | 원본 간 관계 매핑의 중간 연결 ID (`SourceRef` 대체 아님) |
| **`Coordinate Address`** | `prefix:vN:int` · `WeightedIndex` | 분류 버킷당 `N:1` (다수 이벤트 공유) | 카탈로그 버전 `vN` 내 결정론적 고정 | 유한 분류 좌표 (`SourceRef`·전역 entity ID 해석 금지) |
| **`DefId`** | `def.id` slug · `definition-catalog` | E/C/I/S+L/P 단위당 `1:1` | 스펙 개념 수명 동안 불변 (`lifecycle` 전이) | 설계/명세 문서 그래프 노드의 유일 키 |
| **`SemanticFingerprint`** | `sha256:...` · `evidence-flow` 컴파일러 | N개 레이아웃 : `1` 의미 모델 | UI 배치/주석 불변, `.flow` 의미·FSM 변경 시만 갱신 | 정적 모델·의무의 의미 동치성 식별 해시 |
| **`VerdictDigest`** | `computeVerdictDigest()` canonical SHA-256 · `@qa-sdk/core` | `(scenarioId, scenarioVersion, traceId)`당 `1:1` | `VerdictReport` 불변 봉인 (`stale` 시 즉시 무효) | 저장 판정(`StoredVerdict`) 사후 무결성 검증 해시 |
| *(보조)* **`EnvelopeId`** | `obs:<traceId>:<verdictId>` / `conf:<traceId>:<docId>` · 브릿지 | 프로토콜 전송 1건당 `1:1` | 재전송/재판정 시 새 ID 발급 | `artifact-gateway` 와이어 봉투 추적 키 |

## 2. 카디널리티 및 변환 흐름 ^cardinality

```text
[SourceRef (외부 원본 권위, 1:1)]
   ├─(ConnectionMapping: proposed|active|ambiguous)─▶ [ConnectionRef (연결 ID, 1:1/N:1)]
   └─(Finite Axis Encoding: WeightedIndex)────────▶ [Coordinate Address (분류 좌표, N:1)]

[DefId (definition-catalog)] ──(문서·경계 정의)──▶ System / Spec / Contract 단위 고정
[SemanticFingerprint] ◀──(Explicit BindingSpec + Exact-Pin)──▶ [VerdictDigest]
                                                                    └─▶ [EnvelopeId]
```

- **Exact-Pin 이중 결합**: `SemanticInputPin`(`concreteEntityId + sourceRevision + catalogPin`)과 `VerdictEvidencePin`(`scenarioVersion + storedVerdictId + verdictDigest`)이 모두 일치해야만 `record_verified` 등급을 얻는다.
- **v1 정의 주소 한계**: 분류 전용 `v1` 좌표(`def_document`)는 여러 문서가 공유하는 `N:1` 좌표이므로 실행 아티팩트는 반드시 `docId`와 바인딩 상태를 함께 보존한다.

## 3. 금지되는 식별자 혼용 규칙 ^invariants

1. **원본 덮어쓰기 금지**: `SourceRef.localId`를 `ConnectionRef`, `graphNodeId`, `Coordinate Address`로 덮어쓰거나 대체하지 않는다.
2. **좌표의 ID 오용 금지**: `Coordinate Address`(`prefix:vN:int`)만으로 개별 엔티티를 복원하거나 전역 유일 키로 취급하지 않는다.
3. **별칭/최신 폴백 금지**: `alias`나 `frameId`, 또는 `latest` 조회로 `SemanticInputPin`·`VerdictEvidencePin`을 우회하지 않는다. 불일치 시 즉시 `stale` / `blocked`로 차단한다.
4. **무단 재사용 금지**: `scenarioVersion` 또는 `modelFingerprint`가 바뀐 뒤 기존 `VerdictDigest`를 `verified` 증거로 재사용하지 않는다.

## 관련 문서

- [control-plane-terminology](./control-plane-terminology.spec.md) — 6종 식별 어휘 및 8대 충돌 용어 표준
- [federated-architecture-governance](./federated-architecture-governance.rule.md) — `SourceRef` / `ConnectionRef` 권위 경계
- [multi-cluster-topology](./multi-cluster-topology.rule.md) — Cluster A–F 간 식별자 소유권
