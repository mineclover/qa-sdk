// @def.boundary docs-control-plane
// @def.doc evidence-flow-observation-bridge

/**
 * Real Rust Roundtrip Verification (`qa-sdk` → `evidence-flow`) with `@register` FSM & `ObservationBindingSpec`.
 *
 * - 의무(`obligations`) 역참조 없이 `ObservationBindingSpec` + `bindRuntimeObservation()`으로만 관측 조립.
 * - `@register(initial: PaymentStatus.received)` FSM 선언 모델(`payment-fsm-routing`)에 대해
 *   정상 통과(`pass` + `record_verified` + `RespectTransitions` satisfied),
 *   불법 FSM 전이 위반(`fail`), 미변환(`untouched` `fail`), `degraded`(`inconclusive`), `stale` 차단의
 *   5가지 케이스를 실제 Rust `evidence-studio-cli`로 검증한다.
 */

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  computeVerdictDigest,
  resolveSemanticInputPin,
  resolveVerdictEvidencePin,
  type RuntimeGraph,
  type SpecGraph,
  type StoredVerdict,
  type VerdictReport,
} from '../packages/core/dist/index.js';
import { computeVerdict, matchViaPathMatcher } from '../packages/engine/dist/index.js';
import {
  bindRuntimeObservation,
  buildRuntimeObservationEnvelope,
  deriveControlPlaneProjection,
  type ConformanceVerdictWire,
  type ControlPlaneProjection,
  type EvidenceAssuranceLevelWire,
  type ObservationBindingSpec,
  type ProtocolEnvelopeWire,
  type RuntimeObservationBridgeInput,
  type RuntimeObservationBridgeResult,
} from '../packages/evidence-flow-bridge/dist/index.js';
import {
  InMemoryStateStore,
  TransitionEngine,
  TransitionRegistry,
  type TransitionEvent,
  type TransitionSpec,
} from '../packages/spec-transition/dist/index.js';
import {
  runPaymentFraudControlPlaneSlice,
  type PaymentFraudControlPlaneSliceResult,
} from './control-plane-vertical-slice.ts';

export const DEFAULT_EVIDENCE_FLOW_CLI =
  '/Users/junwoobang/workflow/evidence-flow/target/debug/evidence-studio-cli';
export const DEFAULT_GATEWAY_URL = 'http://127.0.0.1:4180';

export const PAYMENT_FSM_FLOW_DSL = `
module "payment-fsm-routing";

enum PaymentStatus {
  @default
  received,
  scored,
  authorized,
  @final
  settled,
  @final
  declined,
}

enum RiskTier {
  @default
  low,
  critical,
}

global riskTier: RiskTier = RiskTier.low;

store Payment(scope: persistent) {
  @register(initial: PaymentStatus.received)
  status: PaymentStatus;
}

node PaymentRouter(in req: Origin<TxRequest>) -> (out receipt: output) {
  switch Payment.status {
    PaymentStatus.received => {
      Payment.status.goto(PaymentStatus.scored);
      receipt = transform(req);
    }
    PaymentStatus.scored => {
      switch riskTier {
        RiskTier.low => {
          Payment.status.goto(PaymentStatus.authorized);
          receipt = transform(req);
        }
        RiskTier.critical => {
          Payment.status.goto(PaymentStatus.declined);
          receipt = transform(req);
        }
      }
    }
    PaymentStatus.authorized => {
      Payment.status.goto(PaymentStatus.settled);
      receipt = transform(req);
    }
    default => {
      receipt = transform(req);
    }
  }
}

flow PaymentFsmPipeline(in payment_request: Origin<TxRequest>) -> (out settled_payment: output) {
  let router = instance PaymentRouter;
  edges {
    START.payment_request -> router.req;
    router.receipt -> END.settled_payment;
  }
}
`.trim();

export interface RustObligationEntry {
  readonly obligation_id: string;
  readonly obligation_kind: string;
  readonly subject_ref: string;
  readonly severity: string;
}

export interface RustOutcomeEntry {
  readonly obligation_id: string;
  readonly kind: string;
  readonly status: 'satisfied' | 'violated' | 'unobserved' | 'not_applicable';
  readonly evidence: string | null;
  readonly detail: string;
}

