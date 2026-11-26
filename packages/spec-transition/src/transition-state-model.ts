// @def.boundary spec-engine-system
// @def.doc spec-engine-system

/**
 * Transition Spec 유한 상태 모델 검증기 (#17 슬라이스).
 *
 * TransitionEngine(Pass 2: load → validateInput → applyOutput)의
 * 축 상태 전이 계약을 WeightedIndex 기반 FiniteStateModel로 투영해
 * 도달 가능 상태와 불변식 위반 반례를 검증한다.
 */

import {
  checkFiniteStateModel,
  type FiniteModelCheckResult,
  type FiniteStateModelSpec,
  type FiniteStateRecord,
  type FiniteTransitionRule,
} from 'weighted-index';
import type { TransitionSpec } from './transition.types.js';
import { validateInput } from './input-validator.js';

export const UNSET_AXIS_VALUE = '__unset__';

export interface TransitionModelAxis {
  readonly axis: string;
  readonly values: readonly string[];
}

export interface BuildTransitionStateModelInput {
  readonly axes: readonly TransitionModelAxis[];
  readonly specs: readonly TransitionSpec[];
  readonly init: readonly Readonly<Record<string, string | null>>[];
  readonly invariant: (snapshot: Readonly<Record<string, string | null>>) => boolean;
  readonly constraint?: (snapshot: Readonly<Record<string, string | null>>) => boolean;
}

function toFiniteState(
  axes: readonly TransitionModelAxis[],
  snapshot: Readonly<Record<string, string | null>>,
): FiniteStateRecord {
  const rec: Record<string, string> = {};
  for (const { axis } of axes) {
    const val = snapshot[axis];
    rec[axis] = val === null || val === undefined ? UNSET_AXIS_VALUE : val;
  }
  return rec;
}

function toSnapshot(
  axes: readonly TransitionModelAxis[],
  state: FiniteStateRecord,
): Record<string, string | null> {
  const snapshot: Record<string, string | null> = {};
  for (const { axis } of axes) {
    const val = state[axis];
    snapshot[axis] = val === undefined || val === UNSET_AXIS_VALUE ? null : val;
  }
  return snapshot;
}

function toEngineSnapshot(
  axes: readonly TransitionModelAxis[],
  state: FiniteStateRecord,
): Record<string, string> {
  const snapshot: Record<string, string> = {};
  for (const { axis } of axes) {
    const val = state[axis];
    if (val !== undefined && val !== UNSET_AXIS_VALUE) {
      snapshot[axis] = val;
    }
  }
  return snapshot;
}

export function buildTransitionStateModel(
  input: BuildTransitionStateModelInput,
): FiniteStateModelSpec {
  const modelAxes = input.axes.map(({ axis, values }) => ({
    name: axis,
    values: [UNSET_AXIS_VALUE, ...values.filter((v) => v !== UNSET_AXIS_VALUE)],
  }));

  const transitions: FiniteTransitionRule[] = input.specs.map((spec) => ({
    name: spec.transition,
    guard: (state) => {
      const snapshot = toEngineSnapshot(input.axes, state);
      return validateInput(spec.input, snapshot, {
        transition: spec.transition,
        context_id: 'model_ctx',
        resource_id: 'model_res',
      }).valid;
    },
    apply: (state) => {
      const snapshot = toSnapshot(input.axes, state);
      for (const assignment of spec.output.set) {
        snapshot[assignment.axis] = assignment.value;
      }
      return toFiniteState(input.axes, snapshot);
    },
  }));

  const constraintFn = input.constraint;

  return {
    axes: modelAxes,
    init: input.init.map((snap) => toFiniteState(input.axes, snap)),
    transitions,
    invariant: (state) => input.invariant(toSnapshot(input.axes, state)),
    constraint: constraintFn
      ? (state) => constraintFn(toSnapshot(input.axes, state))
      : undefined,
  };
}

export function verifyTransitionSpecs(
  input: BuildTransitionStateModelInput,
  options?: { maxStates?: number },
): FiniteModelCheckResult {
  const model = buildTransitionStateModel(input);
  return checkFiniteStateModel(model, options);
}
