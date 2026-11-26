// @def.boundary df-model-group
/**
 * 관측 쌍 추출기 (#20).
 *
 * FlowInstance 이력에서 관측 단위(instance / selection / evidence),
 * 누락 phase 건너뛰기, 'none' 표기, 동일 selection 내 반복 evidence 메타를 분리 추출한다.
 */

import type { FlowInstance } from './types.js';

export type ObservationUnit = 'instance' | 'selection' | 'evidence';

/** 관찰된 축 값 쌍 */
export interface ObservedPair {
  readonly a: string;
  readonly b: string;
}

/** 인스턴스에서 축 값 쌍을 추출하는 전략 */
export type PairExtractor = (instance: FlowInstance) => readonly ObservedPair[];

export interface ObservationRecord {
  readonly a: string;
  readonly b: string;
  readonly instanceId: string;
  readonly selectionIndex: number;
  readonly unit: ObservationUnit;
  readonly repeatedWithinSelection: boolean;
}

export interface ExtractionSummary {
  readonly unit: ObservationUnit;
  readonly records: readonly ObservationRecord[];
  readonly pairs: readonly ObservedPair[];
  readonly skippedMissingPhase: number;
  readonly noneEvidenceCount: number;
  readonly repeatedEvidencePairs: number;
}

export function extractPhaseEvidenceObservations(
  instances: readonly FlowInstance[],
  gatePhases: ReadonlyMap<string, string>,
): ExtractionSummary {
  const records: ObservationRecord[] = [];
  const pairs: ObservedPair[] = [];
  let skippedMissingPhase = 0;
  let noneEvidenceCount = 0;
  let repeatedEvidencePairs = 0;

  for (const instance of instances) {
    for (let sIdx = 0; sIdx < instance.selections.length; sIdx++) {
      const sel = instance.selections[sIdx];
      const phase = gatePhases.get(sel.gateId);
      if (!phase) {
        skippedMissingPhase++;
        continue;
      }

      if (sel.evidence.length === 0) {
        noneEvidenceCount++;
        const pair = { a: phase, b: 'none' };
        pairs.push(pair);
        records.push({
          ...pair,
          instanceId: instance.id,
          selectionIndex: sIdx,
          unit: 'selection',
          repeatedWithinSelection: false,
        });
        continue;
      }

      const repeated = sel.evidence.length > 1;
      for (const ev of sel.evidence) {
        if (repeated) repeatedEvidencePairs++;
        const pair = { a: phase, b: ev.kind };
        pairs.push(pair);
        records.push({
          ...pair,
          instanceId: instance.id,
          selectionIndex: sIdx,
          unit: 'evidence',
          repeatedWithinSelection: repeated,
        });
      }
    }
  }

  return {
    unit: 'evidence',
    records,
    pairs,
    skippedMissingPhase,
    noneEvidenceCount,
    repeatedEvidencePairs,
  };
}

export function extractEvidenceConfidenceObservations(
  instances: readonly FlowInstance[],
): ExtractionSummary {
  const records: ObservationRecord[] = [];
  const pairs: ObservedPair[] = [];
  let noneEvidenceCount = 0;
  let repeatedEvidencePairs = 0;

  for (const instance of instances) {
    for (let sIdx = 0; sIdx < instance.selections.length; sIdx++) {
      const sel = instance.selections[sIdx];
      const band = discretizeBand(sel.confidence);

      if (sel.evidence.length === 0) {
        noneEvidenceCount++;
        const pair = { a: 'none', b: band };
        pairs.push(pair);
        records.push({
          ...pair,
          instanceId: instance.id,
          selectionIndex: sIdx,
          unit: 'selection',
          repeatedWithinSelection: false,
        });
        continue;
      }

      const repeated = sel.evidence.length > 1;
      for (const ev of sel.evidence) {
        if (repeated) repeatedEvidencePairs++;
        const pair = { a: ev.kind, b: band };
        pairs.push(pair);
        records.push({
          ...pair,
          instanceId: instance.id,
          selectionIndex: sIdx,
          unit: 'evidence',
          repeatedWithinSelection: repeated,
        });
      }
    }
  }

  return {
    unit: 'evidence',
    records,
    pairs,
    skippedMissingPhase: 0,
    noneEvidenceCount,
    repeatedEvidencePairs,
  };
}

/**
 * FlowInstance 이력에서 cognitive_phase × evidence_kind 쌍을 추출한다.
 */
export function extractPhaseEvidencePairs(
  instances: readonly FlowInstance[],
  gatePhases: ReadonlyMap<string, string>,
): ObservedPair[] {
  return [...extractPhaseEvidenceObservations(instances, gatePhases).pairs];
}

/**
 * FlowInstance 이력에서 evidence_kind × confidence_band 쌍을 추출한다.
 */
export function extractEvidenceConfidencePairs(instances: readonly FlowInstance[]): ObservedPair[] {
  return [...extractEvidenceConfidenceObservations(instances).pairs];
}

function discretizeBand(confidence: number): string {
  if (confidence >= 0.9) return 'exact';
  if (confidence >= 0.7) return 'high';
  if (confidence >= 0.4) return 'medium';
  return 'low';
}
