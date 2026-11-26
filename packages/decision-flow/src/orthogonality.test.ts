// @def.boundary df-model-group
import { describe, expect, it } from 'vitest';
import type { FlowInstance } from './types.js';
import { buildContingencyTable, getCellCount } from './contingency-table.js';
import { extractPhaseEvidenceObservations } from './observation-extractor.js';
import { checkOrthogonality, type ObservedPair } from './orthogonality.js';
import {
  enumerateContingencyTables,
  sampleNullIndependenceTable,
  sampleUniformTable,
  validateMarginals,
} from './table-sampler.js';

describe('checkOrthogonality (strict discriminated union)', () => {
  it('returns insufficient_sample for 0 and 1..4 observations instead of isOrthogonal=true', () => {
    const emptyResult = checkOrthogonality('a', 'b', []);
    expect(emptyResult.status).toBe('insufficient_sample');
    expect(emptyResult.cramersV).toBeNull();
    expect(emptyResult.isOrthogonal).toBeNull();

    const smallPairs: ObservedPair[] = [
      { a: 'p1', b: 'data' },
      { a: 'p2', b: 'rule' },
      { a: 'p1', b: 'rule' },
      { a: 'p2', b: 'data' },
    ];
    const smallResult = checkOrthogonality('a', 'b', smallPairs);
    expect(smallResult.status).toBe('insufficient_sample');
    expect(smallResult.cramersV).toBeNull();
    expect(smallResult.isOrthogonal).toBeNull();
    expect(smallResult.sampleSize).toBe(4);
  });

  it('returns degenerate_axis when sample >= 5 but one axis has <= 1 active category', () => {
    const pairs: ObservedPair[] = Array.from({ length: 6 }, (_, i) => ({
      a: 'only-one-phase',
      b: i % 2 === 0 ? 'data' : 'rule',
    }));

    const result = checkOrthogonality('a', 'b', pairs);
    expect(result.status).toBe('degenerate_axis');
    expect(result.cramersV).toBeNull();
    expect(result.isOrthogonal).toBeNull();
  });

  it('evaluates independent balanced distribution as orthogonal (V < 0.3)', () => {
    const pairs: ObservedPair[] = [];
    for (let i = 0; i < 4; i++) {
      pairs.push({ a: 'p1', b: 'e1' }, { a: 'p1', b: 'e2' }, { a: 'p2', b: 'e1' }, { a: 'p2', b: 'e2' });
    }

    const result = checkOrthogonality('a', 'b', pairs);
    expect(result.status).toBe('evaluated');
    if (result.status !== 'evaluated') throw new Error('expected evaluated');
    expect(result.cramersV).toBe(0);
    expect(result.isOrthogonal).toBe(true);
    expect(result.warning).toBeUndefined();
  });

  it('flags dependent distributions with V >= 0.7 and V >= 0.9 warnings', () => {
    const correlated: ObservedPair[] = [
      { a: 'p1', b: 'e1' },
      { a: 'p1', b: 'e1' },
      { a: 'p1', b: 'e1' },
      { a: 'p2', b: 'e2' },
      { a: 'p2', b: 'e2' },
      { a: 'p2', b: 'e2' },
    ];
    const result = checkOrthogonality('a', 'b', correlated);
    expect(result.status).toBe('evaluated');
    if (result.status !== 'evaluated') throw new Error('expected evaluated');
    expect(result.cramersV).toBe(1);
    expect(result.isOrthogonal).toBe(false);
    expect(result.warning).toContain('직교성 위반');
  });
});

describe('buildContingencyTable', () => {
  it('distinguishes structural zeros (u_ij=0) from observed zero counts', () => {
    const table = buildContingencyTable(
      [
        { a: 'r0', b: 'c0' },
        { a: 'r1', b: 'c1' },
      ],
      {
        rowCategories: ['r0', 'r1'],
        colCategories: ['c0', 'c1'],
        // (r0,c1)은 구조적 금지(0), (r1,c0)은 허용이지만 관측 0건
        cellUpperBounds: [5, 0, 5, 5],
      },
    );

    expect(getCellCount(table, 'r0', 'c0')).toBe(1);
    expect(getCellCount(table, 'r1', 'c1')).toBe(1);
    expect(table.structuralZeroCells).toBe(1);
    expect(table.observedZeroCells).toBe(1);
    expect(table.structuralZeroViolations).toBe(0);
  });
});

