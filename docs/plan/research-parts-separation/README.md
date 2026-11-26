---
def:
  id: research-parts-separation-roadmap
  type: knowledge
  knowledge_kind: guide
  tier: layout
  level: leaf
  scope: flow
  aspect: process_flow
  depth: overview
  lifecycle: draft
  layer: operation
  tags: [structural, roadmap, architecture, testing]
  links:
    - target: work-lifecycle
      type: depends_on
    - target: federated-architecture-governance
      type: depends_on
    - target: research-parts-wave-1-matching
      type: refs
    - target: research-parts-wave-2-relation-orthogonality
      type: refs
    - target: research-parts-wave-3-verify-interop
      type: refs
  sources:
    - packages/engine/src/matching/path-matcher-adapter.ts
    - packages/decision-flow/src/core-analysis.ts
    - packages/decision-flow/src/orthogonality.ts
    - packages/weighted-index/src/index.ts
    - packages/core/src/types/verdict.ts
    - packages/quality-ledger/src/types.ts
    - docs/data-model.md
---

# Research Parts Separation Roadmap (Wave 1–3)

## 목적 ^purpose

GitHub 이슈 `#15`–`#20`(기준 커밋 `f2731bdb`)을 **레거시 호환 래퍼나 다중 백엔드 스위칭 없이, Wave별 단일 최적 핵심 개념(Single-Concept Architecture)** 으로 직진 구현하기 위한 설계 로드맵이다. qa-sdk 5계층 의존성(`foundation → kernel → logic → bridge → consumer`)과 연합형 소유권 경계는 유지하되, 기존 결함·모호한 동작은 정확한 단일 모델로 바로 교체한다.

## 설계 원칙 및 비목표 ^constraints

1. **단일 최적 개념 직진 (No Legacy, No Multi-Backend Shim)**: 런타임 코드에 `Greedy` vs `Bipartite`, `BFS` vs `Bitset` vs `Sparse` 같은 이중 전략 포트를 남기지 않는다. Wave별로 가장 정확하고 최적화된 단일 핵심 표현을 채택하고, 테스트·소비자를 직접 갱신한다.
2. **E/C/I/S 파츠 분리**: 각 패키지 내부는 순수 모델(`C`)과 얇은 실행/계산 파츠(`S`)로 명확히 분리하되, 불필요한 추상화 계층을 두지 않는다.
3. **전수 탐색 Oracle의 테스트 격리**: 소규모 완전 탐색 oracle은 정합성 검증용 `*.test.ts` 내부 헬퍼로만 두며 런타임 전략 플러그인으로 노출하지 않는다.
4. **생명주기 및 경계 준수**: [work-lifecycle](../../specs/system/work-lifecycle.spec.md) 순서를 따르며, 조기 공통 패키지 추출·DB/원장 스키마 무단 변경·새 global trace ID 도입은 금지한다.

## 이슈–Wave–단일 개념 매핑 ^overview

| Wave | 이슈 | 우선순위 | 대상 영역 | 단일 핵심 개념 및 파츠 | 상세 설계 |
| --- | --- | --- | --- | --- | --- |
| Wave 1 | `#19` | P0 | `@qa-sdk/engine` (`src/matching/`) | `candidate-graph` + **2-phase 결정적 `bipartite-assigner`** + `diagnostic-selector` + 얇은 `path-matcher-adapter` | [wave-1-matching-seams](./wave-1-matching-seams.md) |
| Wave 2 | `#18` | P1 연계 | `decision-flow` (`core-analysis.ts`) | **`TypedRelationGraph`** (인덱스 희소 인접 + `Uint32Array` bitset 도달성/합성) + `core-analysis` | [wave-2-relation-and-orthogonality-seams](./wave-2-relation-and-orthogonality-seams.md) |
| Wave 2 | `#20` | P1 | `decision-flow` (`orthogonality.ts`) | `observation-extractor` + **인덱스 기반 `ContingencyTable`** + **strict discriminated-union `OrthogonalityResult`** | [wave-2-relation-and-orthogonality-seams](./wave-2-relation-and-orthogonality-seams.md) |
| Wave 3 | `#17` | P1 연계 | `weighted-index` + 단일 슬라이스 | **`WeightedIndex` + bitset `FiniteStateModel`** + 경계 결함 보강(`BigInt64Array`/`encodeBatchFlat`/`partial-binder`) | [wave-3-formal-verify-and-interop-seams](./wave-3-formal-verify-and-interop-seams.md) |
| Wave 3 | `#16`, `#15` | Docs / Interop | `docs/data-model.md`, `core` / ledger read API | **단일 strict exact-pin lineage** (`SemanticRef → ResolvedConcretePin → ExecutionTrace → ExactVerdictPin / GateRunPin`) | [wave-3-formal-verify-and-interop-seams](./wave-3-formal-verify-and-interop-seams.md) |

## 순차 착수 및 완료 게이트 ^roadmap

- [x] **Wave 1 (`#19`)**: 2-phase `bipartite-assigner` 단일 파이프라인 적용 + 정적 반례/경합/oracle 전수 일치 + `@qa-sdk/engine` 테스트 갱신 통과
- [x] **Wave 2 (`#18` + `#20`)**: `decision-flow`에 `TypedRelationGraph` 및 strict `ContingencyTable` / `OrthogonalityResult` + `table-sampler` 적용 완료
- [x] **Wave 3 (`#17` + `#16` + `#15`)**: `weighted-index` 경계 보강 및 `spec-transition` `FiniteStateModel` 슬라이스 검증 + `docs/data-model.md` / `evidence-pin-read-view` 완성

## 산출물 문서 인덱스

- 사용 가이드: [core-math-and-pinning-guide](../../specs/guides-system/core-math-and-pinning-guide.md), [guides-system](../../specs/guides-system/guides-system.md)
- 데이터 모델 · Exact-Pin: [data-model](../../data-model.md)
- 반영된 정규 스펙: [path-matcher-migration](../../specs/meta-semantic/migration/path-matcher-migration.spec.md), [df-vector-analysis](../../specs/decision-flow/df-analysis-group/df-vector-analysis.spec.md), [wi-math](../../specs/weighted-index-system/wi-math.spec.md), [partial-binder-math](../../specs/weighted-index-system/partial-binder-spec/partial-binder-math.spec.md)

## 검증 ^validation

```bash
wc -l docs/plan/research-parts-separation/*.md
node packages/cli/dist/index.js def validate
pnpm arch:check
git diff --check
```
