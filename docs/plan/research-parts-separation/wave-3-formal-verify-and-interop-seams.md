---
def:
  id: research-parts-wave-3-verify-interop
  type: knowledge
  knowledge_kind: guide
  tier: component
  level: leaf
  scope: flow
  aspect: process_flow
  depth: specification
  lifecycle: draft
  layer: operation
  tags: [structural, roadmap, testing]
  links:
    - target: research-parts-separation-roadmap
      type: refines
    - target: wi-math
      type: traces_to
    - target: data-model-guide
      type: traces_to
    - target: review-ledger-spec
      type: traces_to
    - target: spec-verification-system
      type: traces_to
  sources:
    - packages/weighted-index/src/index.ts
    - packages/weighted-index/src/math/weighted-index.ts
    - packages/weighted-index/src/math/weighted-index-big.ts
    - packages/weighted-index/src/math/finite-state-model.ts
    - packages/weighted-index/src/math/index-boundary.test.ts
    - packages/weighted-index/src/vocab/partial-binder.ts
    - packages/spec-transition/src/transition-engine.ts
    - packages/spec-transition/src/transition-state-model.ts
    - packages/spec-transition/src/transition-state-model.test.ts
    - packages/ingest-server/src/lib/phase-two-worker.ts
    - packages/core/src/types/verdict.ts
    - packages/core/src/ports/verdict-store.port.ts
    - packages/core/src/evidence-pin/evidence-pin-read-view.ts
    - packages/core/src/evidence-pin/evidence-pin-read-view.test.ts
    - packages/quality-ledger/src/types.ts
    - docs/data-model.md
---

# Wave 3 — FiniteStateModel & Unified Strict Pinning (#17, #16, #15)

## 목적 ^purpose

레거시 경계 불일치와 느슨한 fallback 동작을 남기지 않고, `#17`은 **단일 `FiniteStateModel` 개념과 `weighted-index` 경계 보강**, `#16`·`#15`는 **단일 strict exact-pin 계보(lineage)** 로 통합 구현·문서화한다.

## Part A (#17) — `weighted-index` 경계 보강 & 단일 `FiniteStateModel`

1. **경계 불변식 직접 보강 (`packages/weighted-index`)**
   - `WeightedIndexBig.encodeBatch`의 `BigInt64Array`(signed 64-bit) 오버플로 가드, `WeightedIndex.encodeBatchFlat`의 좌표 경계 정책, `partial-binder`의 수학/캐시 명세 정합성, `patternJoin`의 Cartesian-product 상계 경계를 테스트로 고정하고 불일치 지점을 직접 수정한다.
2. **단일 `FiniteStateModel` 개념 및 단일 슬라이스 적용**
   - 상태 표현을 **`WeightedIndex` 정수 주소 + `Uint32Array` bitset reachable/bad-state 집합 + 선언적 제약**이라는 하나의 모델로 통일한다.
   - Wave 3 착수 시 `packages/spec-transition/src/transition-engine.ts` 또는 `packages/ingest-server/src/lib/phase-two-worker.ts` 중 **단 1개 슬라이스**를 선택해 `State / Init / Next / Invariant`와 코드 라인 대응표를 작성하고, 모델 반례로 확인된 결함을 직접 수정한다.
3. **테스트/검증 하네스 (`constraint-explorer`)**
   - 소규모 전수 탐색 oracle과 SAT/#SAT(Family 378) 비교 어댑터를 테스트 하네스로 연결해 `UNSAT` vs `timeout`/`unknown`을 엄격히 구분하고, 반례를 `WeightedIndex` 주소 → TS 테스트로 재현한다.

## Part B (#16, #15) — 단일 Strict Exact-Pin 계약 & 어댑터

느슨한 별칭 매칭과 silent latest-fallback을 허용하지 않는 **단일 종단 exact-pin 계보**를 적용한다. (단, QA가 NES/OSLC 소유권을 침범하지 않으며 DB 스키마·새 global trace ID는 도입하지 않는다.)

```text
SemanticRef (alias/frame/pattern)
  → ResolvedConcretePin (entity ID, source revision, domain binding, catalog pin)
  → ExecutionTrace (trace_id, ScenarioSpec exact version, build/git revision)
  → ExactVerdictPin / GateRunPin (StoredVerdict.id + live readback, digest, gateDocId/docVersion/gitSha)
```

- **문서 계약 (`#16`)**: `docs/data-model.md`, quality/review ledger 문서, 관련 README에 위 4단 계보와 `partial`/`unknown`/`stale`/`blocked`/`needs_review` 상태, 그리고 QA PASS ≠ Semantic adoption / NES issuance / OSLC ready / Domain approval 책임표를 반영한다.
- **읽기 전용 어댑터 (`#15`)**: 기존 `VerdictStore`, `QualityLedger`, `ReviewLedger` read API 위에 `evidence-pin-read-view`를 구현해 `QA-T01`–`QA-T06`(latest-fallback 차단, 삭제/변조 시 `evidence-unavailable`/`stale`, 구판 PASS 승격 차단, 권한 격리)을 강제한다.

## 완료 조건 및 검증

- [x] `#17`: `weighted-index` 경계 결함 보강 + 단일 슬라이스 `FiniteStateModel`·반례 재현 검증 완료
- [x] `#16`·`#15`: 단일 exact-pin 계보 문서화 + `QA-T01`–`QA-T06` 계약 테스트 통과

```bash
pnpm --filter weighted-index test -- src/math/ src/vocab/
pnpm --filter spec-transition test
pnpm --filter @qa-sdk/core test -- src/evidence-pin/
node packages/cli/dist/index.js def validate
git diff --check
```
