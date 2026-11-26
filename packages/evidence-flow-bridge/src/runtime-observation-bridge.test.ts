// @def.boundary evidence-flow-observation-bridge
// @def.doc evidence-flow-observation-bridge

import { describe, expect, it } from 'vitest';
import type { SemanticPinResolution, VerdictEvidencePinResult } from '@qa-sdk/core';
import {
  EVIDENCE_FLOW_SCHEMA_VERSION,
  EVIDENCE_FLOW_SEMANTICS_VERSION,
  buildRuntimeObservationEnvelope,
  deriveControlPlaneProjection,
  mapVerdictToExecutionStatus,
  type RuntimeObservationBridgeInput,
} from './runtime-observation-bridge.js';

const RESOLVED_SEMANTIC_PIN: SemanticPinResolution = {
  status: 'resolved',
  concreteEntityId: 'payment:tx-001',
  sourceRevision: 'rev-12',
  catalogPin: 'catalog:v2:payment-fsm',
  alias: 'payment.tx',
};

const VERIFIED_VERDICT_PIN: VerdictEvidencePinResult = {
  status: 'verified',
  traceId: 'trace-pay-001',
  scenarioId: 'sc-payment-fsm',
  scenarioVersion: '1.0.0',
  storedVerdictId: 'vrd-001',
  overallVerdict: 'pass',
  digest: 'abc123def456',
  externalAuthorityStatus: {
    nesIssued: 'unclaimed',
    entityTraceVerified: 'unclaimed',
    oslcProjectionReady: 'unclaimed',
    domainApproved: 'unclaimed',
  },
};

function makeBaseInput(
  overrides: Partial<RuntimeObservationBridgeInput> = {},
): RuntimeObservationBridgeInput {
  return {
    documentId: 'payment-fsm-routing',
    documentRevision: 1,
    expectedModelFingerprint: 'sha256:model-fp-001',
    observedModelFingerprint: 'sha256:model-fp-001',
    semanticPin: RESOLVED_SEMANTIC_PIN,
    verdictPin: VERIFIED_VERDICT_PIN,
    traceId: 'trace-pay-001',
    matchVerdict: 'pass',
    implementationRef: {
      module_path: 'services/payment/router.ts',
      symbol_name: 'routePayment',
      commit_or_digest: 'deadbeef',
    },
    observedInputs: [{ decl_id: 'payment_request', origin_tag: 'TxRequest' }],
    observedOutputs: [
      {
        target_decl: 'PaymentFsmPipeline.egress.settled_payment',
        egress_id: 'settled_payment',
        observed_role: 'output',
        observed_origins: ['TxRequest'],
        transform_states: { TxRequest: 'transformed' },
      },
    ],
    observedTransitions: [
      { register: 'Payment.status', instance_id: 'tx-001', from: 'received', to: 'scored' },
    ],
    observedDimensions: ['transitions', 'lineage', 'lineage', 'boundary'],
    traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    ...overrides,
  };
}

