// @def.boundary evidence-flow-observation-bridge
// @def.doc evidence-flow-observation-bridge

/**
 * RuntimeObservation Bridge & Control-Plane Read-Only Projection.
 *
 * qa-sdk의 런타임 관측 · 전역 매칭 · 상태 전이 · Exact-Pin 검증 결과를
 * evidence-flow(contracts/main.tsp)의 `ProtocolEnvelope(protocolKind: "runtime.observation")`과
 * 2계층 통합 관제 뷰 모델(상위 evidence-flow Portal / 하위 qa-sdk Runtime Console)로
 * fail-closed 투영한다.
 */

import type {
  ExternalAuthorityStatus,
  PinResolutionStatus,
  SemanticPinResolution,
  Verdict,
  VerdictEvidencePinResult,
} from '@qa-sdk/core';

export const EVIDENCE_FLOW_SCHEMA_VERSION = 1 as const;
export const EVIDENCE_FLOW_SEMANTICS_VERSION = 'flow-semantics/1.0.0' as const;

export type ObservationDimensionWire =
  | 'control_branch'
  | 'end_to_end_lineage'
  | 'boundary'
  | 'role_projection'
  | 'role'
  | 'lineage'
  | 'storage'
  | 'events'
  | 'procedures'
  | 'entities'
  | 'reductions'
  | 'transitions'
  | 'orchestration';

export type ExecutionStatusWire = 'completed' | 'failed' | 'degraded';
export type EvidenceAssuranceLevelWire = 'record_verified' | 'self_reported' | 'unverified';
export type ConformanceVerdictWire = 'pass' | 'fail' | 'inconclusive' | 'not_run' | 'unsupported';
export type EgressRoleWire = 'input' | 'output' | 'side-effect';
export type TransformStateWire = 'untouched' | 'transformed';

export interface ImplementationRefWire {
  readonly module_path: string;
  readonly symbol_name: string;
  readonly commit_or_digest?: string;
}

export interface ObservedInputWire {
  readonly decl_id: string;
  readonly origin_tag: string;
}

export interface ObservedOutputWire {
  readonly target_decl: string;
  readonly egress_id?: string;
  readonly observed_role: EgressRoleWire;
  readonly observed_origins: readonly string[];
  readonly transform_states?: Readonly<Record<string, TransformStateWire>>;
}

export interface ObservedStorageEffectWire {
  readonly location_id: string;
  readonly is_write: boolean;
  readonly observed_origins: readonly string[];
}

export interface ObservedEventWire {
  readonly event_entry_id: string;
  readonly source_egress_id: string;
  readonly target_entry_decl: string;
}

export interface ObservedTransitionWire {
  readonly register: string;
  readonly instance_id?: string;
  readonly from: string;
  readonly to: string;
}

export interface RuntimeObservationPayloadWire {
  readonly execution_id: string;
  readonly model_fingerprint?: string;
  readonly implementation_ref: ImplementationRefWire;
  readonly observed_inputs?: readonly ObservedInputWire[];
  readonly observed_outputs?: readonly ObservedOutputWire[];
  readonly observed_storage_effects?: readonly ObservedStorageEffectWire[];
  readonly observed_events?: readonly ObservedEventWire[];
  readonly observed_dimensions?: readonly ObservationDimensionWire[];
  readonly runtime_metadata?: Readonly<Record<string, string>>;
  readonly execution_status?: ExecutionStatusWire;
  readonly execution_mode?: string;
  readonly observed_transitions?: readonly ObservedTransitionWire[];
}

export interface ProtocolEnvelopeWire<TPayload = RuntimeObservationPayloadWire> {
  readonly envelopeId: string;
  readonly protocolKind: 'runtime.observation';
  readonly schemaVersion: number;
  readonly semanticVersion: string;
  readonly documentId: string;
  readonly documentRevision: number;
  readonly modelFingerprint: string;
  readonly producer: 'qa-sdk';
  readonly payload: TPayload;
}

export type BridgeBlockReasonStatus =
  | PinResolutionStatus
  | 'semantic-pin-blocked'
  | 'fingerprint-mismatch'
  | 'invalid-revision'
  | 'invalid-traceparent';

