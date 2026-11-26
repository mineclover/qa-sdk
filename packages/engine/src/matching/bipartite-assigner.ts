// @def.boundary qa-sdk-engine-system
// @def.doc qa-sdk-engine-system

/**
 * 2-phase 결정적 Hopcroft–Karp 이분 매칭 할당기.
 *
 * Phase 1: required=true step들의 매칭 수를 최대화한다.
 * Phase 2: Phase 1에서 확보한 required 포화도를 보존하면서
 *          required=false(optional) step들의 매칭을 최대화한다.
 */

import type { CandidateBipartiteGraph } from './candidate-graph.js';

export interface BipartiteAssignment {
  readonly matchSpecToRuntime: Int32Array;
  readonly matchRuntimeToSpec: Int32Array;
  readonly assignedCount: number;
}

export function assignBipartite(graph: CandidateBipartiteGraph): BipartiteAssignment {
  const specCount = graph.specNodes.length;
  const runtimeCount = graph.runtimeNodes.length;

  const matchSpecToRuntime = new Int32Array(specCount).fill(-1);
  const matchRuntimeToSpec = new Int32Array(runtimeCount).fill(-1);
  const dist = new Int32Array(specCount);
  const queue = new Int32Array(specCount);
  const iterPos = new Int32Array(specCount);

  const requiredIndices: number[] = [];
  const optionalIndices: number[] = [];
  for (let i = 0; i < specCount; i++) {
    if (graph.specNodes[i].required) {
      requiredIndices.push(i);
    } else {
      optionalIndices.push(i);
    }
  }

  let assignedCount = 0;

  function bfs(activeSpecIndices: readonly number[]): boolean {
    dist.fill(-1);
    let head = 0;
    let tail = 0;
    let foundAugmenting = false;

    for (const u of activeSpecIndices) {
      if (matchSpecToRuntime[u] === -1) {
        dist[u] = 0;
        queue[tail++] = u;
      }
    }

    while (head < tail) {
      const u = queue[head++];
      const nextDist = dist[u] + 1;
      for (const v of graph.validEdges[u]) {
        const nextU = matchRuntimeToSpec[v];
        if (nextU === -1) {
          foundAugmenting = true;
        } else if (dist[nextU] === -1) {
          dist[nextU] = nextDist;
          queue[tail++] = nextU;
        }
      }
    }

    return foundAugmenting;
  }

  function dfs(u: number): boolean {
    const edges = graph.validEdges[u];
    const targetDist = dist[u] + 1;

    while (iterPos[u] < edges.length) {
      const v = edges[iterPos[u]++];
      const nextU = matchRuntimeToSpec[v];
      if (nextU === -1 || (dist[nextU] === targetDist && dfs(nextU))) {
        matchSpecToRuntime[u] = v;
        matchRuntimeToSpec[v] = u;
        return true;
      }
    }

    dist[u] = -1;
    return false;
  }

  function runHopcroftKarp(activeSpecIndices: readonly number[]): void {
    if (activeSpecIndices.length === 0) return;

    while (bfs(activeSpecIndices)) {
      iterPos.fill(0);
      for (const u of activeSpecIndices) {
        if (matchSpecToRuntime[u] === -1 && dfs(u)) {
          assignedCount++;
        }
      }
    }
  }

  // Phase 1: required step 최대 매칭
  runHopcroftKarp(requiredIndices);
  // Phase 2: required 포화를 깨지 않고 optional step 최대 확장
  runHopcroftKarp(optionalIndices);

  return {
    matchSpecToRuntime,
    matchRuntimeToSpec,
    assignedCount,
  };
}
