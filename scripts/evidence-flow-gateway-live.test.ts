// @def.boundary docs-control-plane
// @def.doc evidence-flow-observation-bridge

import { describe, expect, it } from 'vitest';
import { runLiveGatewayRoundtrip } from './evidence-flow-gateway-live.ts';

describe('evidence-flow artifact-gateway live HTTP interoperability', () => {
  it('publishes closed-loop runtime.observation + model.conformance envelopes, queries both back, and rejects contract violations with HTTP 400', async () => {
    const res = await runLiveGatewayRoundtrip();

    expect(res.startedLocalGateway).toBe(true);
    expect(res.publishResult.ok).toBe(true);
    if (!res.publishResult.ok) return;
    expect(res.publishResult.status).toBe(200);
    expect(res.publishResult.envelope.envelopeId).toBe(res.publishedEnvelopeId);
    expect(res.publishResult.envelope.payload.observed_transitions).toHaveLength(3);

    expect(res.conformancePublishResult.ok).toBe(true);
    if (!res.conformancePublishResult.ok) return;
    expect(res.conformancePublishResult.status).toBe(200);
    expect(res.conformancePublishResult.envelope.envelopeId).toBe(
      res.publishedConformanceEnvelopeId,
    );
    expect(res.conformancePublishResult.envelope.protocolKind).toBe('model.conformance');

    expect(res.listResult.ok).toBe(true);
    expect(res.matchedEnvelopeCount).toBe(1);

    expect(res.documentListResult.ok).toBe(true);
    expect(res.documentProtocolKinds).toEqual(
      expect.arrayContaining(['runtime.observation', 'model.conformance']),
    );
    if (res.documentListResult.ok) {
      const fingerprints = new Set(
        res.documentListResult.envelopes.map((item) => item.modelFingerprint),
      );
      expect(fingerprints).toEqual(new Set([res.publishResult.envelope.modelFingerprint]));
    }

    expect(res.invalidPublishResult).toMatchObject({
      ok: false,
      status: 400,
      code: 'contract_violation',
    });
  });
});
