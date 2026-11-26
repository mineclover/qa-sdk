// @def.boundary qa-sdk-engine-system
// @def.doc qa-sdk-engine-system

/**
 * 실패 진단 선택기.
 *
 * 전역 유효 할당이 완료된 뒤 미할당된 spec step에 한해
 * 미사용 실패 후보의 ConstraintResult를 연결한다.
 * 유효 할당이 차지한 runtime 노드는 절대 선점하지 않는다.
 */

import type { ConstraintResult } from '@qa-sdk/core';
import type { CandidateBipartiteGraph } from './candidate-graph.js';
import type { BipartiteAssignment } from './bipartite-assigner.js';

export interface FailureDiagnostic {
  readonly specIndex: number;
  readonly runtimeIndex: number;
  readonly constraintResults: ConstraintResult[];
}

export function selectFailureDiagnostics(
  graph: CandidateBipartiteGraph,
  assignment: BipartiteAssignment,
): ReadonlyMap<number, FailureDiagnostic> {
  const claimedRuntime = new Uint8Array(graph.runtimeNodes.length);
  for (let rIdx = 0; rIdx < graph.runtimeNodes.length; rIdx++) {
    if (assignment.matchRuntimeToSpec[rIdx] !== -1) {
      claimedRuntime[rIdx] = 1;
    }
  }

  const diagnostics = new Map<number, FailureDiagnostic>();

  for (let sIdx = 0; sIdx < graph.specNodes.length; sIdx++) {
    if (assignment.matchSpecToRuntime[sIdx] !== -1) continue;

    for (const candidate of graph.failedCandidates[sIdx]) {
      if (claimedRuntime[candidate.runtimeIndex] === 1) continue;

      claimedRuntime[candidate.runtimeIndex] = 1;
      diagnostics.set(sIdx, {
        specIndex: sIdx,
        runtimeIndex: candidate.runtimeIndex,
        constraintResults: candidate.constraintResults,
      });
      break;
    }
  }

  return diagnostics;
}
