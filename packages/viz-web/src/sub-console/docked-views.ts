// @def.boundary viz-system-root
// @def.doc viz-system-root

/**
 * TD-006 Phase 2–3 Docked Operational Sub-Console Views.
 *
 * 5개 운영 웹 앱(@qa-sdk/registry-ui, @qa-sdk/docs-explorer,
 * @qa-sdk/operational-ontology-web, @qa-sdk/authorization-monitor-web,
 * @qa-sdk/taxonomy-web)의 읽기·진단 표면을 @qa-sdk/viz-web Sub-Console 탭으로 도킹한다.
 */

import {
  authorizationGraphToOntologyView,
  layoutOntologyGraph,
  operationalStoreToOntologyView,
  renderOntologyGraphSvg,
  type AuthorizationGraphLike,
  type OntologyGraphViewModel,
  type OntologyLane,
  type OperationalStoreLike,
} from 'viz-core/ontology-graph';

// ── Phase 2.1: Catalog & Axes (@qa-sdk/registry-ui) ────────────

export interface DockedAxisDef {
  readonly id: string;
  readonly entries: readonly string[];
  readonly capacity: number;
}

export interface DockedPrefixDef {
  readonly id: string;
  readonly version: string;
  readonly owner: string;
  readonly category: string;
  readonly dimAxisIds: readonly string[];
}

export interface ResolvedPrefixProfile {
  readonly id: string;
  readonly version: string;
  readonly owner: string;
  readonly category: string;
  readonly dimAxisIds: readonly string[];
  readonly shape: readonly number[];
  readonly strides: readonly number[];
  readonly capacity: number;
  readonly bits: number;
}

export const SAMPLE_DOCKED_AXES: readonly DockedAxisDef[] = [
  { id: 'service', entries: ['payment-api', 'fraud-engine', 'ledger-worker', 'portal'], capacity: 8 },
  { id: 'env', entries: ['prod', 'staging', 'dev', 'local'], capacity: 4 },
  { id: 'payment_status', entries: ['received', 'scored', 'authorized', 'settled', 'declined'], capacity: 8 },
  { id: 'risk_tier', entries: ['low', 'medium', 'high', 'critical'], capacity: 4 },
  { id: 'verdict', entries: ['pass', 'fail', 'degraded', 'unknown'], capacity: 4 },
];

export const SAMPLE_DOCKED_PREFIXES: readonly DockedPrefixDef[] = [
  {
    id: 'payment_tx',
    version: 'v1',
    owner: 'payments',
    category: 'event',
    dimAxisIds: ['service', 'payment_status', 'risk_tier'],
  },
  {
    id: 'decision_event',
    version: 'v1',
    owner: 'governance',
    category: 'observation',
    dimAxisIds: ['service', 'env', 'verdict'],
  },
  {
    id: 'model_apply',
    version: 'v1',
    owner: 'decision-flow',
    category: 'observation',
    dimAxisIds: ['env', 'risk_tier', 'verdict'],
  },
];

export function computePrefixProfiles(
  axes: readonly DockedAxisDef[],
  prefixes: readonly DockedPrefixDef[],
): readonly ResolvedPrefixProfile[] {
  const axisMap = new Map(axes.map((a) => [a.id, a]));
  return prefixes.map((prefix) => {
    const shape = prefix.dimAxisIds.map((axisId) => Math.max(1, axisMap.get(axisId)?.capacity ?? 1));
    const strides: number[] = [];
    let stride = 1;
    for (let i = shape.length - 1; i >= 0; i--) {
      strides.unshift(stride);
      stride *= shape[i];
    }
    const capacity = stride;
    return {
      ...prefix,
      shape,
      strides,
      capacity,
      bits: capacity <= 1 ? 0 : Math.ceil(Math.log2(capacity)),
    };
  });
}

