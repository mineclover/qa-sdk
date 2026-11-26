// @def.boundary docs-control-plane
// @def.doc control-plane-terminology

/**
 * Unified Control-Plane Prototype UI Renderer (`qa-sdk ↔ evidence-flow`).
 *
 * `control-plane-terminology.spec.md` 네이밍 규칙과 `modern-web-guidance`
 * (`dark-mode`, `responsive-table`, `tabs`) 가이드에 따라 실연동 번들을
 * 단일 Read-Only 관제 대시보드 HTML로 렌더링한다.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  runEvidenceFlowRoundtrip,
  type ControlPlaneLiveBundle,
  type RoundtripCaseSnapshot,
} from './evidence-flow-roundtrip.ts';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function serializeBundleForScriptTag(bundle: ControlPlaneLiveBundle): string {
  return JSON.stringify(bundle).replaceAll('<', '\\u003c');
}

function badgeToneClass(value: string): string {
  if (value === 'pass' || value === 'verified' || value === 'record_verified' || value === 'ready') {
    return 'tone-pass';
  }
  if (value === 'fail' || value === 'violated' || value === 'counterexample') {
    return 'tone-fail';
  }
  if (
    value === 'inconclusive' ||
    value === 'stale' ||
    value === 'degraded' ||
    value === 'self_reported' ||
    value === 'blocked'
  ) {
    return 'tone-warn';
  }
  return 'tone-muted';
}

function renderCaseButtons(cases: readonly RoundtripCaseSnapshot[], activeId: string): string {
  return cases
    .map((item) => {
      const selected = item.id === activeId;
      const tone = badgeToneClass(item.projection.verdicts.conformanceVerdict);
      return `<button
        type="button"
        class="case-chip ${tone}"
        data-case-id="${escapeHtml(item.id)}"
        aria-pressed="${selected ? 'true' : 'false'}"
      >
        <span class="case-title">${escapeHtml(item.title)}</span>
        <span class="case-meta">Match: ${escapeHtml(item.projection.verdicts.matchVerdict)} · Conformance: ${escapeHtml(item.projection.verdicts.conformanceVerdict)}</span>
      </button>`;
    })
    .join('\n');
}

/**
 * `ControlPlaneLiveBundle`을 단일 독립 HTML 관제 뷰로 렌더링한다.
 */
