// @def.boundary docs-control-plane
// @def.doc evidence-flow-observation-bridge

/**
 * Live HTTP Gateway Integration (`qa-sdk` → `evidence-flow` `artifact-gateway`).
 *
 * 실제 `/Users/junwoobang/workflow/evidence-flow/services/artifact-gateway` HTTP 서버
 * (`POST /api/v1/protocols`, `GET /api/v1/protocols`)로 `ProtocolEnvelope(runtime.observation)`을
 * 게시하고 필터 조회 및 잘못된 봉투(400 contract_violation) 거부를 실검증한다.
 */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import {
  listProtocolEnvelopesFromGateway,
  publishProtocolEnvelopeToGateway,
  type AnyProtocolEnvelopeWire,
  type GatewayListResult,
  type GatewayPublishResult,
  type ProtocolEnvelopeWire,
} from '../packages/evidence-flow-bridge/dist/index.js';
import {
  runEvidenceFlowRoundtrip,
  type ControlPlaneLiveBundle,
  type RustConformanceResult,
} from './evidence-flow-roundtrip.ts';

export const DEFAULT_ARTIFACT_GATEWAY_MAIN =
  '/Users/junwoobang/workflow/evidence-flow/services/artifact-gateway/src/main.ts';

export interface LiveGatewayHandle {
  readonly baseUrl: string;
  close(): Promise<void>;
}

export interface LiveGatewayRoundtripResult {
  readonly gatewayUrl: string;
  readonly startedLocalGateway: boolean;
  readonly publishedEnvelopeId: string;
  readonly publishedConformanceEnvelopeId: string;
  readonly publishResult: GatewayPublishResult;
  readonly conformancePublishResult: GatewayPublishResult<AnyProtocolEnvelopeWire>;
  readonly listResult: GatewayListResult;
  readonly documentListResult: GatewayListResult<AnyProtocolEnvelopeWire>;
  readonly matchedEnvelopeCount: number;
  readonly documentProtocolKinds: readonly string[];
  readonly invalidPublishResult: GatewayPublishResult;
  readonly bundle: ControlPlaneLiveBundle;
}

async function allocateEphemeralPort(): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close(() => reject(new Error('Failed to allocate ephemeral port')));
        return;
      }
      const { port } = addr;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

/**
 * `evidence-flow/services/artifact-gateway` HTTP 서버를 자식 프로세스로 기동한다.
 */
export async function startEvidenceFlowGateway(
  port?: number,
  mainScriptPath = DEFAULT_ARTIFACT_GATEWAY_MAIN,
): Promise<LiveGatewayHandle> {
  const targetPort = port ?? (await allocateEphemeralPort());
  const child: ChildProcessWithoutNullStreams = spawn(
    process.execPath,
    ['--experimental-strip-types', mainScriptPath],
    {
      env: { ...process.env, PORT: String(targetPort) },
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );

  const baseUrl = await new Promise<string>((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`artifact-gateway startup timeout. stdout=${stdout} stderr=${stderr}`));
    }, 8000);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      const match = /artifact-gateway listening on (http:\/\/\S+)/.exec(stdout);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(
        new Error(
          `artifact-gateway exited early with code ${String(code)}. stdout=${stdout} stderr=${stderr}`,
        ),
      );
    });
  });

  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve) => {
        if (child.exitCode !== null || child.killed) {
          resolve();
          return;
        }
        child.once('exit', () => resolve());
        child.kill('SIGTERM');
      }),
  };
}

function buildModelConformanceEnvelope(
  observationEnvelope: ProtocolEnvelopeWire,
  rustConformance: RustConformanceResult,
  caseId: string,
): AnyProtocolEnvelopeWire {
  const header = rustConformance.protocol_envelope;
  return {
    envelopeId: `conf:${observationEnvelope.payload.execution_id}:${header.documentId}`,
    protocolKind: 'model.conformance',
    schemaVersion: header.schemaVersion,
    semanticVersion: header.semanticVersion,
    documentId: header.documentId,
    documentRevision: header.documentRevision,
    modelFingerprint: header.modelFingerprint,
    producer: 'evidence-flow',
    payload: {
      count: 1,
      cases: [
        {
          case_id: caseId,
          obligation_refs: rustConformance.obligations.map((o) => o.obligation_id),
          implementation_ref: observationEnvelope.payload.implementation_ref,
          test_ref: {
            suite_name: 'evidence-flow-roundtrip',
            test_case_name: caseId,
          },
          expected_model_fingerprint: header.modelFingerprint,
          expected_model_result: {
            expected_output_egresses: ['settled_payment'],
            excluded_side_effect_egresses: [],
            model_has_unresolved: false,
            model_has_unsupported: false,
          },
          observed_result: observationEnvelope.payload,
          verdict: rustConformance.verdict,
          assurance_level: rustConformance.assurance_level,
          limitations: [...rustConformance.limitations],
        },
      ],
    },
  };
}

