// @def.boundary qa-sdk-engine-system
// @def.doc qa-sdk-engine-system

import { describe, expect, it } from 'vitest';
import type { RuntimeGraph, RuntimeNode, SpecGraph, SpecNode } from '@qa-sdk/core';
import { buildCandidateGraph, type CandidateBipartiteGraph } from './candidate-graph.js';
import { assignBipartite } from './bipartite-assigner.js';

function specNode(stepId: string, overrides: Partial<Omit<SpecNode, 'step_id'>> = {}): SpecNode {
  return {
    step_id: stepId,
    event_key: 'ev.default',
    required: true,
    kind: 'sequence',
    ...overrides,
  };
}

function runtimeNode(id: string, overrides: Partial<RuntimeNode> = {}): RuntimeNode {
  return {
    id,
    log_id: `log_${id}`,
    timestamp: '2026-11-26T00:00:00.000Z',
    record_kind: 'log',
    event_key: 'ev.default',
    event_version: '001',
    payload: {},
    payload_masking_applied: false,
    payload_masked_fields: [],
    ...overrides,
  };
}

function buildGraph(nodes: SpecNode[], rNodes: RuntimeNode[]): CandidateBipartiteGraph {
  const spec: SpecGraph = { scenario_id: 'sc', version: '1.0.0', nodes, edges: [] };
  const runtime: RuntimeGraph = { trace_id: 'tr', nodes: rNodes, edges: [] };
  return buildCandidateGraph(spec, runtime);
}

/** 테스트 전용 소규모 완전 탐색 Oracle: (requiredMatched, totalMatched) 사전식 최댓값 */
function exhaustiveOracle(graph: CandidateBipartiteGraph): [number, number] {
  const specCount = graph.specNodes.length;
  const usedRuntime = new Uint8Array(graph.runtimeNodes.length);
  let bestRequired = -1;
  let bestTotal = -1;

  function dfs(sIdx: number, reqCount: number, totalCount: number): void {
    const remainingReq = countRemainingRequired(graph.specNodes, sIdx);
    const remainingTotal = specCount - sIdx;
    if (reqCount + remainingReq < bestRequired) return;
    if (reqCount + remainingReq === bestRequired && totalCount + remainingTotal <= bestTotal) {
      return;
    }

    if (sIdx === specCount) {
      if (
        reqCount > bestRequired ||
        (reqCount === bestRequired && totalCount > bestTotal)
      ) {
        bestRequired = reqCount;
        bestTotal = totalCount;
      }
      return;
    }

    const isRequired = graph.specNodes[sIdx].required;
    for (const rIdx of graph.validEdges[sIdx]) {
      if (usedRuntime[rIdx] === 1) continue;
      usedRuntime[rIdx] = 1;
      dfs(sIdx + 1, reqCount + (isRequired ? 1 : 0), totalCount + 1);
      usedRuntime[rIdx] = 0;
    }

    // 미할당 분기
    dfs(sIdx + 1, reqCount, totalCount);
  }

  dfs(0, 0, 0);
  return [bestRequired, bestTotal];
}

