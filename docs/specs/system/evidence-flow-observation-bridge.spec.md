---
def:
  id: evidence-flow-observation-bridge
  type: spec
  tier: component
  scope: interface
  aspect: api_contract
  depth: specification
  lifecycle: approved
  layer: operation
  tags: [cross-scope, observability, runtime]
  links:
    - target: evidence-flow-interop-boundary
      type: refines
    - target: system-data-flow
      type: traces_to
    - target: core-math-and-pinning-guide
      type: refs
sources:
  - packages/core/src/evidence-pin/evidence-pin-read-view.ts
  - packages/evidence-flow-bridge/src/runtime-observation-bridge.ts
  - packages/evidence-flow-bridge/src/observation-binder.ts
  - packages/evidence-flow-bridge/src/gateway-client.ts
  - packages/engine/src/matching/path-matcher-adapter.ts
  - packages/spec-transition/src/transition-state-model.ts
---

# Evidence-Flow Runtime Observation 브릿지 계약

## 목적 ^purpose

`qa-sdk`의 런타임 관측(`RuntimeGraph`), 2-phase 전역 매칭(`assignBipartite`), 상태 전이(`spec-transition`), Exact-Pin 검증 결과를 `evidence-flow:contracts/main.tsp`의 `ProtocolEnvelope(protocolKind: "runtime.observation")`으로 투영하는 인터페이스 계약과 Fail-Closed 상태·등급 Crosswalk를 정의한다.

## 와이어 봉투 및 핀닝 계약 ^defines

### ProtocolEnvelope 공통 메타

| 필드 | 값 / 원천 | 규칙 |
|---|---|---|
| `envelopeId` | 결정론적 ID (`traceId` + `storedVerdictId` 또는 해시) | 동일 입력에 대해 재현 가능 |
| `protocolKind` | `"runtime.observation"` | `evidence-flow:contracts/main.tsp` `ProtocolKind` 준수 |
| `schemaVersion` / `semanticVersion` | 대상 `contracts/main.tsp` 계약 버전 쌍 | 미지원 버전 수신 시 추정 없이 명시 오류 거부 |
| `documentId` / `documentRevision` | 대상 Flow 문서 식별자 및 리비전 | `latest` 생략·대체 금지 |
| `modelFingerprint` | `ScenarioSpec`에 고정된 `expectedModelFingerprint` | UI 레이아웃 변경에 불변인 `SemanticFingerprint` |
| `producer` | `"qa-sdk"` | 프로듀서 식별 고정 |
| `headers.traceparent` | W3C `traceparent` 문자열 | 변형 없이 불변 전달, 유효하지 않으면 경계에서 거부 |

### RuntimeObservationPayload 필드 매핑

| `evidence-flow` 필드 | `qa-sdk` 원천 데이터 | 경계 규칙 |
|---|---|---|
| `execution_id` | `trace_id` (`VerdictReport.trace_id`) | 실행 추적 단일 키 |
| `model_fingerprint` | `expectedModelFingerprint` + `SemanticInputRef` (`catalogPin`, `sourceRevision`) | `resolveSemanticInputPin()`으로 `resolved` 확인 후 고정 |
| `implementation_ref` | 서비스 `module_path`, `symbol_name`, `commit_or_digest` (`gitSha`) | 구현 스냅샷 추적 |
| `execution_status` | `VerdictReport.overall_verdict` + 수집 완전성 | `completed` \| `failed` \| `degraded` (`degraded`/`unknown` → `"degraded"`) |
| `observed_inputs` / `observed_outputs` / `observed_events` / `observed_storage_effects` | `RuntimeGraph` + `matchViaPathMatcher()` / `assignBipartite()` 매칭 통과 결과 | `selectFailureDiagnostics()` 미매칭 진단은 정상 관측에 혼입 금지 |
| `observed_transitions` | `spec-transition` `TransitionInstance` (`input_snapshot` → `output_snapshot`) | `{ register, instance_id?, from, to }`로 직렬화 |
| `observed_dimensions` | 실제 검증 완료된 `ObservationDimension` 목록 | 관측되지 않은 차원은 생략하여 Fail-Closed 유지 |
| `ConformanceCasePayload.evidence_refs` | `resolveVerdictEvidencePin()`이 검증한 `(scenarioId, scenarioVersion, storedVerdictId, sha256 digest)` | 원장 복제 없이 Exact-Pin 참조만 전달 |