export interface RuntimeObservationBridgeInput {
  readonly documentId: string;
  readonly documentRevision: number;
  readonly schemaVersion?: number;
  readonly semanticVersion?: string;
  readonly expectedModelFingerprint: string;
  readonly observedModelFingerprint?: string;
  readonly semanticPin: SemanticPinResolution;
  readonly verdictPin: VerdictEvidencePinResult;
  readonly traceId: string;
  readonly matchVerdict: Verdict;
  readonly executionStatus?: ExecutionStatusWire;
  readonly executionMode?: string;
  readonly implementationRef: ImplementationRefWire;
  readonly observedInputs?: readonly ObservedInputWire[];
  readonly observedOutputs?: readonly ObservedOutputWire[];
  readonly observedStorageEffects?: readonly ObservedStorageEffectWire[];
  readonly observedEvents?: readonly ObservedEventWire[];
  readonly observedTransitions?: readonly ObservedTransitionWire[];
  readonly observedDimensions: readonly ObservationDimensionWire[];
  readonly runtimeMetadata?: Readonly<Record<string, string>>;
  readonly traceparent?: string;
}

export type RuntimeObservationBridgeResult =
  | {
      readonly status: 'ready';
      readonly envelope: ProtocolEnvelopeWire;
      readonly assuranceCeiling: EvidenceAssuranceLevelWire;
      readonly evidenceRefs: readonly string[];
      readonly externalAuthorityStatus: ExternalAuthorityStatus;
    }
  | {
      readonly status: 'blocked';
      readonly reason: string;
      readonly pinStatus: BridgeBlockReasonStatus;
      readonly recommendedConformanceVerdict: 'inconclusive' | 'not_run';
      readonly assuranceCeiling: 'unverified';
      readonly externalAuthorityStatus: ExternalAuthorityStatus;
    };

const UNCLAIMED_EXTERNAL_AUTHORITY: ExternalAuthorityStatus = {
  nesIssued: 'unclaimed',
  entityTraceVerified: 'unclaimed',
  oslcProjectionReady: 'unclaimed',
  domainApproved: 'unclaimed',
};

const TRACEPARENT_PATTERN = /^00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/;
const ZERO_TRACE_ID = '00000000000000000000000000000000';
const ZERO_SPAN_ID = '0000000000000000';

/**
 * VerdictReport.overall_verdict를 evidence-flow ExecutionStatus로 매핑한다.
 */
export function mapVerdictToExecutionStatus(verdict: Verdict): ExecutionStatusWire {
  if (verdict === 'fail') return 'failed';
  if (verdict === 'degraded' || verdict === 'unknown') return 'degraded';
  return 'completed';
}

function isValidTraceparent(traceparent: string): boolean {
  const match = TRACEPARENT_PATTERN.exec(traceparent);
  if (!match) return false;
  return match[1] !== ZERO_TRACE_ID && match[2] !== ZERO_SPAN_ID;
}

function blockedBridge(
  verdictPin: VerdictEvidencePinResult,
  pinStatus: BridgeBlockReasonStatus,
  reason: string,
  recommendedConformanceVerdict: 'inconclusive' | 'not_run',
): RuntimeObservationBridgeResult {
  return {
    status: 'blocked',
    reason,
    pinStatus,
    recommendedConformanceVerdict,
    assuranceCeiling: 'unverified',
    externalAuthorityStatus: verdictPin.externalAuthorityStatus ?? UNCLAIMED_EXTERNAL_AUTHORITY,
  };
}

/**
 * Exact-Pin 및 의미 지문 검증을 통과한 관측만 `ProtocolEnvelope(runtime.observation)`으로 투영한다.
 */