/**
 * 실제 `artifact-gateway` HTTP 서버에 `ProtocolEnvelope`(`runtime.observation` + `model.conformance`)
 * 폐루프 게시 · 다중 조회 · 계약 거부를 실검증한다.
 */
export async function runLiveGatewayRoundtrip(options?: {
  readonly gatewayUrl?: string;
  readonly cliPath?: string;
}): Promise<LiveGatewayRoundtripResult> {
  const bundle = await runEvidenceFlowRoundtrip({ cliPath: options?.cliPath });
  const verifiedPass = bundle.cases.verifiedPass;
  const passBridge = verifiedPass.bridge;
  if (passBridge.status !== 'ready') {
    throw new Error(`Expected verifiedPass bridge ready, got ${passBridge.pinStatus}`);
  }
  if (!verifiedPass.rustConformance) {
    throw new Error('Expected verifiedPass.rustConformance to be present');
  }

  const conformanceEnvelope = buildModelConformanceEnvelope(
    passBridge.envelope,
    verifiedPass.rustConformance,
    verifiedPass.id,
  );

  let gatewayHandle: LiveGatewayHandle | null = null;
  const startedLocalGateway = !options?.gatewayUrl;
  const gatewayUrl =
    options?.gatewayUrl ?? (gatewayHandle = await startEvidenceFlowGateway()).baseUrl;

  try {
    const traceparent = passBridge.envelope.payload.runtime_metadata?.['qa_sdk.traceparent'];
    const publishResult = await publishProtocolEnvelopeToGateway(gatewayUrl, passBridge.envelope, {
      traceparent,
    });

    const conformancePublishResult = await publishProtocolEnvelopeToGateway<AnyProtocolEnvelopeWire>(
      gatewayUrl,
      conformanceEnvelope,
      { traceparent },
    );

    const listResult = await listProtocolEnvelopesFromGateway(gatewayUrl, {
      kind: 'runtime.observation',
      documentId: passBridge.envelope.documentId,
      producer: 'qa-sdk',
    });

    const documentListResult = await listProtocolEnvelopesFromGateway<AnyProtocolEnvelopeWire>(
      gatewayUrl,
      { documentId: passBridge.envelope.documentId },
    );

    const matchedEnvelopeCount = listResult.ok
      ? listResult.envelopes.filter((item) => item.envelopeId === passBridge.envelope.envelopeId)
          .length
      : 0;
    const documentProtocolKinds = documentListResult.ok
      ? documentListResult.envelopes.map((item) => item.protocolKind)
      : [];

    // 필수 헤더 필드가 누락된 위조 봉투 → artifact-gateway가 400 contract_violation으로 거부해야 함
    const invalidEnvelope = {
      protocolKind: 'runtime.observation',
      producer: 'qa-sdk',
    } as unknown as ProtocolEnvelopeWire;
    const invalidPublishResult = await publishProtocolEnvelopeToGateway(
      gatewayUrl,
      invalidEnvelope,
    );

    return {
      gatewayUrl,
      startedLocalGateway,
      publishedEnvelopeId: passBridge.envelope.envelopeId,
      publishedConformanceEnvelopeId: conformanceEnvelope.envelopeId,
      publishResult,
      conformancePublishResult,
      listResult,
      documentListResult,
      matchedEnvelopeCount,
      documentProtocolKinds,
      invalidPublishResult,
      bundle,
    };
  } finally {
    if (gatewayHandle) {
      await gatewayHandle.close();
    }
  }
}

const isMainEntry =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isMainEntry) {
  const gwIdx = process.argv.indexOf('--gateway');
  const gatewayUrl = gwIdx >= 0 && process.argv[gwIdx + 1] ? process.argv[gwIdx + 1] : undefined;

  runLiveGatewayRoundtrip({ gatewayUrl })
    .then((res) => {
      console.log(
        JSON.stringify(
          {
            gatewayUrl: res.gatewayUrl,
            startedLocalGateway: res.startedLocalGateway,
            publishedEnvelopeId: res.publishedEnvelopeId,
            publishedConformanceEnvelopeId: res.publishedConformanceEnvelopeId,
            publishOk: res.publishResult.ok,
            conformancePublishOk: res.conformancePublishResult.ok,
            listOk: res.listResult.ok,
            documentListOk: res.documentListResult.ok,
            matchedEnvelopeCount: res.matchedEnvelopeCount,
            documentProtocolKinds: res.documentProtocolKinds,
            invalidPublishResult: res.invalidPublishResult,
          },
          null,
          2,
        ),
      );
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
