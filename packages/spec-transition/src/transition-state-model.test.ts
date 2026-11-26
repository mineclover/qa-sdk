// @def.boundary spec-engine-system
// @def.doc spec-engine-system

import { describe, expect, it } from 'vitest';
import { TransitionRegistry } from './transition.registry.js';
import { InMemoryStateStore } from './state-store.js';
import { TransitionEngine } from './transition-engine.js';
import type { TransitionSpec } from './transition.types.js';
import { verifyTransitionSpecs } from './transition-state-model.js';

const MODEL_AXES = [
  { axis: 'lifecycle_state', values: ['active', 'archived'] },
  { axis: 'flow_step', values: ['entry', 'processing', 'payment', 'complete'] },
  { axis: 'resource_location', values: ['origin', 'cache'] },
] as const;

const SAFE_SPECS: TransitionSpec[] = [
  {
    transition: 'cart.checkout',
    version: 'v1',
    match: { mode: 'single', coordinates: [{ flow_step: 'entry' }] },
    bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].order_id' },
    input: {
      all: [
        { axis: 'lifecycle_state', exists: false },
        { axis: 'flow_step', eq: 'entry' },
      ],
    },
    output: {
      set: [
        { axis: 'lifecycle_state', value: 'active' },
        { axis: 'flow_step', value: 'processing' },
        { axis: 'resource_location', value: 'origin' },
      ],
    },
    effect: { kind: 'create' },
  },
  {
    transition: 'checkout.to_payment',
    version: 'v1',
    match: { mode: 'single', coordinates: [{ flow_step: 'to_payment' }] },
    bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].order_id' },
    input: {
      all: [
        { axis: 'lifecycle_state', eq: 'active' },
        { axis: 'flow_step', eq: 'processing' },
      ],
    },
    output: { set: [{ axis: 'flow_step', value: 'payment' }] },
    effect: { kind: 'move' },
  },
  {
    transition: 'payment.capture',
    version: 'v1',
    match: { mode: 'single', coordinates: [{ flow_step: 'complete' }] },
    bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].order_id' },
    input: {
      all: [
        { axis: 'lifecycle_state', eq: 'active' },
        { axis: 'flow_step', eq: 'payment' },
      ],
    },
    output: { set: [{ axis: 'flow_step', value: 'complete' }] },
    effect: { kind: 'close' },
  },
];

describe('spec-transition FiniteStateModel slice (#17)', () => {
  it('verifies safe checkout transition lifecycle against invariant', () => {
    const res = verifyTransitionSpecs({
      axes: MODEL_AXES,
      specs: SAFE_SPECS,
      init: [{ lifecycle_state: null, flow_step: 'entry', resource_location: null }],
      invariant: (snap) => snap.flow_step !== 'complete' || snap.lifecycle_state === 'active',
    });

    expect(res.status).toBe('verified');
    expect(res.reachableCount).toBe(4);
    expect(res.counterexample).toBeNull();
  });

  it('detects faulty spec counterexample and reproduces it in real TransitionEngine', () => {
    const faultySpec: TransitionSpec = {
      transition: 'payment.bypass_complete',
      version: 'v1',
      match: { mode: 'single', coordinates: [{ flow_step: 'bypass' }] },
      bind: { context_id: '$.events[0].context_id', resource_id: '$.events[0].order_id' },
      // 결함: lifecycle_state === 'active' 전제 누락
      input: { all: [{ axis: 'flow_step', eq: 'entry' }] },
      output: { set: [{ axis: 'flow_step', value: 'complete' }] },
      effect: { kind: 'close' },
    };

    const modelRes = verifyTransitionSpecs({
      axes: MODEL_AXES,
      specs: [...SAFE_SPECS, faultySpec],
      init: [{ lifecycle_state: null, flow_step: 'entry', resource_location: null }],
      invariant: (snap) => snap.flow_step !== 'complete' || snap.lifecycle_state === 'active',
    });

    expect(modelRes.status).toBe('counterexample');
    const lastStep = modelRes.counterexample?.[modelRes.counterexample.length - 1];
    expect(lastStep?.viaTransition).toBe('payment.bypass_complete');
    expect(lastStep?.state.flow_step).toBe('complete');

    // 실제 TransitionEngine + InMemoryStateStore로 동일 반례 재현
    const registry = new TransitionRegistry();
    for (const s of [...SAFE_SPECS, faultySpec]) {
      registry.register(s);
    }
    const store = new InMemoryStateStore();
    store.set('ctx_1', 'ord_1', 'flow_step', 'entry');

    const engine = new TransitionEngine(registry, store);
    const engineResult = engine.process([
      {
        log_id: 'ev_1',
        timestamp: '2026-11-26T00:00:01.000Z',
        address_context: { flow_step: 'bypass' },
        context_id: 'ctx_1',
        order_id: 'ord_1',
      },
    ]);

    expect(engineResult.instances).toHaveLength(1);
    const actualSnapshot = store.snapshot('ctx_1', 'ord_1');
    expect(actualSnapshot.flow_step).toBe('complete');
    expect(actualSnapshot.lifecycle_state).toBeUndefined();
  });
});
