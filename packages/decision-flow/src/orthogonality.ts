// @def.boundary df-model-group
/**
 * 직교성 검증 (Strict Orthogonality Check, #20).
 *
 * 관측된 연관 강도(Cramér's V)와 판정 불가 상태(표본 부족·단일 범주 축)를
 * strict discriminated union으로 분리해 오판을 방지한다.
 */

import type { FlowInstance } from './types.js';
import {
  buildContingencyTable,
  type ContingencyTable,
  type ContingencyTableOptions,
} from './contingency-table.js';
import {
  extractEvidenceConfidencePairs,
  extractPhaseEvidencePairs,
  type ObservedPair,
  type PairExtractor,
} from './observation-extractor.js';

export type { ObservedPair, PairExtractor };
export { extractPhaseEvidencePairs, extractEvidenceConfidencePairs };

export type OrthogonalityStatus = 'evaluated' | 'insufficient_sample' | 'degenerate_axis';

export interface EvaluatedOrthogonalityResult {
  readonly status: 'evaluated';
  readonly axisA: string;
  readonly axisB: string;
  /** Cramér's V (0~1). 0=독립, 1=종속 */
  readonly cramersV: number;
  /** 관측 연관성 기준 직교 여부 (V < 0.3) */
  readonly isOrthogonal: boolean;
  readonly sampleSize: number;
  readonly table: ContingencyTable;
  readonly warning?: string;
}

export interface NonEvaluableOrthogonalityResult {
  readonly status: 'insufficient_sample' | 'degenerate_axis';
  readonly axisA: string;
  readonly axisB: string;
  readonly cramersV: null;
  readonly isOrthogonal: null;
  readonly sampleSize: number;
  readonly reason: string;
  readonly table: ContingencyTable;
}

export type OrthogonalityResult = EvaluatedOrthogonalityResult | NonEvaluableOrthogonalityResult;

const MIN_SAMPLE_SIZE = 5;

/**
 * 관찰된 값 쌍에서 두 축의 통계적 직교성을 검증한다.
 */
export function checkOrthogonality(
  axisA: string,
  axisB: string,
  pairs: readonly ObservedPair[],
  options?: ContingencyTableOptions,
): OrthogonalityResult {
  const table = buildContingencyTable(pairs, options);
  const n = table.total;

  if (n < MIN_SAMPLE_SIZE) {
    return {
      status: 'insufficient_sample',
      axisA,
      axisB,
      cramersV: null,
      isOrthogonal: null,
      sampleSize: n,
      reason: `표본 부족 (${n}건) — 최소 ${MIN_SAMPLE_SIZE}건 필요`,
      table,
    };
  }

  const activeRows: number[] = [];
  for (let i = 0; i < table.rowKeys.length; i++) {
    if (table.rowTotals[i] > 0) activeRows.push(i);
  }
  const activeCols: number[] = [];
  for (let j = 0; j < table.colKeys.length; j++) {
    if (table.colTotals[j] > 0) activeCols.push(j);
  }

  const k1 = activeRows.length;
  const k2 = activeCols.length;

  if (k1 <= 1 || k2 <= 1) {
    return {
      status: 'degenerate_axis',
      axisA,
      axisB,
      cramersV: null,
      isOrthogonal: null,
      sampleSize: n,
      reason: `활성 범주 수 부족 (행 ${k1}종, 열 ${k2}종) — 축 분산 없음으로 판정 불가`,
      table,
    };
  }

  const cols = table.colKeys.length;
  let chiSquared = 0;
  for (const i of activeRows) {
    const rowTotal = table.rowTotals[i];
    const rowOffset = i * cols;
    for (const j of activeCols) {
      const observed = table.counts[rowOffset + j];
      const expected = (rowTotal * table.colTotals[j]) / n;
      if (expected > 0) {
        chiSquared += (observed - expected) ** 2 / expected;
      }
    }
  }

  const minDim = Math.min(k1 - 1, k2 - 1);
  const v = minDim > 0 ? Math.sqrt(chiSquared / (n * minDim)) : 0;
  const normalizedV = Number(v.toFixed(6));

  let warning: string | undefined;
  if (normalizedV >= 0.9) {
    warning = `직교성 위반 (V=${normalizedV}) — 축 병합 또는 재설계 필요`;
  } else if (normalizedV >= 0.7) {
    warning = `직교성 의심 (V=${normalizedV}) — 두 축이 같은 것을 측정하고 있을 수 있다`;
  }

  return {
    status: 'evaluated',
    axisA,
    axisB,
    cramersV: normalizedV,
    isOrthogonal: normalizedV < 0.3,
    sampleSize: n,
    table,
    warning,
  };
}

/**
 * 모든 선언된 직교 쌍을 이력 데이터로 일괄 검증한다.
 */
export function checkAllDeclaredOrthogonality(
  instances: readonly FlowInstance[],
  gatePhases: ReadonlyMap<string, string>,
): OrthogonalityResult[] {
  const phaseEvidence = extractPhaseEvidencePairs(instances, gatePhases);
  const evidenceConfidence = extractEvidenceConfidencePairs(instances);

  return [
    checkOrthogonality('cognitive_phase', 'evidence_kind', phaseEvidence),
    checkOrthogonality('evidence_kind', 'confidence_band', evidenceConfidence),
  ];
}
