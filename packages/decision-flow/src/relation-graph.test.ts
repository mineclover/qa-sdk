// @def.boundary df-analysis-group
import { describe, expect, it } from 'vitest';
import {
  composeBoolean,
  computeCoOccurrenceMatrix,
  createTypedRelationGraph,
  popcountRow,
} from './relation-graph.js';

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function bfsReachable(
  nodeIds: readonly string[],
  edges: readonly { from: string; to: string; kind: string }[],
  startId: string,
  kinds?: readonly string[],
): string[] {
  const adj = new Map<string, string[]>();
  const validIds = new Set(nodeIds);
  for (const id of nodeIds) adj.set(id, []);
  for (const e of edges) {
    if (!validIds.has(e.from) || !validIds.has(e.to)) continue;
    if (kinds && !kinds.includes(e.kind)) continue;
    adj.get(e.from)?.push(e.to);
  }

  const visited = new Set<string>();
  const queue = [startId];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur === undefined) break;
    for (const next of adj.get(cur) ?? []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return nodeIds.filter((id) => visited.has(id));
}

describe('TypedRelationGraph', () => {
  it('filters unregistered targets, deduplicates edges, and separates edge kinds', () => {
    const graph = createTypedRelationGraph(
      ['g1', 'g2', 'g3'],
      [
        { from: 'g1', to: 'g2', kind: 'invalidates' },
        { from: 'g1', to: 'g2', kind: 'invalidates' },
        { from: 'g1', to: 'missing', kind: 'invalidates' },
        { from: 'g2', to: 'g3', kind: 'constrains' },
      ],
    );

    expect(graph.edges).toHaveLength(2);
    expect(graph.directTargets('g1')).toEqual(['g2']);
    expect(graph.reachableFrom('g1')).toEqual(['g2', 'g3']);
    expect(graph.reachableFrom('g1', ['invalidates'])).toEqual(['g2']);
    expect(graph.directDependents('g3')).toEqual(['g2']);
  });

  it('preserves cycle and self-loop non-empty reachability semantics', () => {
    const graph = createTypedRelationGraph(
      ['a', 'b', 'c', 'd'],
      [
        { from: 'a', to: 'b', kind: 'invalidates' },
        { from: 'b', to: 'a', kind: 'invalidates' },
        { from: 'c', to: 'c', kind: 'invalidates' },
      ],
    );

    // a -> b -> a 순환이므로 a 자기 자신이 도달 가능 집합에 포함됨
    expect(graph.reachableFrom('a')).toEqual(['a', 'b']);
    // self-loop c -> c
    expect(graph.reachableFrom('c')).toEqual(['c']);
    // d는 self-loop도 순환도 없으므로 빈 집합
    expect(graph.reachableFrom('d')).toEqual([]);
  });

  it('computes multi-word boolean matrix composition R o S (>32 nodes)', () => {
    const r = createTypedRelationGraph(
      ['n0', 'n1', 'n35'],
      [
        { from: 'n0', to: 'n1', kind: 'enables' },
        { from: 'n0', to: 'n35', kind: 'enables' },
      ],
    );
    // 40열 크기의 R(3x40), S(40x40) 구성
    const words = 2;
    const left = new Uint32Array(3 * words);
    left[0] |= 1 << 1; // row 0 -> col 1
    left[1] |= 1 << (35 - 32); // row 0 -> col 35

    const right = new Uint32Array(40 * words);
    right[1 * words + 0] |= 1 << 4; // 1 -> 4
    right[35 * words + 1] |= 1 << (39 - 32); // 35 -> 39

    const composed = composeBoolean(left, right, 3, 40, 40);
    expect(popcountRow(composed, 0, words)).toBe(2);
    expect((composed[0] & (1 << 4)) !== 0).toBe(true);
    expect((composed[1] & (1 << (39 - 32))) !== 0).toBe(true);
    expect(r.wordsPerRow).toBe(1);
  });

  it('aggregates category co-occurrence matrix X^T X', () => {
    const matrix = computeCoOccurrenceMatrix(
      [
        { rowIdx: 0, colIdx: 1 },
        { rowIdx: 0, colIdx: 1 },
        { rowIdx: 1, colIdx: 0 },
        { rowIdx: -1, colIdx: 0 },
      ],
      2,
      2,
    );
    expect(Array.from(matrix)).toEqual([0, 2, 1, 0]);
  });

  it('matches reference BFS oracle across 50 seeded random graphs (DAG and cyclic, 2..45 nodes)', () => {
    const rand = createPrng(20261126);
    const kinds = ['invalidates', 'constrains', 'enables'] as const;

    for (let trial = 0; trial < 50; trial++) {
      const n = 2 + Math.floor(rand() * 44);
      const nodeIds = Array.from({ length: n }, (_, i) => `g_${i}`);
      const density = 0.05 + rand() * 0.25;
      const rawEdges: { from: string; to: string; kind: (typeof kinds)[number] }[] = [];

      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          if (rand() < density) {
            rawEdges.push({
              from: nodeIds[i],
              to: nodeIds[j],
              kind: kinds[Math.floor(rand() * kinds.length)],
            });
          }
        }
      }

      const graph = createTypedRelationGraph(nodeIds, rawEdges);

      for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 5))) {
        const id = nodeIds[i];
        expect(graph.reachableFrom(id)).toEqual(bfsReachable(nodeIds, rawEdges, id));
        expect(graph.reachableFrom(id, ['invalidates'])).toEqual(
          bfsReachable(nodeIds, rawEdges, id, ['invalidates']),
        );
      }
    }
  });
});