export function buildRuntimeObservationEnvelope(
  input: RuntimeObservationBridgeInput,
): RuntimeObservationBridgeResult {
  if (!Number.isInteger(input.documentRevision) || input.documentRevision < 0) {
    return blockedBridge(
      input.verdictPin,
      'invalid-revision',
      `유효하지 않은 documentRevision입니다: ${String(input.documentRevision)}`,
      'not_run',
    );
  }

  if (input.semanticPin.status !== 'resolved') {
    return blockedBridge(
      input.verdictPin,
      'semantic-pin-blocked',
      `SemanticInputPin 미해결: ${input.semanticPin.reason}`,
      'not_run',
    );
  }

  if (input.verdictPin.status === 'unauthorized' || input.verdictPin.status === 'blocked') {
    return blockedBridge(
      input.verdictPin,
      input.verdictPin.status,
      input.verdictPin.reason ?? 'EvidencePin 접근이 차단되었습니다',
      'not_run',
    );
  }

  const expectedFp = input.expectedModelFingerprint.trim();
  if (!expectedFp) {
    return blockedBridge(
      input.verdictPin,
      'fingerprint-mismatch',
      'expectedModelFingerprint가 비어 있어 모델 지문을 고정할 수 없습니다',
      'inconclusive',
    );
  }

  if (
    input.observedModelFingerprint !== undefined &&
    input.observedModelFingerprint.trim() !== expectedFp
  ) {
    return blockedBridge(
      input.verdictPin,
      'fingerprint-mismatch',
      `모델 의미 지문 불일치 (expected=${expectedFp}, observed=${input.observedModelFingerprint.trim()})`,
      'inconclusive',
    );
  }

  if (input.verdictPin.status === 'stale') {
    return blockedBridge(
      input.verdictPin,
      'stale',
      input.verdictPin.reason ?? 'Verdict 증거가 stale 상태입니다',
      'inconclusive',
    );
  }

  const { storedVerdictId, digest, scenarioId, scenarioVersion } = input.verdictPin;
  if (input.verdictPin.status !== 'verified' || !storedVerdictId || !digest) {
    return blockedBridge(
      input.verdictPin,
      'evidence-unavailable',
      input.verdictPin.reason ?? 'Verified storedVerdictId 또는 SHA-256 digest가 없습니다',
      'not_run',
    );
  }

  if (input.traceparent !== undefined && !isValidTraceparent(input.traceparent)) {
    return blockedBridge(
      input.verdictPin,
      'invalid-traceparent',
      'W3C traceparent 형식이 유효하지 않습니다',
      'not_run',
    );
  }

  const executionStatus = input.executionStatus ?? mapVerdictToExecutionStatus(input.matchVerdict);
  const assuranceCeiling: EvidenceAssuranceLevelWire =
    executionStatus === 'degraded' ? 'self_reported' : 'record_verified';
  const sortedDimensions = [...new Set(input.observedDimensions)].toSorted();
  const evidenceRefs = [
    `qa-sdk://verdict/${scenarioId}@${scenarioVersion}/${storedVerdictId}#sha256:${digest}`,
  ];

  const runtimeMetadata: Record<string, string> = {
    ...input.runtimeMetadata,
    'qa_sdk.scenario_id': scenarioId,
    'qa_sdk.scenario_version': scenarioVersion,
    'qa_sdk.stored_verdict_id': storedVerdictId,
    'qa_sdk.verdict_digest': digest,
    'qa_sdk.pin_status': input.verdictPin.status,
    'qa_sdk.assurance_ceiling': assuranceCeiling,
    'qa_sdk.semantic_pin_entity': input.semanticPin.concreteEntityId,
    'qa_sdk.semantic_pin_revision': input.semanticPin.sourceRevision,
    'qa_sdk.catalog_pin': input.semanticPin.catalogPin,
    'qa_sdk.external_authority_status': 'unclaimed',
  };
  if (input.traceparent !== undefined) {
    runtimeMetadata['qa_sdk.traceparent'] = input.traceparent;
  }

  const payload: RuntimeObservationPayloadWire = {
    execution_id: input.traceId,
    model_fingerprint: expectedFp,
    implementation_ref: input.implementationRef,
    ...(input.observedInputs ? { observed_inputs: input.observedInputs } : {}),
    ...(input.observedOutputs ? { observed_outputs: input.observedOutputs } : {}),
    ...(input.observedStorageEffects
      ? { observed_storage_effects: input.observedStorageEffects }
      : {}),
    ...(input.observedEvents ? { observed_events: input.observedEvents } : {}),
    observed_dimensions: sortedDimensions,
    runtime_metadata: runtimeMetadata,
    execution_status: executionStatus,
    ...(input.executionMode ? { execution_mode: input.executionMode } : {}),
    ...(input.observedTransitions ? { observed_transitions: input.observedTransitions } : {}),
  };

  return {
    status: 'ready',
    envelope: {
      envelopeId: `obs:${input.traceId}:${storedVerdictId}`,
      protocolKind: 'runtime.observation',
      schemaVersion: input.schemaVersion ?? EVIDENCE_FLOW_SCHEMA_VERSION,
      semanticVersion: input.semanticVersion ?? EVIDENCE_FLOW_SEMANTICS_VERSION,
      documentId: input.documentId,
      documentRevision: input.documentRevision,
      modelFingerprint: expectedFp,
      producer: 'qa-sdk',
      payload,
    },
    assuranceCeiling,
    evidenceRefs,
    externalAuthorityStatus: input.verdictPin.externalAuthorityStatus,
  };
}

