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
  CONDITION_SHORT_LABELS,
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
            <p class="page-subtitle">Completed single runs and locked multi-trial comparisons are saved automatically in browser localStorage (up to 25 runs) for inspection, comparison, and JSON/CSV export.</p>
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
              ${comparedEntries.map((e) => {
                const last = getLastValidGeneration(e.generations);
                const firstAgg = e.suiteResult?.aggregates?.[0];
                const condLabel =
                  e.kind === 'locked_suite'
                    ? `${e.suiteResult?.aggregates?.length ?? 0} conditions`
                    : safeLabel(CONDITION_SHORT_LABELS, e.config?.condition, 'Unknown');
                return html`
                  <tr>
                    <td>${e.experimentName}</td>
                    <td>${e.kind === 'locked_suite' ? `Suite (${e.suiteResult?.trials?.length ?? 0} trials)` : 'Single run'}</td>
                    <td>${condLabel}</td>
                    <td class="mono">${isFiniteNum(e.config?.seed) ? e.config.seed : '—'}</td>
                    <td class="mono">${isFiniteNum(e.config?.numStates) ? e.config.numStates : '—'}/${isFiniteNum(e.config?.numSymbols) ? e.config.numSymbols : '—'}</td>
                    <td class="mono">${last ? formatPct(last.evalAccuracy) : firstAgg ? formatPct(firstAgg.finalEvalAccuracyMean) : '—'}</td>
                    <td class="mono">${last ? formatPct(last.ablatedAccuracy) : firstAgg ? formatPct(firstAgg.finalAblatedAccuracyMean) : '—'}</td>
                    <td class="mono">${last ? formatNum(last.normalizedMutualInformation, 2) : firstAgg ? formatNum(firstAgg.finalNMIMean, 2) : '—'}</td>
                    <td class="mono">${last ? formatNum(last.semanticDriftStep, 2) : '—'}</td>
                  </tr>
                `;
              })}
            </tbody>
          </table>
        </div>
        <p class="muted-note" style="margin-top:8px;">
          Note: Direct comparisons are most informative between runs sharing the same state/symbol cardinality and training budget. Individual runs (N = 1) do not establish statistical significance.
        </p>
      </div>
    `
      : '';

  const listItems = entries.map((entry) => {
    const last = getLastValidGeneration(entry.generations);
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
            ${dateStr} · Seed <span class="mono">${isFiniteNum(entry.config?.seed) ? entry.config.seed : '—'}</span> ·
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
          <p class="page-subtitle">Persisted locally in this browser (up to 25 runs; raw step logs are omitted from localStorage to stay within storage limits—use JSON/CSV export for archival records).</p>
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
