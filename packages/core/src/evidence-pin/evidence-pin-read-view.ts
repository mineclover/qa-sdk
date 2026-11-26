// @def.boundary qa-sdk-core-system
// @def.doc qa-sdk-core-system

/**
 * Evidence Pin Read-View (#15, #16).
 *
 * 기존 VerdictStore / ScenarioSpec / QualityLedger 읽기 API 위에서
 * exact revision + readback digest를 검증하는 읽기 전용 프로젝션.
 * DB 스키마 변경, 원장 대체, latest-fallback을 허용하지 않는다.
 */

import { sha256Hex } from '../catalog/snapshot/digest.js';
import type { StoredVerdict } from '../ports/verdict-store.port.js';
import type { Verdict, VerdictReport } from '../types/verdict.js';

export type PinResolutionStatus =
  | 'verified'
  | 'stale'
  | 'evidence-unavailable'
  | 'unauthorized'
  | 'blocked';

export interface ExternalAuthorityStatus {
  readonly nesIssued: 'unclaimed';
  readonly entityTraceVerified: 'unclaimed';
  readonly oslcProjectionReady: 'unclaimed';
  readonly domainApproved: 'unclaimed';
}

const UNCLAIMED_EXTERNAL_AUTHORITY: ExternalAuthorityStatus = {
  nesIssued: 'unclaimed',
  entityTraceVerified: 'unclaimed',
  oslcProjectionReady: 'unclaimed',
  domainApproved: 'unclaimed',
};

// ── Semantic Input Contract (#16) ────────────────────────

export interface SemanticInputRef {
  readonly alias?: string;
  readonly frameId?: string;
  readonly concreteEntityId?: string;
  readonly sourceRevision?: string;
  readonly catalogPin?: string;
}

export type SemanticPinResolution =
  | {
      readonly status: 'resolved';
      readonly concreteEntityId: string;
      readonly sourceRevision: string;
      readonly catalogPin: string;
      readonly alias?: string;
      readonly frameId?: string;
    }
  | {
      readonly status: 'blocked';
      readonly reason: string;
      readonly missingFields: readonly string[];
    };

export function resolveSemanticInputPin(ref: SemanticInputRef): SemanticPinResolution {
  const missingFields: string[] = [];
  if (!ref.concreteEntityId) missingFields.push('concreteEntityId');
  if (!ref.sourceRevision) missingFields.push('sourceRevision');
  if (!ref.catalogPin) missingFields.push('catalogPin');

  if (missingFields.length > 0) {
    return {
      status: 'blocked',
      reason: 'alias/frame만으로 실행 대상을 선택할 수 없음 — concrete ID 및 revision pin 필수',
      missingFields,
    };
  }

  return {
    status: 'resolved',
    concreteEntityId: ref.concreteEntityId as string,
    sourceRevision: ref.sourceRevision as string,
    catalogPin: ref.catalogPin as string,
    alias: ref.alias,
    frameId: ref.frameId,
  };
}

// ── Deterministic Digest ─────────────────────────────────

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).toSorted()) {
      const v = record[key];
      if (v !== undefined) {
        sorted[key] = canonicalize(v);
      }
    }
    return sorted;
  }
  return value;
}

export async function computeVerdictDigest(report: VerdictReport): Promise<string> {
  const canonicalJson = JSON.stringify(canonicalize(report));
  return sha256Hex(canonicalJson);
}

// ── Read Ports & Pinning (#15) ───────────────────────────

export interface VerdictReadPort {
  findByScenarioAndTrace(scenarioId: string, traceId: string): Promise<StoredVerdict | null>;
}

export interface ScenarioVersionReadPort {
  getVersion(scenarioId: string): Promise<string | null>;
}

export interface GateRunReadEntry {
  readonly id: number;
  readonly gateDocId: string;
  readonly docVersion: number;
  readonly outcome: 'pass' | 'fail';
  readonly gitSha: string | null;
}

export interface GateRunReadPort {
  getLatestByGate(gateDocId: string): GateRunReadEntry | null;
}

export interface PinAuthorizer {
  canRead(requesterScope: string, ownerScope: string): boolean;
}

export interface VerdictEvidencePinRequest {
  readonly requesterScope: string;
  readonly ownerScope: string;
  readonly traceId: string;
  readonly scenarioId: string;
  readonly expectedScenarioVersion: string;
  readonly expectedStoredVerdictId: string;
  readonly expectedDigest: string;
}

export interface VerdictEvidencePinResult {
  readonly status: PinResolutionStatus;
  readonly reason?: string;
  readonly traceId: string;
  readonly scenarioId: string;
  readonly scenarioVersion: string;
  readonly storedVerdictId?: string;
  readonly overallVerdict?: Verdict;
  readonly digest?: string;
  readonly externalAuthorityStatus: ExternalAuthorityStatus;
}