export interface RustConformanceResult {
  readonly status: string;
  readonly verdict: ConformanceVerdictWire;
  readonly assurance_level: EvidenceAssuranceLevelWire;
  readonly semantic_fingerprint: string;
  readonly obligations: readonly RustObligationEntry[];
  readonly outcomes: readonly RustOutcomeEntry[];
  readonly findings: readonly string[];
  readonly limitations: readonly string[];
  readonly protocol_envelope: {
    readonly documentId: string;
    readonly documentRevision: number;
    readonly modelFingerprint: string;
    readonly schemaVersion: number;
    readonly semanticVersion: string;
  };
}

export type RoundtripCaseId =
  | 'verified-pass'
  | 'fsm-violation-fail'
  | 'transform-fail'
  | 'degraded-inconclusive'
  | 'stale-blocked';

export interface RoundtripCaseSnapshot {
  readonly id: RoundtripCaseId;
  readonly title: string;
  readonly description: string;
  readonly bridge: RuntimeObservationBridgeResult;
  readonly rustConformance: RustConformanceResult | null;
  readonly rustRejectedTamperedRevision?: boolean;
  readonly rustRejectionMessage?: string;
  readonly projection: ControlPlaneProjection;
}

export interface ControlPlaneLiveBundle {
  readonly generatedAt: string;
  readonly dslSource: string;
  readonly bindingSpec: ObservationBindingSpec;
  readonly gatewayUrl: string;
  readonly scenario: {
    readonly scenarioId: string;
    readonly scenarioVersion: string;
    readonly entry: string;
    readonly branches: Readonly<Record<string, string>>;
  };
  readonly slice: PaymentFraudControlPlaneSliceResult;
  readonly baseline: RustConformanceResult;
  readonly cases: {
    readonly verifiedPass: RoundtripCaseSnapshot;
    readonly fsmViolationFail: RoundtripCaseSnapshot;
    readonly transformFail: RoundtripCaseSnapshot;
    readonly degradedInconclusive: RoundtripCaseSnapshot;
    readonly staleBlocked: RoundtripCaseSnapshot;
  };
}

/**
 * 실제 Rust `evidence-studio-cli run --new --cmd flow.conformance`를 실행해 JSON 응답을 반환한다.
 */
export function runEvidenceFlowConformance(options: {
  readonly cliPath?: string;
  readonly dsl: string;
  readonly entry?: string;
  readonly branches?: Readonly<Record<string, string>>;
  readonly envelope?: ProtocolEnvelopeWire;
}): RustConformanceResult {
  const cliPath = options.cliPath ?? process.env.EVIDENCE_FLOW_CLI ?? DEFAULT_EVIDENCE_FLOW_CLI;
  const params: Record<string, unknown> = {
    dsl: options.dsl,
    entry: options.entry ?? 'payment_request',
    branches: options.branches ?? { RiskTier: 'low' },
  };
  if (options.envelope) {
    params.envelope = options.envelope;
  }

  const stdout = execFileSync(
    cliPath,
    ['run', '--new', '--cmd', 'flow.conformance', '--params', JSON.stringify(params)],
    { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] },
  );
  const parsed = JSON.parse(stdout) as ReadonlyArray<{
    readonly command: string;
    readonly result: RustConformanceResult;
  }>;
  if (!parsed[0]?.result) {
    throw new Error(`evidence-studio-cli returned unexpected payload: ${stdout}`);
  }
  return parsed[0].result;
}

function makePaymentFsmSpecGraph(scenarioId: string, scenarioVersion: string): SpecGraph {
  return {
    scenario_id: scenarioId,
    version: scenarioVersion,
    nodes: [
      { step_id: 'step_receive', event_key: 'payment.received', required: true, kind: 'sequence' },
      { step_id: 'step_score', event_key: 'risk.scored', required: true, kind: 'sequence' },
      { step_id: 'step_auth', event_key: 'payment.authorized', required: true, kind: 'sequence' },
      { step_id: 'step_settle', event_key: 'primary_gw.settled', required: true, kind: 'sequence' },
    ],
    edges: [
      { source: 'step_receive', target: 'step_score', type: 'sequence' },
      { source: 'step_score', target: 'step_auth', type: 'sequence' },
      { source: 'step_auth', target: 'step_settle', type: 'sequence' },
    ],
  };
}

