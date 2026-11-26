// @def.boundary qa-sdk-core-system
// @def.doc qa-sdk-core-system

import { describe, expect, it, vi } from 'vitest';
import type { StoredVerdict } from '../ports/verdict-store.port.js';
import type { VerdictReport } from '../types/verdict.js';
import {
  computeVerdictDigest,
  resolveGateRunEvidencePin,
  resolveSemanticInputPin,
  resolveVerdictEvidencePin,
  type PinAuthorizer,
} from './evidence-pin-read-view.js';

function sampleReport(verdict: VerdictReport['overall_verdict'] = 'pass'): VerdictReport {
  return {
    scenario_id: 'sc_checkout',
    trace_id: 'tr_001',
    overall_verdict: verdict,
    step_matches: [],
    missing_steps: [],
    unexpected_nodes: [],
    latency_violations: [],
    ordering_violations: [],
    summary: `verdict=${verdict}`,
    computed_at: '2026-11-26T00:00:00.000Z',
  };
}

const allowSameScope: PinAuthorizer = {
  canRead: (reqScope, ownerScope) => reqScope === ownerScope,
};

describe('Evidence Pin Read-View (#15, #16)', () => {
  it('QA-T01: rejects mismatched storedVerdictId or scenarioVersion instead of returning latest', async () => {
    const report = sampleReport('pass');
    const digest = await computeVerdictDigest(report);
    const latestStored: StoredVerdict = {
      id: 'vd_v2_latest',
      scenarioId: 'sc_checkout',
      traceId: 'tr_001',
      overallVerdict: 'pass',
      report,
      computedAt: new Date('2026-11-26T01:00:00.000Z'),
    };

    const res = await resolveVerdictEvidencePin(
      {
        requesterScope: 'team-a',
        ownerScope: 'team-a',
        traceId: 'tr_001',
        scenarioId: 'sc_checkout',
        expectedScenarioVersion: '1.0.0',
        expectedStoredVerdictId: 'vd_v1_old',
        expectedDigest: digest,
      },
      {
        verdictRead: { findByScenarioAndTrace: async () => latestStored },
        scenarioRead: { getVersion: async () => '1.0.0' },
        authorizer: allowSameScope,
      },
    );

    expect(res.status).toBe('stale');
    expect(res.overallVerdict).toBeUndefined();
  });

  it('QA-T02: returns evidence-unavailable when deleted and stale when digest mismatches', async () => {
    const missing = await resolveVerdictEvidencePin(
      {
        requesterScope: 'team-a',
        ownerScope: 'team-a',
        traceId: 'tr_001',
        scenarioId: 'sc_checkout',
        expectedScenarioVersion: '1.0.0',
        expectedStoredVerdictId: 'vd_1',
        expectedDigest: 'abc',
      },
      {
        verdictRead: { findByScenarioAndTrace: async () => null },
        scenarioRead: { getVersion: async () => '1.0.0' },
        authorizer: allowSameScope,
      },
    );
    expect(missing.status).toBe('evidence-unavailable');

    const originalReport = sampleReport('pass');
    const mutatedReport = sampleReport('fail');
    const stored: StoredVerdict = {
      id: 'vd_1',
      scenarioId: 'sc_checkout',
      traceId: 'tr_001',
      overallVerdict: 'fail',
      report: mutatedReport,
      computedAt: new Date(),
    };

    const tampered = await resolveVerdictEvidencePin(
      {
        requesterScope: 'team-a',
        ownerScope: 'team-a',
        traceId: 'tr_001',
        scenarioId: 'sc_checkout',
        expectedScenarioVersion: '1.0.0',
        expectedStoredVerdictId: 'vd_1',
        expectedDigest: await computeVerdictDigest(originalReport),
      },
      {
        verdictRead: { findByScenarioAndTrace: async () => stored },
        scenarioRead: { getVersion: async () => '1.0.0' },
        authorizer: allowSameScope,
      },
    );
    expect(tampered.status).toBe('stale');
  });

  it('QA-T03: refuses to mark prior PASS as verified when gateDocVersion bumps', () => {
    const res = resolveGateRunEvidencePin(
      {
        requesterScope: 'team-a',
        ownerScope: 'team-a',
        gateDocId: 'gate-auth',
        expectedDocVersion: 2,
      },
      {
        gateRunRead: {
          getLatestByGate: () => ({
            id: 10,
            gateDocId: 'gate-auth',
            docVersion: 1,
            outcome: 'pass',
            gitSha: 'deadbeef',
          }),
        },
        authorizer: allowSameScope,
      },
    );

    expect(res.status).toBe('stale');
    expect(res.actualDocVersion).toBe(1);
  });

  it('QA-T04 & QA-T06: verified pin keeps external authority states unclaimed', async () => {
    const report = sampleReport('pass');
    const digest = await computeVerdictDigest(report);
    const stored: StoredVerdict = {
      id: 'vd_1',
      scenarioId: 'sc_checkout',
      traceId: 'tr_001',
      overallVerdict: 'pass',
      report,
      computedAt: new Date(),
    };

    const res = await resolveVerdictEvidencePin(
      {
        requesterScope: 'team-a',
        ownerScope: 'team-a',
        traceId: 'tr_001',
        scenarioId: 'sc_checkout',
        expectedScenarioVersion: '1.0.0',
        expectedStoredVerdictId: 'vd_1',
        expectedDigest: digest,
      },
      {
        verdictRead: { findByScenarioAndTrace: async () => stored },
        scenarioRead: { getVersion: async () => '1.0.0' },
        authorizer: allowSameScope,
      },
    );

    expect(res.status).toBe('verified');
    expect(res.overallVerdict).toBe('pass');
    expect(res.externalAuthorityStatus).toEqual({
      nesIssued: 'unclaimed',
      entityTraceVerified: 'unclaimed',
      oslcProjectionReady: 'unclaimed',
      domainApproved: 'unclaimed',
    });
  });

  it('QA-T05: rejects unauthorized scope before querying underlying stores', async () => {
    const verdictSpy = vi.fn(async () => null);
    const scenarioSpy = vi.fn(async () => '1.0.0');

    const res = await resolveVerdictEvidencePin(
      {
        requesterScope: 'team-b',
        ownerScope: 'team-a',
        traceId: 'tr_001',
        scenarioId: 'sc_checkout',
        expectedScenarioVersion: '1.0.0',
        expectedStoredVerdictId: 'vd_1',
        expectedDigest: 'abc',
      },
      {
        verdictRead: { findByScenarioAndTrace: verdictSpy },
        scenarioRead: { getVersion: scenarioSpy },
        authorizer: allowSameScope,
      },
    );

    expect(res.status).toBe('unauthorized');
    expect(verdictSpy).not.toHaveBeenCalled();
    expect(scenarioSpy).not.toHaveBeenCalled();
  });

  it('#16: blocks alias/frame-only semantic references without concrete entity & revision pins', () => {
    const blocked = resolveSemanticInputPin({ alias: '결제 완료', frameId: 'frame.checkout' });
    expect(blocked.status).toBe('blocked');
    if (blocked.status !== 'blocked') throw new Error('expected blocked');
    expect(blocked.missingFields).toEqual(['concreteEntityId', 'sourceRevision', 'catalogPin']);

    const resolved = resolveSemanticInputPin({
      alias: '결제 완료',
      concreteEntityId: 'entity:order:123',
      sourceRevision: 'git:f2731bd',
      catalogPin: 'cat:v3',
    });
    expect(resolved.status).toBe('resolved');
  });
});
