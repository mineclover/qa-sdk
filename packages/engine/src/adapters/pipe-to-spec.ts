// @def.boundary qa-sdk-engine-system
// @def.doc qa-sdk-engine-system

/**
 * PipeGraph → SpecGraph 단방향 투영기 (`TD-005`).
 *
 * `PipeGraph`(@qa-sdk/core/pipe-spec)의 런타임 파이프 토폴로지를
 * `matchViaPathMatcher` 및 `RuntimeGraph` 매칭 입력인 `SpecGraph`(@qa-sdk/core/graph)로 투영한다.
 * `SpecGraph`는 `PipeGraph`에 역의존하지 않으며, 기본값으로 비순환 DAG 보존을 위해
 * control-loop(`error` | `compensate` | `feedback`) 엣지는 제외한다.
 */

import type {
  Constraint,
  EntryCondition,
  PipeConnection,
  PipeFlow,
  PipeGraph,
  PipeSpec,
  PortRef,
  ScenarioSpec,
  ScenarioStep,
  SpecEdge,
  SpecEdgeType,
  SpecGraph,
  SpecNode,
  StepConstraint,
  StepKind,
} from '@qa-sdk/core';

export interface PipeToSpecProjectionOptions {
  readonly scenarioId?: string;
  readonly version?: string;
  readonly domain?: string;
  /** `error` / `compensate` / `feedback` 제어 엣지를 `branch` 엣지로 포함할지 여부 (기본값: false). */
  readonly includeControlEdges?: boolean;
}

const CONTROL_LOOP_KINDS: ReadonlySet<PipeConnection['kind']> = new Set([
  'error',
  'compensate',
  'feedback',
]);

function extractEndpointPipeIds(endpoint: string | string[] | PortRef | PortRef[]): string[] {
  const items = Array.isArray(endpoint) ? endpoint : [endpoint];
  return items.map((item) => (typeof item === 'string' ? item : item.pipeId));
}

function unwrapInnerPipeStep(flow: PipeFlow): {
  constraints?: StepConstraint[];
  timeoutMs?: number;
} {
  if (flow.kind === 'step') {
    return {
      ...(flow.constraints?.length ? { constraints: flow.constraints.map(cloneConstraint) } : {}),
      ...(flow.timeout !== undefined ? { timeoutMs: flow.timeout } : {}),
    };
  }
  if (flow.kind === 'optional' && flow.step.kind === 'step') {
    return {
      ...(flow.step.constraints?.length
        ? { constraints: flow.step.constraints.map(cloneConstraint) }
        : {}),
      ...(flow.step.timeout !== undefined ? { timeoutMs: flow.step.timeout } : {}),
    };
  }
  return {};
}

function cloneConstraint(c: Constraint): StepConstraint {
  return {
    field: c.field,
    op: c.op,
    ...(c.value !== undefined ? { value: c.value } : {}),
  };
}

function toEntryConditions(constraints: readonly Constraint[] | undefined): EntryCondition[] {
  if (!constraints?.length) return [];
  const entries: EntryCondition[] = [];
  for (const c of constraints) {
    if (c.op === 'masked') continue;
    entries.push({
      field: c.field,
      op: c.op,
      ...(c.value !== undefined ? { value: c.value } : {}),
    });
  }
  return entries;
}

function buildFilteredConnections(
  graph: PipeGraph,
  includeControlEdges: boolean,
): readonly PipeConnection[] {
  const knownPipes = new Set(graph.pipes.map((p) => p.pipeId));
  return graph.connections.filter((conn) => {
    if (!includeControlEdges && CONTROL_LOOP_KINDS.has(conn.kind)) {
      return false;
    }
    const sources = extractEndpointPipeIds(conn.from);
    const targets = extractEndpointPipeIds(conn.to);
    return (
      sources.some((s) => knownPipes.has(s)) && targets.some((t) => knownPipes.has(t))
    );
  });
}

function resolveStepKind(
  pipe: PipeSpec,
  conditionalSources: ReadonlySet<string>,
): StepKind {
  if (pipe.flow.kind === 'optional') return 'optional';
  if (pipe.flow.kind === 'branch' || conditionalSources.has(pipe.pipeId)) return 'branch';
  return 'sequence';
}

