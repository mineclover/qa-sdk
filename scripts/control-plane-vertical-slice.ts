// @def.boundary docs-control-plane
// @def.doc evidence-flow-observation-bridge

/**
 * Payment Fraud Routing — Unified Control-Plane Vertical Slice Prototype.
 *
 * Wave 1–3(@qa-sdk/engine 전역 매칭, WeightedIndex + spec-transition 상태 모델,
 * Exact-Pin 무폴백 검증, decision-flow 영향도/직교성)과 evidence-flow
 * `ProtocolEnvelope(runtime.observation)` 및 통합 관제 투영을 단일 시나리오로 관통 실행한다.
 */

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
import {
  bindRuntimeObservation,
  buildRuntimeObservationEnvelope,
  deriveControlPlaneProjection,
  type ControlPlaneProjection,
  type ObservationBindingSpec,
  type ObservedTransitionWire,
  type RuntimeObservationBridgeResult,
} from '../packages/evidence-flow-bridge/dist/index.js';
import { computeVerdict, matchViaPathMatcher } from '../packages/engine/dist/index.js';
import {
  FlowSchemaBuilder,
  analyzeImpact,
  buildContingencyTable,
  checkOrthogonality,
  type ContingencyTable,
  type ImpactAnalysis,
  type ObservedPair,
  type OrthogonalityResult,
} from '../packages/decision-flow/dist/index.js';
import {
  InMemoryStateStore,
  TransitionEngine,
  TransitionRegistry,
  verifyTransitionSpecs,
  type TransitionEvent,
  type TransitionSpec,
} from '../packages/spec-transition/dist/index.js';
import { WeightedIndex, type FiniteModelCheckResult } from '../packages/weighted-index/dist/index.js';

export interface PaymentFraudControlPlaneSliceResult {
  readonly coordinate: {
    readonly axisNames: readonly ['riskTier', 'acquirerRoute'];
    readonly coords: readonly [number, number];
    readonly address: number;
    readonly roundTrip: readonly number[];
  };
  readonly preflight: {
    readonly valid: FiniteModelCheckResult;
    readonly faulty: FiniteModelCheckResult;
  };
  readonly matchVerdict: VerdictReport;
  readonly observedTransitions: readonly ObservedTransitionWire[];
  readonly verdictDigest: string;
  readonly verifiedBridge: RuntimeObservationBridgeResult;
  readonly staleBridge: RuntimeObservationBridgeResult;
  readonly governance: {
    readonly impact: ImpactAnalysis;
    readonly contingency: ContingencyTable;
    readonly orthogonality: OrthogonalityResult;
  };
  readonly controlPlane: {
    readonly verified: ControlPlaneProjection;
    readonly staleBlocked: ControlPlaneProjection;
  };
}

const PAYMENT_STATUS_AXES = [
  { axis: 'payment_status', values: ['received', 'scored', 'authorized', 'held', 'declined', 'settled'] },
] as const;

function buildSafeTransitionSpecs(): TransitionSpec[] {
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
      transition: 'payment.authorize_fast_track',
      version: 'v1',
      match: { mode: 'single', coordinates: [{ flow_step: 'fast_track' }] },
      bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].tx_id' },
      input: { all: [{ axis: 'payment_status', eq: 'scored' }] },
      output: { set: [{ axis: 'payment_status', value: 'authorized' }] },
      effect: { kind: 'update' },
    },
    {
      transition: 'payment.settle_primary',
      version: 'v1',
      match: { mode: 'single', coordinates: [{ flow_step: 'settle' }] },
      bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].tx_id' },
      input: { all: [{ axis: 'payment_status', eq: 'authorized' }] },
      output: { set: [{ axis: 'payment_status', value: 'settled' }] },
      effect: { kind: 'close' },
    },
    {
      transition: 'payment.hold_manual',
      version: 'v1',
      match: { mode: 'single', coordinates: [{ flow_step: 'hold' }] },
      bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].tx_id' },
      input: { all: [{ axis: 'payment_status', eq: 'scored' }] },
      output: { set: [{ axis: 'payment_status', value: 'held' }] },
      effect: { kind: 'update' },
    },
    {
      transition: 'payment.auto_decline',
      version: 'v1',
      match: { mode: 'single', coordinates: [{ flow_step: 'decline' }] },
      bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].tx_id' },
      input: { all: [{ axis: 'payment_status', eq: 'scored' }] },
      output: { set: [{ axis: 'payment_status', value: 'declined' }] },
      effect: { kind: 'close' },
    },
  ];
}

