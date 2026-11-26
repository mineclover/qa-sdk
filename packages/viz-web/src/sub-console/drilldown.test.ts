// @def.boundary viz-system-root
// @def.doc viz-system-root

import { describe, expect, it } from 'vitest';
import type { AnyProtocolEnvelopeWire } from '@qa-sdk/evidence-flow-bridge';
import {
  buildSubConsoleQuery,
  isSafeHttpUrl,
  parseEvidenceRef,
  parseSubConsoleQuery,
  resolveSubConsoleViewModel,
} from './drilldown.js';
import { buildSampleSubConsoleCases } from './sample-projections.js';

describe('sub-console drilldown router and fail-closed projection', () => {
  const cases = buildSampleSubConsoleCases();

  it('roundtrips query params and falls back invalid tab names to overview', () => {
    const query = parseSubConsoleQuery(
      '?caseId=fsm-violation-fail&tab=transitions&traceId=trace-fsm-20261126-002&dataFlowId=payment-fsm-routing',
    );
    expect(query.caseId).toBe('fsm-violation-fail');
    expect(query.tab).toBe('transitions');
    expect(query.traceId).toBe('trace-fsm-20261126-002');

    const rebuilt = buildSubConsoleQuery(query);
    expect(rebuilt).toContain('caseId=fsm-violation-fail');
    expect(rebuilt).toContain('tab=transitions');

    const fallback = parseSubConsoleQuery('?tab=unknown-tab');
    expect(fallback.tab).toBe('overview');

    const dockedQuery = parseSubConsoleQuery('?tab=ontology');
    expect(dockedQuery.tab).toBe('ontology');
  });

  it('parses structured qa-sdk://verdict evidenceRefs and preserves unparsed strings', () => {
    const parsed = parseEvidenceRef(
      'qa-sdk://verdict/payment-fsm-routing-scenario@1.0.0/vrd-fsm-001#sha256:digest-fsm-001',
    );
    expect(parsed).toEqual({
      raw: 'qa-sdk://verdict/payment-fsm-routing-scenario@1.0.0/vrd-fsm-001#sha256:digest-fsm-001',
      scenarioId: 'payment-fsm-routing-scenario',
      scenarioVersion: '1.0.0',
      storedVerdictId: 'vrd-fsm-001',
      digest: 'sha256:digest-fsm-001',
    });

    const plain = parseEvidenceRef('custom-ref');
    expect(plain).toEqual({ raw: 'custom-ref' });
  });

  it('selects case by traceId or evidenceRef drill-down parameter', () => {
    const byTrace = resolveSubConsoleViewModel({
      query: parseSubConsoleQuery('?traceId=trace-fsm-20261126-003'),
      cases,
    });
    expect(byTrace.activeCase.id).toBe('degraded-inconclusive');

    const byRef = resolveSubConsoleViewModel({
      query: parseSubConsoleQuery(
        '?evidenceRef=' +
          encodeURIComponent(
            'qa-sdk://verdict/payment-fsm-routing-scenario@1.0.0/vrd-fsm-002#sha256:digest-fsm-002',
          ),
      ),
      cases,
    });
    expect(byRef.activeCase.id).toBe('fsm-violation-fail');
  });

  it('fails closed on modelFingerprint mismatch and forces unverified/inconclusive', () => {
    const mismatched = resolveSubConsoleViewModel({
      query: parseSubConsoleQuery('?caseId=verified-pass&modelFingerprint=sha256:tampered'),
      cases,
    });

    expect(mismatched.pinGuard.status).toBe('fingerprint-mismatch');
    expect(mismatched.effectiveConformanceVerdict).toBe('inconclusive');
    expect(mismatched.effectiveAssuranceCeiling).toBe('unverified');
  });

  it('detects closed-loop gateway envelopes and validates HTTP URLs safely', () => {
    const envelopes: AnyProtocolEnvelopeWire[] = [
      {
        envelopeId: 'obs:trace-1:vrd-1',
        protocolKind: 'runtime.observation',
        schemaVersion: 1,
        semanticVersion: 'flow-semantics/1.0.0',
        documentId: 'payment-fsm-routing',
        documentRevision: 1,
        modelFingerprint: 'sha256:payment-fsm-routing-v1',
        producer: 'qa-sdk',
        payload: { execution_id: 'trace-1' },
      },
      {
        envelopeId: 'conf:trace-1:payment-fsm-routing',
        protocolKind: 'model.conformance',
        schemaVersion: 1,
        semanticVersion: 'flow-semantics/1.0.0',
        documentId: 'payment-fsm-routing',
        documentRevision: 1,
        modelFingerprint: 'sha256:payment-fsm-routing-v1',
        producer: 'evidence-flow',
        payload: { count: 1, cases: [] },
      },
    ];

    const vm = resolveSubConsoleViewModel({
      query: parseSubConsoleQuery('?caseId=verified-pass&tab=gateway'),
      cases,
      gatewayEnvelopes: envelopes,
    });

    expect(vm.gatewaySummary.totalCount).toBe(2);
    expect(vm.gatewaySummary.closedLoopVerified).toBe(true);
    expect(vm.dockedSurfaces).toHaveLength(5);
    expect(vm.dockedSurfaces.every((slot) => slot.status === 'docked')).toBe(true);
    expect(isSafeHttpUrl('http://127.0.0.1:4180')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
  });
});
