/**
 * PALIMPSEST — Symbol-Meaning Matrix, Agent, Archive & Interaction Inspectors
 *
 * Displays exact empirical conditional distributions P(m | s), P(s_hat | m),
 * agent last-observed/transmitted/received states, learned Q-tables, archive
 * metadata, and individual recent interaction inspection records.
 */

import { computeSymbolMeaningDistribution } from '../engine/metrics.ts';
import {
  CONDITION_DESCRIPTIONS,
  CONDITION_LABELS,
  type AgentSnapshot,
  type GenerationMetrics,
  type SignalVisualEvent,
  type SimulationConfig,
  type SimulationSnapshot,
} from '../engine/types.ts';
import { getDiscreteColor, getSymbolGlyph, STATE_LABELS } from '../viz/palette.ts';
import { html, raw, renderHtml, safeLabel, setSafeHtml } from './safeHtml.ts';

function heatColor(value: number, accent: 'sage' | 'blue'): string {
  const v = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  if (accent === 'sage') {
    const r = Math.round(28 + v * 98);
    const g = Math.round(31 + v * 140);
    const b = Math.round(32 + v * 103);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const r = Math.round(28 + v * 84);
  const g = Math.round(31 + v * 118);
  const b = Math.round(36 + v * 154);
  return `rgb(${r}, ${g}, ${b})`;
}

export function renderMatrixTable(params: {
  title: string;
  rowLabels: string[];
  colLabels: string[];
  matrix: readonly (readonly number[])[];
  accent: 'sage' | 'blue';
}): string {
  const { title, rowLabels, colLabels, matrix, accent } = params;
  const headerCells = colLabels.map((c) => html`<th scope="col">${c}</th>`);
  const bodyRows = matrix.map((row, rIdx) => {
    const cells = row.map((val) => {
      const safeVal = Number.isFinite(val) ? val : 0;
      const textColor = safeVal > 0.62 ? '#0e0f10' : '#eceee9';
      return html`<td style="background:${heatColor(safeVal, accent)};color:${textColor};">${safeVal.toFixed(2)}</td>`;
    });
    return html`<tr><th scope="row">${rowLabels[rIdx] ?? rIdx}</th>${cells}</tr>`;
  });

  return renderHtml(html`
    <div class="matrix-block">
      <div class="matrix-title">${title}</div>
      <table class="heatmap-table">
        <thead><tr><th></th>${headerCells}</tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
    </div>
  `);
}

export function renderSymbolMeaningPanel(
  container: HTMLElement,
  snapshot: SimulationSnapshot,
  inspectedGeneration: number | null,
): void {
  const gens = snapshot.completedGenerations;
  const targetGen: GenerationMetrics | undefined =
    inspectedGeneration !== null
      ? gens.find((g) => g.generation === inspectedGeneration)
      : gens[gens.length - 1];

  if (!targetGen) {
    setSafeHtml(
      container,
      html`<div class="empty-state">Not yet available — complete at least one generation to inspect empirical frozen-evaluation symbol–meaning distributions.</div>`,
    );
    return;
  }

  const stateLabels = Array.from(
    { length: snapshot.config.numStates },
    (_, i) => STATE_LABELS[i] ?? `S${i}`,
  );
  const symbolLabels = Array.from({ length: snapshot.config.numSymbols }, (_, i) =>
    getSymbolGlyph(i),
  );

  const prodHtml = renderMatrixTable({
    title: `Generation ${targetGen.generation} · Sender production P(symbol | state)`,
    rowLabels: stateLabels,
    colLabels: symbolLabels,
    matrix: targetGen.distribution.conditionalSymbolGivenState,
    accent: 'sage',
  });

  const compHtml = renderMatrixTable({
    title: `Generation ${targetGen.generation} · Receiver decoding P(state | symbol)`,
    rowLabels: symbolLabels,
    colLabels: stateLabels,
    matrix: targetGen.distribution.conditionalGuessGivenSymbol,
    accent: 'blue',
  });

  setSafeHtml(
    container,
    html`
      <div class="matrix-grid">
        ${raw(prodHtml)}
        ${raw(compHtml)}
      </div>
      <div class="matrix-footnote">
        Frozen evaluation (N = ${targetGen.evalSampleCount}) · Mutual information I(S;M) = ${targetGen.mutualInformationBits.toFixed(3)} bits · NMI = ${targetGen.normalizedMutualInformation.toFixed(3)} · Symbol entropy H(M) = ${targetGen.symbolEntropyBits.toFixed(3)} bits
      </div>
    `,
  );
}

/**
 * Render an agent's role-specific live observation data, plain-language top learned
 * associations, and full tabular Q-table.
 */
export function renderAgentInspectorHTML(
  agent: AgentSnapshot,
  allAgents: readonly AgentSnapshot[],
): string {
  const options = allAgents.map((a) =>
    a.id === agent.id
      ? html`<option value="${a.id}" selected>${a.id} · ${a.role === 'sender' ? 'Sender' : 'Receiver'} (${(a.recentAccuracy * 100).toFixed(0)}%)</option>`
      : html`<option value="${a.id}">${a.id} · ${a.role === 'sender' ? 'Sender' : 'Receiver'} (${(a.recentAccuracy * 100).toFixed(0)}%)</option>`,
  );

  const rowLabels =
    agent.role === 'sender'
      ? Array.from({ length: agent.rows }, (_, i) => STATE_LABELS[i] ?? `S${i}`)
      : Array.from({ length: agent.rows }, (_, i) => getSymbolGlyph(i));

  const colLabels =
    agent.role === 'sender'
      ? Array.from({ length: agent.cols }, (_, i) => getSymbolGlyph(i))
      : Array.from({ length: agent.cols }, (_, i) => STATE_LABELS[i] ?? `S${i}`);

  const matrix: number[][] = [];
  const associations = [];

  for (let r = 0; r < agent.rows; r++) {
    const row: number[] = [];
    let bestCol = 0;
    let bestVal = -Infinity;
    for (let c = 0; c < agent.cols; c++) {
      const v = agent.qTable[r * agent.cols + c] ?? 0;
      row.push(v);
      if (v > bestVal) {
        bestVal = v;
        bestCol = c;
      }
    }
    matrix.push(row);
    const color =
      agent.role === 'sender' ? getDiscreteColor(bestCol) : getDiscreteColor(r);
    const strength =
      agent.architecture === 'fixed_optimal_policy'
        ? 'fixed control'
        : Math.abs(bestVal - 0.5) < 0.02
          ? 'neutral'
          : bestVal >= 0.7
            ? 'strong'
            : bestVal >= 0.52
              ? 'emerging'
              : 'weak';
    associations.push(html`
      <li class="assoc-row">
        <span class="assoc-from">${rowLabels[r]}</span>
        <span class="assoc-arrow">→</span>
        <span class="assoc-to" style="color:${color};">${colLabels[bestCol]}</span>
        <span class="assoc-score">${bestVal.toFixed(2)} · ${strength}</span>
      </li>
    `);
  }

  const tableHtml = renderMatrixTable({
    title:
      agent.role === 'sender'
        ? 'Sender Q-table (state → symbol)'
        : 'Receiver Q-table (symbol → state)',
    rowLabels,
    colLabels,
    matrix,
    accent: agent.role === 'sender' ? 'sage' : 'blue',
  });

  const lastActivity =
    agent.role === 'sender'
      ? html`
        <div class="prop-item">
          <span class="prop-k">Last observed state</span>
          <span class="prop-v mono">${agent.lastObservedState !== null ? `S${agent.lastObservedState}` : 'Not yet available'}</span>
        </div>
        <div class="prop-item">
          <span class="prop-k">Last sent symbol</span>
          <span class="prop-v mono">${agent.lastTransmittedSymbol !== null ? getSymbolGlyph(agent.lastTransmittedSymbol) : 'Not yet available'}</span>
        </div>
      `
      : html`
        <div class="prop-item">
          <span class="prop-k">Last received symbol</span>
          <span class="prop-v mono">${agent.lastReceivedSymbol !== null ? getSymbolGlyph(agent.lastReceivedSymbol) : 'Not yet available'}</span>
        </div>
        <div class="prop-item">
          <span class="prop-k">Last response state</span>
          <span class="prop-v mono">${agent.lastChosenState !== null ? `S${agent.lastChosenState}` : 'Not yet available'}</span>
        </div>
      `;

  const policyLabel =
    agent.architecture === 'fixed_optimal_policy'
      ? 'Fixed optimal (+Control)'
      : 'Tabular Q-learning';

  return renderHtml(html`
    <div class="inspector-field">
      <label for="agent-inspector-select" class="field-label">Selected agent</label>
      <select id="agent-inspector-select" class="ui-select">${options}</select>
    </div>

    <div class="prop-grid">
      <div class="prop-item"><span class="prop-k">Identifier</span><span class="prop-v mono">${agent.id}</span></div>
      <div class="prop-item"><span class="prop-k">Role</span><span class="prop-v">${agent.role === 'sender' ? 'Sender' : 'Receiver'}</span></div>
      <div class="prop-item"><span class="prop-k">Generation</span><span class="prop-v mono">Gen ${agent.generation}</span></div>
      <div class="prop-item"><span class="prop-k">Policy</span><span class="prop-v">${policyLabel}</span></div>
      ${lastActivity}
      <div class="prop-item"><span class="prop-k">Recent accuracy</span><span class="prop-v mono">${agent.interactionCount > 0 ? `${(agent.recentAccuracy * 100).toFixed(1)}%` : 'Not yet available'}</span></div>
      <div class="prop-item"><span class="prop-k">Steps / Archive</span><span class="prop-v mono">${agent.interactionCount} / ${agent.archiveUpdates}</span></div>
    </div>

    ${
      agent.interactionCount === 0
        ? html`<p class="muted-note">Last observed/received fields populate once this agent participates in at least one interaction.</p>`
        : ''
    }

    <div class="inspector-subsection">
      <div class="subsection-title">${agent.role === 'sender' ? 'Learned state → symbol associations' : 'Learned symbol → state associations'}</div>
      <ul class="assoc-list">${associations}</ul>
    </div>

    <details class="inspector-collapse" open>
      <summary>Full lookup table (Q-values)</summary>
      <div class="collapse-body">
        ${raw(tableHtml)}
      </div>
    </details>
  `);
}

/**
 * Render Archive Monolith inspection view when the user selects the Archive in 3D.
 */
export function renderArchiveInspectorHTML(snapshot: SimulationSnapshot): string {
  const arch = snapshot.activeArchiveSummary;
  const cond = snapshot.config.condition;
  // NOTE: Distinguish unrelated-population archives and direct weight transfer
  // from authentic Generation (g-1) lineage archives so origin metadata stays accurate.
  const originGen =
    snapshot.generation === 0
      ? 'None (Founder generation)'
      : cond === 'unrelated_archive'
        ? 'Independent unrelated population'
        : cond === 'no_archive'
          ? 'None (de novo reset)'
          : cond === 'direct_state_transfer'
            ? `Direct Q-table copy (Gen ${snapshot.generation - 1})`
            : `Generation ${snapshot.generation - 1}`;

  let sampleMiText = 'Not yet available — archive populates after Generation 0 completes.';
  if (arch.recordStateSamples.length > 0) {
    const pseudoObs = arch.recordStateSamples.map((s, idx) => ({
      targetState: s,
      transmittedSymbol: arch.recordSymbolSamples[idx] ?? 0,
      deliveredSymbol: arch.recordSymbolSamples[idx] ?? 0,
      receiverGuess: s,
    }));
    const dist = computeSymbolMeaningDistribution(
      pseudoObs,
      snapshot.config.numStates,
      snapshot.config.numSymbols,
    );
    const successRate =
      arch.recordRewardSamples.length > 0
        ? (arch.recordRewardSamples.reduce((a, b) => a + b, 0) /
            arch.recordRewardSamples.length) *
          100
        : 0;
    sampleMiText = `Sampled NMI ≈ ${dist.normalizedMutualInformation.toFixed(2)} (${dist.mutualInformationBits.toFixed(2)} bits) · Archived success rate ≈ ${successRate.toFixed(0)}% (from ${arch.recordStateSamples.length} sampled strata).`;
  }

  const exposureState =
    snapshot.phase === 'archive_exposure'
      ? `Active exposure (${snapshot.generationStep} / ${arch.exposureStepBudget} updates)`
      : arch.retainedRecordCount > 0
        ? `Exposure completed (${arch.exposureStepBudget} updates applied)`
        : 'Inactive (no archive records loaded)';

  const archiveInterventions = snapshot.interventions.filter(
    (i) => i.action.includes('archive') || i.action.includes('turnover'),
  );
  const historyBlock =
    archiveInterventions.length === 0
      ? html`<p class="muted-note">No manual transformations logged. Only protocol condition applied.</p>`
      : html`<ul class="compact-log">${archiveInterventions.map(
          (i) => html`<li><span class="mono">Step ${i.globalStep}</span> · ${i.action.replace(/_/g, ' ')}</li>`,
        )}</ul>`;

  return renderHtml(html`
    <div class="prop-grid">
      <div class="prop-item prop-full"><span class="prop-k">Archive condition</span><span class="prop-v">${safeLabel(CONDITION_LABELS, cond, 'Unknown Condition')}</span></div>
      <div class="prop-item"><span class="prop-k">Origin</span><span class="prop-v">${originGen}</span></div>
      <div class="prop-item"><span class="prop-k">Records</span><span class="prop-v mono">${arch.retainedRecordCount} / ${arch.originalRecordCount}</span></div>
      <div class="prop-item prop-full"><span class="prop-k">Exposure state</span><span class="prop-v">${exposureState}</span></div>
      <div class="prop-item"><span class="prop-k">Deletion applied</span><span class="prop-v mono">${(arch.deletionFractionApplied * 100).toFixed(0)}%</span></div>
      <div class="prop-item"><span class="prop-k">Budget</span><span class="prop-v mono">${arch.exposureStepBudget} steps (${snapshot.config.archiveExposureMode})</span></div>
    </div>

    <div class="inspector-subsection">
      <div class="subsection-title">Inherited information</div>
      <p class="inspector-copy">${sampleMiText}</p>
      <p class="muted-note">${safeLabel(CONDITION_DESCRIPTIONS, cond, 'No condition description available.')}</p>
    </div>

    <div class="inspector-subsection">
      <div class="subsection-title">Applied transformations</div>
      ${historyBlock}
    </div>
  `);
}

/**
 * Render detailed inspection of a single recent interaction selected from the Activity Feed.
 */
export function renderInteractionInspectorHTML(
  ev: SignalVisualEvent,
  config: SimulationConfig,
): string {
  const outcomeColor = ev.success ? 'var(--status-ok)' : 'var(--status-err)';
  const outcomeText = ev.success ? 'Match (+1 reward)' : 'Mismatch (0 reward)';
  const updateDesc = ev.learningUpdated
    ? `Tabular Q-update applied (α = ${ev.phase === 'archive_exposure' ? config.archiveLearningRate : config.learningRate}) to ${ev.senderId} Q(S${ev.targetState}, ${getSymbolGlyph(ev.symbol)}) and ${ev.receiverId} Q(${getSymbolGlyph(ev.deliveredSymbol)}, S${ev.receiverGuess}).`
    : 'No weight update (fixed-policy positive control).';

  return renderHtml(html`
    <div class="prop-grid">
      <div class="prop-item"><span class="prop-k">Interaction #</span><span class="prop-v mono">${ev.globalStep}</span></div>
      <div class="prop-item"><span class="prop-k">Phase</span><span class="prop-v">${ev.phase.replace('_', ' ')}</span></div>
      <div class="prop-item"><span class="prop-k">Sender</span><span class="prop-v mono">${ev.senderId}</span></div>
      <div class="prop-item"><span class="prop-k">Receiver</span><span class="prop-v mono">${ev.receiverId}</span></div>
      <div class="prop-item"><span class="prop-k">Target state</span><span class="prop-v mono">S${ev.targetState}</span></div>
      <div class="prop-item"><span class="prop-k">Sent symbol</span><span class="prop-v mono" style="color:${getDiscreteColor(ev.symbol)};">${getSymbolGlyph(ev.symbol)}</span></div>
      <div class="prop-item"><span class="prop-k">Delivered symbol</span><span class="prop-v mono">${getSymbolGlyph(ev.deliveredSymbol)}${ev.ablated ? ' (ablated)' : ''}</span></div>
      <div class="prop-item"><span class="prop-k">Receiver response</span><span class="prop-v mono">S${ev.receiverGuess}</span></div>
      <div class="prop-item prop-full"><span class="prop-k">Outcome &amp; reward</span><span class="prop-v" style="color:${outcomeColor};">${outcomeText}</span></div>
    </div>
    <div class="inspector-subsection">
      <div class="subsection-title">Learning update</div>
      <p class="inspector-copy">${updateDesc}</p>
    </div>
  `);
}

export function renderAgentInspectorPanel(
  container: HTMLElement,
  snapshot: SimulationSnapshot,
  selectedAgentId: string | null,
  onSelectAgent: (id: string) => void,
): void {
  const agents = snapshot.agents;
  if (agents.length === 0) {
    setSafeHtml(container, html`<div class="empty-state">No active agents.</div>`);
    return;
  }
  const selected = agents.find((a) => a.id === selectedAgentId) ?? agents[0]!;
  container.innerHTML = renderAgentInspectorHTML(selected, agents);
  const selectEl = container.querySelector<HTMLSelectElement>('#agent-inspector-select');
  selectEl?.addEventListener('change', () => onSelectAgent(selectEl.value));
}