function makeRuntimeGraph(traceId: string, txId: string, transformed: boolean): RuntimeGraph {
  return {
    trace_id: traceId,
    nodes: [
      {
        id: 'rt_1',
        log_id: 'log_1',
        timestamp: '2026-11-26T08:00:00.000Z',
        record_kind: 'log',
        event_key: 'payment.received',
        event_version: '001',
        payload: { tx_id: txId },
        payload_masking_applied: false,
        payload_masked_fields: [],
      },
      {
        id: 'rt_2',
        log_id: 'log_2',
        timestamp: '2026-11-26T08:00:00.020Z',
        record_kind: 'log',
        event_key: 'risk.scored',
        event_version: '001',
        payload: { tx_id: txId, riskTier: 'low' },
        payload_masking_applied: false,
        payload_masked_fields: [],
      },
      {
        id: 'rt_3',
        log_id: 'log_3',
        timestamp: '2026-11-26T08:00:00.040Z',
        record_kind: 'log',
        event_key: 'payment.authorized',
        event_version: '001',
        payload: { tx_id: txId },
        payload_masking_applied: false,
        payload_masked_fields: [],
      },
      {
        id: 'rt_4',
        log_id: 'log_4',
        timestamp: '2026-11-26T08:00:00.080Z',
        record_kind: 'log',
        event_key: 'primary_gw.settled',
        event_version: '001',
        payload: { tx_id: txId, transformed },
        payload_masking_applied: false,
        payload_masked_fields: [],
      },
    ],
    edges: [
      { source: 'rt_1', target: 'rt_2', type: 'temporal' },
      { source: 'rt_2', target: 'rt_3', type: 'temporal' },
      { source: 'rt_3', target: 'rt_4', type: 'temporal' },
    ],
  };
}

function buildFsmTransitionSpecs(): readonly TransitionSpec[] {
  return [
    {
      transition: 'payment.score',
      version: 'v1',
      match: { mode: 'single', coordinates: [{ flow_step: 'score' }] },
      bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].tx_id' },
      input: { all: [{ axis: 'payment_status', eq: 'received' }] },
      output: { set: [{ axis: 'payment_status', value: 'scored' }] },
      effect: { kind: 'update' },
    },
    {
      transition: 'payment.authorize',
      version: 'v1',
      match: { mode: 'single', coordinates: [{ flow_step: 'authorize' }] },
      bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].tx_id' },
      input: { all: [{ axis: 'payment_status', eq: 'scored' }] },
      output: { set: [{ axis: 'payment_status', value: 'authorized' }] },
      effect: { kind: 'update' },
    },
    {
      transition: 'payment.settle',
      version: 'v1',
      match: { mode: 'single', coordinates: [{ flow_step: 'settle' }] },
      bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].tx_id' },
      input: { all: [{ axis: 'payment_status', eq: 'authorized' }] },
      output: { set: [{ axis: 'payment_status', value: 'settled' }] },
      effect: { kind: 'close' },
    },
    {
      transition: 'payment.decline',
      version: 'v1',
      match: { mode: 'single', coordinates: [{ flow_step: 'decline' }] },
      bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].tx_id' },
      input: { all: [{ axis: 'payment_status', eq: 'scored' }] },
      output: { set: [{ axis: 'payment_status', value: 'declined' }] },
      effect: { kind: 'close' },
    },
    {
      transition: 'payment.buggy_settle_after_decline',
      version: 'v1',
      match: { mode: 'single', coordinates: [{ flow_step: 'buggy_settle' }] },
      bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].tx_id' },
      input: { all: [{ axis: 'payment_status', eq: 'declined' }] },
      output: { set: [{ axis: 'payment_status', value: 'settled' }] },
      effect: { kind: 'close' },
    },
  ];
}

function executeTransitions(events: readonly TransitionEvent[]) {
  const registry = new TransitionRegistry();
  for (const spec of buildFsmTransitionSpecs()) registry.register(spec);
  const store = new InMemoryStateStore();
  store.set('ctx-fsm-1', 'tx-001', 'payment_status', 'received');
  const engine = new TransitionEngine(registry, store);
  return engine.process(events).instances;
}

/**
 * 명시적 `ObservationBindingSpec` + `@register` FSM 모델을 사용해 `qa-sdk ↔ evidence-flow` 5개 케이스를 실판정 검증한다.
 */