function countRemainingRequired(specNodes: readonly SpecNode[], fromIndex: number): number {
  let count = 0;
  for (let i = fromIndex; i < specNodes.length; i++) {
    if (specNodes[i].required) count++;
  }
  return count;
}

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('assignBipartite', () => {
  it('resolves #19 static counterexample globally (S1->R2, S2->R1)', () => {
    const graph = buildGraph(
      [
        specNode('s1', { event_key: 'ev.shared', required: true }),
        specNode('s2', { event_key: 'ev.shared', source: 'service-a', required: true }),
      ],
      [
        runtimeNode('r1', { event_key: 'ev.shared', service_name: 'service-a' }),
        runtimeNode('r2', { event_key: 'ev.shared', service_name: 'service-b' }),
      ],
    );

    const assignment = assignBipartite(graph);
    expect(Array.from(assignment.matchSpecToRuntime)).toEqual([1, 0]);
    expect(assignment.assignedCount).toBe(2);
  });

  it('prioritizes required step over earlier optional step competing for single node', () => {
    const graph = buildGraph(
      [
        specNode('s_opt', { required: false }),
        specNode('s_req', { required: true }),
      ],
      [runtimeNode('r0')],
    );

    const assignment = assignBipartite(graph);
    expect(Array.from(assignment.matchSpecToRuntime)).toEqual([-1, 0]);
    expect(assignment.assignedCount).toBe(1);
  });

  it('finds augmenting path of length >= 3 across chain dependencies', () => {
    // s0: {r0, r1}, s1: {r1, r2}, s2: {r2, r3}, s3: {r0}
    const graph = buildGraph(
      [
        specNode('s0', { source: 'svc0', constraints: [{ field: 'payload.tag', op: 'contains', value: 'A' }] }),
        specNode('s1', { source: 'svc0', constraints: [{ field: 'payload.tag', op: 'contains', value: 'B' }] }),
        specNode('s2', { source: 'svc0', constraints: [{ field: 'payload.tag', op: 'contains', value: 'C' }] }),
        specNode('s3', { source: 'svc0', constraints: [{ field: 'payload.tag', op: 'contains', value: 'D' }] }),
      ],
      [
        runtimeNode('r0', { service_name: 'svc0', payload: { tag: 'AD' } }),
        runtimeNode('r1', { service_name: 'svc0', payload: { tag: 'AB' } }),
        runtimeNode('r2', { service_name: 'svc0', payload: { tag: 'BC' } }),
        runtimeNode('r3', { service_name: 'svc0', payload: { tag: 'C' } }),
      ],
    );

    const assignment = assignBipartite(graph);
    expect(assignment.assignedCount).toBe(4);
    expect(Array.from(assignment.matchSpecToRuntime)).toEqual([1, 2, 3, 0]);
  });

  it('reassigns Phase 1 required match during Phase 2 to accommodate optional step', () => {
    // s0 (required) -> {r0, r1}, s1 (optional) -> {r0}
    // Phase 1 picks s0->r0; Phase 2 must augment s1->r0->s0->r1
    const graph = buildGraph(
      [
        specNode('s0', { required: true }),
        specNode('s1', { required: false, constraints: [{ field: 'payload.onlyR0', op: 'eq', value: true }] }),
      ],
      [
        runtimeNode('r0', { payload: { onlyR0: true } }),
        runtimeNode('r1', { payload: { onlyR0: false } }),
      ],
    );

    const assignment = assignBipartite(graph);
    expect(Array.from(assignment.matchSpecToRuntime)).toEqual([1, 0]);
    expect(assignment.assignedCount).toBe(2);
  });

  it('is strictly deterministic across repeated invocations', () => {
    const graph = buildGraph(
      [
        specNode('s0', { required: true }),
        specNode('s1', { required: false }),
        specNode('s2', { required: true }),
      ],
      [runtimeNode('r0'), runtimeNode('r1'), runtimeNode('r2')],
    );

    const first = Array.from(assignBipartite(graph).matchSpecToRuntime);
    for (let run = 0; run < 10; run++) {
      expect(Array.from(assignBipartite(graph).matchSpecToRuntime)).toEqual(first);
    }
  });

  it('matches exhaustiveOracle optimality across 120 seeded random bipartite graphs', () => {
    const rand = createPrng(20261126);

    for (let trial = 0; trial < 120; trial++) {
      const sCount = 1 + Math.floor(rand() * 6);
      const rCount = 1 + Math.floor(rand() * 6);
      const density = 0.2 + rand() * 0.6;

      const rNodes: RuntimeNode[] = [];
      for (let r = 0; r < rCount; r++) {
        rNodes.push(runtimeNode(`r${r}`, { payload: { idx: r } }));
      }

      const sNodes: SpecNode[] = [];
      const allowedSets: Set<number>[] = [];
      for (let s = 0; s < sCount; s++) {
        const allowed = new Set<number>();
        for (let r = 0; r < rCount; r++) {
          if (rand() < density) allowed.add(r);
        }
        allowedSets.push(allowed);
        sNodes.push(
          specNode(`s${s}`, {
            required: rand() < 0.6,
            constraints: [
              {
                field: 'payload.idx',
                op: 'gt',
                value: -1,
              },
            ],
          }),
        );
      }

      // CandidateBipartiteGraph를 임의 이분 간선 구조로 직접 구성
      const validEdges = allowedSets.map((set) => [...set].sort((a, b) => a - b));
      const graph: CandidateBipartiteGraph = {
        specNodes: sNodes,
        runtimeNodes: rNodes,
        idCandidates: validEdges,
        validEdges,
        validConstraintResults: validEdges.map((edges) => {
          const map = new Map<number, []>();
          for (const r of edges) map.set(r, []);
          return map;
        }),
        failedCandidates: sNodes.map(() => []),
      };

      const assignment = assignBipartite(graph);
      const [oracleReq, oracleTotal] = exhaustiveOracle(graph);

      let actualReq = 0;
      let actualTotal = 0;
      const seenRuntime = new Set<number>();

      for (let s = 0; s < sCount; s++) {
        const r = assignment.matchSpecToRuntime[s];
        if (r === -1) continue;
        expect(validEdges[s]).toContain(r);
        expect(assignment.matchRuntimeToSpec[r]).toBe(s);
        expect(seenRuntime.has(r)).toBe(false);
        seenRuntime.add(r);
        actualTotal++;
        if (sNodes[s].required) actualReq++;
      }

      expect(assignment.assignedCount).toBe(actualTotal);
      expect(actualReq).toBe(oracleReq);
      expect(actualTotal).toBe(oracleTotal);
    }
  });
});
