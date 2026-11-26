// @def.boundary qa-sdk-engine-system
// @def.doc qa-sdk-engine-system

/**
 * 후보 이분 그래프 생성기.
 *
 * SpecGraph와 RuntimeGraph로부터 식별 필터(E_id) 및 제약 평가(E_valid)를
 * 분리해 인덱스 기반 이분 그래프를 구축한다.
 */

import type {
  ConstraintResult,
  RuntimeGraph,
  RuntimeNode,
  SpecGraph,
  SpecNode,
} from '@qa-sdk/core';
import { evaluateConstraints } from './constraint-evaluator.js';

export interface FailedCandidate {
  readonly runtimeIndex: number;
  readonly constraintResults: ConstraintResult[];
}

export interface CandidateBipartiteGraph {
  readonly specNodes: readonly SpecNode[];
  readonly runtimeNodes: readonly RuntimeNode[];
  /** specIndex → 식별 필터를 통과한 runtimeIndex 목록 (오름차순) */
  readonly idCandidates: readonly (readonly number[])[];
  /** specIndex → 제약까지 모두 통과한 runtimeIndex 목록 (오름차순) */
  readonly validEdges: readonly (readonly number[])[];
  /** specIndex → (runtimeIndex → ConstraintResult[]) */
  readonly validConstraintResults: readonly ReadonlyMap<number, ConstraintResult[]>[];
  /** specIndex → 식별 필터는 통과했으나 제약 평가에 실패한 후보 목록 */
  readonly failedCandidates: readonly (readonly FailedCandidate[])[];
}

export function buildCandidateGraph(spec: SpecGraph, runtime: RuntimeGraph): CandidateBipartiteGraph {
  const specNodes = spec.nodes;
  const runtimeNodes = runtime.nodes;

  const runtimeByEventKey = new Map<string, number[]>();
  for (let rIdx = 0; rIdx < runtimeNodes.length; rIdx++) {
    const key = runtimeNodes[rIdx].event_key;
    let bucket = runtimeByEventKey.get(key);
    if (!bucket) {
      bucket = [];
      runtimeByEventKey.set(key, bucket);
    }
    bucket.push(rIdx);
  }

  const idCandidates: number[][] = [];
  const validEdges: number[][] = [];
  const validConstraintResults: Map<number, ConstraintResult[]>[] = [];
  const failedCandidates: FailedCandidate[][] = [];

  for (const specNode of specNodes) {
    const specIdCandidates: number[] = [];
    const specValidEdges: number[] = [];
    const specValidResults = new Map<number, ConstraintResult[]>();
    const specFailed: FailedCandidate[] = [];

    const bucket = runtimeByEventKey.get(specNode.event_key) ?? [];
    for (const rIdx of bucket) {
      const runtimeNode = runtimeNodes[rIdx];
      if (!matchesIdentity(specNode, runtimeNode)) continue;

      specIdCandidates.push(rIdx);

      if (!specNode.constraints || specNode.constraints.length === 0) {
        specValidEdges.push(rIdx);
        specValidResults.set(rIdx, []);
        continue;
      }

      const results = evaluateConstraints(specNode.constraints, runtimeNode);
      if (results.every((r) => r.passed)) {
        specValidEdges.push(rIdx);
        specValidResults.set(rIdx, results);
      } else {
        specFailed.push({ runtimeIndex: rIdx, constraintResults: results });
      }
    }

    idCandidates.push(specIdCandidates);
    validEdges.push(specValidEdges);
    validConstraintResults.push(specValidResults);
    failedCandidates.push(specFailed);
  }

  return {
    specNodes,
    runtimeNodes,
    idCandidates,
    validEdges,
    validConstraintResults,
    failedCandidates,
  };
}

function matchesIdentity(specNode: SpecNode, runtimeNode: RuntimeNode): boolean {
  if (specNode.event_version && runtimeNode.event_version !== specNode.event_version) {
    return false;
  }
  if (specNode.source && runtimeNode.service_name !== specNode.source) {
    return false;
  }
  if (specNode.record_kind && runtimeNode.record_kind !== specNode.record_kind) {
    return false;
  }
  return true;
}
