// @def.boundary evidence-flow-observation-bridge
// @def.doc evidence-flow-observation-bridge

/**
 * `evidence-flow` artifact-gateway HTTP Client (`/api/v1/protocols`).
 *
 * Fail-closed 계약에 따라 HTTP 비-2xx, 잘못된 JSON, 계약 오류 응답을
 * 예외로 삼키거나 폴백하지 않고 명시적 오류 결과로 반환한다.
 */

import type { ProtocolEnvelopeWire } from './runtime-observation-bridge.js';

export type ProtocolKindWire =
  | 'model.document'
  | 'model.analysis'
  | 'model.matrix'
  | 'model.purpose'
  | 'model.obligation'
  | 'runtime.observation'
  | 'model.conformance';

export interface AnyProtocolEnvelopeWire {
  readonly envelopeId: string;
  readonly protocolKind: ProtocolKindWire;
  readonly schemaVersion: number;
  readonly semanticVersion: string;
  readonly documentId: string;
  readonly documentRevision: number;
  readonly modelFingerprint: string;
  readonly producer: string;
  readonly payload: object;
}

export type GatewayPublishResult<
  TEnvelope extends AnyProtocolEnvelopeWire = ProtocolEnvelopeWire,
> =
  | {
      readonly ok: true;
      readonly status: number;
      readonly envelope: TEnvelope;
    }
  | {
      readonly ok: false;
      readonly status: number;
      readonly code: string;
      readonly message: string;
    };

export type GatewayListResult<
  TEnvelope extends AnyProtocolEnvelopeWire = ProtocolEnvelopeWire,
> =
  | {
      readonly ok: true;
      readonly status: number;
      readonly envelopes: readonly TEnvelope[];
    }
  | {
      readonly ok: false;
      readonly status: number;
      readonly code: string;
      readonly message: string;
    };

function trimTrailingSlash(url: string): string {
  return url.endsWith('/') ? url.slice(0, -1) : url;
}

async function parseErrorBody(
  response: Response,
  fallbackMessage: string,
): Promise<{ code: string; message: string }> {
  try {
    const body = (await response.json()) as { code?: unknown; message?: unknown };
    return {
      code: typeof body.code === 'string' ? body.code : `http_${response.status}`,
      message: typeof body.message === 'string' ? body.message : fallbackMessage,
    };
  } catch {
    return { code: `http_${response.status}`, message: fallbackMessage };
  }
}

/**
 * `ProtocolEnvelope`(`runtime.observation`, `model.conformance` 등)을 `artifact-gateway` `POST /api/v1/protocols`로 게시한다.
 */
export async function publishProtocolEnvelopeToGateway<
  TEnvelope extends AnyProtocolEnvelopeWire = ProtocolEnvelopeWire,
>(
  gatewayBaseUrl: string,
  envelope: TEnvelope,
  options?: {
    readonly fetchImpl?: typeof fetch;
    readonly traceparent?: string;
  },
): Promise<GatewayPublishResult<TEnvelope>> {
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  const endpoint = `${trimTrailingSlash(gatewayBaseUrl)}/api/v1/protocols`;
  const headers: Record<string, string> = {
    'content-type': 'application/json',
  };
  if (options?.traceparent) {
    headers.traceparent = options.traceparent;
  }

  let response: Response;
  try {
    response = await fetchFn(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(envelope),
    });
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: 'network_error',
      message: err instanceof Error ? err.message : String(err),
    };
  }

  if (!response.ok) {
    const parsed = await parseErrorBody(response, `Gateway returned HTTP ${response.status}`);
    return {
      ok: false,
      status: response.status,
      code: parsed.code,
      message: parsed.message,
    };
  }

  const stored = (await response.json()) as TEnvelope;
  return {
    ok: true,
    status: response.status,
    envelope: stored,
  };
}

/**
 * `artifact-gateway` `GET /api/v1/protocols`에서 필터링된 ProtocolEnvelope 목록을 조회한다.
 */
export async function listProtocolEnvelopesFromGateway<
  TEnvelope extends AnyProtocolEnvelopeWire = ProtocolEnvelopeWire,
>(
  gatewayBaseUrl: string,
  filter?: {
    readonly kind?: string;
    readonly documentId?: string;
    readonly producer?: string;
  },
  options?: { readonly fetchImpl?: typeof fetch },
): Promise<GatewayListResult<TEnvelope>> {
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  const url = new URL(`${trimTrailingSlash(gatewayBaseUrl)}/api/v1/protocols`);
  if (filter?.kind) url.searchParams.set('kind', filter.kind);
  if (filter?.documentId) url.searchParams.set('documentId', filter.documentId);
  if (filter?.producer) url.searchParams.set('producer', filter.producer);

  let response: Response;
  try {
    response = await fetchFn(url.toString(), { method: 'GET' });
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: 'network_error',
      message: err instanceof Error ? err.message : String(err),
    };
  }

  if (!response.ok) {
    const parsed = await parseErrorBody(response, `Gateway returned HTTP ${response.status}`);
    return {
      ok: false,
      status: response.status,
      code: parsed.code,
      message: parsed.message,
    };
  }

  const envelopes = (await response.json()) as readonly TEnvelope[];
  return {
    ok: true,
    status: response.status,
    envelopes,
  };
}
