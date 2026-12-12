/**
 * PALIMPSEST — Symbol-Meaning Matrix, Agent Inspector & Archive Inspector
 *
 * Displays exact empirical conditional distributions P(m | s), P(s_hat | m),
 * plain-language learned associations, full Q-tables, and archive metadata.
 */

import { computeSymbolMeaningDistribution } from '../engine/metrics.ts';
import {
  CONDITION_DESCRIPTIONS,
  CONDITION_LABELS,
  type AgentSnapshot,
  type GenerationMetrics,
  type SimulationSnapshot,
} from '../engine/types.ts';
import { getDiscreteColor, getSymbolGlyph, STATE_LABELS } from '../viz/palette.ts';

function heatColor(value: number, accent: 'sage' | 'blue'): string {
  const v = Math.min(1, Math.max(0, value));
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
  const headerCells = colLabels.map((c) => `<th scope="col">${c}</th>`).join('');
  const bodyRows = matrix
    .map((row, rIdx) => {
      const cells = row
        .map((val) => {
          const textColor = val > 0.62 ? '#0e0f10' : '#eceee9';
          return `<td style="background:${heatColor(val, accent)};color:${textColor};">${val.toFixed(2)}</td>`;
        })
        .join('');
      return `<tr><th scope="row">${rowLabels[rIdx] ?? rIdx}</th>${cells}</tr>`;
    })
    .join('');

  return `
    <div class="matrix-block">
      <div class="matrix-title">${title}</div>
      <table class="heatmap-table">
        <thead><tr><th></th>${headerCells}</tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
    </div>
  `;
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
    container.innerHTML =
      '<div class="empty-state">Complete at least one generation to inspect empirical symbol–meaning distributions.</div>';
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

  container.innerHTML = `
    <div class="matrix-grid">
      ${prodHtml}
      ${compHtml}
    </div>
    <div class="matrix-footnote">
      Frozen evaluation (N = ${targetGen.evalSampleCount}) · Mutual information I(S;M) = ${targetGen.mutualInformationBits.toFixed(3)} bits · NMI = ${targetGen.normalizedMutualInformation.toFixed(3)} · Symbol entropy H(M) = ${targetGen.symbolEntropyBits.toFixed(3)} bits
    </div>
  `;
}

/**
 * Render an agent's plain-language top learned associations + full Q-table.
 */
