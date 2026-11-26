---
def:
  id: control-plane-surface-consolidation
  type: knowledge
  knowledge_kind: guide
  tier: layout
  scope: meta
  aspect: proposal_design
  depth: overview
  lifecycle: approved
  layer: operation
  tags: [structural, architecture, governance, cross-scope]
  links:
    - target: system-specs-rules-index
      type: refs
    - target: multi-cluster-topology
      type: refs
    - target: graph-taxonomy
      type: refs
    - target: evidence-flow-interop-boundary
      type: refs
sources:
  - scripts/package-surfaces.mjs
  - packages/core/src/pipe/pipe-bridge.ts
  - packages/viz-web/package.json
  - packages/viz-web/src/sub-console/drilldown.ts
  - packages/viz-web/sub-console.html
  - packages/weighted-ui/package.json
---

# TD-005 · TD-006 그래프 수렴 및 11개 웹·UI 패키지 통합 지도

## 목적 ^purpose

코드베이스 실측에 기반해 **TD-005**(`PipeGraph` · `SpecGraph` · `GraphDocument` 역할 수렴)와 **TD-006**(11개 `packages/*` 웹·UI 패키지의 2계층 통합 관제 표면 재배치)의 구체적 소유 경계와 단계별 이행 순서를 고정한다.

## 1. TD-005: `PipeGraph` · `SpecGraph` · `GraphDocument` 수렴 규칙 ^td005

| 그래프 | 현재 코드 소비자 (비테스트) | 유지 소유 범위 (단일 질문) | 수렴 및 금지 규칙 |
|---|---|---|---|
| **`GraphDocument`** (Cluster A) | `evidence-flow` (`.flow`) | 정적 데이터 흐름, 민감도 격자, `@register` FSM, 17종 의무 | 정적 정책·보안 규칙의 유일한 SSOT |
| **`PipeGraph`** (`@qa-sdk/core`) | 9개 (`core`, `engine`, `cli`, `operational-ontology`, `operational-ontology-web`, `pipe-store-sqlite`, `viteplus-sdk-smoke`, `viz-core`, `viz-web`) | 런타임 파이프 합성, 시뮬레이션, subgraph 폴딩, `extractLineageFromSimulation()` 계보 추출 | 정적 정책/IR 신규 추가 금지 (`meta-semantic/` 동결), 필요 시 `SpecGraph` / `ObservationBindingSpec`으로 단방향 투영 |
| **`SpecGraph`** (`@qa-sdk/core`) | 3개 (`core`, `engine`, `viz-web`) | `ScenarioSpec`에서 컴파일된 기대 행동 DAG (`matchViaPathMatcher` 입력) | `PipeGraph` 역의존 금지; `RuntimeGraph` 매칭 전용 유지 |

## 2. TD-006: 11개 웹·UI 패키지 2계층 통합 지도 ^td006

`packages/` 아래 11개 웹·UI 패키지는 `evidence-flow` Portal을 상위로 두고, `qa-sdk` 내부에서는 **`@qa-sdk/viz-web`**을 유일한 Sub-Console 통합 호스트로 지정한다.

| 구분 | 대상 패키지 | 통합 관제 내 역할 및 조치 |
|---|---|---|
| **상위 관제** | `evidence-flow` Portal (Cluster A) | Data Flow `SemanticFingerprint`, 의무·적합성, `artifact-gateway` 타임라인, `drillDownRefs` 발행 |
| **하위 호스트** | `@qa-sdk/viz-web` | `PipeGraph`·`SpecGraph`·Trace·Verdict를 모두 소비하는 유일한 앱 → **qa-sdk Sub-Console 통합 호스트** |
| **도킹 대상 (5개)** | `registry-ui`, `docs-explorer`, `operational-ontology-web`, `authorization-monitor-web`, `taxonomy-web` | 각각 카탈로그/축, 정의/스펙, 운영 토폴로지, 권한 감사, 어휘 프리뷰 **뷰 탭 모듈**로 `@qa-sdk/viz-web`에 도킹 |
| **공용 UI (1개)** | `weighted-ui` | 단독 앱이 아닌 디자인 토큰·공용 UI 컴포넌트 라이브러리로 유지 |
| **격리 유지 (4개)** | `platform-demo`, `weighted-index-explorer`, `shop-web`, `roleplay-web` | `demo-consumer-surfaces`로 분류된 데모·SDK 소비 검증용 사이트(관제 통합 비대상) |

## 3. 단계별 이행 순서 ^roadmap

1. **Phase 1 (호스트 라우팅 수용)**: `@qa-sdk/viz-web`에 `@qa-sdk/evidence-flow-bridge`의 `ControlPlaneProjection` 및 `drillDownRefs` 파라미터 수용 라우트를 추가한다.
2. **Phase 2 (핵심 진단 탭 도킹)**: `registry-ui`(카탈로그·축 뷰)와 `docs-explorer`(정의·스펙 뷰)를 `@qa-sdk/viz-web` 하위 탭으로 먼저 도킹한다.
3. **Phase 3 (특화 모니터 통합)**: `operational-ontology-web`, `authorization-monitor-web`, `taxonomy-web`를 선택 패널로 통합하고 단독 서버/배포 엔트리포인트를 축소한다.

## 관련 문서

- [multi-cluster-topology](./multi-cluster-topology.rule.md) — 6대 클러스터 및 무소비처/데모 격리 원칙
- [graph-taxonomy](./graph-taxonomy.spec.md) — 7종 그래프 전체 소유권 지도
- [evidence-flow-interop-boundary](./evidence-flow-interop-boundary.rule.md) — 2계층 관제 표면 위계