describe('runtime-observation-bridge (@qa-sdk/evidence-flow-bridge)', () => {
  it('verdict를 ExecutionStatus로 정확히 매핑한다', () => {
    expect(mapVerdictToExecutionStatus('pass')).toBe('completed');
    expect(mapVerdictToExecutionStatus('warn')).toBe('completed');
    expect(mapVerdictToExecutionStatus('fail')).toBe('failed');
    expect(mapVerdictToExecutionStatus('degraded')).toBe('degraded');
    expect(mapVerdictToExecutionStatus('unknown')).toBe('degraded');
  });

  it('verified pin + 일치 지문이면 ProtocolEnvelope(runtime.observation)을 ready로 생성한다', () => {
    const result = buildRuntimeObservationEnvelope(makeBaseInput());

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;

    expect(result.assuranceCeiling).toBe('record_verified');
    expect(result.evidenceRefs).toEqual([
      'qa-sdk://verdict/sc-payment-fsm@1.0.0/vrd-001#sha256:abc123def456',
    ]);
    expect(result.envelope).toMatchObject({
      envelopeId: 'obs:trace-pay-001:vrd-001',
      protocolKind: 'runtime.observation',
      schemaVersion: EVIDENCE_FLOW_SCHEMA_VERSION,
      semanticVersion: EVIDENCE_FLOW_SEMANTICS_VERSION,
      documentId: 'payment-fsm-routing',
      documentRevision: 1,
      modelFingerprint: 'sha256:model-fp-001',
      producer: 'qa-sdk',
    });
    expect(result.envelope.payload.observed_dimensions).toEqual([
      'boundary',
      'lineage',
      'transitions',
    ]);
    expect(result.externalAuthorityStatus.domainApproved).toBe('unclaimed');
  });

  it('degraded 실행은 record_verified로 승격하지 않고 self_reported 상한을 적용한다', () => {
    const result = buildRuntimeObservationEnvelope(makeBaseInput({ matchVerdict: 'degraded' }));
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.assuranceCeiling).toBe('self_reported');
    expect(result.envelope.payload.execution_status).toBe('degraded');
  });

  it('stale / fingerprint-mismatch / unavailable / unauthorized / blocked 입력을 fail-closed로 차단한다', () => {
    expect(
      buildRuntimeObservationEnvelope(
        makeBaseInput({
          verdictPin: { ...VERIFIED_VERDICT_PIN, status: 'stale', reason: '버전 불일치' },
        }),
      ),
    ).toMatchObject({
      status: 'blocked',
      pinStatus: 'stale',
      recommendedConformanceVerdict: 'inconclusive',
      assuranceCeiling: 'unverified',
    });

    expect(
      buildRuntimeObservationEnvelope(
        makeBaseInput({ observedModelFingerprint: 'sha256:other' }),
      ),
    ).toMatchObject({
      status: 'blocked',
      pinStatus: 'fingerprint-mismatch',
      recommendedConformanceVerdict: 'inconclusive',
    });

    expect(
      buildRuntimeObservationEnvelope(
        makeBaseInput({
          verdictPin: {
            ...VERIFIED_VERDICT_PIN,
            status: 'evidence-unavailable',
            digest: undefined,
          },
        }),
      ),
    ).toMatchObject({
      status: 'blocked',
      pinStatus: 'evidence-unavailable',
      recommendedConformanceVerdict: 'not_run',
    });

    expect(
      buildRuntimeObservationEnvelope(
        makeBaseInput({
          verdictPin: { ...VERIFIED_VERDICT_PIN, status: 'unauthorized' },
        }),
      ),
    ).toMatchObject({
      status: 'blocked',
      pinStatus: 'unauthorized',
      recommendedConformanceVerdict: 'not_run',
    });

    expect(
      buildRuntimeObservationEnvelope(
        makeBaseInput({
          semanticPin: {
            status: 'blocked',
            reason: 'missing pin',
            missingFields: ['catalogPin'],
          },
        }),
      ),
    ).toMatchObject({
      status: 'blocked',
      pinStatus: 'semantic-pin-blocked',
      recommendedConformanceVerdict: 'not_run',
    });

    expect(
      buildRuntimeObservationEnvelope(makeBaseInput({ traceparent: 'invalid-traceparent' })),
    ).toMatchObject({
      status: 'blocked',
      pinStatus: 'invalid-traceparent',
      recommendedConformanceVerdict: 'not_run',
    });

    expect(
      buildRuntimeObservationEnvelope(makeBaseInput({ documentRevision: -1 })),
    ).toMatchObject({
      status: 'blocked',
      pinStatus: 'invalid-revision',
      recommendedConformanceVerdict: 'not_run',
    });
  });

  it('deriveControlPlaneProjection은 2계층 표면 정보와 2단 판정 배지를 분리 투영한다', () => {
    const ready = buildRuntimeObservationEnvelope(makeBaseInput());
    const proj = deriveControlPlaneProjection({
      dataFlowId: 'payment-fsm-routing',
      documentRevision: 1,
      expectedModelFingerprint: 'sha256:model-fp-001',
      declaredObligationCount: 10,
      executionTraceId: 'trace-pay-001',
      scenarioId: 'sc-payment-fsm',
      scenarioVersion: '1.0.0',
      matchVerdict: 'pass',
      bridge: ready,
      conformanceVerdict: 'pass',
      gatewayUrl: 'http://127.0.0.1:4180',
      observedTransitions: makeBaseInput().observedTransitions,
      decisionGovernance: {
        orthogonalityStatus: 'evaluated',
        cramersV: 0,
        impactedGateIds: ['settlement-policy'],
      },
    });

    expect(proj.surfaceHierarchy).toEqual({
      upperControlPlane: 'evidence-flow-portal',
      subConsole: 'qa-sdk-runtime-console',
      gatewayUrl: 'http://127.0.0.1:4180',
      drillDownRefs: ['qa-sdk://verdict/sc-payment-fsm@1.0.0/vrd-001#sha256:abc123def456'],
    });
    expect(proj.verdicts).toEqual({ matchVerdict: 'pass', conformanceVerdict: 'pass' });
    expect(proj.externalAuthorityStatus.nesIssued).toBe('unclaimed');
  });
});
