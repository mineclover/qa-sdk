// @def.boundary docs-control-plane
// @def.doc evidence-flow-observation-bridge

import { describe, expect, it } from 'vitest';
import { runPaymentFraudControlPlaneSlice } from './control-plane-vertical-slice.js';

describe('payment-fraud-routing control-plane vertical slice', () => {
  it('executes closed-loop flow from WeightedIndex and FiniteStateModel to ProtocolEnvelope and ControlPlaneProjection', async () => {
    const res = await runPaymentFraudControlPlaneSlice();

    // 1. WeightedIndex 좌표 왕복
    expect(res.coordinate.address).toBe(0);
    expect(res.coordinate.roundTrip).toEqual([1, 1]);

    // 2. 사전 상태 모델 검증 (#17)
    expect(res.preflight.valid.status).toBe('verified');
    expect(res.preflight.valid.counterexample).toBeNull();
    expect(res.preflight.faulty.status).toBe('counterexample');
    expect((res.preflight.faulty.counterexample ?? []).length).toBeGreaterThan(0);

    // 3. 2-phase 전역 매칭 (#19) & TransitionEngine 전이 추출
    expect(res.matchVerdict.overall_verdict).toBe('pass');
    expect(res.observedTransitions).toEqual([
      { register: 'PaymentStatus', instance_id: 'tx-001', from: 'received', to: 'scored' },
      { register: 'PaymentStatus', instance_id: 'tx-001', from: 'scored', to: 'authorized' },
      { register: 'PaymentStatus', instance_id: 'tx-001', from: 'authorized', to: 'settled' },
    ]);

    // 4. Verified 브릿지 → ProtocolEnvelope(runtime.observation)
    expect(res.verifiedBridge.status).toBe('ready');
    if (res.verifiedBridge.status !== 'ready') throw new Error('expected ready bridge');
    expect(res.verifiedBridge.assuranceCeiling).toBe('record_verified');
    expect(res.verifiedBridge.envelope).toMatchObject({
      protocolKind: 'runtime.observation',
      schemaVersion: 1,
      semanticVersion: 'flow-semantics/1.0.0',
      documentId: 'payment-fraud-routing',
      documentRevision: 1,
      modelFingerprint: 'sha256:payment-fraud-routing-v1',
      producer: 'qa-sdk',
    });
    expect(res.verifiedBridge.envelope.payload.observed_transitions).toHaveLength(3);
    expect(res.verifiedBridge.envelope.payload.execution_status).toBe('completed');

    // 5. Stale 브릿지 → Fail-Closed 차단
    expect(res.staleBridge).toMatchObject({
      status: 'blocked',
      pinStatus: 'stale',
      recommendedConformanceVerdict: 'inconclusive',
      assuranceCeiling: 'unverified',
    });

    // 6. decision-flow 영향도 & 축 직교성 (#18, #20)
    expect(res.governance.impact.directlyInvalidated).toEqual(['settlement-policy']);
    expect(res.governance.orthogonality.status).toBe('evaluated');
    if (res.governance.orthogonality.status !== 'evaluated') throw new Error('expected evaluated');
    expect(res.governance.orthogonality.cramersV).toBe(0);
    expect(res.governance.orthogonality.isOrthogonal).toBe(true);

    // 7. 통합 관제 2단 판정 분리 & externalAuthorityStatus 미주장 유지
    expect(res.controlPlane.verified.verdicts).toEqual({
      matchVerdict: 'pass',
      conformanceVerdict: 'pass',
    });
    expect(res.controlPlane.staleBlocked.verdicts).toEqual({
      matchVerdict: 'pass',
      conformanceVerdict: 'inconclusive',
    });
    expect(res.controlPlane.verified.externalAuthorityStatus.domainApproved).toBe('unclaimed');
    expect(res.controlPlane.staleBlocked.externalAuthorityStatus.domainApproved).toBe('unclaimed');
  });
});