export function renderControlPlaneHtml(bundle: ControlPlaneLiveBundle): string {
  const caseList: readonly RoundtripCaseSnapshot[] = [
    bundle.cases.verifiedPass,
    bundle.cases.fsmViolationFail,
    bundle.cases.transformFail,
    bundle.cases.degradedInconclusive,
    bundle.cases.staleBlocked,
  ];
  const initialCase = bundle.cases.verifiedPass;
  const safeBundleJson = serializeBundleForScriptTag(bundle);

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>Unified Control-Plane — ${escapeHtml(initialCase.projection.staticContext.dataFlowId)}</title>
  <style>
    :root {
      --bg-light: #f4f6f9;
      --bg-dark: #0e131b;
      --surface-light: #ffffff;
      --surface-dark: #161d28;
      --surface-subtle-light: #eef2f6;
      --surface-subtle-dark: #1e2736;
      --text-light: #131922;
      --text-dark: #edf2f7;
      --muted-light: #4f5d75;
      --muted-dark: #9aa8bd;
      --border-light: #d5dce6;
      --border-dark: #2a3548;
      --accent-light: #0f5cc0;
      --accent-dark: #63b3ed;
      --pass-bg-light: #e6f6ec;
      --pass-bg-dark: #123322;
      --pass-fg-light: #0f6b3a;
      --pass-fg-dark: #68d391;
      --fail-bg-light: #fdecec;
      --fail-bg-dark: #3b171b;
      --fail-fg-light: #b42318;
      --fail-fg-dark: #fc8181;
      --warn-bg-light: #fef5e2;
      --warn-bg-dark: #3a2a0d;
      --warn-fg-light: #9a5b00;
      --warn-fg-dark: #f6ad55;
      --track-light: #e5e9f0;
      --track-dark: #1f2937;
      --thumb-light: #6b7280;
      --thumb-dark: #8a99ad;

      --bg: var(--bg-light);
      --surface-card: var(--surface-light);
      --surface-subtle: var(--surface-subtle-light);
      --text-main: var(--text-light);
      --text-muted: var(--muted-light);
      --border: var(--border-light);
      --accent: var(--accent-light);
      --pass-bg: var(--pass-bg-light);
      --pass-fg: var(--pass-fg-light);
      --fail-bg: var(--fail-bg-light);
      --fail-fg: var(--fail-fg-light);
      --warn-bg: var(--warn-bg-light);
      --warn-fg: var(--warn-fg-light);
      --color-scrollbar-track: var(--track-light);
      --color-scrollbar-thumb: var(--thumb-light);

      @media (prefers-color-scheme: dark) {
        --bg: var(--bg-dark);
        --surface-card: var(--surface-dark);
        --surface-subtle: var(--surface-subtle-dark);
        --text-main: var(--text-dark);
        --text-muted: var(--muted-dark);
        --border: var(--border-dark);
        --accent: var(--accent-dark);
        --pass-bg: var(--pass-bg-dark);
        --pass-fg: var(--pass-fg-dark);
        --fail-bg: var(--fail-bg-dark);
        --fail-fg: var(--fail-fg-dark);
        --warn-bg: var(--warn-bg-dark);
        --warn-fg: var(--warn-fg-dark);
        --color-scrollbar-track: var(--track-dark);
        --color-scrollbar-thumb: var(--thumb-dark);
      }

      @supports (color: light-dark(white, black)) {
        --bg: light-dark(var(--bg-light), var(--bg-dark));
        --surface-card: light-dark(var(--surface-light), var(--surface-dark));
        --surface-subtle: light-dark(var(--surface-subtle-light), var(--surface-subtle-dark));
        --text-main: light-dark(var(--text-light), var(--text-dark));
        --text-muted: light-dark(var(--muted-light), var(--muted-dark));
        --border: light-dark(var(--border-light), var(--border-dark));
        --accent: light-dark(var(--accent-light), var(--accent-dark));
        --pass-bg: light-dark(var(--pass-bg-light), var(--pass-bg-dark));
        --pass-fg: light-dark(var(--pass-fg-light), var(--pass-fg-dark));
        --fail-bg: light-dark(var(--fail-bg-light), var(--fail-bg-dark));
        --fail-fg: light-dark(var(--fail-fg-light), var(--fail-fg-dark));
        --warn-bg: light-dark(var(--warn-bg-light), var(--warn-bg-dark));
        --warn-fg: light-dark(var(--warn-fg-light), var(--warn-fg-dark));
        --color-scrollbar-track: light-dark(var(--track-light), var(--track-dark));
        --color-scrollbar-thumb: light-dark(var(--thumb-light), var(--thumb-dark));
      }

      color-scheme: light dark;
      accent-color: var(--accent);
      scrollbar-color: var(--color-scrollbar-thumb) var(--color-scrollbar-track);
    }

    @supports not (scrollbar-color: auto) {
      .table-wrapper,
      .code-box {
        scrollbar-width: auto;
      }
      .table-wrapper::-webkit-scrollbar,
      .code-box::-webkit-scrollbar {
        width: 12px;
        height: 12px;
      }
      .table-wrapper::-webkit-scrollbar-thumb,
      .code-box::-webkit-scrollbar-thumb {
        background: var(--color-scrollbar-thumb);
      }
      .table-wrapper::-webkit-scrollbar-track,
      .code-box::-webkit-scrollbar-track {
        background: var(--color-scrollbar-track);
      }
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: var(--bg);
      color: var(--text-main);
      line-height: 1.5;
    }

    .app-shell {
      max-inline-size: 1240px;
      margin-inline: auto;
      padding: 1.5rem;
      display: grid;
      gap: 1.25rem;
    }

    .hero-card,
    .panel-body {
      background: var(--surface-card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 1.25rem;
    }

    .hero-top {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 1rem;
    }

    .eyebrow {
      font-size: 0.78rem;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--text-muted);
      margin: 0 0 0.25rem;
    }

    h1 {
      margin: 0;
      font-size: 1.45rem;
    }

    .subtitle {
      margin: 0.35rem 0 0;
      color: var(--text-muted);
      font-size: 0.92rem;
    }

    .verdict-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.35rem 0.65rem;
      border-radius: 999px;
      font-size: 0.82rem;
      font-weight: 600;
      border: 1px solid var(--border);
    }

    .tone-pass {
      background: var(--pass-bg);
      color: var(--pass-fg);
      border-color: currentColor;
    }

    .tone-fail {
      background: var(--fail-bg);
      color: var(--fail-fg);
      border-color: currentColor;
    }

    .tone-warn {
      background: var(--warn-bg);
      color: var(--warn-fg);
      border-color: currentColor;
    }

    .tone-muted {
      background: var(--surface-subtle);
      color: var(--text-muted);
    }

    .case-switcher {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 0.75rem;
      margin-top: 1rem;
    }

    .case-chip {
      text-align: left;
      padding: 0.75rem 0.9rem;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--surface-subtle);
      color: var(--text-main);
      cursor: pointer;
      display: grid;
      gap: 0.2rem;
    }

    .case-chip[aria-pressed="true"] {
      outline: 2px solid var(--accent);
      outline-offset: 1px;
    }

    .case-title {
      font-weight: 700;
      font-size: 0.95rem;
    }

    .case-meta {
      font-size: 0.8rem;
      opacity: 0.9;
    }

    .case-description {
      margin: 0.9rem 0 0;
      padding: 0.75rem 0.9rem;
      background: var(--surface-subtle);
      border-radius: 8px;
      font-size: 0.9rem;
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 0.75rem;
    }

    .kpi-card {
      background: var(--surface-card);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 0.85rem 1rem;
    }

    .kpi-label {
      font-size: 0.78rem;
      color: var(--text-muted);
      margin-bottom: 0.2rem;
    }

    .kpi-value {
      font-weight: 700;
      font-size: 1rem;
      word-break: break-word;
    }

    /* Tabs (modern-web-guidance/tabs) */
    .tabs {
      display: grid;
      gap: 0.75rem;
    }

    .tablist {
      display: flex;
      overflow-x: auto;
      border-block-end: 1px solid var(--border);
      background: var(--surface-card);
      border-radius: 10px 10px 0 0;
      padding-inline: 0.5rem;
      scroll-snap-type: inline proximity;
    }

    .tablist [role="tab"] {
      position: relative;
      flex: none;
      scroll-snap-align: start;
      background: transparent;
      border: 0;
      color: var(--text-muted);
      padding: 0.85rem 1rem;
      font-size: 0.92rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }

    .tablist [role="tab"][aria-selected="true"] {
      color: var(--accent);
    }

    .tablist [role="tab"][aria-selected="true"]::after {
      content: "";
      position: absolute;
      inset: auto 0 0;
      border-block-end: 3px solid var(--accent);
    }

    .panels-stack {
      display: grid;
    }

    .panels-stack > [role="tabpanel"] {
      grid-area: 1 / 1;
    }

    .panel-grid {
      display: grid;
      gap: 1rem;
    }

    h2 {
      margin: 0 0 0.5rem;
      font-size: 1.08rem;
    }

    h3 {
      margin: 0.75rem 0 0.4rem;
      font-size: 0.96rem;
      color: var(--text-muted);
    }

    /* Responsive Tables (modern-web-guidance/responsive-table) */
    .table-wrapper {
      overflow: auto;
      max-inline-size: 100%;
      max-block-size: min(440px, 70vh);
      container-type: inline-size;
      border: 1px solid var(--border);
      border-radius: 8px;
    }

    table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
      font-size: 0.86rem;
    }

    caption {
      text-align: left;
      padding: 0.6rem 0.75rem;
      font-weight: 700;
      background: var(--surface-subtle);
      border-block-end: 1px solid var(--border);
    }

    thead {
      position: sticky;
      inset-block-start: 0;
      z-index: 1;
      background: var(--surface-subtle);
    }

    th,
    td {
      padding: 0.55rem 0.75rem;
      text-align: left;
      border-block-end: 1px solid var(--border);
      vertical-align: top;
    }

    tbody th {
      position: sticky;
      inset-inline-start: 0;
      background: var(--surface-card);
      font-weight: 600;
    }

    @container (width < 600px) {
      table,
      thead,
      tbody,
      tr,
      th,
      td {
        display: block;
      }

      thead {
        display: none;
      }

      tr {
        margin-block-end: 1rem;
        border: 1px solid var(--border);
        border-radius: 6px;
      }

      tbody th {
        position: sticky;
        inset-block-start: 0;
        z-index: 2;
        background: var(--surface-subtle);
      }

      table[data-table="obligations"] {
        --label-2: "Kind";
        --label-3: "Subject";
        --label-4: "Status";
        --label-5: "Basis";
        --label-6: "Detail";
      }

      table[data-table="transitions"] {
        --label-2: "Instance";
        --label-3: "From";
        --label-4: "To";
      }

      table[data-table="matrix"] {
        --label-2: "primary";
        --label-3: "failover";
      }

      td:nth-child(2)::before {
        content: var(--label-2) ": ";
        font-weight: 600;
      }
      td:nth-child(3)::before {
        content: var(--label-3) ": ";
        font-weight: 600;
      }
      td:nth-child(4)::before {
        content: var(--label-4) ": ";
        font-weight: 600;
      }
      td:nth-child(5)::before {
        content: var(--label-5) ": ";
        font-weight: 600;
      }
      td:nth-child(6)::before {
        content: var(--label-6) ": ";
        font-weight: 600;
      }
    }

    pre.code-box {
      margin: 0;
      padding: 0.85rem;
      border-radius: 8px;
      border: 1px solid #2a3548;
      background: #121821;
      color: #e6edf3;
      overflow: auto;
      max-block-size: 360px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.8rem;
      color-scheme: dark;
      accent-color: var(--accent-dark);
    }

    ul.clean-list {
      margin: 0.25rem 0 0;
      padding-inline-start: 1.2rem;
    }

    .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.84em;
    }
  </style>
