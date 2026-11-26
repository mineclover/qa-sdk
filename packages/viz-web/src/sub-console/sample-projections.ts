// @def.boundary viz-system-root
// @def.doc viz-system-root

import {
  deriveControlPlaneProjection,
  type ControlPlaneProjection,
  type ObservedTransitionWire,
  type RuntimeObservationBridgeResult,
} from '@qa-sdk/evidence-flow-bridge';

export type SubConsoleCaseId =
  | 'verified-pass'
  | 'fsm-violation-fail'
  | 'degraded-inconclusive'
  | 'stale-blocked';

export interface SubConsoleCaseEntry {
  readonly id: SubConsoleCaseId;
  readonly title: string;
  readonly summary: string;
  readonly projection: ControlPlaneProjection;
  readonly observedTransitions: readonly ObservedTransitionWire[];
}

const DATA_FLOW_ID = 'payment-fsm-routing';
const DOCUMENT_REVISION = 1;
const MODEL_FINGERPRINT = 'sha256:payment-fsm-routing-v1';
const SCENARIO_ID = 'payment-fsm-routing-scenario';
const SCENARIO_VERSION = '1.0.0';
const DEFAULT_GATEWAY_URL = 'http://127.0.0.1:4180';

const UNCLAIMED_AUTHORITY = {
  nesIssued: 'unclaimed',
  entityTraceVerified: 'unclaimed',
  oslcProjectionReady: 'unclaimed',
  domainApproved: 'unclaimed',
} as const;

const PASS_TRANSITIONS: readonly ObservedTransitionWire[] = [
  { register: 'Payment.status', instance_id: 'pay-001', from: 'received', to: 'scored' },
  { register: 'Payment.status', instance_id: 'pay-001', from: 'scored', to: 'authorized' },
  { register: 'Payment.status', instance_id: 'pay-001', from: 'authorized', to: 'settled' },
];

const ILLEGAL_FSM_TRANSITIONS: readonly ObservedTransitionWire[] = [
  { register: 'Payment.status', instance_id: 'pay-002', from: 'received', to: 'scored' },
  { register: 'Payment.status', instance_id: 'pay-002', from: 'scored', to: 'declined' },
  { register: 'Payment.status', instance_id: 'pay-002', from: 'declined', to: 'settled' },
];

const DEGRADED_TRANSITIONS: readonly ObservedTransitionWire[] = [
  { register: 'Payment.status', instance_id: 'pay-003', from: 'received', to: 'scored' },
];

function makeReadyBridge(
  executionId: string,
  verdictId: string,
  digest: string,
  assuranceCeiling: 'record_verified' | 'self_reported',
  executionStatus: 'completed' | 'degraded',
  transitions: readonly ObservedTransitionWire[],
): RuntimeObservationBridgeResult {
  return {
    status: 'ready',
    envelope: {
      envelopeId: `obs:${executionId}:${verdictId}`,
      protocolKind: 'runtime.observation',
      schemaVersion: 1,
      semanticVersion: 'flow-semantics/1.0.0',
      documentId: DATA_FLOW_ID,
      documentRevision: DOCUMENT_REVISION,
      modelFingerprint: MODEL_FINGERPRINT,
      producer: 'qa-sdk',
      payload: {
        execution_id: executionId,
        model_fingerprint: MODEL_FINGERPRINT,
        implementation_ref: {
          module_path: 'services/payment/fsm-pipeline.ts',
          symbol_name: 'runPaymentFsmPipeline',
          commit_or_digest: 'sha256:impl-fsm-001',
        },
        observed_dimensions: ['lineage', 'events', 'transitions'],
        execution_status: executionStatus,
        observed_transitions: transitions,
      },
    },
    assuranceCeiling,
    evidenceRefs: [`qa-sdk://verdict/${SCENARIO_ID}@${SCENARIO_VERSION}/${verdictId}#${digest}`],
    externalAuthorityStatus: UNCLAIMED_AUTHORITY,
  };
}

