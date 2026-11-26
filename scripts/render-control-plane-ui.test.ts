// @def.boundary docs-control-plane
// @def.doc control-plane-terminology

import { describe, expect, it } from 'vitest';
import { runEvidenceFlowRoundtrip } from './evidence-flow-roundtrip.ts';
import { renderControlPlaneHtml } from './render-control-plane-ui.ts';

describe('unified control-plane prototype UI (2-tier + 5 cases)', () => {
  it('renders live Rust roundtrip bundle with 2-tier surface hierarchy and modern web standards', async () => {
    const bundle = await runEvidenceFlowRoundtrip();
    const html = renderControlPlaneHtml(bundle);

    // dark-mode & modern web guidance checks
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain('color-scheme: light dark;');
    expect(html).toContain('light-dark(');

    // accessible tabs + responsive tables checks
    expect(html).toContain('focusgroup="tablist nomemory"');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain('hidden="until-found"');
    expect(html).toContain('role="region"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('container-type: inline-size;');

    // 2-tier hierarchy + terminology + 5 cases checks
    expect(html).toContain('evidence-flow-portal');
    expect(html).toContain('qa-sdk-runtime-console');
    expect(html).toContain('Match Verdict [qa-sdk]');
    expect(html).toContain('Conformance Verdict [evidence-flow]');
    expect(html).toContain('Evidence Pin Status');
    expect(html).toContain('External Authority: unclaimed');
    expect(html).toContain('payment-fsm-routing');
    expect(html).toContain('fsm-violation-fail');
    expect(html).toContain('transform-fail');
    expect(html).toContain('record_verified');
    expect(html).toContain('inconclusive');
    expect(html).toContain('stale-blocked');
  });
});
