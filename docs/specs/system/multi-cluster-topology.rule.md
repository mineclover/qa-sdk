---
def:
  id: multi-cluster-topology
  type: spec
  tier: layout
  scope: constraint
  aspect: tech_constraint
  depth: specification
  lifecycle: approved
  layer: operation
  tags: [structural, architecture, governance, cross-scope]
  links:
    - target: system-specs-rules-index
      type: refs
    - target: evidence-flow-interop-boundary
      type: refs
    - target: control-plane-terminology
      type: refs
    - target: federated-architecture-governance
      type: refines
sources:
  - scripts/package-surfaces.mjs
  - packages/package-classifier/src/pkg-classifier.ts
  - packages/evidence-flow-bridge/src/index.ts
  - packages/core/src/catalog/catalog.types.ts
---

# 다중 클러스터 토폴로지 · 공통 커널 규칙

## 목적 ^purpose

`qa-sdk`와 `evidence-flow` 생태계를 억지로 단일 저장소/단일 모델로 합치지 않고 **6개 독립 클러스터(Cluster A–F)**로 운영하되, 공통 원자 타입의 단일화, 충돌 명칭 분리, 동결/격리 경계를 고정한다.

## 6대 클러스터 소유권 지도 ^topology

| 클러스터 | 대표 패키지 / 표면 | 이 클러스터가 답하는 단일 질문 | 경계 및 소유 원칙 |
|---|---|---|---|
| **A. 정적 흐름 & 상위 관제** | `evidence-flow` (`.flow`, `flow-core`, Portal, `artifact-gateway`) | 데이터·민감도·`@register`가 어떻게 흘러야 하며 의무에 적합한가? | 정적 의무·적합성·상위 Portal 소유 |
| **B. 좌표 & 어휘 커널** | `weighted-index`, `index-meta`, `bit-index`, `taxonomy-engine` | 유한 어휘를 어떻게 선언·검증하고 1D 정수 좌표로 압축하는가? | `taxonomy-engine`은 YAML 저작 앞단; 좌표 수학 SSOT는 `weighted-index` |
| **C. 런타임 관측 · 매칭 · 전이** | `@qa-sdk/core`, `sdk`, `ingest-server`, `store`, `engine`, `spec-transition` | 실제 트레이스가 시나리오·상태 전이·Exact-Pin을 통과했는가? | 하위 `qa-sdk` Runtime Console 담당 |
| **D. 의사결정 · 정의 거버넌스** | `definition-catalog`, `decision-flow`, `dkg`, `convergence`, `quality-ledger`, `review-ledger` | 왜 이렇게 설계했고, 축 직교성·영향도·품질 게이트는 건강한가? | 직교성·영향도·품질 원장 관리 |
| **E. 운영 온톨로지 · 권한** | `operational-ontology`, `authorization-ontology`, `permission-engine` | 운영 토폴로지와 Cerbos/RBAC 정책이 어떻게 집행·감사되는가? | 선언(`authorization-ontology`) ↔ O(1) 체크(`permission-engine`) 분리 |
| **F. 연합 연결 & 브릿지** | `@qa-sdk/evidence-flow-bridge`, `federated-connection`, `taxonomy-decision-bridge` | 서로 다른 클러스터와 외부 원본을 손실 없이 어떻게 잇는가? | 명시 `BindingSpec` + Exact-Pin으로만 클러스터 교차 통신 |

## 클러스터 간 통신 · 단일화 · 동결 규칙 ^constraint

1. **브릿지 경유 원칙**: 클러스터 A–E는 다른 클러스터의 내부 DB나 비공개 구현을 직접 import하지 않고 Cluster F 브릿지 및 계약 포트로만 통신한다.
2. **공통 원자 타입 단일 SSOT (`@qa-sdk/core`)**: `AxisVersionSnapshot`, `VersionedAxis`, `DimRef`, `PrefixVersionDef`, `PrefixMeta`, `PrefixDef`, `ColumnRef`, `AddressContextRecord`, `ExecutionMode`는 `@qa-sdk/core` 1벌을 단일 진실 공급원으로 삼고 하위 클러스터(`demo-snapshot`, `spec-core`, `convergence`, `dkg`)는 재선언 대신 import/파생으로 소비한다.
3. **정적 IR 영역 동결**: `packages/core/src/meta-semantic/`은 상위 Cluster A(`evidence-flow`)의 정적 데이터플로우·정책 분석과 역할이 겹치므로 신규 기능 확장을 동결한다.
4. **무소비처 · 특화 표면 격리**: 워크스페이스 소비처가 0인 보조 인덱스·저장소(`address-index`, `tag-search`, `gate-service`, `audit-recorder-store`)와 특화/데모 웹 앱(`platform-demo`, `shop-web`, `roleplay-web`, `taxonomy-web`, `operational-ontology-web`, `authorization-monitor-web`)은 핵심 척추에서 격리 유지한다.

## 관련 문서

- [evidence-flow-interop-boundary](./evidence-flow-interop-boundary.rule.md) — Cluster A ↔ C/F 경계 및 2계층 관제 위계
- [control-plane-terminology](./control-plane-terminology.spec.md) — 교차/내부 충돌 용어 표준 명칭 규약
- [federated-architecture-governance](./federated-architecture-governance.rule.md) — 외부 원본 시스템 비침습 연결 원칙
