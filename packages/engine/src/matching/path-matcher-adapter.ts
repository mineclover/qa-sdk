// @def.boundary qa-sdk-engine-system
// @def.doc qa-sdk-engine-system

/**
 * PathMatcher 기반 매칭 엔진.
 *
 * candidate-graph → bipartite-assigner → diagnostic-selector 파이프라인으로
 * SpecGraph + RuntimeGraph를 PipeGraph + RunResult로 변환해 matchPath를 호출하고,
 * 결과를 MatchResult로 역변환한다.
 */

import type {
  ExecutedStep,
  MatchResult,
  OrderingViolation,
  PipeGraph,
  RunResult,
  RuntimeGraph,
  RuntimeNode,
  SpecGraph,
  StepMatch,
} from '@qa-sdk/core';
import { matchPath } from '@qa-sdk/core';
import { buildCandidateGraph } from './candidate-graph.js';
import { assignBipartite } from './bipartite-assigner.js';
import { selectFailureDiagnostics } from './diagnostic-selector.js';

// ── 공개 API ──────────────────────────────────────────

/**
 * PathMatcher를 통해 MatchResult를 생성한다.
 * SpecGraph + RuntimeGraph를 받아 MatchResult를 반환한다.
 */
export function matchViaPathMatcher(spec: SpecGraph, runtime: RuntimeGraph): MatchResult {
  // 빈 spec — 모든 runtime node가 unmatched
  if (spec.nodes.length === 0) {
    return {
      scenario_id: spec.scenario_id,
      trace_id: runtime.trace_id,
      step_matches: [],
      missing_steps: [],
      unmatched_nodes: runtime.nodes.map((n) => n.id),
      ordering_violations: [],
    };
  }

  const { pipeGraph, runResult, stepNodeMap, constraintResultMap } = adaptInputs(spec, runtime);

  const pathMatch = matchPath(runResult, pipeGraph);
  const errorPipeIds = new Set(pathMatch.errorSteps.map((s) => s.pipeId));
  const missingPipeIds = new Set(pathMatch.missingPipes);

  const stepMatches: StepMatch[] = spec.nodes.map((specNode) => {
    const nodeId = stepNodeMap.get(specNode.step_id);

    if (errorPipeIds.has(specNode.step_id)) {
      return {
        step_id: specNode.step_id,
        matched_node_id: nodeId,
        verdict: 'fail' as const,
        constraint_results: constraintResultMap.get(specNode.step_id) ?? [],
      };
    }

    if (!missingPipeIds.has(specNode.step_id) && nodeId) {
      return {
        step_id: specNode.step_id,
        matched_node_id: nodeId,
        verdict: 'pass' as const,
        constraint_results: constraintResultMap.get(specNode.step_id) ?? [],
      };
    }

    return {
      step_id: specNode.step_id,
      verdict: (specNode.required ? 'fail' : 'warn') as 'fail' | 'warn',
      constraint_results: [],
    };
  });

  const orderingViolations = detectOrderingViolations(spec, stepMatches, runtime);
  const matchedNodeIds = new Set(stepNodeMap.values());
  const unmatchedNodes = runtime.nodes.filter((n) => !matchedNodeIds.has(n.id)).map((n) => n.id);

  return {
    scenario_id: spec.scenario_id,
    trace_id: runtime.trace_id,
    step_matches: stepMatches,
    missing_steps: pathMatch.missingPipes,
    unmatched_nodes: unmatchedNodes,
    ordering_violations: orderingViolations,
  };
}

// ── 내부 구현 ─────────────────────────────────────────

interface AdaptResult {
  pipeGraph: PipeGraph;
  runResult: RunResult;
  /** pipeId → matched nodeId */
  stepNodeMap: Map<string, string>;
  /** pipeId → constraint_results (pass 또는 fail) */
  constraintResultMap: Map<string, StepMatch['constraint_results']>;
}

