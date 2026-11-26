// @def.boundary weighted-index-system
// @def.doc weighted-index-system

import { describe, expect, it } from 'vitest';
import { WeightedIndex } from './weighted-index.js';
import { WeightedIndexBig } from './weighted-index-big.js';
import { CoordError, IndexRangeError } from './errors.js';
import { patternJoin } from './pattern-lattice.js';
import { checkFiniteStateModel } from './finite-state-model.js';
import { createLabelRegistry } from '../vocab/label-registry.js';
import { PrefixCodec } from '../vocab/prefix-registry.js';
import { createBinder } from '../vocab/partial-binder.js';
import { partialQueryBase } from './calc.js';

describe('WeightedIndex boundary hardening (#17)', () => {
  it('guards WeightedIndexBig.encodeBatch against signed 64-bit overflow', () => {
    // 2^64 > MAX_INT64 (2^63 - 1)
    const overflowBig = new WeightedIndexBig([1n << 32n, 1n << 32n]);
    expect(() => overflowBig.encodeBatch([[1n, 1n]])).toThrow(IndexRangeError);

    // 2^62 <= MAX_INT64
    const safeBig = new WeightedIndexBig([1n << 31n, 1n << 31n]);
    const out = safeBig.encodeBatch([[1n, 1n], [2n, 3n]]);
    expect(out[0]).toBe(0n);
    expect(out[1]).toBe((1n << 31n) + 2n);
  });

  it('validates coordinates and indices in encodeBatchFlat / decodeBatchFlat', () => {
    const wi = new WeightedIndex([3, 4]);
    expect(() => wi.encodeBatchFlat(new Float64Array([1, 5]), 1)).toThrow(CoordError);
    expect(() => wi.encodeBatchFlat(new Float64Array([1.5, 2]), 1)).toThrow(CoordError);
    expect(() => wi.decodeBatchFlat(new Float64Array([12]), 1)).toThrow(IndexRangeError);
    expect(() => wi.decodeBatchFlat(new Float64Array([-1]), 1)).toThrow(IndexRangeError);

    const valid = new Float64Array([2, 3, 3, 4]);
    const addrs = wi.encodeBatchFlatUnsafe(valid, 2);
    expect(wi.decodeBatchFlatUnsafe(addrs, 2)).toEqual(valid);
  });

  it('caches baseOffset on PartialBinder matching partialQueryBase & encodeFromIds', () => {
    const labels = createLabelRegistry({
      ns: [{ version: 'v1', ids: ['shop', 'auth'] }],
      env: [{ version: 'v1', ids: ['dev', 'prod'] }],
      act: [{ version: 'v1', ids: ['read', 'write'] }],
    });
    const codec = new PrefixCodec(labels, {
      perm: {
        labels: ['ns', 'env', 'act'],
        versions: [{ version: 'v1', labelVersions: { ns: 'v1', env: 'v1', act: 'v1' } }],
      },
    });

    const binder = createBinder(codec, 'perm', { ns: 'auth', env: 'prod' });
    const wi = codec.getIndex('perm', 'v1');
    expect(binder.baseOffset).toBe(partialQueryBase([...wi.strides], [2, 2, null]));
    expect(binder.resolveId({ act: 'write' })).toBe(
      codec.encodeFromIds('perm', { ns: 'auth', env: 'prod', act: 'write' }).id,
    );
  });

  it('explicitly observes patternJoin Cartesian-product over-approximation', () => {
    const shape = [2, 2];
    const joined = patternJoin(['1', '1'], ['2', '2'], shape);
    // exact union {(1,1), (2,2)} has size 2, whereas axis-wise patternJoin collapses to wildcard [null, null] (all 4 points)
    expect(joined).toEqual([null, null]);
    const wi = new WeightedIndex(shape);
    expect(wi.size).toBe(4);
  });
});

describe('FiniteStateModel (#17)', () => {
  const axes = [
    { name: 'phase', values: ['queued', 'running', 'done'] },
    { name: 'owner', values: ['free', 'held'] },
  ] as const;

  it('verifies safe model and counts constraint-valid states (#SAT)', () => {
    const res = checkFiniteStateModel({
      axes,
      init: [{ phase: 'queued', owner: 'free' }],
      transitions: [
        {
          name: 'acquire',
          guard: (s) => s.phase === 'queued' && s.owner === 'free',
          apply: () => ({ phase: 'running', owner: 'held' }),
        },
        {
          name: 'release_and_finish',
          guard: (s) => s.phase === 'running' && s.owner === 'held',
          apply: () => ({ phase: 'done', owner: 'free' }),
        },
      ],
      invariant: (s) => !(s.phase === 'done' && s.owner === 'held'),
      constraint: (s) => !(s.phase === 'done' && s.owner === 'held'),
    });

    expect(res.status).toBe('verified');
    expect(res.totalStates).toBe(6);
    expect(res.validConstraintStates).toBe(5);
    expect(res.reachableCount).toBe(3);
    expect(res.counterexample).toBeNull();
  });

  it('returns shortest counterexample with WeightedIndex addresses on violation', () => {
    const res = checkFiniteStateModel({
      axes,
      init: [{ phase: 'queued', owner: 'free' }],
      transitions: [
        {
          name: 'acquire',
          guard: (s) => s.phase === 'queued',
          apply: () => ({ phase: 'running', owner: 'held' }),
        },
        {
          name: 'finish_leak',
          guard: (s) => s.phase === 'running',
          apply: (s) => ({ phase: 'done', owner: s.owner }),
        },
      ],
      invariant: (s) => !(s.phase === 'done' && s.owner === 'held'),
    });

    expect(res.status).toBe('counterexample');
    expect(res.counterexample?.map((c) => c.viaTransition)).toEqual([
      null,
      'acquire',
      'finish_leak',
    ]);
    expect(res.counterexample?.map((c) => c.address)).toEqual([0, 3, 5]);
  });

  it('returns budget_exceeded when totalStates exceeds maxStates', () => {
    const res = checkFiniteStateModel(
      {
        axes,
        init: [{ phase: 'queued', owner: 'free' }],
        transitions: [],
        invariant: () => true,
      },
      { maxStates: 4 },
    );

    expect(res.status).toBe('budget_exceeded');
    expect(res.totalStates).toBe(6);
    expect(res.counterexample).toBeNull();
  });
});