export function buildSampleSubConsoleCases(): readonly SubConsoleCaseEntry[] {
  const governance = {
    orthogonalityStatus: 'evaluated' as const,
    cramersV: 0.14,
    impactedGateIds: ['risk-escalation-gate'],
  };

  const passBridge = makeReadyBridge(
    'trace-fsm-20261126-001',
    'vrd-fsm-001',
    'sha256:digest-fsm-001',
    'record_verified',
    'completed',
    PASS_TRANSITIONS,
  );
  const fsmFailBridge = makeReadyBridge(
    'trace-fsm-20261126-002',
    'vrd-fsm-002',
    'sha256:digest-fsm-002',
    'record_verified',
    'completed',
    ILLEGAL_FSM_TRANSITIONS,
  );
  const degradedBridge = makeReadyBridge(
    'trace-fsm-20261126-003',
    'vrd-fsm-003',
    'sha256:digest-fsm-003',
    'self_reported',
    'degraded',
    DEGRADED_TRANSITIONS,
  );
  const staleBridge: RuntimeObservationBridgeResult = {
    status: 'blocked',
    reason: 'Scenario version drift: expected 1.0.0, stored 0.9.0',
    pinStatus: 'stale',
    recommendedConformanceVerdict: 'inconclusive',
    assuranceCeiling: 'unverified',
    externalAuthorityStatus: UNCLAIMED_AUTHORITY,
  };

  return [
    {
      id: 'verified-pass',
      title: 'Verified Pass',
      summary: 'Exact-Pin verified + @register FSM legal path (received -> scored -> authorized -> settled)',
      observedTransitions: PASS_TRANSITIONS,
      projection: deriveControlPlaneProjection({
        dataFlowId: DATA_FLOW_ID,
        documentRevision: DOCUMENT_REVISION,
        expectedModelFingerprint: MODEL_FINGERPRINT,
        declaredObligationCount: 4,
        executionTraceId: 'trace-fsm-20261126-001',
        scenarioId: SCENARIO_ID,
        scenarioVersion: SCENARIO_VERSION,
        matchVerdict: 'pass',
        bridge: passBridge,
        conformanceVerdict: 'pass',
        observedTransitions: PASS_TRANSITIONS,
        gatewayUrl: DEFAULT_GATEWAY_URL,
        decisionGovernance: governance,
      }),
    },
    {
      id: 'fsm-violation-fail',
      title: 'FSM Violation Fail',
      summary: 'Match verdict passed structurally, but illegal @final transition declined -> settled failed conformance',
      observedTransitions: ILLEGAL_FSM_TRANSITIONS,
      projection: deriveControlPlaneProjection({
        dataFlowId: DATA_FLOW_ID,
        documentRevision: DOCUMENT_REVISION,
        expectedModelFingerprint: MODEL_FINGERPRINT,
        declaredObligationCount: 4,
        executionTraceId: 'trace-fsm-20261126-002',
        scenarioId: SCENARIO_ID,
        scenarioVersion: SCENARIO_VERSION,
        matchVerdict: 'pass',
        bridge: fsmFailBridge,
        conformanceVerdict: 'fail',
        observedTransitions: ILLEGAL_FSM_TRANSITIONS,
        gatewayUrl: DEFAULT_GATEWAY_URL,
        decisionGovernance: governance,
      }),
    },
    {
      id: 'degraded-inconclusive',
      title: 'Degraded Inconclusive',
      summary: 'Incomplete execution trace downgraded assurance ceiling to self_reported and forced inconclusive',
      observedTransitions: DEGRADED_TRANSITIONS,
      projection: deriveControlPlaneProjection({
        dataFlowId: DATA_FLOW_ID,
        documentRevision: DOCUMENT_REVISION,
        expectedModelFingerprint: MODEL_FINGERPRINT,
        declaredObligationCount: 4,
        executionTraceId: 'trace-fsm-20261126-003',
        scenarioId: SCENARIO_ID,
        scenarioVersion: SCENARIO_VERSION,
        matchVerdict: 'degraded',
        bridge: degradedBridge,
        conformanceVerdict: 'inconclusive',
        observedTransitions: DEGRADED_TRANSITIONS,
        gatewayUrl: DEFAULT_GATEWAY_URL,
        decisionGovernance: governance,
      }),
    },
    {
      id: 'stale-blocked',
      title: 'Stale Blocked',
      summary: 'Exact-Pin version drift blocked bridge submission without fallback; assurance remains unverified',
      observedTransitions: [],
      projection: deriveControlPlaneProjection({
        dataFlowId: DATA_FLOW_ID,
        documentRevision: DOCUMENT_REVISION,
        expectedModelFingerprint: MODEL_FINGERPRINT,
        declaredObligationCount: 4,
        executionTraceId: 'trace-fsm-20261126-004',
        scenarioId: SCENARIO_ID,
        scenarioVersion: SCENARIO_VERSION,
        matchVerdict: 'unknown',
        bridge: staleBridge,
        conformanceVerdict: 'inconclusive',
        observedTransitions: [],
        gatewayUrl: DEFAULT_GATEWAY_URL,
        decisionGovernance: governance,
      }),
    },
  ];
}