export async function resolveVerdictEvidencePin(
  req: VerdictEvidencePinRequest,
  ports: {
    readonly verdictRead: VerdictReadPort;
    readonly scenarioRead: ScenarioVersionReadPort;
    readonly authorizer: PinAuthorizer;
  },
): Promise<VerdictEvidencePinResult> {
  if (!ports.authorizer.canRead(req.requesterScope, req.ownerScope)) {
    return {
      status: 'unauthorized',
      reason: '요청 스코프에 해당 QA trace/verdict 읽기 권한이 없습니다',
      traceId: req.traceId,
      scenarioId: req.scenarioId,
      scenarioVersion: req.expectedScenarioVersion,
      externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
    };
  }

  const currentVersion = await ports.scenarioRead.getVersion(req.scenarioId);
  if (currentVersion === null) {
    return {
      status: 'evidence-unavailable',
      reason: 'ScenarioSpec 버전을 확인할 수 없습니다',
      traceId: req.traceId,
      scenarioId: req.scenarioId,
      scenarioVersion: req.expectedScenarioVersion,
      externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
    };
  }

  if (currentVersion !== req.expectedScenarioVersion) {
    return {
      status: 'stale',
      reason: `ScenarioSpec 버전 불일치 (expected=${req.expectedScenarioVersion}, actual=${currentVersion})`,
      traceId: req.traceId,
      scenarioId: req.scenarioId,
      scenarioVersion: req.expectedScenarioVersion,
      externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
    };
  }

  const stored = await ports.verdictRead.findByScenarioAndTrace(req.scenarioId, req.traceId);
  if (!stored) {
    return {
      status: 'evidence-unavailable',
      reason: 'StoredVerdict 레코드를 찾을 수 없습니다 (삭제 또는 미생성)',
      traceId: req.traceId,
      scenarioId: req.scenarioId,
      scenarioVersion: req.expectedScenarioVersion,
      externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
    };
  }

  if (stored.id !== req.expectedStoredVerdictId) {
    return {
      status: 'stale',
      reason: `StoredVerdict ID 불일치 (expected=${req.expectedStoredVerdictId}, actual=${stored.id})`,
      traceId: req.traceId,
      scenarioId: req.scenarioId,
      scenarioVersion: req.expectedScenarioVersion,
      storedVerdictId: stored.id,
      externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
    };
  }

  const actualDigest = await computeVerdictDigest(stored.report);
  if (actualDigest !== req.expectedDigest) {
    return {
      status: 'stale',
      reason: 'VerdictReport digest 불일치 (보고서 변조 또는 재계산됨)',
      traceId: req.traceId,
      scenarioId: req.scenarioId,
      scenarioVersion: req.expectedScenarioVersion,
      storedVerdictId: stored.id,
      digest: actualDigest,
      externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
    };
  }

  return {
    status: 'verified',
    traceId: req.traceId,
    scenarioId: req.scenarioId,
    scenarioVersion: currentVersion,
    storedVerdictId: stored.id,
    overallVerdict: stored.report.overall_verdict,
    digest: actualDigest,
    externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
  };
}

export interface GateRunEvidencePinRequest {
  readonly requesterScope: string;
  readonly ownerScope: string;
  readonly gateDocId: string;
  readonly expectedDocVersion: number;
  readonly expectedGitSha?: string;
}

export interface GateRunEvidencePinResult {
  readonly status: PinResolutionStatus;
  readonly reason?: string;
  readonly gateDocId: string;
  readonly expectedDocVersion: number;
  readonly actualDocVersion?: number;
  readonly runId?: number;
  readonly gitSha?: string | null;
  readonly externalAuthorityStatus: ExternalAuthorityStatus;
}

export function resolveGateRunEvidencePin(
  req: GateRunEvidencePinRequest,
  ports: {
    readonly gateRunRead: GateRunReadPort;
    readonly authorizer: PinAuthorizer;
  },
): GateRunEvidencePinResult {
  if (!ports.authorizer.canRead(req.requesterScope, req.ownerScope)) {
    return {
      status: 'unauthorized',
      reason: '요청 스코프에 해당 GateRun 읽기 권한이 없습니다',
      gateDocId: req.gateDocId,
      expectedDocVersion: req.expectedDocVersion,
      externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
    };
  }

  const lastRun = ports.gateRunRead.getLatestByGate(req.gateDocId);
  if (!lastRun) {
    return {
      status: 'evidence-unavailable',
      reason: 'GateRun 실행 기록이 없습니다',
      gateDocId: req.gateDocId,
      expectedDocVersion: req.expectedDocVersion,
      externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
    };
  }

  if (lastRun.docVersion !== req.expectedDocVersion) {
    return {
      status: 'stale',
      reason: `gateDocVersion 상승/불일치 (expected=${req.expectedDocVersion}, actual=${lastRun.docVersion})`,
      gateDocId: req.gateDocId,
      expectedDocVersion: req.expectedDocVersion,
      actualDocVersion: lastRun.docVersion,
      runId: lastRun.id,
      gitSha: lastRun.gitSha,
      externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
    };
  }

  if (req.expectedGitSha && lastRun.gitSha !== req.expectedGitSha) {
    return {
      status: 'stale',
      reason: `Git SHA 불일치 (expected=${req.expectedGitSha}, actual=${lastRun.gitSha ?? 'null'})`,
      gateDocId: req.gateDocId,
      expectedDocVersion: req.expectedDocVersion,
      actualDocVersion: lastRun.docVersion,
      runId: lastRun.id,
      gitSha: lastRun.gitSha,
      externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
    };
  }

  if (lastRun.outcome !== 'pass') {
    return {
      status: 'stale',
      reason: `최신 GateRun 결과가 pass가 아닙니다 (outcome=${lastRun.outcome})`,
      gateDocId: req.gateDocId,
      expectedDocVersion: req.expectedDocVersion,
      actualDocVersion: lastRun.docVersion,
      runId: lastRun.id,
      gitSha: lastRun.gitSha,
      externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
    };
  }

  return {
    status: 'verified',
    gateDocId: req.gateDocId,
    expectedDocVersion: req.expectedDocVersion,
    actualDocVersion: lastRun.docVersion,
    runId: lastRun.id,
    gitSha: lastRun.gitSha,
    externalAuthorityStatus: UNCLAIMED_EXTERNAL_AUTHORITY,
  };
}
