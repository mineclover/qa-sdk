---
def:
  id: graph-taxonomy
  type: knowledge
  knowledge_kind: concept
  tier: layout
  scope: meta
  aspect: proposal_design
  depth: specification
  lifecycle: approved
  layer: operation
  tags: [structural, concept, architecture, cross-scope]
  links:
    - target: system-specs-rules-index
      type: refs
    - target: federated-architecture-governance
      type: refs
    - target: multi-cluster-topology
      type: refs
    - target: evidence-flow-interop-boundary
      type: refs
sources:
  - packages/core/src/types/pipe-spec.ts
  - packages/core/src/types/graph.ts
  - packages/engine/src/adapters/pipe-to-spec.ts
  - packages/spec-schema/src/shared/graph-port.ts
  - packages/federated-connection/src/contract.ts
  - packages/definition-catalog/src/types.ts
---

# 7종 그래프 역할 분류 및 수렴 규칙 (Graph Role Taxonomy)

## 목적 ^purpose

생태계 내에서 "그래프(Graph)"라는 이름을 공유하지만 실제로는 서로 다른 질문을 답하는 7종 그래프를 명확히 분리하고, 반드시 분리 유지할 축과 장기 수렴 대상(`TD-005`)을 구분한다.

## 1. 7종 그래프 소유권 지도 ^taxonomy

| 그래프 명칭 | 위치 / 클러스터 | 구성 노드 · 엣지 | 이 그래프가 답하는 단일 질문 |
|---|---|---|---|
| **1. `GraphDocument`** | `evidence-flow` `.flow` (Cluster A) | `FlowNode`, `Instance`, `Port`, `@register`, `edges` | 데이터·민감도·제어 레지스터가 어떤 정적 경로로 흐르며 의무를 만족하는가? |
| **2. `PipeGraph`** | `@qa-sdk/core` `pipe-spec.ts` (Cluster C) | `PipeSpec[]`, `PipeConnection[]` (8종), `PipeFlow` (30종) | 내부 파이프 모듈이 어떤 포트/흐름 제어/폴딩으로 연결되어 실행·시뮬레이션되는가? |
| **3. `SpecGraph`** | `@qa-sdk/core` `graph.ts` (Cluster C) | `SpecNode`, `SpecEdge(sequence\|branch\|optional)` | 컴파일된 기대 시나리오(`ScenarioSpec`)의 허용 이벤트 순서/분기는 무엇인가? |
| **4. `RuntimeGraph`** | `@qa-sdk/core` `graph.ts` (Cluster C) | `RuntimeNode(log\|span)`, `RuntimeEdge(temporal\|parent_child\|causal)` | 실제 실행 트레이스(`trace_id`)에서 관측된 이벤트 인과·시간 그래프는 무엇인가? |
| **5. Definition Graph** | `definition-catalog` (Cluster D) | `DefNode`, `contains / depends_on / implements / refines / constrains / traces_to / refs` | 이 시스템에 어떤 E/C/I/S 스펙과 경계가 정의되어 있는가? |
| **6. DKG / Decision Graph** | `dkg` + `spec-schema` `GraphPort` + `decision-flow` (Cluster D) | 16종 `DkgNode`, `TypedEdge`, `CascadeFromAxis` | 왜 이렇게 설계했으며 축·prefix·소비자·제약 간 영향 범위는 어떻게 되는가? |
| **7. Federation Relation Graph** | `federated-connection` (Cluster F) | `ConnectionEndpoint(SourceRef\|ConnectionRef)`, `ConnectionMapping`, `TypedRelation` | 외부 원본 레코드들이 어떤 의미 관계·매핑·신뢰도로 연결되는가? |

## 2. 분리 유지 vs 실제 수렴·중복 지점 ^convergence

### 반드시 분리 유지해야 하는 쌍
- **거버넌스 3각 그래프** (Definition / DKG / Federation): 설계 문서 구조(Definition), 설계 이유·영향 분석(DKG), 외부 원본 관계(Federation)는 저장 키와 수명주기가 다르므로 단일 그래프 노드로 합치지 않는다.
- **실행 매칭 쌍** (`SpecGraph` vs `RuntimeGraph`): 기대 명세 DAG(`SpecGraph`)와 실제 관측 DAG(`RuntimeGraph`)가 물리적으로 분리되어야 `matchViaPathMatcher` 비교가 의미를 가진다.

### 실제 중첩·수렴 대상 (`TD-005`)
- **`GraphDocument`(Cluster A) ↔ `PipeGraph`(Cluster C) ↔ `SpecGraph`(Cluster C)**:
  - `PipeGraph`의 정적 민감도/정책/상태 머신 분석 역할은 Cluster A `GraphDocument`(`.flow`)로 소유권을 일원화하고 `core/src/meta-semantic/`은 동결(`arch:verify` Freeze Guard 강제)한다.
  - 런타임 파이프 토폴로지 ↔ 시나리오 매칭 간 이원화는 `@qa-sdk/engine` `projectPipeGraphToSpecGraph()` 단방향 투영으로 연결해 `SpecGraph`의 `PipeGraph` 역의존을 차단한다.

## 3. 신규 그래프 추가 판정 기준 ^rules

1. 새 그래프 타입이나 API를 추가할 때는 위 7종 중 **기존 그래프로 답할 수 없는 새 질문**을 먼저 명시한다.
2. 원본 `SourceRef` 노드, `DefId` 문서 노드, `Coordinate Address` 버킷 노드를 같은 ID 네임스페이스로 혼합하지 않는다.
3. 그래프 분석기(`DKG`, `spec-analyzer`, `engine`)는 순수 계산만 수행하며 그래프 해석 결과가 암묵적인 원본 쓰기나 문서 수정을 일으키지 않는다.

## 관련 문서

- [federated-architecture-governance](./federated-architecture-governance.rule.md) — 거버넌스 3종 그래프 역할 분리 원본 규칙
- [multi-cluster-topology](./multi-cluster-topology.rule.md) — 6대 클러스터 및 `meta-semantic` 동결 규칙
- [evidence-flow-interop-boundary](./evidence-flow-interop-boundary.rule.md) — `GraphDocument` ↔ `qa-sdk` 경계
