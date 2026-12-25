/**
 * PALIMPSEST — XSS-Safe Results Library Renderer
 *
 * Pure HTML renderer backed by `safeHtml.ts` so every persisted field (entry IDs,
 * experiment names, condition labels, timestamps, metrics) is escaped by default
 * and malformed entries (e.g. non-object generation rows or unknown conditions)
 * can never crash rendering or inject markup.
 */

import {
  CONDITION_LABELS,
  ALL_CONDITIONS,
  type GenerationMetrics,
} from '../engine/types.ts';
import type { SavedResultEntry } from './resultsStore.ts';
import { html, renderHtml, safeLabel, type SafeHtml } from './safeHtml.ts';

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function formatPct(val: unknown): string {
  return isFiniteNum(val) ? `${(val * 100).toFixed(1)}%` : '—';
}

function formatNum(val: unknown, digits = 2): string {
  return isFiniteNum(val) ? val.toFixed(digits) : '—';
}

function getLastValidGeneration(gens: unknown): Partial<GenerationMetrics> | null {
  if (!Array.isArray(gens)) return null;
  for (let i = gens.length - 1; i >= 0; i--) {
    const item = gens[i];
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      return item as Partial<GenerationMetrics>;
    }
  }
  return null;
}

function formatEntryDate(iso: unknown, compact: boolean): string {
  if (typeof iso !== 'string' || iso.length === 0) return 'Unknown date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Invalid date';
  return compact
    ? d.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : d.toLocaleString();
}