export function normalizeCatalogPayload(raw: unknown): {
  axes: readonly DockedAxisDef[];
  prefixes: readonly DockedPrefixDef[];
} | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as { axes?: unknown; prefixes?: unknown };
  if (!Array.isArray(record.axes) || !Array.isArray(record.prefixes)) return null;

  const axes: DockedAxisDef[] = [];
  for (const item of record.axes) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string') continue;
    const entries = Array.isArray(obj.entries)
      ? obj.entries.filter((e): e is string => typeof e === 'string')
      : [];
    const capacity =
      typeof obj.capacity === 'number' && obj.capacity > 0
        ? obj.capacity
        : Math.max(2, entries.length * 2);
    axes.push({ id: obj.id, entries, capacity });
  }

  const prefixes: DockedPrefixDef[] = [];
  for (const item of record.prefixes) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string') continue;
    const dimAxisIds = Array.isArray(obj.dimAxisIds)
      ? obj.dimAxisIds.filter((d): d is string => typeof d === 'string')
      : Array.isArray(obj.dims)
        ? obj.dims.filter((d): d is string => typeof d === 'string')
        : [];
    prefixes.push({
      id: obj.id,
      version: typeof obj.version === 'string' ? obj.version : 'v1',
      owner: typeof obj.owner === 'string' ? obj.owner : 'core',
      category: typeof obj.category === 'string' ? obj.category : 'entity',
      dimAxisIds,
    });
  }

  return axes.length > 0 || prefixes.length > 0 ? { axes, prefixes } : null;
}

// ── Phase 2.2: Specs & Definitions (@qa-sdk/docs-explorer) ─────

export interface DockedSpecEntry {
  readonly id: string;
  readonly title: string;
  readonly scope: string;
  readonly aspect: string;
  readonly lifecycle: string;
  readonly tier: string;
  readonly purpose: string;
  readonly ref: string;
  readonly links: readonly { readonly target: string; readonly type: string }[];
}

export const SAMPLE_DOCKED_SPECS: readonly DockedSpecEntry[] = [
  {
    id: 'evidence-flow-interop-boundary',
    title: 'Evidence-Flow 상호운용 경계 규칙',
    scope: 'constraint',
    aspect: 'tech_constraint',
    lifecycle: 'approved',
    tier: 'layout',
    purpose: 'evidence-flow 정적 의무와 qa-sdk 런타임 관측 간 책임 경계 및 4대 중복 해소 고정',
    ref: 'docs/specs/system/evidence-flow-interop-boundary.rule.md',
    links: [{ target: 'evidence-flow-observation-bridge', type: 'refs' }],
  },
  {
    id: 'evidence-flow-observation-bridge',
    title: 'Evidence-Flow Runtime Observation 브릿지 계약',
    scope: 'interface',
    aspect: 'api_contract',
    lifecycle: 'approved',
    tier: 'component',
    purpose: 'ProtocolEnvelope(runtime.observation) 투영 및 Fail-Closed Crosswalk 정의',
    ref: 'docs/specs/system/evidence-flow-observation-bridge.spec.md',
    links: [{ target: 'evidence-flow-interop-boundary', type: 'refines' }],
  },
  {
    id: 'control-plane-terminology',
    title: '통합 관제 표준 용어 규약',
    scope: 'meta',
    aspect: 'proposal_design',
    lifecycle: 'approved',
    tier: 'component',
    purpose: '8대 충돌 용어 및 내부 중복 명칭 분리 표준 고정',
    ref: 'docs/specs/system/control-plane-terminology.spec.md',
    links: [{ target: 'identity-hierarchy', type: 'refs' }],
  },
  {
    id: 'multi-cluster-topology',
    title: '다중 클러스터 토폴로지 · 공통 커널 규칙',
    scope: 'constraint',
    aspect: 'tech_constraint',
    lifecycle: 'approved',
    tier: 'layout',
    purpose: '6대 클러스터(A–F) 소유권, 원자 타입 SSOT, 동결·격리 규칙 고정',
    ref: 'docs/specs/system/multi-cluster-topology.rule.md',
    links: [{ target: 'evidence-flow-interop-boundary', type: 'refs' }],
  },
  {
    id: 'identity-hierarchy',
    title: '식별자 · 해시 계층 규약',
    scope: 'meta',
    aspect: 'proposal_design',
    lifecycle: 'approved',
    tier: 'component',
    purpose: 'SourceRef, ConnectionRef, Coordinate Address, DefId, SemanticFingerprint, VerdictDigest 계층 고정',
    ref: 'docs/specs/system/identity-hierarchy.spec.md',
    links: [{ target: 'control-plane-terminology', type: 'refs' }],
  },
  {
    id: 'graph-taxonomy',
    title: '7종 그래프 역할 분류 및 수렴 규칙',
    scope: 'meta',
    aspect: 'proposal_design',
    lifecycle: 'approved',
    tier: 'layout',
    purpose: '생태계 7종 그래프 단일 질문 분리 및 TD-005 PipeGraph → SpecGraph 수렴 고정',
    ref: 'docs/specs/system/graph-taxonomy.spec.md',
    links: [{ target: 'multi-cluster-topology', type: 'refs' }],
  },
  {
    id: 'verification-rule-lifecycle',
    title: '5단계 규칙 · 검증 생명주기 규약',
    scope: 'constraint',
    aspect: 'tech_constraint',
    lifecycle: 'approved',
    tier: 'component',
    purpose: '설계→정적→스펙→런타임→게이트 5단계 및 ConstraintDef 3층 분리 고정',
    ref: 'docs/specs/system/verification-rule-lifecycle.spec.md',
    links: [{ target: 'control-plane-terminology', type: 'refs' }],
  },
  {
    id: 'control-plane-surface-consolidation',
    title: 'TD-005 · TD-006 그래프 수렴 및 웹·UI 통합 지도',
    scope: 'meta',
    aspect: 'proposal_design',
    lifecycle: 'approved',
    tier: 'layout',
    purpose: '11개 웹·UI 패키지의 2계층 통합 관제 재배치 및 Phase 1–3 도킹 로드맵',
    ref: 'docs/specs/system/control-plane-surface-consolidation.spec.md',
    links: [{ target: 'graph-taxonomy', type: 'refs' }],
  },
];