</head>
<body>
  <main class="app-shell">
    <section class="hero-card">
      <div class="hero-top">
        <div>
          <p class="eyebrow">2-Tier Surface · Upper: evidence-flow Portal → Lower: qa-sdk Sub-Console</p>
          <h1>Data Flow Control-Plane: <span class="mono">${escapeHtml(initialCase.projection.staticContext.dataFlowId)}</span></h1>
          <p class="subtitle">
            Upper Portal <span class="mono">${escapeHtml(bundle.gatewayUrl)}/api/v1/protocols</span>
            · Scenario <span class="mono">${escapeHtml(bundle.scenario.scenarioId)}@${escapeHtml(bundle.scenario.scenarioVersion)}</span>
            · Execution Trace <span class="mono">${escapeHtml(initialCase.projection.observedContext.executionTraceId)}</span>
          </p>
        </div>
        <div class="verdict-badges" id="verdict-badges">
          <span class="badge ${badgeToneClass(initialCase.projection.verdicts.matchVerdict)}">Match Verdict [qa-sdk]: ${escapeHtml(initialCase.projection.verdicts.matchVerdict)}</span>
          <span class="badge ${badgeToneClass(initialCase.projection.verdicts.conformanceVerdict)}">Conformance Verdict [evidence-flow]: ${escapeHtml(initialCase.projection.verdicts.conformanceVerdict)}</span>
          <span class="badge ${badgeToneClass(initialCase.projection.observedContext.assuranceCeiling)}">Assurance Level: ${escapeHtml(initialCase.projection.observedContext.assuranceCeiling)}</span>
          <span class="badge tone-muted">External Authority: unclaimed</span>
        </div>
      </div>

      <div class="case-switcher" id="case-switcher" role="group" aria-label="Roundtrip Verification Cases">
        ${renderCaseButtons(caseList, initialCase.id)}
      </div>

      <p class="case-description" id="case-description">${escapeHtml(initialCase.description)}</p>
    </section>

    <section class="kpi-grid" id="kpi-grid" aria-label="Pinned Identity & Coordinate Summary">
      <div class="kpi-card">
        <div class="kpi-label">SemanticFingerprint (static)</div>
        <div class="kpi-value mono">${escapeHtml(initialCase.projection.staticContext.modelFingerprint)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Control-Plane Hierarchy</div>
        <div class="kpi-value mono">${escapeHtml(initialCase.projection.surfaceHierarchy.upperControlPlane)} → ${escapeHtml(initialCase.projection.surfaceHierarchy.subConsole)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Evidence Pin Status</div>
        <div class="kpi-value mono">${escapeHtml(initialCase.projection.observedContext.evidencePinStatus)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Decision Orthogonality (Cramér's V)</div>
        <div class="kpi-value mono">${escapeHtml(String(initialCase.projection.decisionGovernance?.cramersV ?? 'n/a'))} (${escapeHtml(initialCase.projection.decisionGovernance?.orthogonalityStatus ?? 'n/a')})</div>
      </div>
    </section>

    <section class="tabs">
      <div class="tablist" focusgroup="tablist nomemory" role="tablist" aria-label="Control-Plane Lenses">
        <button type="button" role="tab" id="tab-flow" aria-selected="true" focusgroupstart>1. Data Flow &amp; Obligations</button>
        <button type="button" role="tab" id="tab-trace" aria-selected="false">2. Execution Trace &amp; Transitions</button>
        <button type="button" role="tab" id="tab-pin" aria-selected="false">3. Evidence Pin &amp; Protocol Envelope</button>
        <button type="button" role="tab" id="tab-decision" aria-selected="false">4. Decision Relation &amp; Orthogonality</button>
      </div>

      <div class="panels-stack">
        <div role="tabpanel" id="panel-flow" aria-labelledby="tab-flow" tabindex="0">
          <div class="panel-body panel-grid" id="panel-flow-body">
            <h2>Declared Obligations &amp; Rust Conformance Outcomes</h2>
            <p class="subtitle">정적 모델 지문 <span class="mono">${escapeHtml(bundle.baseline.semantic_fingerprint)}</span> 기준으로 도출된 ${bundle.baseline.obligations.length}건의 구현 의무와 실연동 평가 결과입니다.</p>
            <div tabindex="0" role="region" aria-labelledby="obl-caption" class="table-wrapper">
              <table data-table="obligations">
                <caption id="obl-caption">Implementation Obligations vs Rust Outcomes</caption>
                <thead>
                  <tr>
                    <th>Obligation ID</th>
                    <th>Kind</th>
                    <th>Subject</th>
                    <th>Status</th>
                    <th>Basis</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody id="obligations-tbody"></tbody>
              </table>
            </div>
            <div>
              <h3>Findings &amp; Limitations</h3>
              <ul class="clean-list" id="findings-list"></ul>
            </div>
          </div>
        </div>

        <div role="tabpanel" id="panel-trace" aria-labelledby="tab-trace" hidden="until-found">
          <div class="panel-body panel-grid" id="panel-trace-body">
            <h2>Execution Trace Matching (#19) &amp; Observed Transitions (#17)</h2>
            <p class="subtitle">2-phase Hopcroft–Karp 전역 매칭 결과와 TransitionEngine이 추출한 Register Transition 목록입니다.</p>
            <div tabindex="0" role="region" aria-labelledby="trans-caption" class="table-wrapper">
              <table data-table="transitions">
                <caption id="trans-caption">Observed Transitions (PaymentStatus)</caption>
                <thead>
                  <tr>
                    <th>Register</th>
                    <th>Instance</th>
                    <th>From</th>
                    <th>To</th>
                  </tr>
                </thead>
                <tbody id="transitions-tbody"></tbody>
              </table>
            </div>
            <div>
              <h3>Pre-flight Finite State Model Verification (#17)</h3>
              <p id="preflight-summary"></p>
            </div>
          </div>
        </div>

        <div role="tabpanel" id="panel-pin" aria-labelledby="tab-pin" hidden="until-found">
          <div class="panel-body panel-grid" id="panel-pin-body">
            <h2>Evidence Pin Read-View (#15 / #16) &amp; Protocol Envelope</h2>
            <p class="subtitle">Strict exact-pin(버전·ID·SHA-256) 및 W3C traceparent 검증 결과와 실제 wire payload입니다.</p>
            <div id="pin-meta-summary"></div>
            <h3>ProtocolEnvelope (protocolKind: runtime.observation)</h3>
            <pre class="code-box" id="envelope-json"></pre>
          </div>
        </div>

        <div role="tabpanel" id="panel-decision" aria-labelledby="tab-decision" hidden="until-found">
          <div class="panel-body panel-grid" id="panel-decision-body">
            <h2>Decision Relation Matrix (#18) &amp; Axis Orthogonality (#20)</h2>
            <p class="subtitle">게이트 영향도 분석(route-selection → settlement-policy)과 RiskTier × AcquirerRoute 관측 분할표입니다.</p>
            <div id="governance-summary"></div>
            <div tabindex="0" role="region" aria-labelledby="matrix-caption" class="table-wrapper">
              <table data-table="matrix">
                <caption id="matrix-caption">Contingency Table: riskTier × acquirerRoute</caption>
                <thead>
                  <tr>
                    <th>riskTier \\ acquirerRoute</th>
                    <th>primary</th>
                    <th>failover</th>
                  </tr>
                </thead>
                <tbody id="matrix-tbody"></tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  </main>

  <script type="application/json" id="control-plane-bundle">${safeBundleJson}</script>
  <script>
    (function () {
      const bundle = JSON.parse(document.getElementById('control-plane-bundle').textContent);
      const casesById = {
        'verified-pass': bundle.cases.verifiedPass,
        'fsm-violation-fail': bundle.cases.fsmViolationFail,
        'transform-fail': bundle.cases.transformFail,
        'degraded-inconclusive': bundle.cases.degradedInconclusive,
        'stale-blocked': bundle.cases.staleBlocked,
      };
      let activeCaseId = 'verified-pass';

      const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
      const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));

      function selectTab(targetTab, focusTab) {
        tabs.forEach((tab, idx) => {
          const isSelected = tab === targetTab;
          tab.ariaSelected = String(isSelected);
          tab.toggleAttribute('focusgroupstart', isSelected);
          const panel = panels[idx];
          if (isSelected) {
            panel.removeAttribute('hidden');
            panel.setAttribute('tabindex', '0');
          } else {
            panel.setAttribute('hidden', 'until-found');
            panel.removeAttribute('tabindex');
          }
        });
        if (focusTab) {
          targetTab.focus();
          targetTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }

      tabs.forEach((tab, idx) => {
        tab.addEventListener('click', () => selectTab(tab, false));
        tab.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            selectTab(tabs[(idx + 1) % tabs.length], true);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            selectTab(tabs[(idx - 1 + tabs.length) % tabs.length], true);
          } else if (e.key === 'Home') {
            e.preventDefault();
            selectTab(tabs[0], true);
          } else if (e.key === 'End') {
            e.preventDefault();
            selectTab(tabs[tabs.length - 1], true);
          }
        });
      });

      panels.forEach((panel, idx) => {
        panel.addEventListener('beforematch', () => selectTab(tabs[idx], false));
      });

      function badgeTone(value) {
        if (value === 'pass' || value === 'verified' || value === 'record_verified' || value === 'ready') return 'tone-pass';
        if (value === 'fail' || value === 'violated' || value === 'counterexample') return 'tone-fail';
        if (value === 'inconclusive' || value === 'stale' || value === 'degraded' || value === 'self_reported' || value === 'blocked') return 'tone-warn';
        return 'tone-muted';
      }

      function clearNode(node) {
        while (node.firstChild) node.removeChild(node.firstChild);
      }

      function makeBadge(label, value) {
        const span = document.createElement('span');
        span.className = 'badge ' + badgeTone(value);
        span.textContent = label + ': ' + value;
        return span;
      }

      function renderActiveCase() {
        const current = casesById[activeCaseId];
        const proj = current.projection;

        document.querySelectorAll('#case-switcher .case-chip').forEach((btn) => {
          btn.setAttribute('aria-pressed', String(btn.dataset.caseId === activeCaseId));
        });
        document.getElementById('case-description').textContent = current.description;

        const badgeBar = document.getElementById('verdict-badges');
        clearNode(badgeBar);
        badgeBar.appendChild(makeBadge('Match Verdict [qa-sdk]', proj.verdicts.matchVerdict));
        badgeBar.appendChild(makeBadge('Conformance Verdict [evidence-flow]', proj.verdicts.conformanceVerdict));
        badgeBar.appendChild(makeBadge('Assurance Level', proj.observedContext.assuranceCeiling));
        badgeBar.appendChild(makeBadge('External Authority', proj.externalAuthorityStatus.domainApproved));

        const kpiCards = document.querySelectorAll('#kpi-grid .kpi-value');
        kpiCards[0].textContent = proj.staticContext.modelFingerprint;
        kpiCards[1].textContent =
          proj.surfaceHierarchy.upperControlPlane + ' -> ' + proj.surfaceHierarchy.subConsole;
        kpiCards[2].textContent = proj.observedContext.evidencePinStatus;
        kpiCards[3].textContent =
          String(proj.decisionGovernance?.cramersV ?? 'n/a') +
          ' (' +
          (proj.decisionGovernance?.orthogonalityStatus ?? 'n/a') +
          ')';

        const oblBody = document.getElementById('obligations-tbody');
        clearNode(oblBody);
        const outcomeMap = new Map();
        if (current.rustConformance && Array.isArray(current.rustConformance.outcomes)) {
          current.rustConformance.outcomes.forEach((o) => outcomeMap.set(o.obligation_id, o));
        }

        bundle.baseline.obligations.forEach((obl) => {
          const outcome = outcomeMap.get(obl.obligation_id);
          const tr = document.createElement('tr');
          const th = document.createElement('th');
          th.className = 'mono';
          th.textContent = obl.obligation_id;
          tr.appendChild(th);

          [
            obl.obligation_kind,
            obl.subject_ref,
            outcome ? outcome.status : 'blocked_by_pin',
            outcome && outcome.evidence ? outcome.evidence : '-',
            outcome ? outcome.detail : current.bridge.reason || 'pin blocked before wire emission',
          ].forEach((val) => {
            const td = document.createElement('td');
            td.textContent = val;
            tr.appendChild(td);
          });
          oblBody.appendChild(tr);
        });

        const findingsList = document.getElementById('findings-list');
        clearNode(findingsList);
        const notes = [];
        if (current.rustConformance) {
          current.rustConformance.findings.forEach((f) => notes.push('[Finding] ' + f));
          current.rustConformance.limitations.forEach((l) => notes.push('[Limitation] ' + l));
        } else {
          notes.push('[Bridge Blocked] ' + current.bridge.reason);
          if (current.rustRejectedTamperedRevision) {
            notes.push('[Rust Tamper Check] 변조된 documentRevision 봉투를 Rust flow.conformance가 거부했습니다.');
          }
        }
        if (notes.length === 0) notes.push('모든 의무가 Record 기반 검증으로 충족되었으며 위반/제한 사항이 없습니다.');
        notes.forEach((msg) => {
          const li = document.createElement('li');
          li.textContent = msg;
          findingsList.appendChild(li);
        });

        const transBody = document.getElementById('transitions-tbody');
        clearNode(transBody);
        const transitions =
          current.bridge.status === 'ready' &&
          Array.isArray(current.bridge.envelope.payload.observed_transitions)
            ? current.bridge.envelope.payload.observed_transitions
            : [];
        transitions.forEach((trRec) => {
          const tr = document.createElement('tr');
          const th = document.createElement('th');
          th.textContent = trRec.register;
          tr.appendChild(th);
          [trRec.instance_id || '-', trRec.from, trRec.to].forEach((val) => {
            const td = document.createElement('td');
            td.className = 'mono';
            td.textContent = val;
            tr.appendChild(td);
          });
          transBody.appendChild(tr);
        });

        document.getElementById('preflight-summary').textContent =
          '정상 전이 스펙: ' +
          bundle.slice.preflight.valid.status +
          ' (reachable=' +
          bundle.slice.preflight.valid.reachableCount +
          ') | 결함 스펙(declined->settled): ' +
          bundle.slice.preflight.faulty.status +
          ' (' +
          (bundle.slice.preflight.faulty.counterexample ? bundle.slice.preflight.faulty.counterexample.length : 0) +
          '단계 반례 검출)';

        const pinMeta = document.getElementById('pin-meta-summary');
        clearNode(pinMeta);
        const pinP = document.createElement('p');
        pinP.textContent =
          'Bridge Status: ' +
          current.bridge.status +
          ' | Drill-Down Refs: ' +
          (proj.surfaceHierarchy.drillDownRefs.join(', ') || 'none (fail-closed)') +
          ' | Binding Inputs/Outputs: ' +
          bundle.bindingSpec.inputs.length +
          '/' +
          bundle.bindingSpec.outputs.length +
          ' | Coordinator Addr: ' +
          bundle.slice.coordinate.address;
        pinMeta.appendChild(pinP);

        document.getElementById('envelope-json').textContent =
          current.bridge.status === 'ready'
            ? JSON.stringify(current.bridge.envelope, null, 2)
            : JSON.stringify(current.bridge, null, 2);

        const govEl = document.getElementById('governance-summary');
        govEl.textContent =
          'Changed Decision Gate: ' +
          bundle.slice.governance.impact.changedGate +
          ' | Directly Invalidated: ' +
          bundle.slice.governance.impact.directlyInvalidated.join(', ') +
          ' | Cramér V: ' +
          String(bundle.slice.governance.orthogonality.cramersV) +
          ' (isOrthogonal=' +
          String(bundle.slice.governance.orthogonality.isOrthogonal) +
          ')';

        const matrixBody = document.getElementById('matrix-tbody');
        clearNode(matrixBody);
        const table = bundle.slice.governance.contingency;
        table.rowKeys.forEach((rowKey, rIdx) => {
          const tr = document.createElement('tr');
          const th = document.createElement('th');
          th.textContent = rowKey;
          tr.appendChild(th);
          table.colKeys.forEach((_, cIdx) => {
            const td = document.createElement('td');
            td.textContent = String(table.counts[rIdx][cIdx]);
            tr.appendChild(td);
          });
          matrixBody.appendChild(tr);
        });
      }

      document.getElementById('case-switcher').addEventListener('click', (e) => {
        const btn = e.target.closest('.case-chip');
        if (!btn) return;
        activeCaseId = btn.dataset.caseId;
        renderActiveCase();
      });

      renderActiveCase();
    })();
  </script>
</body>
</html>
`;
}

const isMainEntry =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isMainEntry) {
  const outIdx = process.argv.indexOf('--out');
  const outPath =
    outIdx >= 0 && process.argv[outIdx + 1]
      ? process.argv[outIdx + 1]
      : '.control-plane-preview.html';

  runEvidenceFlowRoundtrip()
    .then((bundle) => {
      const html = renderControlPlaneHtml(bundle);
      mkdirSync(dirname(outPath), { recursive: true });
      writeFileSync(outPath, html, 'utf8');
      console.log(`Rendered unified control-plane UI (${html.length} bytes) -> ${outPath}`);
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
