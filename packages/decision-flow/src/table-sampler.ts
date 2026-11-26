// @def.boundary df-model-group
/**
 * 분할표 제약 공간 T(r, c, u) 전수 열거 Oracle 및 표본 생성 유틸리티 (#20).
 *
 * 테스트/연구 검증 전용이며 패키지 런타임 공개 API(index.ts)에 노출하지 않는다.
 * 균등 표본 분포와 고정 주변합 귀무분포(Fisher–Freeman–Halton)를 엄격히 분리한다.
 */

export interface MarginalFeasibility {
  readonly feasible: boolean;
  readonly reason?: string;
}

export interface SampledTableResult {
  readonly distribution: 'uniform' | 'fixed_marginal_null';
  readonly seed: number;
  readonly totalTables: number;
  readonly table: Int32Array;
  readonly rowTotals: readonly number[];
  readonly colTotals: readonly number[];
}

export function validateMarginals(
  rowTotals: readonly number[],
  colTotals: readonly number[],
  cellUpperBounds?: readonly number[],
): MarginalFeasibility {
  const rows = rowTotals.length;
  const cols = colTotals.length;
  if (rows === 0 || cols === 0) {
    return { feasible: false, reason: '행 또는 열 차원이 0입니다' };
  }
  if (cellUpperBounds && cellUpperBounds.length !== rows * cols) {
    return { feasible: false, reason: 'cellUpperBounds 길이가 행×열과 다릅니다' };
  }

  let rowSum = 0;
  for (const r of rowTotals) {
    if (!Number.isInteger(r) || r < 0) {
      return { feasible: false, reason: '행 주변합은 비음수 정수여야 합니다' };
    }
    rowSum += r;
  }

  let colSum = 0;
  for (const c of colTotals) {
    if (!Number.isInteger(c) || c < 0) {
      return { feasible: false, reason: '열 주변합은 비음수 정수여야 합니다' };
    }
    colSum += c;
  }

  if (rowSum !== colSum) {
    return { feasible: false, reason: `행 합(${rowSum})과 열 합(${colSum})이 다릅니다` };
  }

  if (cellUpperBounds) {
    for (let i = 0; i < rows; i++) {
      let rowCap = 0;
      for (let j = 0; j < cols; j++) {
        const cap = cellUpperBounds[i * cols + j];
        if (!Number.isInteger(cap) || cap < 0) {
          return { feasible: false, reason: '셀 상한은 비음수 정수여야 합니다' };
        }
        rowCap += cap;
      }
      if (rowCap < rowTotals[i]) {
        return { feasible: false, reason: `행 ${i}의 셀 상한 합(${rowCap})이 주변합(${rowTotals[i]})보다 작습니다` };
      }
    }

    for (let j = 0; j < cols; j++) {
      let colCap = 0;
      for (let i = 0; i < rows; i++) {
        colCap += cellUpperBounds[i * cols + j];
      }
      if (colCap < colTotals[j]) {
        return { feasible: false, reason: `열 ${j}의 셀 상한 합(${colCap})이 주변합(${colTotals[j]})보다 작습니다` };
      }
    }
  }

  return { feasible: true };
}

