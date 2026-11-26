// @def.boundary df-analysis-group
/**
 * TypedRelationGraph — 인덱스 희소 인접 + Uint32Array bitset 관계 대수 모듈 (#18).
 *
 * 의사결정 게이트 및 범주형 관계의 투영, 전이 폐쇄, 불리언 행렬 합성,
 * 동시 출현 빈도 집계를 단일 핵심 표현으로 제공한다.
 */

import type { FlowSchema, GateDependency } from './types.js';

export interface RelationEdge<K extends string = GateDependency['kind']> {
  readonly from: number;
  readonly to: number;
  readonly kind: K;
}

export interface RawRelationEdge<K extends string> {
  readonly from: string;
  readonly to: string;
  readonly kind: K;
}

export interface TypedRelationGraph<K extends string = GateDependency['kind']> {
  readonly nodeIds: readonly string[];
  readonly indexById: ReadonlyMap<string, number>;
  readonly wordsPerRow: number;
  readonly edges: readonly RelationEdge<K>[];
  directMask(kinds?: readonly K[]): Uint32Array;
  reverseMask(kinds?: readonly K[]): Uint32Array;
  transitiveClosure(kinds?: readonly K[]): Uint32Array;
  directTargets(nodeId: string, kinds?: readonly K[]): string[];
  directDependents(nodeId: string, kinds?: readonly K[]): string[];
  reachableFrom(nodeId: string, kinds?: readonly K[]): string[];
  directCount(nodeIdx: number, kinds?: readonly K[]): number;
  dependentCount(nodeIdx: number, kinds?: readonly K[]): number;
  reachableCount(nodeIdx: number, kinds?: readonly K[]): number;
}