function resolveEdgeType(
  connKind: PipeConnection['kind'],
  targetPipe: PipeSpec | undefined,
): SpecEdgeType {
  if (
    connKind === 'conditional' ||
    connKind === 'error' ||
    connKind === 'compensate' ||
    connKind === 'feedback'
  ) {
    return 'branch';
  }
  if (targetPipe?.flow.kind === 'optional') {
    return 'optional';
  }
  return 'sequence';
}

/**
 * `PipeGraph`를 `SpecGraph`로 단방향 투영한다.
 */
export function projectPipeGraphToSpecGraph(
  graph: PipeGraph,
  options: PipeToSpecProjectionOptions = {},
): SpecGraph {
  const includeControlEdges = options.includeControlEdges ?? false;
  const pipeMap = new Map(graph.pipes.map((p) => [p.pipeId, p]));
  const filteredConnections = buildFilteredConnections(graph, includeControlEdges);

  const conditionalSources = new Set<string>();
  for (const conn of filteredConnections) {
    if (conn.kind === 'conditional') {
      for (const s of extractEndpointPipeIds(conn.from)) {
        conditionalSources.add(s);
      }
    }
  }

  const nodes: SpecNode[] = graph.pipes.map((pipe) => {
    const stepDetails = unwrapInnerPipeStep(pipe.flow);
    return {
      step_id: pipe.pipeId,
      event_key: pipe.trigger.eventKey,
      required: pipe.flow.kind !== 'optional',
      kind: resolveStepKind(pipe, conditionalSources),
      ...(stepDetails.constraints ? { constraints: stepDetails.constraints } : {}),
      ...(stepDetails.timeoutMs !== undefined ? { timeout_ms: stepDetails.timeoutMs } : {}),
    };
  });

  const seenEdges = new Set<string>();
  const edges: SpecEdge[] = [];
  for (const conn of filteredConnections) {
    const sources = extractEndpointPipeIds(conn.from);
    const targets = extractEndpointPipeIds(conn.to);
    for (const source of sources) {
      if (!pipeMap.has(source)) continue;
      for (const target of targets) {
        const targetPipe = pipeMap.get(target);
        if (!targetPipe) continue;
        const type = resolveEdgeType(conn.kind, targetPipe);
        const dedupKey = `${source}=>${target}:${type}`;
        if (seenEdges.has(dedupKey)) continue;
        seenEdges.add(dedupKey);
        edges.push({ source, target, type });
      }
    }
  }

  const entryPipe = pipeMap.get(graph.entryPipeId) ?? graph.pipes[0];
  const entryConditions = toEntryConditions(entryPipe?.trigger.entryConditions);

  return {
    scenario_id: options.scenarioId ?? graph.graphId,
    version: options.version ?? graph.version,
    nodes,
    edges,
    ...(entryConditions.length > 0 ? { entry_conditions: entryConditions } : {}),
  };
}

/**
 * `PipeGraph`에서 호환 `ScenarioSpec` 스냅샷을 파생한다.
 */
export function deriveScenarioSpecFromPipeGraph(
  graph: PipeGraph,
  options: PipeToSpecProjectionOptions = {},
): ScenarioSpec {
  const projected = projectPipeGraphToSpecGraph(graph, options);
  const outgoingMap = new Map<string, string[]>();
  for (const edge of projected.edges) {
    const list = outgoingMap.get(edge.source) ?? [];
    list.push(edge.target);
    outgoingMap.set(edge.source, list);
  }

  const steps: ScenarioStep[] = projected.nodes.map((node) => {
    const next = outgoingMap.get(node.step_id);
    return {
      id: node.step_id,
      event_key: node.event_key,
      required: node.required,
      kind: node.kind,
      ...(node.constraints ? { constraints: node.constraints } : {}),
      ...(node.timeout_ms !== undefined ? { timeout_ms: node.timeout_ms } : {}),
      ...(next && next.length > 0 ? { next } : {}),
    };
  });

  return {
    scenario_id: projected.scenario_id,
    version: projected.version,
    domain: options.domain ?? 'pipe-projection',
    ...(graph.description ? { description: graph.description } : {}),
    ...(projected.entry_conditions ? { entry_conditions: projected.entry_conditions } : {}),
    steps,
  };
}
