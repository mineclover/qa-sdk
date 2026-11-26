// @def.boundary qa-sdk-engine-system
// @def.doc qa-sdk-engine-system

import { describe, expect, it } from 'vitest';
import type { PipeGraph, RuntimeGraph, ScenarioSpec } from '@qa-sdk/core';
import { compileSpec } from '../spec-compiler/compile.js';
import { matchViaPathMatcher } from '../matching/path-matcher-adapter.js';
import { computeVerdict } from '../verdict/compute.js';
import { convertScenarioToPipeGraph } from './scenario-to-pipe.js';
import { deriveScenarioSpecFromPipeGraph, projectPipeGraphToSpecGraph } from './pipe-to-spec.js';

function makeSamplePipeGraph(): PipeGraph {
  return {
    graphId: 'payment-pipe',
    version: '1.0.0',
    description: 'Payment verification pipe graph',
    entryPipeId: 'ingest',
    pipes: [
      {
        pipeId: 'ingest',
        version: '1.0.0',
        trigger: {
          eventKey: 'payment.received',
          entryConditions: [
            { field: 'currency', op: 'eq', value: 'KRW' },
            { field: 'pan', op: 'masked' },
          ],
        },
        flow: {
          kind: 'step',
          facet: 'payment.received',
          timeout: 1500,
          constraints: [{ field: 'payload.amount', op: 'gt', value: 0 }],
        },
      },
      {
        pipeId: 'risk',
        version: '1.0.0',
        trigger: { eventKey: 'payment.scored' },
        flow: {
          kind: 'optional',
          step: { kind: 'step', facet: 'payment.scored' },
        },
      },
      {
        pipeId: 'settle',
        version: '1.0.0',
        trigger: { eventKey: 'payment.settled' },
        flow: { kind: 'step', facet: 'payment.settled' },
      },
    ],
    connections: [
      {
        from: { pipeId: 'ingest', portId: 'out' },
        to: ['risk', 'settle'],
        kind: 'conditional',
      },
      {
        from: 'risk',
        to: { pipeId: 'settle', portId: 'in' },
        kind: 'next',
      },
      {
        from: 'settle',
        to: 'ingest',
        kind: 'feedback',
      },
    ],
  };
}

describe('projectPipeGraphToSpecGraph (TD-005 one-way projection)', () => {
  it('projects PipeGraph into SpecGraph and matches a valid RuntimeGraph via matchViaPathMatcher', () => {
    const pipeGraph = makeSamplePipeGraph();
    const specGraph = projectPipeGraphToSpecGraph(pipeGraph);

    expect(specGraph.scenario_id).toBe('payment-pipe');
    expect(specGraph.version).toBe('1.0.0');
    expect(specGraph.entry_conditions).toEqual([{ field: 'currency', op: 'eq', value: 'KRW' }]);
    expect(specGraph.nodes.find((n) => n.step_id === 'ingest')).toMatchObject({
      kind: 'branch',
      required: true,
      timeout_ms: 1500,
      constraints: [{ field: 'payload.amount', op: 'gt', value: 0 }],
    });
    expect(specGraph.nodes.find((n) => n.step_id === 'risk')).toMatchObject({
      kind: 'optional',
      required: false,
    });
    // feedback loop edge is omitted by default so DAG matching remains acyclic
    expect(specGraph.edges).toEqual([
      { source: 'ingest', target: 'risk', type: 'branch' },
      { source: 'ingest', target: 'settle', type: 'branch' },
      { source: 'risk', target: 'settle', type: 'sequence' },
    ]);

    const runtimeGraph: RuntimeGraph = {
      trace_id: 'trace-pipe-001',
      nodes: [
        {
          id: 'n1',
          log_id: 'l1',
          timestamp: '2026-11-27T00:00:00.000Z',
          record_kind: 'log',
          event_key: 'payment.received',
          event_version: '1.0.0',
          payload: { currency: 'KRW', amount: 12000 },
          payload_masking_applied: true,
          payload_masked_fields: ['pan'],
        },
        {
          id: 'n2',
          log_id: 'l2',
          timestamp: '2026-11-27T00:00:00.050Z',
          record_kind: 'log',
          event_key: 'payment.scored',
          event_version: '1.0.0',
          payload: { risk: 'low' },
          payload_masking_applied: false,
          payload_masked_fields: [],
        },
        {
          id: 'n3',
          log_id: 'l3',
          timestamp: '2026-11-27T00:00:00.100Z',
          record_kind: 'log',
          event_key: 'payment.settled',
          event_version: '1.0.0',
          payload: { status: 'settled' },
          payload_masking_applied: false,
          payload_masked_fields: [],
        },
      ],
      edges: [
        { source: 'n1', target: 'n2', type: 'temporal' },
        { source: 'n2', target: 'n3', type: 'temporal' },
      ],
    };

    const match = matchViaPathMatcher(specGraph, runtimeGraph);
    const verdict = computeVerdict(match, specGraph, runtimeGraph);
    expect(verdict.overall_verdict).toBe('pass');
  });

  it('includes control-loop edges only when includeControlEdges is true', () => {
    const withLoop = projectPipeGraphToSpecGraph(makeSamplePipeGraph(), {
      includeControlEdges: true,
      scenarioId: 'override-id',
      version: '2.0.0',
    });

    expect(withLoop.scenario_id).toBe('override-id');
    expect(withLoop.version).toBe('2.0.0');
    expect(withLoop.edges).toContainEqual({
      source: 'settle',
      target: 'ingest',
      type: 'branch',
    });
  });

  it('roundtrips cleanly with convertScenarioToPipeGraph and compileSpec', () => {
    const scenario: ScenarioSpec = {
      scenario_id: 'order-flow',
      version: '1.0.0',
      domain: 'commerce',
      steps: [
        { id: 's1', event_key: 'order.created', required: true, kind: 'sequence', next: ['s2'] },
        { id: 's2', event_key: 'order.confirmed', required: false, kind: 'optional' },
      ],
    };

    const pipeGraph = convertScenarioToPipeGraph(scenario);
    const derived = deriveScenarioSpecFromPipeGraph(pipeGraph, { domain: 'commerce' });
    const recompiled = compileSpec(derived);
    const direct = projectPipeGraphToSpecGraph(pipeGraph);

    expect(recompiled.nodes).toEqual(direct.nodes);
    expect(recompiled.edges.map((e) => `${e.source}->${e.target}`)).toEqual(
      direct.edges.map((e) => `${e.source}->${e.target}`),
    );
  });
});
