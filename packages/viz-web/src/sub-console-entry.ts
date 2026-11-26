// @def.boundary viz-system-root
// @def.doc viz-system-root

import './styles/sub-console.css';

import {
  listProtocolEnvelopesFromGateway,
  type AnyProtocolEnvelopeWire,
} from '@qa-sdk/evidence-flow-bridge';
import {
  isSafeHttpUrl,
  parseSubConsoleQuery,
  resolveSubConsoleViewModel,
  type SubConsoleQueryParams,
  type SubConsoleTabId,
  type SubConsoleViewModel,
} from './sub-console/drilldown.js';
import {
  buildSampleSubConsoleCases,
  type SubConsoleCaseId,
} from './sub-console/sample-projections.js';

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function verdictTone(verdict: string): 'ok' | 'fail' | 'warn' {
  if (verdict === 'pass' || verdict === 'verified' || verdict === 'record_verified') return 'ok';
  if (verdict === 'fail' || verdict === 'stale' || verdict === 'blocked' || verdict === 'unverified') {
    return 'fail';
  }
  return 'warn';
}

/* eslint-disable typescript/no-non-null-assertion */
const caseButtonsEl = document.getElementById('sc-case-buttons')!;
const pinAlertEl = document.getElementById('sc-pin-alert')!;
const verdictStripEl = document.getElementById('sc-verdict-strip')!;
const gatewayUrlInputEl = document.getElementById('sc-gateway-url') as HTMLInputElement;
const syncGatewayBtnEl = document.getElementById('sc-sync-gateway') as HTMLButtonElement;
const gatewayStatusEl = document.getElementById('sc-gateway-status')!;
const simulateMismatchBtnEl = document.getElementById('sc-simulate-mismatch') as HTMLButtonElement;
const copyDeepLinkBtnEl = document.getElementById('sc-copy-deeplink') as HTMLButtonElement;
const tablistEl = document.querySelector<HTMLElement>('[role="tablist"]')!;
const tabButtons = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
const tabPanels = [...document.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
const overviewInnerEl = document.getElementById('panel-inner-overview')!;
const transitionsInnerEl = document.getElementById('panel-inner-transitions')!;
const gatewayInnerEl = document.getElementById('panel-inner-gateway')!;
const dockedInnerEl = document.getElementById('panel-inner-docked-surfaces')!;
/* eslint-enable typescript/no-non-null-assertion */

const cases = buildSampleSubConsoleCases();
let query: SubConsoleQueryParams = parseSubConsoleQuery(window.location.search);
let gatewayEnvelopes: readonly AnyProtocolEnvelopeWire[] = [];

if (query.gatewayUrl && isSafeHttpUrl(query.gatewayUrl)) {
  gatewayUrlInputEl.value = query.gatewayUrl;
}

function activateTabDom(activeTab: SubConsoleTabId, focusTab = false): void {
  for (const tab of tabButtons) {
    const selected = tab.dataset.tab === activeTab;
    tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    tab.toggleAttribute('focusgroupstart', selected);
    if (selected) {
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (focusTab) tab.focus();
    }
  }
  for (const panel of tabPanels) {
    const isMatch = panel.id === `panel-${activeTab}`;
    if (isMatch) {
      panel.removeAttribute('hidden');
      panel.setAttribute('tabindex', '0');
    } else {
      panel.setAttribute('hidden', 'until-found');
      panel.removeAttribute('tabindex');
    }
  }
}

function renderKpi(label: string, value: string, tone: 'ok' | 'fail' | 'warn'): string {
  return `<div class="sc-kpi"><div class="sc-kpi-label">${escapeHtml(label)}</div><div class="sc-kpi-val" data-tone="${tone}">${escapeHtml(value)}</div></div>`;
}

function renderOverview(vm: SubConsoleViewModel): void {
  const { projection, summary } = vm.activeCase;
  const gov = projection.decisionGovernance;
  const authEntries = Object.entries(projection.externalAuthorityStatus);
  const refsMarkup =
    vm.parsedEvidenceRefs.length > 0
      ? vm.parsedEvidenceRefs
          .map(
            (ref) => `
          <div class="sc-kv-row">
            <span>${escapeHtml(ref.storedVerdictId ?? 'evidenceRef')}</span>
            <code>${escapeHtml(ref.raw)}</code>
          </div>`,
          )
          .join('')
      : '<div class="sc-kv-row"><span>evidenceRefs</span><code>none (fail-closed)</code></div>';

  overviewInnerEl.innerHTML = `
    <p>${escapeHtml(summary)}</p>
    <div class="sc-grid-2">
      <div class="sc-box">
        <h3>Static Context (evidence-flow Cluster A)</h3>
        <div class="sc-kv-list">
          <div class="sc-kv-row"><span>dataFlowId</span><code>${escapeHtml(projection.staticContext.dataFlowId)}</code></div>
          <div class="sc-kv-row"><span>documentRevision</span><code>${projection.staticContext.documentRevision}</code></div>
          <div class="sc-kv-row"><span>modelFingerprint</span><code>${escapeHtml(projection.staticContext.modelFingerprint)}</code></div>
          <div class="sc-kv-row"><span>declaredObligations</span><code>${projection.staticContext.declaredObligationCount}</code></div>
        </div>
      </div>
      <div class="sc-box">
        <h3>Observed Context (qa-sdk Cluster C)</h3>
        <div class="sc-kv-list">
          <div class="sc-kv-row"><span>executionTraceId</span><code>${escapeHtml(projection.observedContext.executionTraceId)}</code></div>
          <div class="sc-kv-row"><span>scenario</span><code>${escapeHtml(projection.observedContext.scenarioId)}@${escapeHtml(projection.observedContext.scenarioVersion)}</code></div>
          <div class="sc-kv-row"><span>evidencePinStatus</span><code>${escapeHtml(projection.observedContext.evidencePinStatus)}</code></div>
          <div class="sc-kv-row"><span>dimensions</span><code>${escapeHtml(projection.observedContext.observedDimensions.join(', ') || 'none')}</code></div>
        </div>
      </div>
      <div class="sc-box">
        <h3>Exact-Pin Drill-Down Refs</h3>
        <div class="sc-kv-list">${refsMarkup}</div>
      </div>
      <div class="sc-box">
        <h3>Decision Governance &amp; External Authority</h3>
        <div class="sc-kv-list">
          <div class="sc-kv-row"><span>orthogonality</span><code>${escapeHtml(gov?.orthogonalityStatus ?? 'unmeasured')}</code></div>
          <div class="sc-kv-row"><span>Cramér's V</span><code>${gov?.cramersV ?? 'n/a'}</code></div>
          <div class="sc-kv-row"><span>impactedGates</span><code>${escapeHtml(gov?.impactedGateIds.join(', ') || 'none')}</code></div>
          ${authEntries
            .map(
              ([k, v]) =>
                `<div class="sc-kv-row"><span>${escapeHtml(k)}</span><code>${escapeHtml(v)}</code></div>`,
            )
            .join('')}
        </div>
      </div>
    </div>
  `;
}

function renderTransitions(vm: SubConsoleViewModel): void {
  const isFsmFail = vm.activeCase.id === 'fsm-violation-fail';
  const flowStrip =
    vm.activeCase.observedTransitions.length > 0
      ? `<div class="sc-flow-chain" aria-label="FSM transition path">${vm.activeCase.observedTransitions
          .map((t, idx) => {
            const illegal = isFsmFail && t.from === 'declined' && t.to === 'settled';
            const prefix = idx > 0 ? '<span class="sc-flow-arrow" aria-hidden="true">→</span>' : '';
            return `${prefix}<span class="sc-flow-step" data-illegal="${illegal ? 'true' : 'false'}">${escapeHtml(t.from)} → ${escapeHtml(t.to)}</span>`;
          })
          .join('')}</div>`
      : '';

  const rows =
    vm.activeCase.observedTransitions.length > 0
      ? vm.activeCase.observedTransitions
          .map(
            (t) => `
          <tr>
            <th scope="row"><code>${escapeHtml(t.register)}</code></th>
            <td><code>${escapeHtml(t.instance_id ?? '-')}</code></td>
            <td><code>${escapeHtml(t.from)}</code></td>
            <td><code>${escapeHtml(t.to)}</code></td>
          </tr>`,
          )
          .join('')
      : '<tr><th scope="row">none</th><td colspan="3">No observed transitions recorded (blocked or empty)</td></tr>';

  transitionsInnerEl.innerHTML = `
    ${flowStrip}
    <div tabindex="0" role="region" aria-labelledby="transitions-caption" class="table-wrapper sc-scroller">
      <table data-kind="transitions">
        <caption id="transitions-caption">Observed FSM Register Transitions (${vm.activeCase.observedTransitions.length})</caption>
        <thead>
          <tr>
            <th scope="col">Register</th>
            <th scope="col">Instance</th>
            <th scope="col">From</th>
            <th scope="col">To</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function renderGateway(vm: SubConsoleViewModel): void {
  const { gatewaySummary } = vm;
  const rows =
    gatewaySummary.envelopes.length > 0
      ? gatewaySummary.envelopes
          .map(
            (env) => `
          <tr>
            <th scope="row"><code>${escapeHtml(env.envelopeId)}</code></th>
            <td><code>${escapeHtml(env.protocolKind)}</code></td>
            <td><code>${escapeHtml(env.producer)}</code></td>
            <td><code>${escapeHtml(env.documentId)}@v${env.documentRevision}</code></td>
            <td><code>${escapeHtml(env.modelFingerprint)}</code></td>
          </tr>`,
          )
          .join('')
      : '<tr><th scope="row">none</th><td colspan="4">Click Sync Gateway Envelopes while artifact-gateway is running</td></tr>';

  gatewayInnerEl.innerHTML = `
    <div class="sc-tier-badges">
      <span class="sc-pill" data-tone="${gatewaySummary.hasRuntimeObservation ? 'ok' : 'warn'}">runtime.observation: ${gatewaySummary.hasRuntimeObservation ? 'present' : 'not synced'}</span>
      <span class="sc-pill" data-tone="${gatewaySummary.hasModelConformance ? 'ok' : 'warn'}">model.conformance: ${gatewaySummary.hasModelConformance ? 'present' : 'not synced'}</span>
      <span class="sc-pill" data-tone="${gatewaySummary.closedLoopVerified ? 'ok' : 'warn'}">closed-loop: ${gatewaySummary.closedLoopVerified ? 'verified' : 'pending'}</span>
    </div>
    <div tabindex="0" role="region" aria-labelledby="gateway-caption" class="table-wrapper sc-scroller">
      <table data-kind="gateway">
        <caption id="gateway-caption">artifact-gateway ProtocolEnvelopes for ${escapeHtml(vm.activeCase.projection.staticContext.dataFlowId)} (${gatewaySummary.totalCount})</caption>
        <thead>
          <tr>
            <th scope="col">Envelope ID</th>
            <th scope="col">Protocol Kind</th>
            <th scope="col">Producer</th>
            <th scope="col">Document</th>
            <th scope="col">Model Fingerprint</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function renderDockedSurfaces(vm: SubConsoleViewModel): void {
  const rows = vm.dockedSurfaces
    .map(
      (slot) => `
      <tr>
        <th scope="row"><code>${escapeHtml(slot.packageName)}</code></th>
        <td>${escapeHtml(slot.tabLabel)}</td>
        <td>${escapeHtml(slot.phase)}</td>
        <td><code>${escapeHtml(slot.status)}</code></td>
        <td>${escapeHtml(slot.purpose)}</td>
      </tr>`,
    )
    .join('');

  dockedInnerEl.innerHTML = `
    <p>@qa-sdk/viz-web is the Sub-Console host for the 5 operational web packages under TD-006. Demo surfaces (platform-demo, weighted-index-explorer, shop-web, roleplay-web) stay isolated.</p>
    <div tabindex="0" role="region" aria-labelledby="dock-caption" class="table-wrapper sc-scroller">
      <table data-kind="dock">
        <caption id="dock-caption">TD-006 Phase 2–3 Sub-Console Docking Targets (5)</caption>
        <thead>
          <tr>
            <th scope="col">Package</th>
            <th scope="col">Target Tab</th>
            <th scope="col">Phase</th>
            <th scope="col">Status</th>
            <th scope="col">Responsibility</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function renderAll(): void {
  const vm = resolveSubConsoleViewModel({
    query,
    cases,
    gatewayEnvelopes,
  });

  caseButtonsEl.innerHTML = cases
    .map(
      (item) => `
      <button type="button" class="sc-btn" data-case-id="${escapeHtml(item.id)}" data-active="${item.id === vm.activeCase.id ? 'true' : 'false'}">
        ${escapeHtml(item.title)}
      </button>`,
    )
    .join('');

  if (vm.pinGuard.status === 'ok') {
    pinAlertEl.hidden = true;
    pinAlertEl.textContent = '';
  } else {
    pinAlertEl.hidden = false;
    pinAlertEl.textContent = vm.pinGuard.message ?? 'Exact-Pin guard mismatch';
  }

  const p = vm.activeCase.projection;
  verdictStripEl.innerHTML = [
    renderKpi('Match Verdict (qa-sdk)', p.verdicts.matchVerdict, verdictTone(p.verdicts.matchVerdict)),
    renderKpi(
      'Conformance Verdict (evidence-flow)',
      vm.effectiveConformanceVerdict,
      verdictTone(vm.effectiveConformanceVerdict),
    ),
    renderKpi(
      'Assurance Ceiling',
      vm.effectiveAssuranceCeiling,
      verdictTone(vm.effectiveAssuranceCeiling),
    ),
    renderKpi(
      'Evidence Pin Status',
      p.observedContext.evidencePinStatus,
      verdictTone(p.observedContext.evidencePinStatus),
    ),
  ].join('');

  const mismatchActive = Boolean(
    query.modelFingerprint &&
      query.modelFingerprint !== p.staticContext.modelFingerprint,
  );
  simulateMismatchBtnEl.dataset.active = mismatchActive ? 'true' : 'false';
  simulateMismatchBtnEl.textContent = mismatchActive
    ? 'Clear Pin Mismatch'
    : 'Simulate Pin Mismatch';
  copyDeepLinkBtnEl.dataset.deeplink = `./sub-console.html${vm.deepLinkQuery}`;
  window.history.replaceState(null, '', `./sub-console.html${vm.deepLinkQuery}`);

  activateTabDom(vm.activeTab);
  renderOverview(vm);
  renderTransitions(vm);
  renderGateway(vm);
  renderDockedSurfaces(vm);
}

caseButtonsEl.addEventListener('click', (event) => {
  const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-case-id]');
  if (!btn?.dataset.caseId) return;
  query = {
    ...query,
    caseId: btn.dataset.caseId as SubConsoleCaseId,
    modelFingerprint: undefined,
    dataFlowId: undefined,
    traceId: undefined,
    evidenceRef: undefined,
  };
  renderAll();
});

for (const tab of tabButtons) {
  tab.addEventListener('click', () => {
    const nextTab = tab.dataset.tab as SubConsoleTabId | undefined;
    if (!nextTab) return;
    query = { ...query, tab: nextTab };
    renderAll();
  });
}

tablistEl.addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const currentIdx = tabButtons.findIndex((btn) => btn.getAttribute('aria-selected') === 'true');
  if (currentIdx < 0) return;
  let nextIdx = currentIdx;
  if (event.key === 'ArrowRight') nextIdx = (currentIdx + 1) % tabButtons.length;
  else if (event.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + tabButtons.length) % tabButtons.length;
  else if (event.key === 'Home') nextIdx = 0;
  else if (event.key === 'End') nextIdx = tabButtons.length - 1;
  const nextTab = tabButtons[nextIdx]?.dataset.tab as SubConsoleTabId | undefined;
  if (!nextTab) return;
  event.preventDefault();
  query = { ...query, tab: nextTab };
  renderAll();
  activateTabDom(nextTab, true);
});

for (const panel of tabPanels) {
  panel.addEventListener('beforematch', () => {
    const nextTab = panel.id.replace(/^panel-/, '') as SubConsoleTabId;
    query = { ...query, tab: nextTab };
    renderAll();
  });
}

syncGatewayBtnEl.addEventListener('click', () => {
  const url = gatewayUrlInputEl.value.trim();
  if (!isSafeHttpUrl(url)) {
    gatewayStatusEl.dataset.tone = 'fail';
    gatewayStatusEl.textContent = 'invalid gateway URL (http/https only)';
    return;
  }

  const vm = resolveSubConsoleViewModel({ query, cases, gatewayEnvelopes });
  gatewayStatusEl.dataset.tone = 'warn';
  gatewayStatusEl.textContent = 'syncing...';

  void listProtocolEnvelopesFromGateway<AnyProtocolEnvelopeWire>(url, {
    documentId: vm.activeCase.projection.staticContext.dataFlowId,
  }).then((res) => {
    if (!res.ok) {
      gatewayStatusEl.dataset.tone = 'fail';
      gatewayStatusEl.textContent = `sync failed (${res.code}: ${res.message})`;
      return;
    }
    gatewayEnvelopes = res.envelopes;
    query = { ...query, gatewayUrl: url };
    gatewayStatusEl.dataset.tone = 'ok';
    gatewayStatusEl.textContent = `synced ${res.envelopes.length} envelopes`;
    renderAll();
  });
});

simulateMismatchBtnEl.addEventListener('click', () => {
  const vm = resolveSubConsoleViewModel({ query, cases, gatewayEnvelopes });
  const isAlreadyMismatched =
    query.modelFingerprint !== undefined &&
    query.modelFingerprint !== vm.activeCase.projection.staticContext.modelFingerprint;
  query = {
    ...query,
    modelFingerprint: isAlreadyMismatched ? undefined : 'sha256:tampered-mismatch',
  };
  renderAll();
});

copyDeepLinkBtnEl.addEventListener('click', () => {
  const relPath = copyDeepLinkBtnEl.dataset.deeplink ?? './sub-console.html';
  const fullUrl = new URL(relPath, window.location.href).toString();
  const resetLabel = (): void => {
    window.setTimeout(() => {
      copyDeepLinkBtnEl.textContent = 'Copy Drill-Down URL';
    }, 1500);
  };
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard
      .writeText(fullUrl)
      .then(() => {
        copyDeepLinkBtnEl.textContent = 'Copied!';
        resetLabel();
      })
      .catch(() => {
        copyDeepLinkBtnEl.textContent = 'Copy failed';
        resetLabel();
      });
  } else {
    copyDeepLinkBtnEl.textContent = 'Clipboard unavailable';
    resetLabel();
  }
});

renderAll();