function buildFaultyTransitionSpecs(safeSpecs: readonly TransitionSpec[]): TransitionSpec[] {
  return [
    ...safeSpecs,
    {
      transition: 'payment.buggy_settle_after_decline',
      version: 'v1',
      match: { mode: 'single', coordinates: [{ flow_step: 'buggy_settle' }] },
      bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].tx_id' },
      // 결함: declined 상태인데 settled 전이를 허용 (무결성 위반)
      input: { all: [{ axis: 'payment_status', eq: 'declined' }] },
      output: { set: [{ axis: 'payment_status', value: 'settled' }] },
      effect: { kind: 'close' },
    },
  ];
}

/**
 * `payment-fraud-routing` 시나리오 기반 통합 관제 Vertical Slice를 실행한다.
 */
export async function runPaymentFraudControlPlaneSlice(): Promise<PaymentFraudControlPlaneSliceResult> {
  const scenarioId = 'sc-payment-fraud-routing';
  const scenarioVersion = '1.0.0';
  const documentId = 'payment-fraud-routing';
  const documentRevision = 1;
  const expectedModelFingerprint = 'sha256:payment-fraud-routing-v1';
  const traceId = 'trace-pay-20261126-001';
  const txId = 'tx-001';

  // 1. WeightedIndex 좌표 압축 (RiskTier[4] × AcquirerRoute[2])
  const index = new WeightedIndex([4, 2], ['riskTier', 'acquirerRoute']);
  const coords: readonly [number, number] = [1, 1]; // RiskTier=low(1), AcquirerRoute=primary(1)
  const address = index.encode([...coords]);
  const roundTrip = index.decode(address);

  // 2. 사전 유한 상태 모델 검증 (#17)
  const safeSpecs = buildSafeTransitionSpecs();
  const lockedSpecs = safeSpecs.map((s) =>
    s.transition === 'payment.auto_decline'
      ? {
          ...s,
          output: {
            set: [
              { axis: 'payment_status', value: 'declined' },
              { axis: 'terminal_lock', value: 'declined_locked' },
            ],
          },
        }
      : s,
  );
  const preflightAxes = [
    ...PAYMENT_STATUS_AXES,
    { axis: 'terminal_lock', values: ['open', 'declined_locked'] },
  ];
  const validStrictPreflight = verifyTransitionSpecs({
    axes: preflightAxes,
    specs: lockedSpecs,
    init: [{ payment_status: 'received', terminal_lock: 'open' }],
    invariant: (snap) => !(snap.terminal_lock === 'declined_locked' && snap.payment_status === 'settled'),
  });
  const faultyPreflight = verifyTransitionSpecs({
    axes: preflightAxes,
    specs: buildFaultyTransitionSpecs(lockedSpecs),
    init: [{ payment_status: 'received', terminal_lock: 'open' }],
    invariant: (snap) => !(snap.terminal_lock === 'declined_locked' && snap.payment_status === 'settled'),
  });

  // 3. 시나리오 ↔ 런타임 2-phase 전역 매칭 (#19)
  const specGraph: SpecGraph = {
    scenario_id: scenarioId,
    version: scenarioVersion,
    nodes: [
      { step_id: 'step_receive', event_key: 'payment.received', required: true, kind: 'sequence' },
      { step_id: 'step_score', event_key: 'risk.scored', required: true, kind: 'sequence' },
      { step_id: 'step_fast', event_key: 'fast_track.approved', required: true, kind: 'sequence' },
      { step_id: 'step_settle', event_key: 'primary_gw.settled', required: true, kind: 'sequence' },
    ],
    edges: [
      { source: 'step_receive', target: 'step_score', type: 'sequence' },
      { source: 'step_score', target: 'step_fast', type: 'sequence' },
      { source: 'step_fast', target: 'step_settle', type: 'sequence' },
    ],
  };

  const runtimeGraph: RuntimeGraph = {
    trace_id: traceId,
    nodes: [
      {
        id: 'rt_1',
        log_id: 'log_1',
        timestamp: '2026-11-26T04:00:00.000Z',
        record_kind: 'log',
        event_key: 'payment.received',
        event_version: '001',
        payload: { tx_id: txId, riskTier: 'low' },
        payload_masking_applied: false,
        payload_masked_fields: [],
      },
      {
        id: 'rt_2',
        log_id: 'log_2',
        timestamp: '2026-11-26T04:00:00.020Z',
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
        timestamp: '2026-11-26T04:00:00.040Z',
        record_kind: 'log',
        event_key: 'fast_track.approved',
        event_version: '001',
        payload: { tx_id: txId, acquirerRoute: 'primary' },
        payload_masking_applied: false,
        payload_masked_fields: [],
      },
      {
        id: 'rt_4',
        log_id: 'log_4',
        timestamp: '2026-11-26T04:00:00.080Z',
        record_kind: 'log',
        event_key: 'primary_gw.settled',
        event_version: '001',
        payload: { tx_id: txId, receiptId: 'rcpt-001' },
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

  const matchResult = matchViaPathMatcher(specGraph, runtimeGraph);
  const matchVerdict = computeVerdict(matchResult, specGraph, runtimeGraph, 'qa-session-001');

  // 4. TransitionEngine 런타임 상태 전이 실행 → ObservedTransitionWire[] 추출
  const registry = new TransitionRegistry();
  for (const spec of safeSpecs) registry.register(spec);
  const store = new InMemoryStateStore();
  store.set('ctx-pay-1', txId, 'payment_status', 'received');

  const engine = new TransitionEngine(registry, store);
  const transitionEvents: TransitionEvent[] = [
    {
      log_id: 'log_2',
      timestamp: '2026-11-26T04:00:00.020Z',
      context_id: 'ctx-pay-1',
      tx_id: txId,
      address_context: { flow_step: 'score' },
    },
    {
      log_id: 'log_3',
      timestamp: '2026-11-26T04:00:00.040Z',
      context_id: 'ctx-pay-1',
      tx_id: txId,
      address_context: { flow_step: 'fast_track' },
    },
    {
      log_id: 'log_4',
      timestamp: '2026-11-26T04:00:00.080Z',
      context_id: 'ctx-pay-1',
      tx_id: txId,
      address_context: { flow_step: 'settle' },
    },
  ];

  const transitionResult = engine.process(transitionEvents);

  // 4.5 명시적 ObservationBindingSpec으로 통과된 매칭 노드 & 전이 인스턴스를 관측 레코드로 바인딩
  const bindingSpec: ObservationBindingSpec = {
    documentId,
    documentRevision,
    expectedModelFingerprint,
    scenarioId,
    scenarioVersion,
    inputs: [{ stepId: 'step_receive', declId: 'START.payment_request', originTag: 'TxRequest' }],
    outputs: [
      {
        stepId: 'step_settle',
        targetDecl: 'END.settled_payment',
        observedRole: 'output',
        observedOrigins: ['TxRequest'],
        transformFlagField: 'transformed',
        defaultTransformState: 'transformed',
      },
    ],
    transitions: [{ axis: 'payment_status', register: 'PaymentStatus' }],
    observedDimensions: ['control_branch', 'end_to_end_lineage', 'transitions'],
  };
  const boundObservation = bindRuntimeObservation(bindingSpec, {
    runtimeGraph,
    matchResult,
    transitionInstances: transitionResult.instances,
  });
  const observedTransitions: ObservedTransitionWire[] = boundObservation.observedTransitions;

  // 5. Exact-Pin 증거 봉인 (#15, #16)
  const storedVerdict: StoredVerdict = {
    id: 'vrd-pay-001',
    scenario_id: scenarioId,
    trace_id: traceId,
    report: matchVerdict,
    created_at: '2026-11-26T04:00:01.000Z',
  };
  const verdictDigest = await computeVerdictDigest(matchVerdict);
  const semanticPin = resolveSemanticInputPin({
    alias: 'payment.tx',
    concreteEntityId: `payment:${txId}`,
    sourceRevision: 'rev-20261126',
    catalogPin: `weighted-index:addr:${address}`,
  });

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

  // 구버전(1.0.0 vs 1.1.0) 가정 → fail-closed stale 판정 시연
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

  // 6. evidence-flow ProtocolEnvelope(runtime.observation) 브릿지 투영
  const commonBridgeFields = {
    documentId,
    documentRevision,
    expectedModelFingerprint,
    observedModelFingerprint: expectedModelFingerprint,
    semanticPin,
    traceId,
    matchVerdict: matchVerdict.overall_verdict,
    implementationRef: {
      module_path: 'services/payment/routing-pipeline.ts',
      symbol_name: 'runPaymentPipeline',
      commit_or_digest: 'sha256:impl-pay-001',
    },
    observedInputs: boundObservation.observedInputs,
    observedOutputs: boundObservation.observedOutputs,
    observedTransitions: boundObservation.observedTransitions,
    observedDimensions: boundObservation.observedDimensions,
    traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
  };

  const verifiedBridge = buildRuntimeObservationEnvelope({
    ...commonBridgeFields,
    verdictPin: verifiedPin,
  });
  const staleBridge = buildRuntimeObservationEnvelope({
    ...commonBridgeFields,
    verdictPin: stalePin,
  });

  // 7. decision-flow 영향도 & 축 직교성 환류 (#18, #20)
  const decisionSchema = new FlowSchemaBuilder('payment-routing-decision', '결제 라우팅 결정')
    .gate(
      'risk-scoring',
      '위험 등급 판정',
      'evaluate',
      [
        { id: 'low', label: 'Low' },
        { id: 'medium', label: 'Medium' },
        { id: 'high', label: 'High' },
        { id: 'critical', label: 'Critical' },
      ],
      {
        weight: 'core',
        affects: [{ gateId: 'route-selection', kind: 'constrains' }],
      },
    )
    .gate(
      'route-selection',
      '매입사 경로 선택',
      'decide',
      [
        { id: 'primary', label: 'Primary' },
        { id: 'failover', label: 'Failover' },
      ],
      {
        weight: 'structural',
        affects: [{ gateId: 'settlement-policy', kind: 'invalidates' }],
      },
    )
    .gate(
      'settlement-policy',
      '정산 정책 적용',
      'execute',
      [
        { id: 'instant', label: 'Instant' },
        { id: 'hold', label: 'Hold' },
      ],
      { weight: 'tactical' },
    )
    .build();

  const impact = analyzeImpact(decisionSchema, 'route-selection');
  const observedPairs: ObservedPair[] = [
    { a: 'low', b: 'primary' },
    { a: 'low', b: 'primary' },
    { a: 'low', b: 'failover' },
    { a: 'low', b: 'failover' },
    { a: 'medium', b: 'primary' },
    { a: 'medium', b: 'primary' },
    { a: 'medium', b: 'failover' },
    { a: 'medium', b: 'failover' },
  ];
  const contingency = buildContingencyTable(observedPairs);
  const orthogonality = checkOrthogonality('riskTier', 'acquirerRoute', observedPairs);

  const governanceSummary = {
    orthogonalityStatus: orthogonality.status,
    cramersV: orthogonality.cramersV,
    impactedGateIds: [...impact.directlyInvalidated, ...impact.transitivelyInvalidated],
  };

  // 8. 통합 관제 Read-Only 투영
  const verifiedProjection = deriveControlPlaneProjection({
    dataFlowId: documentId,
    documentRevision,
    expectedModelFingerprint,
    declaredObligationCount: 6,
    executionTraceId: traceId,
    scenarioId,
    scenarioVersion,
    matchVerdict: matchVerdict.overall_verdict,
    bridge: verifiedBridge,
    conformanceVerdict: verifiedBridge.status === 'ready' ? 'pass' : 'inconclusive',
    observedTransitions,
    decisionGovernance: governanceSummary,
  });

  const staleBlockedProjection = deriveControlPlaneProjection({
    dataFlowId: documentId,
    documentRevision,
    expectedModelFingerprint,
    declaredObligationCount: 6,
    executionTraceId: traceId,
    scenarioId,
    scenarioVersion,
    matchVerdict: matchVerdict.overall_verdict,
    bridge: staleBridge,
    observedTransitions,
    decisionGovernance: governanceSummary,
  });

  return {
    coordinate: {
      axisNames: ['riskTier', 'acquirerRoute'],
      coords,
      address,
      roundTrip,
    },
    preflight: {
      valid: validStrictPreflight,
      faulty: faultyPreflight,
    },
    matchVerdict,
    observedTransitions,
    verdictDigest,
    verifiedBridge,
    staleBridge,
    governance: {
      impact,
      contingency,
      orthogonality,
    },
    controlPlane: {
      verified: verifiedProjection,
      staleBlocked: staleBlockedProjection,
    },
  };
}

const isMainEntry =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isMainEntry) {
  runPaymentFraudControlPlaneSlice()
    .then((result) => {
      console.log(
        JSON.stringify(
          {
            coordinate: result.coordinate,
            preflightStatus: {
              valid: result.preflight.valid.status,
              faulty: result.preflight.faulty.status,
              faultyCounterexampleSteps: result.preflight.faulty.counterexample?.length ?? 0,
            },
            matchVerdict: result.matchVerdict.overall_verdict,
            observedTransitions: result.observedTransitions,
            verifiedBridgeStatus: result.verifiedBridge.status,
            staleBridgeStatus: result.staleBridge.status,
            controlPlane: result.controlPlane,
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
