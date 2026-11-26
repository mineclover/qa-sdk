// @def.boundary viz-system-root
// @def.doc viz-system-root

import type {
  AnyProtocolEnvelopeWire,
  ConformanceVerdictWire,
  EvidenceAssuranceLevelWire,
} from '@qa-sdk/evidence-flow-bridge';
import type { SubConsoleCaseEntry } from './sample-projections.js';

export type SubConsoleTabId =
  | 'overview'
  | 'transitions'
  | 'gateway'
  | 'catalog'
  | 'specs'
  | 'ontology'
  | 'auth-monitor'
  | 'taxonomy'
  | 'docked-surfaces';

const VALID_TABS: ReadonlySet<string> = new Set<SubConsoleTabId>([
  'overview',
  'transitions',
  'gateway',
  'catalog',
  'specs',
  'ontology',
  'auth-monitor',
  'taxonomy',
  'docked-surfaces',
]);

export interface SubConsoleQueryParams {
  readonly caseId?: string;
  readonly dataFlowId?: string;
  readonly documentRevision?: string;
  readonly modelFingerprint?: string;
  readonly traceId?: string;
  readonly scenarioId?: string;
  readonly scenarioVersion?: string;
  readonly evidenceRef?: string;
  readonly gatewayUrl?: string;
  readonly tab: SubConsoleTabId;
}

export interface ParsedEvidenceRef {
  readonly raw: string;
  readonly scenarioId?: string;
  readonly scenarioVersion?: string;
  readonly storedVerdictId?: string;
  readonly digest?: string;
}

export interface DockedSurfaceSlot {
  readonly id: string;
  readonly packageName: string;
  readonly tabId: SubConsoleTabId;
  readonly tabLabel: string;
  readonly phase: 'Phase 2' | 'Phase 3';
  readonly status: 'docked';
  readonly purpose: string;
}

export interface GatewaySummary {
  readonly envelopes: readonly AnyProtocolEnvelopeWire[];
  readonly totalCount: number;
  readonly hasRuntimeObservation: boolean;
  readonly hasModelConformance: boolean;
  readonly closedLoopVerified: boolean;
}

export interface SubConsoleViewModel {
  readonly activeCase: SubConsoleCaseEntry;
  readonly activeTab: SubConsoleTabId;
  readonly parsedEvidenceRefs: readonly ParsedEvidenceRef[];
  readonly queryEvidenceRef?: ParsedEvidenceRef;
  readonly pinGuard: {
    readonly status: 'ok' | 'fingerprint-mismatch' | 'document-mismatch';
    readonly message: string | null;
  };
  readonly effectiveConformanceVerdict: ConformanceVerdictWire;
  readonly effectiveAssuranceCeiling: EvidenceAssuranceLevelWire;
  readonly gatewaySummary: GatewaySummary;
  readonly dockedSurfaces: readonly DockedSurfaceSlot[];
  readonly deepLinkQuery: string;
}

export const SUB_CONSOLE_DOCK_SLOTS: readonly DockedSurfaceSlot[] = [
  {
    id: 'registry-ui',
    packageName: '@qa-sdk/registry-ui',
    tabId: 'catalog',
    tabLabel: 'Catalog & Axes',
    phase: 'Phase 2',
    status: 'docked',
    purpose: 'Prefix/axis catalog explorer and mixed-radix capacity calculator',
  },
  {
    id: 'docs-explorer',
    packageName: '@qa-sdk/docs-explorer',
    tabId: 'specs',
    tabLabel: 'Specs & Definitions',
    phase: 'Phase 2',
    status: 'docked',
    purpose: 'definition-catalog graph, E/C/I/S contracts, and source links',
  },
  {
    id: 'operational-ontology-web',
    packageName: '@qa-sdk/operational-ontology-web',
    tabId: 'ontology',
    tabLabel: 'Operational Ontology',
    phase: 'Phase 3',
    status: 'docked',
    purpose: 'Runtime topology snapshot & operational ontology lane visualizer',
  },
  {
    id: 'authorization-monitor-web',
    packageName: '@qa-sdk/authorization-monitor-web',
    tabId: 'auth-monitor',
    tabLabel: 'Auth Monitor',
    phase: 'Phase 3',
    status: 'docked',
    purpose: 'Cerbos/permission-engine policy audit & proxy enforcement visualizer',
  },
  {
    id: 'taxonomy-web',
    packageName: '@qa-sdk/taxonomy-web',
    tabId: 'taxonomy',
    tabLabel: 'Taxonomy Preview',
    phase: 'Phase 3',
    status: 'docked',
    purpose: 'Finite vocabulary search & taxonomy-engine preview panel',
  },
];