export async function runEvidenceFlowRoundtrip(options?: {
  readonly cliPath?: string;
}): Promise<ControlPlaneLiveBundle> {
  const cliPath = options?.cliPath ?? process.env.EVIDENCE_FLOW_CLI ?? DEFAULT_EVIDENCE_FLOW_CLI;
  const gatewayUrl = DEFAULT_GATEWAY_URL;
  const entry = 'payment_request';
  const branches = { RiskTier: 'low' } as const;

  // 1. 무관측 기준선 조회 — 실제 documentId, documentRevision, semantic_fingerprint, RespectTransitions 포함 의무
  const baseline = runEvidenceFlowConformance({
    cliPath,
    dsl: PAYMENT_FSM_FLOW_DSL,
    entry,
    branches,
  });

  const documentId = baseline.protocol_envelope.documentId;
  const documentRevision = baseline.protocol_envelope.documentRevision;
  const modelFingerprint = baseline.semantic_fingerprint;
  const obligationCount = baseline.obligations.length;

  // 2. qa-sdk Vertical Slice (preflight #17 + decision-flow #18/#20 + WeightedIndex)
  const slice = await runPaymentFraudControlPlaneSlice();
  const scenarioId = 'sc-payment-fsm-routing';
  const scenarioVersion = '1.0.0';
  const traceId = 'trace-fsm-20261126-001';
  const specGraph = makePaymentFsmSpecGraph(scenarioId, scenarioVersion);

  // 3. 명시적 ObservationBindingSpec (의무 목록 역참조 금지!)
  const bindingSpec: ObservationBindingSpec = {
    documentId,
    documentRevision,
    expectedModelFingerprint: modelFingerprint,
    scenarioId,
    scenarioVersion,
    inputs: [{ stepId: 'step_receive', declId: 'payment_request', originTag: 'TxRequest' }],
    outputs: [
      {
        stepId: 'step_settle',
        targetDecl: 'PaymentFsmPipeline.egress.settled_payment',
        egressId: 'settled_payment',
        observedRole: 'output',
        observedOrigins: ['TxRequest'],
        transformFlagField: 'transformed',
        defaultTransformState: 'transformed',
      },
    ],
    transitions: [{ axis: 'payment_status', register: 'Payment.status' }],
    observedDimensions: ['boundary', 'control_branch', 'lineage', 'transitions'],
  };

  // 런타임 정상 경로 + 불법 전이 경로 매칭/전이 실행
  const validRuntime = makeRuntimeGraph(traceId, 'tx-001', true);
  const validMatch = matchViaPathMatcher(specGraph, validRuntime);
  const validVerdict: VerdictReport = computeVerdict(
    validMatch,
    specGraph,
    validRuntime,
    'qa-session-fsm-001',
  );
  const safeInstances = executeTransitions([
    {
      log_id: 'e1',
      timestamp: '2026-11-26T08:00:00.020Z',
      context_id: 'ctx-fsm-1',
      tx_id: 'tx-001',
      address_context: { flow_step: 'score' },
    },
    {
      log_id: 'e2',
      timestamp: '2026-11-26T08:00:00.040Z',
      context_id: 'ctx-fsm-1',
      tx_id: 'tx-001',
      address_context: { flow_step: 'authorize' },
    },
    {
      log_id: 'e3',
      timestamp: '2026-11-26T08:00:00.080Z',
      context_id: 'ctx-fsm-1',
      tx_id: 'tx-001',
      address_context: { flow_step: 'settle' },
    },
  ]);

  const illegalFsmInstances = executeTransitions([
    {
      log_id: 'f1',
      timestamp: '2026-11-26T08:00:00.020Z',
      context_id: 'ctx-fsm-1',
      tx_id: 'tx-001',
      address_context: { flow_step: 'score' },
    },
    {
      log_id: 'f2',
      timestamp: '2026-11-26T08:00:00.040Z',
      context_id: 'ctx-fsm-1',
      tx_id: 'tx-001',
      address_context: { flow_step: 'decline' },
    },
    {
      log_id: 'f3',
      timestamp: '2026-11-26T08:00:00.080Z',
      context_id: 'ctx-fsm-1',
      tx_id: 'tx-001',
      address_context: { flow_step: 'buggy_settle' },
    },
  ]);

  const untouchedRuntime = makeRuntimeGraph(traceId, 'tx-001', false);
  const untouchedMatch = matchViaPathMatcher(specGraph, untouchedRuntime);

  const boundValid = bindRuntimeObservation(bindingSpec, {
    runtimeGraph: validRuntime,
    matchResult: validMatch,
    transitionInstances: safeInstances,
  });
  const boundIllegalFsm = bindRuntimeObservation(bindingSpec, {
    runtimeGraph: validRuntime,
    matchResult: validMatch,
    transitionInstances: illegalFsmInstances,
  });
  const boundUntouched = bindRuntimeObservation(bindingSpec, {
    runtimeGraph: untouchedRuntime,
    matchResult: untouchedMatch,
    transitionInstances: safeInstances,
  });

  // 4. Exact-Pin 봉인
  const semanticPin = resolveSemanticInputPin({
    alias: 'payment.tx',
    concreteEntityId: 'payment:tx-001',
    sourceRevision: 'rev-20261126',
    catalogPin: `weighted-index:addr:${slice.coordinate.address}`,
  });
  const storedVerdict: StoredVerdict = {
    id: 'vrd-fsm-001',
    scenario_id: scenarioId,
    trace_id: traceId,
    report: validVerdict,
    created_at: '2026-11-26T08:00:01.000Z',
  };
  const verdictDigest = await computeVerdictDigest(validVerdict);

  const verifiedPin = await resolveVerdictEvidencePin(
    {
      requesterScope: 'control-plane',
      ownerScope: 'control-plane',
      traceId,
      scenarioId,
      expectedScenarioVersion: scenarioVersion,
      expectedStoredVerdictId: storedVerdict.id,
      expectedDigest: verdictDigest,
    },
    {
      verdictRead: { findByScenarioAndTrace: async () => storedVerdict },
      scenarioRead: { getVersion: async () => scenarioVersion },
      authorizer: { canRead: (req, owner) => req === owner },
    },
  );
  const stalePin = await resolveVerdictEvidencePin(
    {
      requesterScope: 'control-plane',
      ownerScope: 'control-plane',
      traceId,
      scenarioId,
      expectedScenarioVersion: scenarioVersion,
      expectedStoredVerdictId: storedVerdict.id,
      expectedDigest: verdictDigest,
    },
    {
      verdictRead: { findByScenarioAndTrace: async () => storedVerdict },
      scenarioRead: { getVersion: async () => '1.1.0' },
      authorizer: { canRead: (req, owner) => req === owner },
    },
  );

  const governanceSummary = {
    orthogonalityStatus: slice.governance.orthogonality.status,
    cramersV: slice.governance.orthogonality.cramersV,
    impactedGateIds: [
      ...slice.governance.impact.directlyInvalidated,
      ...slice.governance.impact.transitivelyInvalidated,
    ],
  };

  const baseBridgeInput: Omit<
    RuntimeObservationBridgeInput,
    | 'verdictPin'
    | 'matchVerdict'
    | 'observedInputs'
    | 'observedOutputs'
    | 'observedTransitions'
    | 'observedDimensions'
  > = {
    documentId,
    documentRevision,
    expectedModelFingerprint: modelFingerprint,
    observedModelFingerprint: modelFingerprint,
    semanticPin,
    traceId,
    implementationRef: {
      module_path: 'services/payment/fsm-pipeline.ts',
      symbol_name: 'runPaymentFsmPipeline',
      commit_or_digest: 'sha256:impl-fsm-001',
    },
    traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
  };

  // Case 1: Verified Pass (RespectTransitions + ApplyTransformation 모두 record_verified pass)
  const passBridge = buildRuntimeObservationEnvelope({
    ...baseBridgeInput,
    verdictPin: verifiedPin,
    matchVerdict: validVerdict.overall_verdict,
    ...boundValid,
  });
  if (passBridge.status !== 'ready') throw new Error('expected passBridge ready');
  const passRust = runEvidenceFlowConformance({
    cliPath,
    dsl: PAYMENT_FSM_FLOW_DSL,
    entry,
    branches,
    envelope: passBridge.envelope,
  });
  const passProjection = deriveControlPlaneProjection({
    dataFlowId: documentId,
    documentRevision,
    expectedModelFingerprint: modelFingerprint,
    declaredObligationCount: obligationCount,
    executionTraceId: traceId,
    scenarioId,
    scenarioVersion,
    matchVerdict: validVerdict.overall_verdict,
    bridge: passBridge,
    conformanceVerdict: passRust.verdict,
    observedTransitions: boundValid.observedTransitions,
    gatewayUrl,
    decisionGovernance: governanceSummary,
  });

  // Case 2: FSM Violation Fail (declined -> settled 불법 전이 => RespectTransitions violated)
  const fsmFailBridge = buildRuntimeObservationEnvelope({
    ...baseBridgeInput,
    verdictPin: verifiedPin,
    matchVerdict: validVerdict.overall_verdict,
    ...boundIllegalFsm,
  });
  if (fsmFailBridge.status !== 'ready') throw new Error('expected fsmFailBridge ready');
  const fsmFailRust = runEvidenceFlowConformance({
    cliPath,
    dsl: PAYMENT_FSM_FLOW_DSL,
    entry,
    branches,
    envelope: fsmFailBridge.envelope,
  });
  const fsmFailProjection = deriveControlPlaneProjection({
    dataFlowId: documentId,
    documentRevision,
    expectedModelFingerprint: modelFingerprint,
    declaredObligationCount: obligationCount,
    executionTraceId: traceId,
    scenarioId,
    scenarioVersion,
    matchVerdict: validVerdict.overall_verdict,
    bridge: fsmFailBridge,
    conformanceVerdict: fsmFailRust.verdict,
    observedTransitions: boundIllegalFsm.observedTransitions,
    gatewayUrl,
    decisionGovernance: governanceSummary,
  });

  // Case 3: Transform Violation Fail (payload.transformed === false => untouched fail)
  const transformFailBridge = buildRuntimeObservationEnvelope({
    ...baseBridgeInput,
    verdictPin: verifiedPin,
    matchVerdict: validVerdict.overall_verdict,
    ...boundUntouched,
  });
  if (transformFailBridge.status !== 'ready') throw new Error('expected transformFailBridge ready');
  const transformFailRust = runEvidenceFlowConformance({
    cliPath,
    dsl: PAYMENT_FSM_FLOW_DSL,
    entry,
    branches,
    envelope: transformFailBridge.envelope,
  });
  const transformFailProjection = deriveControlPlaneProjection({
    dataFlowId: documentId,
    documentRevision,
    expectedModelFingerprint: modelFingerprint,
    declaredObligationCount: obligationCount,
    executionTraceId: traceId,
    scenarioId,
    scenarioVersion,
    matchVerdict: validVerdict.overall_verdict,
    bridge: transformFailBridge,
    conformanceVerdict: transformFailRust.verdict,
    observedTransitions: boundUntouched.observedTransitions,
    gatewayUrl,
    decisionGovernance: governanceSummary,
  });

  // Case 4: Degraded Inconclusive
  const degradedBridge = buildRuntimeObservationEnvelope({
    ...baseBridgeInput,
    verdictPin: verifiedPin,
    matchVerdict: 'degraded',
    ...boundValid,
  });
  if (degradedBridge.status !== 'ready') throw new Error('expected degradedBridge ready');
  const degradedRust = runEvidenceFlowConformance({
    cliPath,
    dsl: PAYMENT_FSM_FLOW_DSL,
    entry,
    branches,
    envelope: degradedBridge.envelope,
  });
  const degradedProjection = deriveControlPlaneProjection({
    dataFlowId: documentId,
    documentRevision,
    expectedModelFingerprint: modelFingerprint,
    declaredObligationCount: obligationCount,
    executionTraceId: traceId,
    scenarioId,
    scenarioVersion,
    matchVerdict: 'degraded',
    bridge: degradedBridge,
    conformanceVerdict: degradedRust.verdict,
    observedTransitions: boundValid.observedTransitions,
    gatewayUrl,
    decisionGovernance: governanceSummary,
  });

  // Case 5: Stale Blocked + 변조 리비전 Rust 거부 확인
  const staleBridge = buildRuntimeObservationEnvelope({
    ...baseBridgeInput,
    verdictPin: stalePin,
    matchVerdict: validVerdict.overall_verdict,
    ...boundValid,
  });
  let rustRejectedTamperedRevision = false;
  let rustRejectionMessage: string | undefined;
  try {
    runEvidenceFlowConformance({
      cliPath,
      dsl: PAYMENT_FSM_FLOW_DSL,
      entry,
      branches,
      envelope: {
        ...passBridge.envelope,
        documentRevision: documentRevision + 99,
      },
    });
  } catch (err) {
    rustRejectedTamperedRevision = true;
    rustRejectionMessage = err instanceof Error ? err.message : String(err);
  }
  const staleProjection = deriveControlPlaneProjection({
    dataFlowId: documentId,
    documentRevision,
    expectedModelFingerprint: modelFingerprint,
    declaredObligationCount: obligationCount,
    executionTraceId: traceId,
    scenarioId,
    scenarioVersion,
    matchVerdict: validVerdict.overall_verdict,
    bridge: staleBridge,
    observedTransitions: boundValid.observedTransitions,
    gatewayUrl,
    decisionGovernance: governanceSummary,
  });

  return {
    generatedAt: '2026-11-26T08:00:02.000Z',
    dslSource: PAYMENT_FSM_FLOW_DSL,
    bindingSpec,
    gatewayUrl,
    scenario: { scenarioId, scenarioVersion, entry, branches },
    slice,
    baseline,
    cases: {
      verifiedPass: {
        id: 'verified-pass',
        title: 'Verified Pass (FSM + Transform)',
        description:
          'ObservationBindingSpec 매핑과 Exact-Pin 검증을 통과하고 Payment.status 정상 전이 및 transformed 출력이 관측되어 Rust 코어가 RespectTransitions 포함 전 의무를 pass(record_verified)로 판정합니다.',
        bridge: passBridge,
        rustConformance: passRust,
        projection: passProjection,
      },
      fsmViolationFail: {
        id: 'fsm-violation-fail',
        title: 'FSM Transition Violation',
        description:
          'TransitionEngine이 declined -> settled 불법 전이를 포착하여 observed_transitions로 전송하자 Rust 코어가 obl:respect_transitions:Payment.status를 violated로 판정하고 fail을 반환합니다.',
        bridge: fsmFailBridge,
        rustConformance: fsmFailRust,
        projection: fsmFailProjection,
      },
      transformFail: {
        id: 'transform-fail',
        title: 'Transform Violation Fail',
        description:
          'ObservationBindingSpec이 payload.transformed=false 노드를 untouched로 바인딩하여 Rust 코어가 ApplyTransformation 의무 위반(fail)을 판정합니다.',
        bridge: transformFailBridge,
        rustConformance: transformFailRust,
        projection: transformFailProjection,
      },
      degradedInconclusive: {
        id: 'degraded-inconclusive',
        title: 'Degraded Inconclusive',
        description:
          'qa-sdk Match Verdict가 degraded이므로 브릿지가 assuranceCeiling을 self_reported로 제한하고 Rust 코어도 pass 승격을 거부해 inconclusive를 반환합니다.',
        bridge: degradedBridge,
        rustConformance: degradedRust,
        projection: degradedProjection,
      },
      staleBlocked: {
        id: 'stale-blocked',
        title: 'Stale Pin Blocked',
        description:
          'ScenarioSpec 버전 불일치(1.0.0 vs 1.1.0)로 Evidence Pin이 stale을 반환하여 qa-sdk 브릿지가 전송을 차단하고, 리비전 변조 봉투 역시 Rust 코어가 거부합니다.',
        bridge: staleBridge,
        rustConformance: null,
        rustRejectedTamperedRevision,
        rustRejectionMessage,
        projection: staleProjection,
      },
    },
  };
}