export function filterDockedSpecs(
  specs: readonly DockedSpecEntry[],
  filter: { readonly scope?: string; readonly query?: string },
): readonly DockedSpecEntry[] {
  const q = filter.query?.trim().toLowerCase() ?? '';
  const scope = filter.scope?.trim() ?? 'all';
  return specs.filter((spec) => {
    if (scope !== 'all' && spec.scope !== scope) return false;
    if (!q) return true;
    return (
      spec.id.toLowerCase().includes(q) ||
      spec.title.toLowerCase().includes(q) ||
      spec.purpose.toLowerCase().includes(q)
    );
  });
}

export function normalizeDocsExplorerPayload(raw: unknown): readonly DockedSpecEntry[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as { nodes?: unknown };
  if (!Array.isArray(record.nodes)) return null;
  const out: DockedSpecEntry[] = [];
  for (const item of record.nodes) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string') continue;
    out.push({
      id: obj.id,
      title: typeof obj.title === 'string' ? obj.title : obj.id,
      scope: typeof obj.scope === 'string' ? obj.scope : 'meta',
      aspect: typeof obj.aspect === 'string' ? obj.aspect : 'proposal_design',
      lifecycle: typeof obj.lifecycle === 'string' ? obj.lifecycle : 'draft',
      tier: typeof obj.tier === 'string' ? obj.tier : 'component',
      purpose: typeof obj.purpose === 'string' ? obj.purpose : '',
      ref: typeof obj.ref === 'string' ? obj.ref : '',
      links: Array.isArray(obj.links)
        ? obj.links.filter(
            (l): l is { target: string; type: string } =>
              Boolean(l) &&
              typeof l === 'object' &&
              typeof (l as Record<string, unknown>).target === 'string' &&
              typeof (l as Record<string, unknown>).type === 'string',
          )
        : [],
    });
  }
  return out;
}

// ── Phase 3.1: Operational Ontology (@qa-sdk/operational-ontology-web) ──