export function popcount32(x: number): number {
  let v = x - ((x >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export function popcountRow(matrix: Uint32Array, rowIdx: number, wordsPerRow: number): number {
  const offset = rowIdx * wordsPerRow;
  let total = 0;
  for (let w = 0; w < wordsPerRow; w++) {
    total += popcount32(matrix[offset + w]);
  }
  return total;
}

export function createTypedRelationGraph<K extends string>(
  nodeIds: readonly string[],
  rawEdges: readonly RawRelationEdge<K>[],
): TypedRelationGraph<K> {
  const indexById = new Map<string, number>();
  for (let i = 0; i < nodeIds.length; i++) {
    if (!indexById.has(nodeIds[i])) {
      indexById.set(nodeIds[i], i);
    }
  }

  const n = nodeIds.length;
  const wordsPerRow = Math.max(1, Math.ceil(n / 32));
  const totalWords = n * wordsPerRow;

  const edges: RelationEdge<K>[] = [];
  const seenEdgeKeys = new Set<string>();
  const directByKind = new Map<K, Uint32Array>();
  const reverseByKind = new Map<K, Uint32Array>();
  const combinedDirect = new Uint32Array(totalWords);
  const combinedReverse = new Uint32Array(totalWords);

  for (const raw of rawEdges) {
    const fromIdx = indexById.get(raw.from);
    const toIdx = indexById.get(raw.to);
    if (fromIdx === undefined || toIdx === undefined) continue;

    const dedupKey = `${fromIdx}:${toIdx}:${raw.kind}`;
    if (seenEdgeKeys.has(dedupKey)) continue;
    seenEdgeKeys.add(dedupKey);

    edges.push({ from: fromIdx, to: toIdx, kind: raw.kind });

    let kindDirect = directByKind.get(raw.kind);
    if (!kindDirect) {
      kindDirect = new Uint32Array(totalWords);
      directByKind.set(raw.kind, kindDirect);
    }
    let kindReverse = reverseByKind.get(raw.kind);
    if (!kindReverse) {
      kindReverse = new Uint32Array(totalWords);
      reverseByKind.set(raw.kind, kindReverse);
    }

    const toWord = toIdx >>> 5;
    const toBit = 1 << (toIdx & 31);
    kindDirect[fromIdx * wordsPerRow + toWord] |= toBit;
    combinedDirect[fromIdx * wordsPerRow + toWord] |= toBit;

    const fromWord = fromIdx >>> 5;
    const fromBit = 1 << (fromIdx & 31);
    kindReverse[toIdx * wordsPerRow + fromWord] |= fromBit;
    combinedReverse[toIdx * wordsPerRow + fromWord] |= fromBit;
  }

  function mergeKindMasks(byKind: ReadonlyMap<K, Uint32Array>, combined: Uint32Array, kinds?: readonly K[]): Uint32Array {
    if (!kinds) return new Uint32Array(combined);
    const out = new Uint32Array(totalWords);
    for (const kind of kinds) {
      const mask = byKind.get(kind);
      if (!mask) continue;
      for (let i = 0; i < totalWords; i++) {
        out[i] |= mask[i];
      }
    }
    return out;
  }

  function directMask(kinds?: readonly K[]): Uint32Array {
    return mergeKindMasks(directByKind, combinedDirect, kinds);
  }

  function reverseMask(kinds?: readonly K[]): Uint32Array {
    return mergeKindMasks(reverseByKind, combinedReverse, kinds);
  }

  function transitiveClosure(kinds?: readonly K[]): Uint32Array {
    const closure = directMask(kinds);
    for (let k = 0; k < n; k++) {
      const kWord = k >>> 5;
      const kBit = 1 << (k & 31);
      const kRowOffset = k * wordsPerRow;
      for (let i = 0; i < n; i++) {
        const iRowOffset = i * wordsPerRow;
        if ((closure[iRowOffset + kWord] & kBit) !== 0) {
          for (let w = 0; w < wordsPerRow; w++) {
            closure[iRowOffset + w] |= closure[kRowOffset + w];
          }
        }
      }
    }
    return closure;
  }

  function decodeRow(matrix: Uint32Array, rowIdx: number): string[] {
    const result: string[] = [];
    const offset = rowIdx * wordsPerRow;
    for (let w = 0; w < wordsPerRow; w++) {
      let word = matrix[offset + w];
      const base = w << 5;
      while (word !== 0) {
        const lsb = word & -word;
        const bit = 31 - Math.clz32(lsb);
        const targetIdx = base + bit;
        if (targetIdx < n) {
          result.push(nodeIds[targetIdx]);
        }
        word ^= lsb;
      }
    }
    return result;
  }

  return {
    nodeIds,
    indexById,
    wordsPerRow,
    edges,
    directMask,
    reverseMask,
    transitiveClosure,
    directTargets(nodeId: string, kinds?: readonly K[]): string[] {
      const idx = indexById.get(nodeId);
      if (idx === undefined) return [];
      return decodeRow(directMask(kinds), idx);
    },
    directDependents(nodeId: string, kinds?: readonly K[]): string[] {
      const idx = indexById.get(nodeId);
      if (idx === undefined) return [];
      return decodeRow(reverseMask(kinds), idx);
    },
    reachableFrom(nodeId: string, kinds?: readonly K[]): string[] {
      const idx = indexById.get(nodeId);
      if (idx === undefined) return [];
      return decodeRow(transitiveClosure(kinds), idx);
    },
    directCount(nodeIdx: number, kinds?: readonly K[]): number {
      return popcountRow(directMask(kinds), nodeIdx, wordsPerRow);
    },
    dependentCount(nodeIdx: number, kinds?: readonly K[]): number {
      return popcountRow(reverseMask(kinds), nodeIdx, wordsPerRow);
    },
    reachableCount(nodeIdx: number, kinds?: readonly K[]): number {
      return popcountRow(transitiveClosure(kinds), nodeIdx, wordsPerRow);
    },
  };
}

export function projectFlowRelationGraph(
  schema: FlowSchema,
): TypedRelationGraph<GateDependency['kind']> {
  const nodeIds = schema.gates.map((g) => g.id);
  const rawEdges: RawRelationEdge<GateDependency['kind']>[] = [];
  for (const gate of schema.gates) {
    if (!gate.affects) continue;
    for (const dep of gate.affects) {
      rawEdges.push({ from: gate.id, to: dep.gateId, kind: dep.kind });
    }
  }
  return createTypedRelationGraph(nodeIds, rawEdges);
}

/**
 * Boolean semiring 관계 행렬 합성: C = L ∘ R.
 * left: rowsLeft × sharedDim, right: sharedDim × colsRight (모두 row-major bitset).
 */
export function composeBoolean(
  left: Uint32Array,
  right: Uint32Array,
  rowsLeft: number,
  sharedDim: number,
  colsRight: number,
): Uint32Array {
  const wordsShared = Math.max(1, Math.ceil(sharedDim / 32));
  const wordsRight = Math.max(1, Math.ceil(colsRight / 32));
  const out = new Uint32Array(rowsLeft * wordsRight);

  for (let i = 0; i < rowsLeft; i++) {
    const leftRowOffset = i * wordsShared;
    const outRowOffset = i * wordsRight;
    for (let wShared = 0; wShared < wordsShared; wShared++) {
      let word = left[leftRowOffset + wShared];
      const baseK = wShared << 5;
      while (word !== 0) {
        const lsb = word & -word;
        const bit = 31 - Math.clz32(lsb);
        const k = baseK + bit;
        if (k < sharedDim) {
          const rightRowOffset = k * wordsRight;
          for (let wRight = 0; wRight < wordsRight; wRight++) {
            out[outRowOffset + wRight] |= right[rightRowOffset + wRight];
          }
        }
        word ^= lsb;
      }
    }
  }

  return out;
}

/**
 * 범주 동시 출현 빈도 행렬(X^T X)을 flat row-major Int32Array로 집계한다.
 */
export function computeCoOccurrenceMatrix(
  pairs: readonly { readonly rowIdx: number; readonly colIdx: number }[],
  rowCount: number,
  colCount: number,
): Int32Array {
  const counts = new Int32Array(rowCount * colCount);
  for (const { rowIdx, colIdx } of pairs) {
    if (rowIdx < 0 || rowIdx >= rowCount || colIdx < 0 || colIdx >= colCount) {
      continue;
    }
    counts[rowIdx * colCount + colIdx]++;
  }
  return counts;
}