const isMainEntry =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isMainEntry) {
  runEvidenceFlowRoundtrip()
    .then((bundle) => {
      console.log(
        JSON.stringify(
          {
            documentId: bundle.baseline.protocol_envelope.documentId,
            documentRevision: bundle.baseline.protocol_envelope.documentRevision,
            semanticFingerprint: bundle.baseline.semantic_fingerprint,
            baselineVerdict: bundle.baseline.verdict,
            obligationCount: bundle.baseline.obligations.length,
            cases: {
              verifiedPass: {
                rustVerdict: bundle.cases.verifiedPass.rustConformance?.verdict,
                rustAssurance: bundle.cases.verifiedPass.rustConformance?.assurance_level,
              },
              fsmViolationFail: {
                rustVerdict: bundle.cases.fsmViolationFail.rustConformance?.verdict,
                findings: bundle.cases.fsmViolationFail.rustConformance?.findings,
              },
              transformFail: {
                rustVerdict: bundle.cases.transformFail.rustConformance?.verdict,
                findingsCount: bundle.cases.transformFail.rustConformance?.findings.length ?? 0,
              },
              degradedInconclusive: {
                assuranceCeiling: bundle.cases.degradedInconclusive.bridge.assuranceCeiling,
                rustVerdict: bundle.cases.degradedInconclusive.rustConformance?.verdict,
              },
              staleBlocked: {
                bridgeStatus: bundle.cases.staleBlocked.bridge.status,
                rustRejectedTamperedRevision:
                  bundle.cases.staleBlocked.rustRejectedTamperedRevision,
              },
            },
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
