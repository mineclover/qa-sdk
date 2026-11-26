// @def.boundary evidence-flow-observation-bridge
// @def.doc evidence-flow-observation-bridge

import { describe, expect, it } from 'vitest';
import {
  listProtocolEnvelopesFromGateway,
  publishProtocolEnvelopeToGateway,
} from './gateway-client.js';
import type { ProtocolEnvelopeWire } from './runtime-observation-bridge.js';

const SAMPLE_ENVELOPE: ProtocolEnvelopeWire = {
  envelopeId: 'obs:trace-1:vrd-1',
  protocolKind: 'runtime.observation',
  schemaVersion: 1,
  semanticVersion: 'flow-semantics/1.0.0',
  documentId: 'payment-fsm-routing',
  documentRevision: 1,
  modelFingerprint: 'sha256:fp-1',
  producer: 'qa-sdk',
  payload: {
    execution_id: 'trace-1',
    model_fingerprint: 'sha256:fp-1',
    implementation_ref: { module_path: 'svc/pay.ts', symbol_name: 'run' },
    observed_dimensions: ['lineage', 'transitions'],
  },
};

describe('gateway-client', () => {
  it('POST /api/v1/protocols로 ProtocolEnvelope을 게시하고 traceparent를 전달한다', async () => {
    let seenUrl = '';
    let seenTraceparent: string | null = null;
    const mockFetch: typeof fetch = async (input, init) => {
      seenUrl = String(input);
      seenTraceparent = new Headers(init?.headers).get('traceparent');
      return new Response(JSON.stringify(SAMPLE_ENVELOPE), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    };

    const res = await publishProtocolEnvelopeToGateway('http://127.0.0.1:4180/', SAMPLE_ENVELOPE, {
      fetchImpl: mockFetch,
      traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    });

    expect(seenUrl).toBe('http://127.0.0.1:4180/api/v1/protocols');
    expect(seenTraceparent).toBe('00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01');
    expect(res).toEqual({
      ok: true,
      status: 201,
      envelope: SAMPLE_ENVELOPE,
    });
  });

  it('400 contract_violation 및 GET /api/v1/protocols 필터링을 fail-closed로 처리한다', async () => {
    const errFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ code: 'contract_violation', message: 'invalid schemaVersion' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });

    const pubErr = await publishProtocolEnvelopeToGateway('http://127.0.0.1:4180', SAMPLE_ENVELOPE, {
      fetchImpl: errFetch,
    });
    expect(pubErr).toEqual({
      ok: false,
      status: 400,
      code: 'contract_violation',
      message: 'invalid schemaVersion',
    });

    let requestedUrl = '';
    const listFetch: typeof fetch = async (input) => {
      requestedUrl = String(input);
      return new Response(JSON.stringify([SAMPLE_ENVELOPE]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const listRes = await listProtocolEnvelopesFromGateway(
      'http://127.0.0.1:4180',
      { kind: 'runtime.observation', documentId: 'payment-fsm-routing', producer: 'qa-sdk' },
      { fetchImpl: listFetch },
    );
    expect(requestedUrl).toBe(
      'http://127.0.0.1:4180/api/v1/protocols?kind=runtime.observation&documentId=payment-fsm-routing&producer=qa-sdk',
    );
    expect(listRes.ok).toBe(true);
    if (listRes.ok) {
      expect(listRes.envelopes).toHaveLength(1);
    }
  });
});
