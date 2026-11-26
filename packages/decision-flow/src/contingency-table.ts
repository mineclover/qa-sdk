// @def.boundary df-model-group
/**
 * 인덱스 기반 2차원 분할표 (#20 + #18 동시 출현 집계 연계).
 *
 * 정렬된 범주 키, 주변합(rowTotals, colTotals),
 * 구조적 금지 셀(u_ij=0)과 허용 셀의 관측 0건을 구분한다.
 */

import { computeCoOccurrenceMatrix } from './relation-graph.js';
import type { ObservedPair } from './observation-extractor.js';

export interface ContingencyTableOptions {
  readonly rowCategories?: readonly string[];
  readonly colCategories?: readonly string[];
  /** flat row-major 셀 상한 u_ij (0이면 구조적 금지 셀) */
  readonly cellUpperBounds?: readonly number[];
}

export interface ContingencyTable {
  readonly rowKeys: readonly string[];
  readonly colKeys: readonly string[];
  readonly counts: Int32Array;
  readonly rowTotals: Int32Array;
  readonly colTotals: Int32Array;
  readonly total: number;
  readonly cellUpperBounds: readonly number[] | null;
  readonly structuralZeroCells: number;
  readonly observedZeroCells: number;
  readonly structuralZeroViolations: number;
}

export function buildContingencyTable(
  pairs: readonly ObservedPair[],
  options?: ContingencyTableOptions,
): ContingencyTable {
  const rowKeys = options?.rowCategories
    ? [...options.rowCategories]
    : [...new Set(pairs.map((p) => p.a))].toSorted();
  const colKeys = options?.colCategories
    ? [...options.colCategories]
    : [...new Set(pairs.map((p) => p.b))].toSorted();

  const rowIndex = new Map(rowKeys.map((k, i) => [k, i]));
  const colIndex = new Map(colKeys.map((k, j) => [k, j]));

  const indexedPairs: { rowIdx: number; colIdx: number }[] = [];
  for (const { a, b } of pairs) {
    const r = rowIndex.get(a);
    const c = colIndex.get(b);
    if (r !== undefined && c !== undefined) {
      indexedPairs.push({ rowIdx: r, colIdx: c });
    }
  }

  const rows = rowKeys.length;
  const cols = colKeys.length;
  const counts = computeCoOccurrenceMatrix(indexedPairs, rows, cols);

  const rowTotals = new Int32Array(rows);
  const colTotals = new Int32Array(cols);
  let total = 0;

  for (let i = 0; i < rows; i++) {
    const rowOffset = i * cols;
    let rSum = 0;
    for (let j = 0; j < cols; j++) {
      const count = counts[rowOffset + j];
      rSum += count;
      colTotals[j] += count;
      total += count;
    }
    rowTotals[i] = rSum;
  }

  const bounds = options?.cellUpperBounds ?? null;
  if (bounds && bounds.length !== rows * cols) {
    throw new Error(
      `cellUpperBounds length (${bounds.length}) must match rows*cols (${rows * cols})`,
    );
  }

  let structuralZeroCells = 0;
  let observedZeroCells = 0;
  let structuralZeroViolations = 0;

  for (let idx = 0; idx < counts.length; idx++) {
    const count = counts[idx];
    const upper = bounds ? bounds[idx] : Number.POSITIVE_INFINITY;
    if (upper === 0) {
      structuralZeroCells++;
      if (count > 0) structuralZeroViolations++;
    } else if (count === 0) {
      observedZeroCells++;
    } else if (count > upper) {
      structuralZeroViolations++;
    }
  }

  return {
    rowKeys,
    colKeys,
    counts,
    rowTotals,
    colTotals,
    total,
    cellUpperBounds: bounds ? [...bounds] : null,
    structuralZeroCells,
    observedZeroCells,
    structuralZeroViolations,
  };
}

export function getCellCount(table: ContingencyTable, rowKey: string, colKey: string): number {
  const r = table.rowKeys.indexOf(rowKey);
  const c = table.colKeys.indexOf(colKey);
  if (r === -1 || c === -1) return 0;
  return table.counts[r * table.colKeys.length + c];
}