export const SAMPLE_OPERATIONAL_STORE: OperationalStoreLike = {
  objects: [
    {
      objectId: 'trv-payment-001',
      objectKind: 'traversal',
      canonicalKey: 'payment-fsm-routing/trace-001',
      schemaVersion: '1.0.0',
      lifecycle: 'active',
      updatedAt: '2026-11-27T00:00:00Z',
    },
    {
      objectId: 'governance-run-001',
      objectKind: 'governance_run',
      canonicalKey: 'run:payment-fsm:v1',
      schemaVersion: '1.0.0',
      lifecycle: 'passed',
      updatedAt: '2026-11-27T00:00:05Z',
    },
  ],
  facets: [
    {
      objectId: 'governance-run-001',
      facetKind: 'conformance',
      version: '1.0.0',
      recordedAt: '2026-11-27T00:00:05Z',
    },
  ],
  observations: [
    {
      observationId: 'obs-payment-001',
      targetObjectId: 'trv-payment-001',
      observationKind: 'runtime.observation',
      observedAt: '2026-11-27T00:00:02Z',
    },
  ],
  projections: [
    {
      projectionId: 'snap-payment',
      projectionKind: 'runtime_snapshot',
      targetScope: 'payment-fsm-routing',
      payloadJson: { flowId: 'payment-fsm-routing', traversalId: 'trv-payment-001' },
    },
    {
      projectionId: 'snap-payment:corridor-fsm',
      projectionKind: 'corridor_projection',
      targetScope: 'payment-fsm-routing',
      builtFrom: ['snap-payment'],
      payloadJson: { canonicalKey: 'fsm:Payment.status' },
    },
    {
      projectionId: 'snap-payment:checkpoint-pin',
      projectionKind: 'checkpoint_projection',
      targetScope: 'payment-fsm-routing',
      builtFrom: ['snap-payment:corridor-fsm'],
      payloadJson: { rootCheckpointId: 'exact-pin:vrd-fsm-001' },
    },
  ],
};

export interface OntologyPanelResult {
  readonly viewModel: OntologyGraphViewModel;
  readonly svg: string;
  readonly visibleNodeCount: number;
  readonly totalNodeCount: number;
}

export function buildOperationalOntologyPanel(
  store: OperationalStoreLike = SAMPLE_OPERATIONAL_STORE,
  laneFilter: 'all' | OntologyLane = 'all',
): OntologyPanelResult {
  const rawModel = operationalStoreToOntologyView(store);
  const filteredNodes =
    laneFilter === 'all' ? rawModel.nodes : rawModel.nodes.filter((n) => n.lane === laneFilter);
  const visibleIds = new Set(filteredNodes.map((n) => n.id));
  const filteredModel: OntologyGraphViewModel = {
    nodes: filteredNodes,
    edges: rawModel.edges.filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to)),
    metrics: rawModel.metrics,
  };
  const positioned = layoutOntologyGraph(filteredModel);
  const svg = renderOntologyGraphSvg(positioned);
  return {
    viewModel: filteredModel,
    svg,
    visibleNodeCount: filteredNodes.length,
    totalNodeCount: rawModel.nodes.length,
  };
}

// ── Phase 3.2: Auth Monitor (@qa-sdk/authorization-monitor-web) ──

export type AuthFocusMode = 'all' | 'proxy' | 'application';

export const SAMPLE_AUTH_GRAPH: AuthorizationGraphLike = {
  nodes: [
    {
      nodeId: 'policy:fsm-read',
      kind: 'policy',
      coord: { anchor: 'cerbos.payment.verdict.read', taxonomies: { action: 'read' } },
    },
    {
      nodeId: 'enf:proxy-gateway',
      kind: 'enforcement_point',
      coord: { anchor: '/api/v1/protocols', taxonomies: { resource_kind: 'proxy_route' } },
    },
    {
      nodeId: 'enf:service-pin',
      kind: 'enforcement_point',
      coord: {
        anchor: 'resolveVerdictEvidencePin',
        taxonomies: { enforcement_kind: 'service_middleware', resource_kind: 'domain_resource' },
      },
    },
    {
      nodeId: 'dec:allow-control-plane',
      kind: 'decision',
      coord: { anchor: 'allow (scope=control-plane)', taxonomies: { verdict: 'allow' } },
    },
  ],
  relations: [
    {
      relationId: 'r1',
      kind: 'governs',
      fromNodeId: 'policy:fsm-read',
      toNodeId: 'enf:proxy-gateway',
    },
    {
      relationId: 'r2',
      kind: 'propagates',
      fromNodeId: 'enf:proxy-gateway',
      toNodeId: 'enf:service-pin',
    },
    {
      relationId: 'r3',
      kind: 'evaluates',
      fromNodeId: 'enf:service-pin',
      toNodeId: 'dec:allow-control-plane',
    },
  ],
};

