// @def.boundary viz-system-root
// @def.doc viz-system-root

import { describe, expect, it } from 'vitest';
import {
  buildAuthMonitorPanel,
  buildOperationalOntologyPanel,
  computePrefixProfiles,
  filterDockedSpecs,
  filterDockedTaxonomy,
  normalizeCatalogPayload,
  normalizeDocsExplorerPayload,
  normalizeTaxonomyPayload,
  SAMPLE_DOCKED_AXES,
  SAMPLE_DOCKED_PREFIXES,
  SAMPLE_DOCKED_SPECS,
  SAMPLE_DOCKED_TAXONOMY,
} from './docked-views.js';

describe('TD-006 Phase 2-3 docked Sub-Console views', () => {
  it('computes mixed-radix shape, strides, capacity, and bits for docked catalog prefixes', () => {
    const profiles = computePrefixProfiles(SAMPLE_DOCKED_AXES, SAMPLE_DOCKED_PREFIXES);
    expect(profiles).toHaveLength(3);
    expect(profiles[0]).toMatchObject({
      id: 'payment_tx',
      shape: [8, 8, 4],
      strides: [32, 4, 1],
      capacity: 256,
      bits: 8,
    });

    const normalized = normalizeCatalogPayload({
      axes: [{ id: 'custom', entries: ['a', 'b'] }],
      prefixes: [{ id: 'p_custom', dims: ['custom'] }],
    });
    expect(normalized?.axes[0].capacity).toBe(4);
    expect(normalized?.prefixes[0].dimAxisIds).toEqual(['custom']);
  });

  it('filters docked specs by scope/query and normalizes docs-explorer data.json format', () => {
    const constraintSpecs = filterDockedSpecs(SAMPLE_DOCKED_SPECS, {
      scope: 'constraint',
      query: 'cluster',
    });
    expect(constraintSpecs.map((s) => s.id)).toEqual(['multi-cluster-topology']);

    const parsed = normalizeDocsExplorerPayload({
      nodes: [
        {
          id: 'doc-1',
          title: 'Doc 1',
          scope: 'meta',
          aspect: 'proposal_design',
          lifecycle: 'approved',
          purpose: 'Purpose 1',
          links: [{ target: 'doc-2', type: 'refs' }],
        },
      ],
    });
    expect(parsed).toHaveLength(1);
    expect(parsed?.[0].links[0]).toEqual({ target: 'doc-2', type: 'refs' });
  });

  it('renders valid SVG and metrics for Operational Ontology and Auth Monitor via viz-core', () => {
    const ontAll = buildOperationalOntologyPanel();
    expect(ontAll.svg).toContain('<svg');
    expect(ontAll.visibleNodeCount).toBeGreaterThanOrEqual(4);

    const ontGov = buildOperationalOntologyPanel(undefined, 'governance');
    expect(ontGov.visibleNodeCount).toBe(1);

    const authAll = buildAuthMonitorPanel(undefined, 'all');
    expect(authAll.svg).toContain('<svg');
    expect(authAll.visibleNodeCount).toBe(4);

    const authProxy = buildAuthMonitorPanel(undefined, 'proxy');
    expect(authProxy.visibleNodeCount).toBe(3);
  });

  it('filters and normalizes docked taxonomy units', () => {
    const matched = filterDockedTaxonomy(SAMPLE_DOCKED_TAXONOMY, 'settled');
    expect(matched.map((u) => u.taxonomyId)).toEqual(['payment-domain']);

    const parsed = normalizeTaxonomyPayload({
      taxonomies: [{ id: 'risk', name: 'Risk Tier', entries: ['low', 'high'] }],
    });
    expect(parsed).toEqual([
      {
        taxonomyId: 'risk',
        unitId: 'tax:risk',
        label: 'Risk Tier',
        lifecycle: 'draft',
        entries: ['low', 'high'],
      },
    ]);
  });
});
