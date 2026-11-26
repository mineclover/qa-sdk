// @def.boundary weighted-index-system
// @def.doc weighted-index-system

/**
 * FiniteStateModel — WeightedIndex 주소 공간 + Uint32Array bitset 유한 모델 검사기 (#17).
 *
 * 각 상태를 WeightedIndex 혼합 기수 정수로 유일하게 주소화하고,
 * bitset 기반 도달성 탐색(Init → Next)과 선언적 제약(#SAT 카운트)을 실행해
 * 불변식 검증 및 최단 반례 추적을 수행한다.
 */

import { WeightedIndex } from './weighted-index.js';
import { CoordError } from './errors.js';

export interface StateAxisSpec {
  readonly name: string;
  readonly values: readonly string[];
}

export type FiniteStateRecord = Readonly<Record<string, string>>;

export interface FiniteTransitionRule {
  readonly name: string;
  readonly guard: (state: FiniteStateRecord) => boolean;
  readonly apply: (state: FiniteStateRecord) => FiniteStateRecord;
}

export interface FiniteStateModelSpec {
  readonly axes: readonly StateAxisSpec[];
  readonly init: readonly FiniteStateRecord[];
  readonly transitions: readonly FiniteTransitionRule[];
  readonly invariant: (state: FiniteStateRecord) => boolean;
  readonly constraint?: (state: FiniteStateRecord) => boolean;
}

export interface CounterexampleStep {
  readonly address: number;
  readonly state: FiniteStateRecord;
  readonly viaTransition: string | null;
}

export interface FiniteModelCheckResult {
  readonly status: 'verified' | 'counterexample' | 'budget_exceeded';
  readonly totalStates: number;
  readonly validConstraintStates: number;
  readonly reachableCount: number;
  readonly reachableMask: Uint32Array;
  readonly counterexample: readonly CounterexampleStep[] | null;
}

export function encodeStateRecord(
  index: WeightedIndex,
  axes: readonly StateAxisSpec[],
  state: FiniteStateRecord,
): number {
  const coords = new Array<number>(axes.length);
  for (let i = 0; i < axes.length; i++) {
    const axis = axes[i];
    const val = state[axis.name];
    if (val === undefined) {
      throw new CoordError(`Missing state axis "${axis.name}"`);
    }
    const pos = axis.values.indexOf(val);
    if (pos < 0) {
      throw new CoordError(`Invalid value "${val}" for axis "${axis.name}"`);
    }
    coords[i] = pos + 1;
  }
  return index.encode(coords);
}

export function decodeStateAddress(
  index: WeightedIndex,
  axes: readonly StateAxisSpec[],
  address: number,
): FiniteStateRecord {
  const coords = index.decode(address);
  const state: Record<string, string> = {};
  for (let i = 0; i < axes.length; i++) {
    state[axes[i].name] = axes[i].values[coords[i] - 1];
  }
  return state;
}

const DEFAULT_MAX_STATES = 65_536;

export function checkFiniteStateModel(
  spec: FiniteStateModelSpec,
  options?: { maxStates?: number },
): FiniteModelCheckResult {
  const maxStates = options?.maxStates ?? DEFAULT_MAX_STATES;
  const shape = spec.axes.map((a) => a.values.length);
  const labels = spec.axes.map((a) => a.name);
  const index = new WeightedIndex(shape, labels);

  if (index.size > maxStates) {
    return {
      status: 'budget_exceeded',
      totalStates: index.size,
      validConstraintStates: 0,
      reachableCount: 0,
      reachableMask: new Uint32Array(0),
      counterexample: null,
    };
  }

  const totalStates = index.size;
  let validConstraintStates = 0;
  if (spec.constraint) {
    for (let addr = 0; addr < totalStates; addr++) {
      const state = decodeStateAddress(index, spec.axes, addr);
      if (spec.constraint(state)) validConstraintStates++;
    }
  } else {
    validConstraintStates = totalStates;
  }

  const words = Math.ceil(totalStates / 32);
  const reachableMask = new Uint32Array(words);
  const parent = new Int32Array(totalStates).fill(-1);
  const via: Array<string | null> = new Array<string | null>(totalStates).fill(null);
  const queue: number[] = [];
  let reachableCount = 0;

  function isVisited(addr: number): boolean {
    return (reachableMask[addr >>> 5] & (1 << (addr & 31))) !== 0;
  }

  function markVisited(addr: number): void {
    reachableMask[addr >>> 5] |= 1 << (addr & 31);
    reachableCount++;
  }

  function buildCounterexample(badAddr: number): CounterexampleStep[] {
    const trace: CounterexampleStep[] = [];
    let cur = badAddr;
    while (cur !== -1) {
      trace.push({
        address: cur,
        state: decodeStateAddress(index, spec.axes, cur),
        viaTransition: via[cur],
      });
      cur = parent[cur];
    }
    trace.reverse();
    return trace;
  }

  for (const initState of spec.init) {
    const addr = encodeStateRecord(index, spec.axes, initState);
    if (isVisited(addr)) continue;
    markVisited(addr);
    if (!spec.invariant(initState)) {
      return {
        status: 'counterexample',
        totalStates,
        validConstraintStates,
        reachableCount,
        reachableMask,
        counterexample: buildCounterexample(addr),
      };
    }
    queue.push(addr);
  }

  let head = 0;
  while (head < queue.length) {
    const curAddr = queue[head++];
    const curState = decodeStateAddress(index, spec.axes, curAddr);

    for (const rule of spec.transitions) {
      if (!rule.guard(curState)) continue;
      const nextState = rule.apply(curState);
      const nextAddr = encodeStateRecord(index, spec.axes, nextState);
      if (isVisited(nextAddr)) continue;

      markVisited(nextAddr);
      parent[nextAddr] = curAddr;
      via[nextAddr] = rule.name;

      if (!spec.invariant(nextState)) {
        return {
          status: 'counterexample',
          totalStates,
          validConstraintStates,
          reachableCount,
          reachableMask,
          counterexample: buildCounterexample(nextAddr),
        };
      }
      queue.push(nextAddr);
    }
  }

  return {
    status: 'verified',
    totalStates,
    validConstraintStates,
    reachableCount,
    reachableMask,
    counterexample: null,
  };
}
