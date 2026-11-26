// @def.boundary evidence-flow-observation-bridge
// @def.doc evidence-flow-observation-bridge

/**
 * Explicit Observation Binding Spec & Binder.
 *
 * Rust `obligations` 목록을 역참조하여 관측을 조립하는 동어반복을 차단하고,
 * `ScenarioStep / event_key ↔ Flow decl_id / egress_id / @register` 매핑 스펙을 통해
 * 통과한 런타임 노드와 상태 전이 기록만 `RuntimeObservation`으로 투영한다.
 */

import type { MatchResult, RuntimeGraph, RuntimeNode } from '@qa-sdk/core';
import type {
  EgressRoleWire,
  ObservationDimensionWire,
  ObservedInputWire,
  ObservedOutputWire,
  ObservedTransitionWire,
  TransformStateWire,
} from './runtime-observation-bridge.js';

export interface ObservationInputBinding {
  readonly stepId?: string;
  readonly eventKey?: string;
  readonly declId: string;
  readonly originTag: string;
}

export interface ObservationOutputBinding {
  readonly stepId?: string;
  readonly eventKey?: string;
  readonly targetDecl: string;
  readonly egressId?: string;
  readonly observedRole: EgressRoleWire;
  readonly observedOrigins: readonly string[];
  readonly transformFlagField?: string;
  readonly defaultTransformState?: TransformStateWire;
}

export interface ObservationTransitionBinding {
  readonly axis: string;
  readonly register: string;
}

export interface ObservationBindingSpec {
  readonly documentId: string;
  readonly documentRevision: number;
  readonly expectedModelFingerprint: string;
  readonly scenarioId: string;
  readonly scenarioVersion: string;
  readonly inputs: readonly ObservationInputBinding[];
  readonly outputs: readonly ObservationOutputBinding[];
  readonly transitions: readonly ObservationTransitionBinding[];
  readonly observedDimensions: readonly ObservationDimensionWire[];
}

export interface TransitionSnapshotRecord {
  readonly resource_id: string;
  readonly input_snapshot: Readonly<Record<string, string | undefined>>;
  readonly output_snapshot: Readonly<Record<string, string | undefined>>;
}

export interface BoundRuntimeObservation {
  readonly observedInputs: readonly ObservedInputWire[];
  readonly observedOutputs: readonly ObservedOutputWire[];
  readonly observedTransitions: readonly ObservedTransitionWire[];
  readonly observedDimensions: readonly ObservationDimensionWire[];
}

function findMatchedRuntimeNode(
  binding: { readonly stepId?: string; readonly eventKey?: string },
  passedByStepId: ReadonlyMap<string, RuntimeNode>,
  passedByEventKey: ReadonlyMap<string, RuntimeNode>,
): RuntimeNode | undefined {
  if (binding.stepId) {
    const byStep = passedByStepId.get(binding.stepId);
    if (byStep) return byStep;
  }
  if (binding.eventKey) {
    return passedByEventKey.get(binding.eventKey);
  }
  return undefined;
}

function resolveTransformStates(
  binding: ObservationOutputBinding,
  node: RuntimeNode,
): Record<string, TransformStateWire> {
  const payload =
    node.payload !== null && typeof node.payload === 'object'
      ? (node.payload as Record<string, unknown>)
      : undefined;
  let state: TransformStateWire = binding.defaultTransformState ?? 'transformed';
  if (binding.transformFlagField && payload && binding.transformFlagField in payload) {
    state = payload[binding.transformFlagField] === false ? 'untouched' : 'transformed';
  }
  const states: Record<string, TransformStateWire> = {};
  for (const origin of binding.observedOrigins) {
    states[origin] = state;
  }
  return states;
}

/**
 * 명시적 `ObservationBindingSpec`을 사용해 통과된 매칭 결과와 상태 전이 기록을 `RuntimeObservation` 필드로 바인딩한다.
 */
export function bindRuntimeObservation(
  spec: ObservationBindingSpec,
  observed: {
    readonly runtimeGraph: RuntimeGraph;
    readonly matchResult: MatchResult;
    readonly transitionInstances?: readonly TransitionSnapshotRecord[];
  },
): BoundRuntimeObservation {
  const nodeById = new Map(observed.runtimeGraph.nodes.map((node) => [node.id, node] as const));
  const passedByStepId = new Map<string, RuntimeNode>();
  const passedByEventKey = new Map<string, RuntimeNode>();

  for (const stepMatch of observed.matchResult.step_matches) {
    if (stepMatch.verdict !== 'pass' || !stepMatch.matched_node_id) {
      continue;
    }
    const node = nodeById.get(stepMatch.matched_node_id);
    if (!node) continue;
    passedByStepId.set(stepMatch.step_id, node);
    if (!passedByEventKey.has(node.event_key)) {
      passedByEventKey.set(node.event_key, node);
    }
  }

  const observedInputs: ObservedInputWire[] = [];
  for (const binding of spec.inputs) {
    if (findMatchedRuntimeNode(binding, passedByStepId, passedByEventKey)) {
      observedInputs.push({
        decl_id: binding.declId,
        origin_tag: binding.originTag,
      });
    }
  }

  const observedOutputs: ObservedOutputWire[] = [];
  for (const binding of spec.outputs) {
    const node = findMatchedRuntimeNode(binding, passedByStepId, passedByEventKey);
    if (!node) continue;
    observedOutputs.push({
      target_decl: binding.targetDecl,
      ...(binding.egressId ? { egress_id: binding.egressId } : {}),
      observed_role: binding.observedRole,
      observed_origins: [...binding.observedOrigins],
      transform_states: resolveTransformStates(binding, node),
    });
  }

  const observedTransitions: ObservedTransitionWire[] = [];
  for (const instance of observed.transitionInstances ?? []) {
    for (const binding of spec.transitions) {
      const from = instance.input_snapshot[binding.axis];
      const to = instance.output_snapshot[binding.axis];
      if (from !== undefined && to !== undefined) {
        observedTransitions.push({
          register: binding.register,
          instance_id: instance.resource_id,
          from,
          to,
        });
      }
    }
  }

  return {
    observedInputs,
    observedOutputs,
    observedTransitions,
    observedDimensions: [...new Set(spec.observedDimensions)].toSorted(),
  };
}