export function buildAuthMonitorPanel(
  graph: AuthorizationGraphLike = SAMPLE_AUTH_GRAPH,
  focus: AuthFocusMode = 'all',
): OntologyPanelResult {
  const rawModel = authorizationGraphToOntologyView(graph);
  const filteredNodes =
    focus === 'all'
      ? rawModel.nodes
      : rawModel.nodes.filter((n) => n.lane === focus || n.lane === 'policy' || n.lane === 'decision');
  const visibleIds = new Set(filteredNodes.map((n) => n.id));
  const filteredModel: OntologyGraphViewModel = {
    nodes: filteredNodes,
    edges: rawModel.edges.filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to)),
    metrics: rawModel.metrics,
  };
  const positioned = layoutOntologyGraph(filteredModel);
  const svg = renderOntologyGraphSvg(positioned);
  return {
    viewModel: filteredModel,
    svg,
    visibleNodeCount: filteredNodes.length,
    totalNodeCount: rawModel.nodes.length,
  };
}

// ── Phase 3.3: Taxonomy Preview (@qa-sdk/taxonomy-web) ──────────

export interface DockedTaxonomyUnit {
  readonly taxonomyId: string;
  readonly unitId: string;
  readonly label: string;
  readonly lifecycle: string;
  readonly entries: readonly string[];
}

export const SAMPLE_DOCKED_TAXONOMY: readonly DockedTaxonomyUnit[] = [
  {
    taxonomyId: 'payment-domain',
    unitId: 'tax:payment.status',
    label: 'Payment FSM Register States',
    lifecycle: 'approved',
    entries: ['received', 'scored', 'authorized', 'settled', 'declined'],
  },
  {
    taxonomyId: 'verification-verdict',
    unitId: 'tax:conformance.verdict',
    label: 'Conformance Verdict Enum',
    lifecycle: 'approved',
    entries: ['pass', 'fail', 'inconclusive', 'not_run', 'unsupported'],
  },
  {
    taxonomyId: 'evidence-assurance',
    unitId: 'tax:evidence.assurance',
    label: 'Evidence Assurance Tier',
    lifecycle: 'approved',
    entries: ['record_verified', 'self_reported', 'unverified'],
  },
];

export function filterDockedTaxonomy(
  units: readonly DockedTaxonomyUnit[],
  query: string,
): readonly DockedTaxonomyUnit[] {
  const q = query.trim().toLowerCase();
  if (!q) return units;
  return units.filter(
    (unit) =>
      unit.taxonomyId.toLowerCase().includes(q) ||
      unit.unitId.toLowerCase().includes(q) ||
      unit.label.toLowerCase().includes(q) ||
      unit.entries.some((e) => e.toLowerCase().includes(q)),
  );
}

export function normalizeTaxonomyPayload(raw: unknown): readonly DockedTaxonomyUnit[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as { taxonomies?: unknown; units?: unknown };
  const source = Array.isArray(record.units)
    ? record.units
    : Array.isArray(record.taxonomies)
      ? record.taxonomies
      : null;
  if (!source) return null;

  const out: DockedTaxonomyUnit[] = [];
  for (const item of source) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const taxonomyId = typeof obj.taxonomyId === 'string' ? obj.taxonomyId : typeof obj.id === 'string' ? obj.id : null;
    if (!taxonomyId) continue;
    out.push({
      taxonomyId,
      unitId: typeof obj.unitId === 'string' ? obj.unitId : `tax:${taxonomyId}`,
      label: typeof obj.label === 'string' ? obj.label : typeof obj.name === 'string' ? obj.name : taxonomyId,
      lifecycle: typeof obj.lifecycle === 'string' ? obj.lifecycle : 'draft',
      entries: Array.isArray(obj.entries)
        ? obj.entries.filter((e): e is string => typeof e === 'string')
        : [],
    });
  }
  return out.length > 0 ? out : null;
}