describe('observation-extractor', () => {
  it('tracks missing phase skips, none evidence, and repeated evidence per selection', () => {
    const instances: FlowInstance[] = [
      {
        id: 'inst_1',
        schemaId: 'sc_1',
        schemaVersion: '1.0.0',
        status: 'completed',
        context: {},
        startedAt: '2026-11-26T00:00:00.000Z',
        selections: [
          {
            gateId: 'g1',
            branchId: 'b1',
            timestamp: '2026-11-26T00:00:01.000Z',
            confidence: 0.9,
            evidence: [
              { kind: 'data', source: 's', content: 'c1', weight: 1 },
              { kind: 'rule', source: 's', content: 'c2', weight: 1 },
            ],
          },
          {
            gateId: 'g2',
            branchId: 'b2',
            timestamp: '2026-11-26T00:00:02.000Z',
            confidence: 0.5,
            evidence: [],
          },
          {
            gateId: 'g_unknown',
            branchId: 'b3',
            timestamp: '2026-11-26T00:00:03.000Z',
            confidence: 0.8,
            evidence: [],
          },
        ],
      },
    ];

    const summary = extractPhaseEvidenceObservations(
      instances,
      new Map([
        ['g1', 'perceive'],
        ['g2', 'decide'],
      ]),
    );

    expect(summary.skippedMissingPhase).toBe(1);
    expect(summary.noneEvidenceCount).toBe(1);
    expect(summary.repeatedEvidencePairs).toBe(2);
    expect(summary.pairs).toEqual([
      { a: 'perceive', b: 'data' },
      { a: 'perceive', b: 'rule' },
      { a: 'decide', b: 'none' },
    ]);
  });
});

describe('table-sampler (T(r, c, u) oracle & samplers)', () => {
  it('enumerates exact table counts under margins and structural/cell bounds', () => {
    expect(enumerateContingencyTables([2, 2], [2, 2])).toHaveLength(3);
    expect(enumerateContingencyTables([2, 2], [2, 2], [1, 2, 2, 2])).toHaveLength(2);
    expect(enumerateContingencyTables([2, 2], [2, 2], [0, 2, 2, 2])).toHaveLength(1);
    expect(validateMarginals([2, 2], [3, 0]).feasible).toBe(false);
    expect(enumerateContingencyTables([2, 2], [3, 0])).toHaveLength(0);
  });

  it('samples reproducibly and differentiates uniform vs fixed-marginal null distribution', () => {
    const u1 = sampleUniformTable([2, 2], [2, 2], 42);
    const u2 = sampleUniformTable([2, 2], [2, 2], 42);
    expect(u1).not.toBeNull();
    expect(Array.from(u1?.table ?? [])).toEqual(Array.from(u2?.table ?? []));

    // r=[2,2], c=[2,2]에서 테이블 [1,1,1,1]의 귀무가중치는 1, [2,0,0,2]와 [0,2,2,0]은 각 1/4 → null이 [1,1,1,1]을 2/3 확률로 선택
    let nullBalancedCount = 0;
    let uniformBalancedCount = 0;
    const trials = 300;
    for (let s = 1; s <= trials; s++) {
      const nRes = sampleNullIndependenceTable([2, 2], [2, 2], s);
      const uRes = sampleUniformTable([2, 2], [2, 2], s);
      if (nRes && nRes.table[0] === 1) nullBalancedCount++;
      if (uRes && uRes.table[0] === 1) uniformBalancedCount++;
    }

    expect(nullBalancedCount).toBeGreaterThan(uniformBalancedCount);
    expect(nullBalancedCount / trials).toBeGreaterThan(0.55);
  });
});