export function enumerateContingencyTables(
  rowTotals: readonly number[],
  colTotals: readonly number[],
  cellUpperBounds?: readonly number[],
  maxTables = 10_000,
): Int32Array[] {
  const feasibility = validateMarginals(rowTotals, colTotals, cellUpperBounds);
  if (!feasibility.feasible) return [];

  const rows = rowTotals.length;
  const cols = colTotals.length;
  const current = new Int32Array(rows * cols);
  const remRow = Int32Array.from(rowTotals);
  const remCol = Int32Array.from(colTotals);
  const results: Int32Array[] = [];

  function cellMax(i: number, j: number): number {
    if (!cellUpperBounds) return Math.min(remRow[i], remCol[j]);
    return Math.min(remRow[i], remCol[j], cellUpperBounds[i * cols + j]);
  }

  function dfs(pos: number): void {
    if (results.length >= maxTables) return;

    if (pos === rows * cols) {
      for (let c = 0; c < cols; c++) {
        if (remCol[c] !== 0) return;
      }
      results.push(new Int32Array(current));
      return;
    }

    const i = Math.floor(pos / cols);
    const j = pos % cols;

    // 행의 마지막 셀은 남은 행 합으로 결정됨
    if (j === cols - 1) {
      const val = remRow[i];
      if (val > cellMax(i, j)) return;
      current[pos] = val;
      remRow[i] -= val;
      remCol[j] -= val;
      dfs(pos + 1);
      remRow[i] += val;
      remCol[j] += val;
      current[pos] = 0;
      return;
    }

    // 마지막 행의 셀은 남은 열 합으로 결정됨
    if (i === rows - 1) {
      const val = remCol[j];
      if (val > cellMax(i, j)) return;
      current[pos] = val;
      remRow[i] -= val;
      remCol[j] -= val;
      dfs(pos + 1);
      remRow[i] += val;
      remCol[j] += val;
      current[pos] = 0;
      return;
    }

    const upper = cellMax(i, j);
    for (let val = 0; val <= upper; val++) {
      current[pos] = val;
      remRow[i] -= val;
      remCol[j] -= val;
      dfs(pos + 1);
      remRow[i] += val;
      remCol[j] += val;
      if (results.length >= maxTables) break;
    }
    current[pos] = 0;
  }

  dfs(0);
  return results;
}

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function sampleUniformTable(
  rowTotals: readonly number[],
  colTotals: readonly number[],
  seed: number,
  cellUpperBounds?: readonly number[],
): SampledTableResult | null {
  const tables = enumerateContingencyTables(rowTotals, colTotals, cellUpperBounds);
  if (tables.length === 0) return null;
  const rand = createPrng(seed);
  const idx = Math.floor(rand() * tables.length);
  return {
    distribution: 'uniform',
    seed,
    totalTables: tables.length,
    table: tables[idx],
    rowTotals: [...rowTotals],
    colTotals: [...colTotals],
  };
}

/**
 * 고정 주변합 조건부 독립성 귀무분포(비례 가중치 ∏ 1/X_ij!)에서 표본을 추출한다.
 */
export function sampleNullIndependenceTable(
  rowTotals: readonly number[],
  colTotals: readonly number[],
  seed: number,
  cellUpperBounds?: readonly number[],
): SampledTableResult | null {
  const tables = enumerateContingencyTables(rowTotals, colTotals, cellUpperBounds);
  if (tables.length === 0) return null;

  let maxLogWeight = Number.NEGATIVE_INFINITY;
  const logWeights = new Float64Array(tables.length);
  for (let t = 0; t < tables.length; t++) {
    let lw = 0;
    for (const count of tables[t]) {
      lw -= logFactorial(count);
    }
    logWeights[t] = lw;
    if (lw > maxLogWeight) maxLogWeight = lw;
  }

  const weights = new Float64Array(tables.length);
  let totalWeight = 0;
  for (let t = 0; t < tables.length; t++) {
    const w = Math.exp(logWeights[t] - maxLogWeight);
    weights[t] = w;
    totalWeight += w;
  }

  const rand = createPrng(seed);
  let target = rand() * totalWeight;
  let chosen = tables.length - 1;
  for (let t = 0; t < tables.length; t++) {
    target -= weights[t];
    if (target <= 0) {
      chosen = t;
      break;
    }
  }

  return {
    distribution: 'fixed_marginal_null',
    seed,
    totalTables: tables.length,
    table: tables[chosen],
    rowTotals: [...rowTotals],
    colTotals: [...colTotals],
  };
}

function logFactorial(n: number): number {
  let sum = 0;
  for (let k = 2; k <= n; k++) {
    sum += Math.log(k);
  }
  return sum;
}