// ── Two-Tier Control-Plane Read-Only Projection ──────────────

export interface ControlPlaneProjectionInput {
  readonly dataFlowId: string;
  readonly documentRevision: number;
  readonly expectedModelFingerprint: string;
  readonly declaredObligationCount: number;
  readonly executionTraceId: string;
  readonly scenarioId: string;
  readonly scenarioVersion: string;
  readonly matchVerdict: Verdict;
  readonly bridge: RuntimeObservationBridgeResult;
  readonly conformanceVerdict?: ConformanceVerdictWire;
  readonly observedTransitions?: readonly ObservedTransitionWire[];
  readonly gatewayUrl?: string;
  readonly decisionGovernance?: {
    readonly orthogonalityStatus: 'evaluated' | 'insufficient_sample' | 'degenerate_axis';
    readonly cramersV: number | null;
    readonly impactedGateIds: readonly string[];
  };
}

export interface ControlPlaneProjection {
  readonly surfaceHierarchy: {
    readonly upperControlPlane: 'evidence-flow-portal';
    readonly subConsole: 'qa-sdk-runtime-console';
    readonly gatewayUrl?: string;
    readonly drillDownRefs: readonly string[];
  };
  readonly staticContext: {
    readonly dataFlowId: string;
    readonly documentRevision: number;
    readonly modelFingerprint: string;
    readonly declaredObligationCount: number;
  };
  readonly observedContext: {
    readonly executionTraceId: string;
    readonly scenarioId: string;
    readonly scenarioVersion: string;
    readonly evidencePinStatus: string;
    readonly assuranceCeiling: EvidenceAssuranceLevelWire;
    readonly observedTransitionCount: number;
    readonly observedDimensions: readonly ObservationDimensionWire[];
    readonly evidenceRefs: readonly string[];
  };
  readonly verdicts: {
    readonly matchVerdict: Verdict;
    readonly conformanceVerdict: ConformanceVerdictWire;
  };
  readonly decisionGovernance?: ControlPlaneProjectionInput['decisionGovernance'];
  readonly externalAuthorityStatus: ExternalAuthorityStatus;
}

/**
 * 상위 `evidence-flow` Portal과 하위 `qa-sdk` Runtime Console의 2계층 관제 투영을 생성한다.
 */
export function deriveControlPlaneProjection(
  input: ControlPlaneProjectionInput,
): ControlPlaneProjection {
  const conformanceVerdict: ConformanceVerdictWire =
    input.conformanceVerdict ??
    (input.bridge.status === 'blocked' ? input.bridge.recommendedConformanceVerdict : 'not_run');
  const evidenceRefs = input.bridge.status === 'ready' ? input.bridge.evidenceRefs : [];

  return {
    surfaceHierarchy: {
      upperControlPlane: 'evidence-flow-portal',
      subConsole: 'qa-sdk-runtime-console',
      ...(input.gatewayUrl ? { gatewayUrl: input.gatewayUrl } : {}),
      drillDownRefs: evidenceRefs,
    },
    staticContext: {
      dataFlowId: input.dataFlowId,
      documentRevision: input.documentRevision,
      modelFingerprint: input.expectedModelFingerprint,
      declaredObligationCount: input.declaredObligationCount,
    },
    observedContext: {
      executionTraceId: input.executionTraceId,
      scenarioId: input.scenarioId,
      scenarioVersion: input.scenarioVersion,
      evidencePinStatus:
        input.bridge.status === 'ready' ? 'verified' : input.bridge.pinStatus,
      assuranceCeiling: input.bridge.assuranceCeiling,
      observedTransitionCount: input.observedTransitions?.length ?? 0,
      observedDimensions:
        input.bridge.status === 'ready'
          ? (input.bridge.envelope.payload.observed_dimensions ?? [])
          : [],
      evidenceRefs,
    },
    verdicts: {
      matchVerdict: input.matchVerdict,
      conformanceVerdict,
    },
    ...(input.decisionGovernance ? { decisionGovernance: input.decisionGovernance } : {}),
    externalAuthorityStatus: input.bridge.externalAuthorityStatus,
  };
}
