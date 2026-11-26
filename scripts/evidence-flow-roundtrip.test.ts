// @def.boundary docs-control-plane
// @def.doc evidence-flow-observation-bridge

import { describe, expect, it } from 'vitest';
import { runEvidenceFlowRoundtrip } from './evidence-flow-roundtrip.js';

describe('evidence-flow Rust flow-codec & evaluate_conformance real roundtrip (@register + ObservationBindingSpec)', () => {
  it('verifies pass, FSM RespectTransitions violation, untouched transform violation, degraded, and stale pin blocking', async () => {
    const bundle = await runEvidenceFlowRoundtrip();

    // 0. Baseline with RespectTransitions obligation derived
    expect(bundle.baseline.protocol_envelope.documentId).toBe('payment-fsm-routing');
    expect(bundle.baseline.verdict).toBe('not_run');
    expect(
      bundle.baseline.obligations.some(
        (o) => o.obligation_id === 'obl:respect_transitions:Payment.status',
      ),
    ).toBe(true);

    // 1. Verified Pass -> pass + record_verified + RespectTransitions satisfied
    expect(bundle.cases.verifiedPass.rustConformance?.verdict).toBe('pass');
    expect(bundle.cases.verifiedPass.rustConformance?.assurance_level).toBe('record_verified');
    expect(
      bundle.cases.verifiedPass.rustConformance?.outcomes.find(
        (o) => o.obligation_id === 'obl:respect_transitions:Payment.status',
      ),
    ).toMatchObject({ status: 'satisfied', evidence: 'record' });

    // 2. FSM Transition Violation -> declined -> settled rejected by RespectTransitions
    expect(bundle.cases.fsmViolationFail.rustConformance?.verdict).toBe('fail');
    expect(
      bundle.cases.fsmViolationFail.rustConformance?.outcomes.find(
        (o) => o.obligation_id === 'obl:respect_transitions:Payment.status',
      ),
    ).toMatchObject({ status: 'violated' });
    expect(bundle.cases.fsmViolationFail.rustConformance?.findings.join('\n')).toContain(
      'Payment.status',
    );

    // 3. Transform Violation -> untouched output fails ApplyTransformation
    expect(bundle.cases.transformFail.rustConformance?.verdict).toBe('fail');
    expect((bundle.cases.transformFail.rustConformance?.findings ?? []).length).toBeGreaterThan(0);

    // 4. Degraded -> self_reported cap + inconclusive
    expect(bundle.cases.degradedInconclusive.bridge.assuranceCeiling).toBe('self_reported');
    expect(bundle.cases.degradedInconclusive.rustConformance?.verdict).toBe('inconclusive');
    expect(bundle.cases.degradedInconclusive.rustConformance?.assurance_level).toBe('unverified');

    // 5. Stale Pin Blocked -> qa-sdk blocks + Rust rejects tampered revision
    expect(bundle.cases.staleBlocked.bridge).toMatchObject({
      status: 'blocked',
      pinStatus: 'stale',
      recommendedConformanceVerdict: 'inconclusive',
    });
    expect(bundle.cases.staleBlocked.rustRejectedTamperedRevision).toBe(true);

    // 2계층 관제 표면 위계 검증
    expect(bundle.cases.verifiedPass.projection.surfaceHierarchy).toMatchObject({
      upperControlPlane: 'evidence-flow-portal',
      subConsole: 'qa-sdk-runtime-console',
      gatewayUrl: 'http://127.0.0.1:4180',
    });
  });
});