## Fail-Closed 상태 · 보증 등급 Crosswalk ^crosswalk

`qa-sdk`의 Exact-Pin 검증 상태(`PinResolutionStatus`)와 `evidence-flow`의 적합성 판정(`ConformanceVerdict`)·보증 등급(`EvidenceAssuranceLevel`)은 동일한 Fail-Closed 불변식을 공유한다.

| `qa-sdk` Pin 검증 + 지문 상태 | `evidence-flow` `ConformanceVerdict` | `EvidenceAssuranceLevel` 상한 | 처리 규칙 |
|---|---|---|---|
| `verified` + `model_fingerprint` 일치 + `completed`/`failed` | `evaluate_conformance` 판정 (`pass` 또는 `fail`) | `record_verified` 허용 | `observed_dimensions` 범위 내 판정 |
| `verified`이나 `execution_status === "degraded"` | 강제 `inconclusive` | `self_reported` 이하 | 불완전 실행은 `pass` 승격 금지 |
| `stale` (버전·`storedVerdictId`·`digest` 불일치) 또는 `model_fingerprint` 불일치 | 강제 `inconclusive` | `unverified` | 구 증거 재사용 금지 |
| `evidence-unavailable` | `not_run` 또는 `inconclusive` | `unverified` | 미관측을 `pass`로 승격 금지 |
| `unauthorized` 또는 `resolveSemanticInputPin().status === "blocked"` | 제출 차단 (`not_run`) | 제출 불가 | 브릿지 단계에서 즉시 `blocked` 반환 |

### 필수 불변식 3조

1. **`record_verified` 게이트**: `resolveSemanticInputPin().status === "resolved"` AND `resolveVerdictEvidencePin().status === "verified"` AND `model_fingerprint` 일치 세 조건을 모두 만족할 때만 `record_verified` 등급을 부여한다.
2. **무폴백 원칙**: `stale`, 지문 불일치, `degraded`, 차원 누락 상태에서는 어떤 경우에도 `pass` 판정이나 `latest` 스냅샷 폴백을 허용하지 않는다.
3. **외부 권위 비주장**: `EvidencePinReadView`의 `externalAuthorityStatus`(`nesIssued`, `entityTraceVerified`, `oslcProjectionReady`, `domainApproved`)는 브릿지 출력에서도 항상 `"unclaimed"`로 유지한다.

## 브릿지 패키지 · 명시적 바인딩 · 게이트웨이 계약 ^interface

- **전용 패키지**: 구현 소유권은 `@qa-sdk/core`(Tier 1)가 아닌 `@qa-sdk/evidence-flow-bridge`(Tier 4 Bridge)가 가진다.
- **명시적 바인딩 (`ObservationBindingSpec` / `bindRuntimeObservation`)**: `obligations` 목록을 역참조해 관측을 조립하는 동어반복을 금지한다. `ScenarioStep`/`event_key ↔ Flow decl_id/egress_id/@register`를 명시 스펙으로 선언하고, `MatchResult.step_matches`에서 `verdict === 'pass'`인 노드와 `TransitionEngine` 전이만 바인딩한다.
- **HTTP 게이트웨이 전송 (`publishProtocolEnvelopeToGateway`)**: 검증 완료된 `ProtocolEnvelope(runtime.observation)`을 `artifact-gateway` `POST /api/v1/protocols`로 게시하고 비-2xx/계약 위반 응답은 fail-closed 오류로 반환한다.
- **2계층 관제 투영 (`deriveControlPlaneProjection`)**: `surfaceHierarchy`에 상위 `evidence-flow-portal`, 하위 `qa-sdk-runtime-console`, `drillDownRefs`를 함께 제공한다.

## 관련 문서

- [evidence-flow-interop-boundary](./evidence-flow-interop-boundary.rule.md) — 소유권 경계 및 4대 중복 해소 규칙
- [system-data-flow](./system-data-flow.spec.md) — `qa-sdk` Phase 1/Phase 2 데이터 흐름
- [core-math-and-pinning-guide](../guides-system/core-math-and-pinning-guide.md) — `resolveSemanticInputPin()` / `resolveVerdictEvidencePin()` 사용법