export function buildResultsLibrarySafeHtml(params: {
  entries: readonly SavedResultEntry[];
  selectedResultId: string | null;
  compareResultIds: readonly string[];
}): SafeHtml {
  const { entries, selectedResultId, compareResultIds } = params;

  if (entries.length === 0) {
    return html`
      <div class="page-wrap">
        <div class="page-header">
          <div>
            <h2 class="page-title">Results Library</h2>
            <p class="page-subtitle">This browser keeps up to 25 completed runs or suites in local storage or IndexedDB. Export a copy for long-term use.</p>
          </div>
        </div>
        <div class="surface-block">
          <div class="empty-state">
            No completed experiments recorded yet. Run the introductory demo or any guided experiment to populate the library.
          </div>
        </div>
      </div>
    `;
  }

  const byId = new Map(entries.map((e) => [e.id, e]));
  const comparedEntries = compareResultIds
    .map((id) => byId.get(id))
    .filter((e): e is SavedResultEntry => Boolean(e));

  const comparisonBlock: SafeHtml | string =
    comparedEntries.length >= 2
      ? html`
      <div class="surface-block" style="margin-bottom: 18px;">
        <div class="block-head" style="display:flex;justify-content:space-between;align-items:center;">
          <span>Side-by-side comparison (${comparedEntries.length} selected)</span>
          <button type="button" class="btn-ghost btn-sm" id="btn-clear-compare">Clear comparison</button>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Experiment</th>
                <th>Type</th>
                <th>Condition</th>
                <th>Seed</th>
                <th>States/Sym</th>
                <th>Final Acc</th>
                <th>Ablated</th>
                <th>NMI</th>
                <th>Drift</th>
              </tr>
            </thead>
            <tbody>
              ${comparedEntries.flatMap((e) => {
                const suite = e.kind === 'locked_suite' ? e.suiteResult : null;
                const last = getLastValidGeneration(e.generations);
                const rows = suite && Array.isArray(suite.aggregates)
                  ? ALL_CONDITIONS.flatMap(c => suite.aggregates.filter(a => a?.condition === c))
                  : [null];
                const seed = suite ? suite.suiteConfig?.baseSeed : e.config?.seed;
                return rows.map(a => html`
                  <tr>
                    <td>${e.experimentName}</td>
                    <td>${a ? `Suite mean (${a.trialCount} trials)` : 'Single run'}</td>
                    <td>${safeLabel(CONDITION_LABELS, a?.condition ?? e.config?.condition, 'Unknown')}</td>
                    <td class="mono">${isFiniteNum(seed) ? seed : '—'}</td>
                    <td class="mono">${isFiniteNum(e.config?.numStates) ? e.config.numStates : '—'}/${isFiniteNum(e.config?.numSymbols) ? e.config.numSymbols : '—'}</td>
                    <td class="mono">${formatPct(a ? a.finalEvalAccuracyMean : last?.evalAccuracy)}</td>
                    <td class="mono">${formatPct(a ? a.finalAblatedAccuracyMean : last?.ablatedAccuracy)}</td>
                    <td class="mono">${formatNum(a ? a.finalNMIMean : last?.normalizedMutualInformation)}</td>
                    <td class="mono">${formatNum(a ? a.postGenSemanticDriftStepMean : last?.semanticDriftStep)}</td>
                  </tr>
                `);
              })}
            </tbody>
          </table>
        </div>
        <p class="muted-note" style="margin-top:8px;">
          Suite rows show the base seed and condition means. Drift covers all successor generations for suites and the final transition for single runs. Direct comparisons are most informative between runs sharing the same state/symbol cardinality and training budget. Individual runs (N = 1) do not establish statistical significance.
        </p>
      </div>
    `
      : '';

  const listItems = entries.map((entry) => {
    const last = getLastValidGeneration(entry.generations);
    const seed = entry.suiteResult?.suiteConfig?.baseSeed ?? entry.config?.seed;
    const dateStr = formatEntryDate(entry.executedAtIso, true);
    const isSelected = selectedResultId === entry.id;
    const isCompared = compareResultIds.includes(entry.id);
    const conditionText =
      entry.kind === 'locked_suite'
        ? 'Locked multi-trial suite'
        : safeLabel(CONDITION_LABELS, entry.config?.condition, 'Unknown Condition');

    const summaryMetrics =
      entry.kind === 'locked_suite' && entry.suiteResult
        ? html`
            <span><strong>${entry.suiteResult.trials?.length ?? 0}</strong> trials</span>
            <span><strong>${entry.suiteResult.aggregates?.length ?? 0}</strong> conditions</span>
            <span>Paired: <strong>${entry.suiteResult.suiteConfig?.pairedSeeds ? 'Yes' : 'No'}</strong></span>
          `
        : html`
            <span>Acc: <strong class="mono">${last ? formatPct(last.evalAccuracy) : '—'}</strong></span>
            <span>Ablated: <strong class="mono">${last ? formatPct(last.ablatedAccuracy) : '—'}</strong></span>
            <span>NMI: <strong class="mono">${last ? formatNum(last.normalizedMutualInformation, 2) : '—'}</strong></span>
          `;

    const compareInput = isCompared
      ? html`<input type="checkbox" class="compare-check" data-compare-id="${entry.id}" checked />`
      : html`<input type="checkbox" class="compare-check" data-compare-id="${entry.id}" />`;

    return html`
      <article class="result-entry ${isSelected ? 'selected' : ''}" data-result-id="${entry.id}">
        <div>
          <div class="result-entry-title">${entry.experimentName}</div>
          <div class="result-entry-meta">
            ${dateStr} · Seed <span class="mono">${isFiniteNum(seed) ? seed : '—'}</span> ·
            ${conditionText}
          </div>
        </div>
        <div class="result-entry-metrics">${summaryMetrics}</div>
        <div class="result-entry-actions">
          <label class="check-row" title="Select to compare">
            ${compareInput}
            Compare
          </label>
          <button type="button" class="btn-secondary btn-sm" data-open-result="${entry.id}">Inspect</button>
          <button type="button" class="btn-ghost btn-sm" data-export-json="${entry.id}">JSON</button>
          <button type="button" class="btn-ghost btn-sm" data-export-csv="${entry.id}">CSV</button>
        </div>
      </article>
    `;
  });

  return html`
    <div class="page-wrap">
      <div class="page-header">
        <div>
          <h2 class="page-title">Results Library</h2>
          <p class="page-subtitle">This browser keeps up to 25 summaries in local storage or IndexedDB. Wait for saving to finish. If saving fails, new results remain in memory only. Export the original run as JSON for raw observations.</p>
        </div>
      </div>
      ${comparisonBlock}
      <div class="results-list">${listItems}</div>
    </div>
  `;
}

export function renderResultsLibraryHTML(params: {
  entries: readonly SavedResultEntry[];
  selectedResultId: string | null;
  compareResultIds: readonly string[];
}): string {
  return renderHtml(buildResultsLibrarySafeHtml(params));
}