export function renderAgentInspectorHTML(
  agent: AgentSnapshot,
  allAgents: readonly AgentSnapshot[],
): string {
  const optionsHtml = allAgents
    .map(
      (a) =>
        `<option value="${a.id}" ${a.id === agent.id ? 'selected' : ''}>${a.id} · ${a.role === 'sender' ? 'Sender' : 'Receiver'} (${(a.recentAccuracy * 100).toFixed(0)}%)</option>`,
    )
    .join('');

  const rowLabels =
    agent.role === 'sender'
      ? Array.from({ length: agent.rows }, (_, i) => STATE_LABELS[i] ?? `S${i}`)
      : Array.from({ length: agent.rows }, (_, i) => getSymbolGlyph(i));

  const colLabels =
    agent.role === 'sender'
      ? Array.from({ length: agent.cols }, (_, i) => getSymbolGlyph(i))
      : Array.from({ length: agent.cols }, (_, i) => STATE_LABELS[i] ?? `S${i}`);

  const matrix: number[][] = [];
  const associations: string[] = [];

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
      Math.abs(bestVal - 0.5) < 0.02
        ? 'neutral'
        : bestVal >= 0.7
          ? 'strong'
          : bestVal >= 0.52
            ? 'emerging'
            : 'weak';
    associations.push(`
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

  return `
    <div class="inspector-field">
      <label for="agent-inspector-select" class="field-label">Selected agent</label>
      <select id="agent-inspector-select" class="ui-select">${optionsHtml}</select>
    </div>

    <div class="prop-grid">
      <div class="prop-item"><span class="prop-k">Identifier</span><span class="prop-v mono">${agent.id}</span></div>
      <div class="prop-item"><span class="prop-k">Role</span><span class="prop-v">${agent.role === 'sender' ? 'Sender' : 'Receiver'}</span></div>
      <div class="prop-item"><span class="prop-k">Generation</span><span class="prop-v mono">Gen ${agent.generation}</span></div>
      <div class="prop-item"><span class="prop-k">Recent accuracy</span><span class="prop-v mono">${(agent.recentAccuracy * 100).toFixed(1)}%</span></div>
      <div class="prop-item"><span class="prop-k">Live steps</span><span class="prop-v mono">${agent.interactionCount}</span></div>
      <div class="prop-item"><span class="prop-k">Archive updates</span><span class="prop-v mono">${agent.archiveUpdates}</span></div>
    </div>

    <div class="inspector-subsection">
      <div class="subsection-title">Preferred learned associations</div>
      <ul class="assoc-list">${associations.join('')}</ul>
    </div>

    <details class="inspector-collapse" open>
      <summary>Learned Q-table</summary>
      <div class="collapse-body">
        ${tableHtml}
      </div>
    </details>
  `;
}

/**
 * Render Archive Monolith inspection view when the user selects the Archive in 3D.
 */
export function renderArchiveInspectorHTML(snapshot: SimulationSnapshot): string {
  const arch = snapshot.activeArchiveSummary;
  const cond = snapshot.config.condition;
  const originGen = snapshot.generation > 0 ? `Generation ${snapshot.generation - 1}` : 'None (Founder generation)';

  let sampleMiText = 'No archived observations available.';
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

  const archiveInterventions = snapshot.interventions.filter(
    (i) => i.action.includes('archive') || i.action.includes('turnover'),
  );
  const historyHtml =
    archiveInterventions.length === 0
      ? '<p class="muted-note">No manual transformations logged. Only protocol condition applied.</p>'
      : `<ul class="compact-log">${archiveInterventions
          .map(
            (i) =>
              `<li><span class="mono">Step ${i.globalStep}</span> · ${i.action.replace(/_/g, ' ')}</li>`,
          )
          .join('')}</ul>`;

  return `
    <div class="prop-grid">
      <div class="prop-item prop-full"><span class="prop-k">Condition</span><span class="prop-v">${CONDITION_LABELS[cond]}</span></div>
      <div class="prop-item"><span class="prop-k">Origin</span><span class="prop-v">${originGen}</span></div>
      <div class="prop-item"><span class="prop-k">Observations</span><span class="prop-v mono">${arch.retainedRecordCount} / ${arch.originalRecordCount}</span></div>
      <div class="prop-item"><span class="prop-k">Exposure budget</span><span class="prop-v mono">${arch.exposureStepBudget} steps</span></div>
      <div class="prop-item"><span class="prop-k">Deletion applied</span><span class="prop-v mono">${(arch.deletionFractionApplied * 100).toFixed(0)}%</span></div>
    </div>

    <div class="inspector-subsection">
      <div class="subsection-title">Inherited information</div>
      <p class="inspector-copy">${sampleMiText}</p>
      <p class="muted-note">${CONDITION_DESCRIPTIONS[cond]}</p>
    </div>

    <div class="inspector-subsection">
      <div class="subsection-title">Transformation history</div>
      ${historyHtml}
    </div>
  `;
}

export function renderAgentInspectorPanel(
  container: HTMLElement,
  snapshot: SimulationSnapshot,
  selectedAgentId: string | null,
  onSelectAgent: (id: string) => void,
): void {
  const agents = snapshot.agents;
  if (agents.length === 0) {
    container.innerHTML = '<div class="empty-state">No active agents.</div>';
    return;
  }
  const selected = agents.find((a) => a.id === selectedAgentId) ?? agents[0]!;
  container.innerHTML = renderAgentInspectorHTML(selected, agents);
  const selectEl = container.querySelector<HTMLSelectElement>('#agent-inspector-select');
  selectEl?.addEventListener('change', () => onSelectAgent(selectEl.value));
}