function nonEmpty(value: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function parseSubConsoleQuery(search: string): SubConsoleQueryParams {
  const sp = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const rawTab = nonEmpty(sp.get('tab'));
  const tab: SubConsoleTabId =
    rawTab && VALID_TABS.has(rawTab) ? (rawTab as SubConsoleTabId) : 'overview';

  return {
    caseId: nonEmpty(sp.get('caseId')),
    dataFlowId: nonEmpty(sp.get('dataFlowId')),
    documentRevision: nonEmpty(sp.get('documentRevision')),
    modelFingerprint: nonEmpty(sp.get('modelFingerprint')),
    traceId: nonEmpty(sp.get('traceId')),
    scenarioId: nonEmpty(sp.get('scenarioId')),
    scenarioVersion: nonEmpty(sp.get('scenarioVersion')),
    evidenceRef: nonEmpty(sp.get('evidenceRef')),
    gatewayUrl: nonEmpty(sp.get('gatewayUrl')),
    tab,
  };
}

export function buildSubConsoleQuery(params: Partial<SubConsoleQueryParams>): string {
  const sp = new URLSearchParams();
  const orderedKeys: readonly (keyof SubConsoleQueryParams)[] = [
    'caseId',
    'tab',
    'dataFlowId',
    'documentRevision',
    'modelFingerprint',
    'traceId',
    'scenarioId',
    'scenarioVersion',
    'evidenceRef',
    'gatewayUrl',
  ];
  for (const key of orderedKeys) {
    const val = params[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      sp.set(key, val.trim());
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

const EVIDENCE_REF_RE = /^qa-sdk:\/\/verdict\/([^/@]+)@([^/]+)\/([^#]+)#(.+)$/;

export function parseEvidenceRef(ref: string): ParsedEvidenceRef {
  const trimmed = ref.trim();
  const match = EVIDENCE_REF_RE.exec(trimmed);
  if (!match) {
    return { raw: trimmed };
  }
  return {
    raw: trimmed,
    scenarioId: match[1],
    scenarioVersion: match[2],
    storedVerdictId: match[3],
    digest: match[4],
  };
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function resolveSubConsoleViewModel(input: {
  readonly query: SubConsoleQueryParams;
  readonly cases: readonly SubConsoleCaseEntry[];
  readonly gatewayEnvelopes?: readonly AnyProtocolEnvelopeWire[];
}): SubConsoleViewModel {
  if (input.cases.length === 0) {
    throw new Error('SubConsole requires at least one case projection');
  }

  const { query, cases } = input;
  const activeCase =
    (query.caseId ? cases.find((item) => item.id === query.caseId) : undefined) ??
    (query.traceId
      ? cases.find((item) => item.projection.observedContext.executionTraceId === query.traceId)
      : undefined) ??
    (query.evidenceRef
      ? cases.find((item) =>
          item.projection.surfaceHierarchy.drillDownRefs.includes(query.evidenceRef as string),
        )
      : undefined) ??
    cases[0];

  const projection = activeCase.projection;
  const expectedFp = projection.staticContext.modelFingerprint;
  const expectedDocId = projection.staticContext.dataFlowId;

  let pinGuard: SubConsoleViewModel['pinGuard'] = { status: 'ok', message: null };
  let effectiveConformanceVerdict = projection.verdicts.conformanceVerdict;
  let effectiveAssuranceCeiling = projection.observedContext.assuranceCeiling;

  if (query.modelFingerprint && query.modelFingerprint !== expectedFp) {
    pinGuard = {
      status: 'fingerprint-mismatch',
      message: `Drill-down modelFingerprint (${query.modelFingerprint}) does not match active projection (${expectedFp}); fail-closed to unverified/inconclusive.`,
    };
    effectiveConformanceVerdict = 'inconclusive';
    effectiveAssuranceCeiling = 'unverified';
  } else if (query.dataFlowId && query.dataFlowId !== expectedDocId) {
    pinGuard = {
      status: 'document-mismatch',
      message: `Drill-down dataFlowId (${query.dataFlowId}) differs from active projection (${expectedDocId}).`,
    };
  }

  const allEnvelopes = input.gatewayEnvelopes ?? [];
  const docEnvelopes = allEnvelopes.filter((env) => env.documentId === expectedDocId);
  const hasRuntimeObservation = docEnvelopes.some(
    (env) => env.protocolKind === 'runtime.observation',
  );
  const hasModelConformance = docEnvelopes.some(
    (env) => env.protocolKind === 'model.conformance',
  );

  const deepLinkQuery = buildSubConsoleQuery({
    caseId: activeCase.id,
    tab: query.tab,
    dataFlowId: expectedDocId,
    documentRevision: String(projection.staticContext.documentRevision),
    modelFingerprint: expectedFp,
    traceId: projection.observedContext.executionTraceId,
    scenarioId: projection.observedContext.scenarioId,
    scenarioVersion: projection.observedContext.scenarioVersion,
    evidenceRef: projection.observedContext.evidenceRefs[0],
    gatewayUrl: query.gatewayUrl ?? projection.surfaceHierarchy.gatewayUrl,
  });

  return {
    activeCase,
    activeTab: query.tab,
    parsedEvidenceRefs: projection.observedContext.evidenceRefs.map(parseEvidenceRef),
    queryEvidenceRef: query.evidenceRef ? parseEvidenceRef(query.evidenceRef) : undefined,
    pinGuard,
    effectiveConformanceVerdict,
    effectiveAssuranceCeiling,
    gatewaySummary: {
      envelopes: docEnvelopes,
      totalCount: docEnvelopes.length,
      hasRuntimeObservation,
      hasModelConformance,
      closedLoopVerified: hasRuntimeObservation && hasModelConformance,
    },
    dockedSurfaces: SUB_CONSOLE_DOCK_SLOTS,
    deepLinkQuery,
  };
}