function adaptInputs(spec: SpecGraph, runtime: RuntimeGraph): AdaptResult {
  // SpecGraph → PipeGraph
  // edges가 없으면 순차 연결 생성 (PathMatcher의 reachability BFS가 모든 노드를 커버하도록)
  const connections =
    spec.edges.length > 0
      ? spec.edges.map((e) => ({ from: e.source, to: e.target, kind: 'next' as const }))
      : spec.nodes.slice(0, -1).map((n, i) => ({
          from: n.step_id,
          to: spec.nodes[i + 1].step_id,
          kind: 'next' as const,
        }));

  const pipeGraph: PipeGraph = {
    graphId: spec.scenario_id,
    version: spec.version,
    pipes: spec.nodes.map((node) => ({
      pipeId: node.step_id,
      version: 'v1',
      trigger: { eventKey: node.event_key },
      flow: { kind: 'step' as const, facet: node.step_id },
    })),
    connections,
    entryPipeId: spec.nodes[0]?.step_id ?? '',
  };

  const graph = buildCandidateGraph(spec, runtime);
  const assignment = assignBipartite(graph);
  const diagnostics = selectFailureDiagnostics(graph, assignment);

  const executedSteps: ExecutedStep[] = [];
  const stepNodeMap = new Map<string, string>();
  const constraintResultMap = new Map<string, StepMatch['constraint_results']>();

  for (let sIdx = 0; sIdx < spec.nodes.length; sIdx++) {
    const specNode = spec.nodes[sIdx];
    const rIdx = assignment.matchSpecToRuntime[sIdx];

    if (rIdx !== -1) {
      const runtimeNode = runtime.nodes[rIdx];
      stepNodeMap.set(specNode.step_id, runtimeNode.id);
      const results = graph.validConstraintResults[sIdx].get(rIdx);
      if (results && results.length > 0) {
        constraintResultMap.set(specNode.step_id, results);
      }
      executedSteps.push(buildStep(specNode.step_id, runtimeNode, 'ok'));
      continue;
    }

    const diag = diagnostics.get(sIdx);
    if (diag) {
      const runtimeNode = runtime.nodes[diag.runtimeIndex];
      stepNodeMap.set(specNode.step_id, runtimeNode.id);
      constraintResultMap.set(specNode.step_id, diag.constraintResults);
      const errorStep = buildStep(specNode.step_id, runtimeNode, 'error');
      errorStep.error = {
        code: 'CONSTRAINT_FAIL',
        message: 'constraint evaluation failed',
        retryable: false,
      };
      executedSteps.push(errorStep);
    }
    // 유효 할당과 실패 진단 모두 없는 경우 executedSteps 미포함 → PathMatcher가 missingPipes로 탐지
  }

  const runResult: RunResult = {
    steps: executedSteps,
    producedEvents: [],
    errors: [],
    finalContext: {},
    duration: 0,
    status: 'complete',
  };

  return { pipeGraph, runResult, stepNodeMap, constraintResultMap };
}

function buildStep(
  pipeId: string,
  node: RuntimeNode,
  status: ExecutedStep['status'],
): ExecutedStep {
  return {
    pipeId,
    flowPath: node.event_key,
    kind: 'step',
    facet: pipeId,
    input: (node as RuntimeNode & { payload?: unknown }).payload ?? null,
    output: null,
    status,
    duration: 0,
    timestamp: node.timestamp,
  };
}

function detectOrderingViolations(
  spec: SpecGraph,
  stepMatches: StepMatch[],
  runtime: RuntimeGraph,
): OrderingViolation[] {
  const runtimeById = new Map<string, RuntimeNode>();
  for (const node of runtime.nodes) {
    runtimeById.set(node.id, node);
  }

  const nodeByStepId = new Map<string, RuntimeNode>();
  for (const sm of stepMatches) {
    if (!sm.matched_node_id) continue;
    const node = runtimeById.get(sm.matched_node_id);
    if (node) nodeByStepId.set(sm.step_id, node);
  }

  const violations: OrderingViolation[] = [];
  for (const edge of spec.edges) {
    if (edge.type !== 'sequence') continue;
    const predecessorNode = nodeByStepId.get(edge.source);
    const targetNode = nodeByStepId.get(edge.target);
    if (!predecessorNode || !targetNode) continue;
    if (new Date(targetNode.timestamp).getTime() <= new Date(predecessorNode.timestamp).getTime()) {
      violations.push({
        step_id: edge.target,
        should_follow: edge.source,
        actual_timestamp: targetNode.timestamp,
        predecessor_timestamp: predecessorNode.timestamp,
      });
    }
  }
  return violations;
}
