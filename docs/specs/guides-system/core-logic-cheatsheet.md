---
def:
  tier: component
  id: core-logic-cheatsheet
  type: knowledge
  knowledge_kind: guide
  scope: flow
  aspect: user_scenario
  depth: overview
  lifecycle: approved
  layer: mediation
  tags: [entry-point, structural, cross-scope]
  links:
    - target: guides-system
      type: traces_to
    - target: core-math-and-pinning-guide
      type: refs
    - target: cookbook-guide
      type: refs
    - target: data-model-guide
      type: refs
sources:
  - packages/core/src/index.ts
  - packages/weighted-index/src/index.ts
  - packages/engine/src/index.ts
  - packages/decision-flow/src/index.ts
  - packages/spec-transition/src/index.ts
  - packages/index-meta/src/index.ts
---

# 핵심 로직 치트시트 (Core Logic & Daily Routing)

## 목적 ^purpose

모노레포에서 참조 빈도(Fan-In)가 가장 높은 핵심 패키지와 자주 실행하는 개발·검증 루틴을 한 페이지로 정렬한다.

## 구성 ^overview

1. **자주 쓰이는 핵심 로직 (Fan-In 기준)**: 기반 패키지별 주요 진입 심볼과 문서 위치
2. **작업별 빠른 라우팅**: 구현·분석·검증 목적에 따른 10초 진입표
3. **매일 쓰는 개발 · 검증 명령어**: 테스트, 린트, 계층·문서 검증 명령

## 1. 자주 쓰이는 핵심 로직 (Fan-In 기준)

| 패키지 | Fan-In | 계층 | 핵심 API / 진입점 | 참고 문서 |
| --- | ---: | --- | --- | --- |
| `@qa-sdk/core` | 43 | foundation | `encodePrefix`/`decodePrefix`, `matchPath`, `resolveVerdictEvidencePin`, `resolveGateRunEvidencePin`, `resolveSemanticInputPin` | [data-model.md](../../data-model.md) |
| `weighted-index` | 20 | foundation | `WeightedIndex`, `WeightedIndexBig`, `PrefixCodec`, `createBinder` (`baseOffset`), `checkFiniteStateModel` | [wi-math.spec.md](../weighted-index-system/wi-math.spec.md) |
| `index-meta` | 19 | kernel | 메타-스키마 DAG · 버전 · 마이그레이션 레지스트리 | [system-packages.spec.md](../system/system-packages.spec.md) |
| `definition-catalog` | 9 | foundation | `def` 좌표/링크/소스 스키마 및 그래프 검증 엔진 | [definition-management.spec.md](../definition-catalog/definition-management.spec.md) |
| `logger` / `pino` | 9 / 8 | foundation | `QaLogger` (`log`/`startSpan`/`metric`), 구조화 JSON 로거 | [system-data-flow.spec.md](../system/system-data-flow.spec.md) |
| `decision-flow` | 6 | logic | `FlowEngine`, `projectFlowRelationGraph`, `analyzeGateStructure`, `analyzeImpact`, `buildContingencyTable`, `checkOrthogonality` | [df-vector-analysis.spec.md](../decision-flow/df-analysis-group/df-vector-analysis.spec.md) |
| `sdk` | 5 | bridge | `createQaContext`, `qa.track()`, HTTP/Protobuf/QAPB 전송 | [sdk-usage-guide.md](./sdk-usage-guide.md) |
| `permission-engine` | 5 | logic | 비트마스크 기반 O(1) 권한 판정 | [system-packages.spec.md](../system/system-packages.spec.md) |
| `@qa-sdk/engine` | — | logic | `reconstruct`, `compileSpec`, `matchViaPathMatcher` (2-phase Hopcroft–Karp), `computeVerdict` | [path-matcher-migration.spec.md](../meta-semantic/migration/path-matcher-migration.spec.md) |
| `spec-transition` | — | logic | `TransitionEngine`, `validateInput`, `verifyTransitionSpecs` | [core-math-and-pinning-guide.md](./core-math-and-pinning-guide.md) |

## 2. 이 작업 하려면 어디로? (빠른 라우팅)

| 하려는 작업 | 대상 패키지 | 진입 API / CLI | 가이드 |
| --- | --- | --- | --- |
| 좌표 인코딩 · 부분 바인딩 | `weighted-index` | `PrefixCodec`, `createBinder().resolveId()` | [partial-binder-math.spec.md](../weighted-index-system/partial-binder-spec/partial-binder-math.spec.md) |
| Spec ↔ Runtime 전역 매칭 판정 | `@qa-sdk/engine` | `matchViaPathMatcher` → `computeVerdict` | [core-math-and-pinning-guide.md](./core-math-and-pinning-guide.md) |
| 게이트 영향도 · 인과 · 도달성 분석 | `decision-flow` | `projectFlowRelationGraph`, `analyzeImpact` | [core-math-and-pinning-guide.md](./core-math-and-pinning-guide.md) |
| 축 직교성 · 제약 분할표 검증 | `decision-flow` | `buildContingencyTable`, `checkOrthogonality` | [core-math-and-pinning-guide.md](./core-math-and-pinning-guide.md) |
| 상태 전이 불변식 · 반례 재현 | `spec-transition` | `verifyTransitionSpecs`, `TransitionEngine` | [core-math-and-pinning-guide.md](./core-math-and-pinning-guide.md) |
| 외부 증거 exact-pin · digest 검증 | `@qa-sdk/core` | `resolveSemanticInputPin`, `resolveVerdictEvidencePin` | [data-model.md](../../data-model.md) |
| 축 / entry / prefix / capacity 변경 | `cli`, `demo-snapshot` | `qa-sdk dkg axes`, `qa-sdk dkg impact` | [cookbook.md](./cookbook.md) |
| 문서 · 아키텍처 · API 영향 검증 | workspace | `def validate`, `arch:check`, `arch:impact` | [work-lifecycle.spec.md](../system/work-lifecycle.spec.md) |

## 3. 매일 쓰는 개발 · 검증 명령어 ^validation

```bash
# 패키지 단위 검증 (변경 대상만 빠르게)
pnpm --filter <pkg> typecheck && pnpm --filter <pkg> build && pnpm --filter <pkg> test

# 아키텍처 · 린트 · 사용량 · API 영향도
pnpm run lint
pnpm run arch:check
pnpm run arch:usage
pnpm run arch:impact

# 정의 문서 · 의사결정 · 품질 게이트
node packages/cli/dist/index.js def validate
qa-sdk flow list
qa-sdk dkg axes
qa-sdk quality status quality-gates-system
```
