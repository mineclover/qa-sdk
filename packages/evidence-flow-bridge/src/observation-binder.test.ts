// @def.boundary evidence-flow-observation-bridge
// @def.doc evidence-flow-observation-bridge

import { describe, expect, it } from 'vitest';
import type { MatchResult, RuntimeGraph } from '@qa-sdk/core';
import { bindRuntimeObservation, type ObservationBindingSpec } from './observation-binder.js';

const SPEC: ObservationBindingSpec = {
  documentId: 'payment-fsm-routing',
  documentRevision: 1,
  expectedModelFingerprint: 'sha256:fp',
  scenarioId: 'sc-payment-fsm',
  scenarioVersion: '1.0.0',
  inputs: [{ stepId: 'step_receive', declId: 'payment_request', originTag: 'TxRequest' }],
  outputs: [
    {
      stepId: 'step_settle',
      targetDecl: 'PaymentFsmPipeline.egress.settled_payment',
      egressId: 'settled_payment',
      observedRole: 'output',
      observedOrigins: ['TxRequest'],
      transformFlagField: 'transformed',
    },
  ],
  transitions: [{ axis: 'payment_status', register: 'Payment.status' }],
  observedDimensions: ['transitions', 'lineage', 'boundary'],
};

const RUNTIME_GRAPH: RuntimeGraph = {
  trace_id: 'trace-1',
  nodes: [
    {
      id: 'rt_1',
      log_id: 'l1',
      timestamp: '2026-11-26T00:00:00.000Z',
      record_kind: 'log',
      event_key: 'payment.received',
      event_version: '001',
      payload: {},
      payload_masking_applied: false,
      payload_masked_fields: [],
    },
    {
      id: 'rt_2',
      log_id: 'l2',
      timestamp: '2026-11-26T00:00:01.000Z',
      record_kind: 'log',
      event_key: 'primary_gw.settled',
      event_version: '001',
      payload: { transformed: true },
      payload_masking_applied: false,
      payload_masked_fields: [],
    },
  ],
  edges: [],
};

describe('observation-binder', () => {
  it('통과된 매칭 노드와 TransitionInstance를 명시적 스펙으로 바인딩한다', () => {
    const matchResult: MatchResult = {
      scenario_id: 'sc-payment-fsm',
      trace_id: 'trace-1',
      step_matches: [
        { step_id: 'step_receive', matched_node_id: 'rt_1', verdict: 'pass', constraint_results: [] },
        { step_id: 'step_settle', matched_node_id: 'rt_2', verdict: 'pass', constraint_results: [] },
      ],
      missing_steps: [],
      unmatched_nodes: [],
      ordering_violations: [],
    };

    const bound = bindRuntimeObservation(SPEC, {
      runtimeGraph: RUNTIME_GRAPH,
      matchResult,
      transitionInstances: [
        {
          resource_id: 'tx-001',
          input_snapshot: { payment_status: 'received' },
          output_snapshot: { payment_status: 'scored' },
        },
        {
          resource_id: 'tx-001',
          input_snapshot: { payment_status: 'authorized' },
          output_snapshot: { payment_status: 'settled' },
        },
      ],
    });

    expect(bound.observedInputs).toEqual([{ decl_id: 'payment_request', origin_tag: 'TxRequest' }]);
    expect(bound.observedOutputs).toEqual([
      {
        target_decl: 'PaymentFsmPipeline.egress.settled_payment',
        egress_id: 'settled_payment',
        observed_role: 'output',
        observed_origins: ['TxRequest'],
        transform_states: { TxRequest: 'transformed' },
      },
    ]);
    expect(bound.observedTransitions).toEqual([
      { register: 'Payment.status', instance_id: 'tx-001', from: 'received', to: 'scored' },
      { register: 'Payment.status', instance_id: 'tx-001', from: 'authorized', to: 'settled' },
    ]);
    expect(bound.observedDimensions).toEqual(['boundary', 'lineage', 'transitions']);
  });

  it('실패 진단으로 연결된 step_match는 정상 관측에서 배제하고 transformed:false는 untouched로 기록한다', () => {
    const failedGraph: RuntimeGraph = {
      ...RUNTIME_GRAPH,
      nodes: [
        RUNTIME_GRAPH.nodes[0],
        { ...RUNTIME_GRAPH.nodes[1], payload: { transformed: false } },
      ],
    };
    const matchResult: MatchResult = {
      scenario_id: 'sc-payment-fsm',
      trace_id: 'trace-1',
      step_matches: [
        { step_id: 'step_receive', matched_node_id: 'rt_1', verdict: 'fail', constraint_results: [] },
        { step_id: 'step_settle', matched_node_id: 'rt_2', verdict: 'pass', constraint_results: [] },
      ],
      missing_steps: [],
      unmatched_nodes: [],
      ordering_violations: [],
    };

    const bound = bindRuntimeObservation(SPEC, {
      runtimeGraph: failedGraph,
      matchResult,
    });

    expect(bound.observedInputs).toEqual([]);
    expect(bound.observedOutputs[0]?.transform_states).toEqual({ TxRequest: 'untouched' });
  });
});
