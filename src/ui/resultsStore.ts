/**
 * PALIMPSEST — Completed Experiment Results Library Store
 *
 * Persists completed experiment summaries and supports reopening,
 * side-by-side comparison of compatible runs, and genuine JSON/CSV export.
 */

import { exportContrastsToCSV, exportMetricsToCSV } from '../engine/observer.ts';
import { aggregateSuiteResults, computePairedContrasts, isConverged } from '../engine/metrics.ts';
import { SeededPRNG } from '../engine/prng.ts';
import { SUITE_MAX_TRIALS, validateConfig } from '../engine/simulation.ts';
import {
  ALL_CONDITIONS,
  EXPORT_SCHEMA_VERSION,
  SOFTWARE_VERSION,
  type AgentSnapshot,
  type ExperimentSuiteResult,
  type GenealogyNode,
  type GenerationMetrics,
  type InterventionRecord,
  type ReproducibleExportBundle,
  type SimulationConfig,
} from '../engine/types.ts';
import type { PresetId } from './presets.ts';
import { escapeHtml } from './safeHtml.ts';

export { escapeHtml };

const RESULTS_STORAGE_KEY = 'palimpsest.results.v1';
const MAX_STORED_RESULTS = 25;

// Millisecond timestamps collide when tabs finish the same seed together.
export function newResultId(kind: 'run' | 'suite', seed: number): string {
  const nonce = crypto.getRandomValues(new Uint32Array(4));
  return [kind, seed, ...Array.from(nonce, part => part.toString(16))].join('_');
}
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_GENERATIONS_LEN = 32;
const MAX_GENEALOGY_LEN = 32;
const MAX_AGENTS_LEN = 64;

const VALID_CONDITION_SET: ReadonlySet<string> = new Set<string>(ALL_CONDITIONS);
const VALID_TRANSMISSION_SET: ReadonlySet<string> = new Set<string>([
  ...ALL_CONDITIONS,
  'founder',
]);

export interface SavedResultEntry {
  readonly id: string;
  readonly experimentName: string;
  readonly presetId: PresetId;
  readonly executedAtIso: string;
  readonly executionEnvironment?: string;
  readonly kind: 'single_run' | 'locked_suite';
  readonly config: SimulationConfig;
  readonly generations: GenerationMetrics[];
  readonly genealogy: GenealogyNode[];
  readonly interventions: InterventionRecord[];
  readonly finalAgents: AgentSnapshot[];
  readonly suiteResult: ExperimentSuiteResult | null;
  readonly rawObservationsTruncated?: boolean;
  readonly rawObservationsDropped?: number;
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isNullableFiniteNum(v: unknown): v is number | null {
  return v === null || isFiniteNum(v);
}

function probability(value: unknown): value is number {
  return isFiniteNum(value) && value >= 0 && value <= 1;
}

function optionalProbability(value: unknown): boolean {
  return value === null || probability(value);
}

function count(value: unknown): value is number {
  return isFiniteNum(value) && Number.isSafeInteger(value) && value >= 0;
}

function validHistory(rows: GenerationMetrics[], config: SimulationConfig, condition = config.condition) {
  const { numStates: states, numSymbols: symbols, evaluationStepsPerGen: n } = config;
  const vector = (v: number[], size: number) =>
    Array.isArray(v) && v.length === size && v.every(probability) &&
    Math.abs(v.reduce((a, b) => a + b, 0) - 1) < 1e-9;
  return Array.isArray(rows) && rows.length === config.generations && rows.every((g, i) => {
    if (!isValidGenerationMetric(g) || g.generation !== i || g.condition !== condition ||
        g.evalSampleCount !== n || g.chanceBaseline !== 1 / states ||
        g.ablationDelta !== g.evalAccuracy - g.ablatedAccuracy ||
        g.converged !== isConverged(g.evalAccuracy, states, symbols) ||
        g.trainingMeanAccuracy !== g.learningEfficiencyAUC ||
        !count(g.archiveRecordCount) || !count(g.archiveExposureApplied) ||
        !count(g.uniqueArchiveRecordsExposed) || g.uniqueArchiveRecordsExposed > g.archiveExposureApplied ||
        g.archiveReplayFactor !== (g.uniqueArchiveRecordsExposed ? g.archiveExposureApplied / g.uniqueArchiveRecordsExposed : 0) ||
        g.senderModalSymbols.length !== states ||
        !g.senderModalSymbols.every(m => Number.isInteger(m) && m >= -1 && m < symbols)) return false;
    const d = g.distribution;
    return d?.sampleCount === n && d.normalizedMutualInformation === g.normalizedMutualInformation &&
      d.mutualInformationBits === g.mutualInformationBits && g.mutualInformationBits >= 0 &&
      d.stateEntropyBits === g.stateEntropyBits && d.symbolEntropyBits === g.symbolEntropyBits &&
      vector(d.stateMarginal, states) && vector(d.symbolMarginal, symbols) &&
      Array.isArray(d.stateCounts) && d.stateCounts.length === states && d.stateCounts.every(count) &&
      d.stateCounts.reduce((a, b) => a + b, 0) === n &&
      Array.isArray(d.conditionalGuessGivenSymbol) && d.conditionalGuessGivenSymbol.length === symbols &&
      d.conditionalGuessGivenSymbol.every(v => vector(v, states)) &&
      [d.jointCounts, d.jointProb, d.conditionalSymbolGivenState].every(m => Array.isArray(m) && m.length === states) &&
      d.jointCounts.every((row, s) => Array.isArray(row) && row.length === symbols &&
        row.every(count) && row.reduce((a, b) => a + b, 0) === d.stateCounts[s] &&
        d.stateMarginal[s] === d.stateCounts[s]! / n &&
        vector(d.conditionalSymbolGivenState[s]!, symbols) &&
        Array.isArray(d.jointProb[s]) && d.jointProb[s]!.length === symbols &&
        row.every((v, m) => d.jointProb[s]![m] === v / n &&
          d.conditionalSymbolGivenState[s]![m] === (d.stateCounts[s] ? v / d.stateCounts[s]! : 1 / symbols)));
  });
}

// Match by field, independent of JSON property order.
function matches<T extends object>(actual: T | undefined, expected: T) {
  return !!actual && (Object.keys(expected) as (keyof T)[]).every(k => actual[k] === expected[k]);
}

function validSuite(suite: ExperimentSuiteResult | null, config: SimulationConfig) {
  if (!suite || suite.schemaVersion !== EXPORT_SCHEMA_VERSION || typeof suite.softwareVersion !== 'string' ||
      !suite.suiteConfig || !Array.isArray(suite.trials) || !Array.isArray(suite.aggregates) ||
      !Array.isArray(suite.contrasts)) return false;
  const { conditions, baseSeed, baseConfig, trialsPerCondition: n, pairedSeeds } = suite.suiteConfig;
  if (!matches(baseConfig, config) || !Array.isArray(conditions) || !conditions.length ||
      conditions.length > ALL_CONDITIONS.length || new Set(conditions).size !== conditions.length ||
      !conditions.every(c => VALID_CONDITION_SET.has(c)) || typeof pairedSeeds !== 'boolean' ||
      !count(baseSeed) || !baseSeed || baseSeed > 0xffffffff ||
      !count(n) || !n || n > SUITE_MAX_TRIALS || suite.trials.length !== conditions.length * n ||
      suite.aggregates.length !== conditions.length || suite.contrasts.length !== (conditions.length - 1) * 4)
    return false;
  const seen = new Set<string>();
  for (const t of suite.trials) {
    if (!t || !count(t.trialIndex) || t.trialIndex >= n) return false;
    const index = conditions.indexOf(t.condition);
    const key = index + '/' + t.trialIndex;
    if (index < 0 || seen.has(key)) return false;
    seen.add(key);
    const seed = pairedSeeds
      ? SeededPRNG.deriveSeed(baseSeed, 'suite_trial', t.trialIndex)
      : SeededPRNG.deriveSeed(baseSeed, 'suite_trial_unpaired', t.trialIndex, index);
    if (t.seed !== seed || !validHistory(t.generations, config, t.condition) ||
        t.converged !== t.generations.at(-1)!.converged) return false;
  }
  // Statistics are deterministic given the trial rows and bootstrap seed.
  const trials = suite.trials;
  return aggregateSuiteResults(conditions, trials).every(a =>
    matches(suite.aggregates.find(b => b?.condition === a.condition), a)) &&
    computePairedContrasts({ conditions, trials, pairedSeeds, baseSeed }).every(a =>
      matches(suite.contrasts.find(b => b?.condition === a.condition && b.metric === a.metric), a));
}

function isValidGenerationMetric(candidate: unknown): boolean {
  if (!candidate || typeof candidate !== 'object') return false;
  const g = candidate as Partial<GenerationMetrics>;
  return (
    isFiniteNum(g.generation) &&
    typeof g.condition === 'string' &&
    VALID_CONDITION_SET.has(g.condition) &&
    probability(g.chanceBaseline) &&
    probability(g.evalAccuracy) &&
    isFiniteNum(g.evalSampleCount) &&
    probability(g.ablatedAccuracy) &&
    isFiniteNum(g.ablationDelta) &&
    optionalProbability(g.trainingMeanAccuracy) &&
    optionalProbability(g.earlyTrainingAccuracy) &&
    optionalProbability(g.learningEfficiencyAUC) &&
    isNullableFiniteNum(g.stepsToCriterion) &&
    isFiniteNum(g.mutualInformationBits) &&
    probability(g.normalizedMutualInformation) &&
    isFiniteNum(g.symbolEntropyBits) &&
    isFiniteNum(g.stateEntropyBits) &&
    optionalProbability(g.compatibilityWithPrev) &&
    optionalProbability(g.compatibilityWithFounder) &&
    optionalProbability(g.ancestralSimilarityPrev) &&
    optionalProbability(g.ancestralSimilarityFounder) &&
    optionalProbability(g.argmaxAgreementPrev) &&
    optionalProbability(g.argmaxAgreementFounder) &&
    optionalProbability(g.semanticDriftStep) &&
    optionalProbability(g.semanticDriftCumulative) &&
    isFiniteNum(g.archiveRecordCount) &&
    isFiniteNum(g.archiveExposureApplied) &&
    Array.isArray(g.learningCurve) &&
    g.learningCurve.length <= 10000 &&
    g.learningCurve.every(point => point && isFiniteNum(point.globalStep) &&
      isFiniteNum(point.generation) && probability(point.rollingAccuracy) && probability(point.cumulativeAccuracy)) &&
    Array.isArray(g.senderModalSymbols) &&
    g.senderModalSymbols.length <= 16 &&
    g.senderModalSymbols.every(isFiniteNum)
  );
}

function isValidGenealogyNode(candidate: unknown): boolean {
  if (!candidate || typeof candidate !== 'object') return false;
  const n = candidate as Partial<GenealogyNode>;
  return (
    isFiniteNum(n.generation) &&
    isNullableFiniteNum(n.parentGeneration) &&
    typeof n.transmissionType === 'string' &&
    VALID_TRANSMISSION_SET.has(n.transmissionType) &&
    isFiniteNum(n.archiveRecordsReceived) &&
    isFiniteNum(n.archiveRecordsOriginal) &&
    typeof n.resetOccurred === 'boolean' &&
    optionalProbability(n.evalAccuracy) &&
    optionalProbability(n.normalizedMutualInformation) &&
    optionalProbability(n.compatibilityWithPrev) &&
    optionalProbability(n.semanticDriftStep) &&
    Array.isArray(n.senderModalSymbols) &&
    n.senderModalSymbols.length <= 16 &&
    n.senderModalSymbols.every(isFiniteNum)
  );
}

function isValidAgentSnapshot(candidate: unknown): boolean {
  if (!candidate || typeof candidate !== 'object') return false;
  const a = candidate as Partial<AgentSnapshot>;
  return (
    typeof a.id === 'string' &&
    SAFE_ID_RE.test(a.id) &&
    (a.role === 'sender' || a.role === 'receiver') &&
    isFiniteNum(a.index) &&
    isFiniteNum(a.generation) &&
    (a.architecture === 'tabular_q' || a.architecture === 'fixed_optimal_policy') &&
    isFiniteNum(a.rows) &&
    a.rows >= 1 &&
    a.rows <= 16 &&
    isFiniteNum(a.cols) &&
    a.cols >= 1 &&
    a.cols <= 16 &&
    Array.isArray(a.qTable) &&
    a.qTable.length === a.rows * a.cols &&
    a.qTable.every(isFiniteNum) &&
    isFiniteNum(a.interactionCount) &&
    isFiniteNum(a.archiveUpdates) &&
    probability(a.recentAccuracy)
  );
}

/**
 * Runtime type guard validating entries deserialized from localStorage so
 * tampered, malformed, or schema-drifted payloads are strictly dropped on load.
 */
export function isValidSavedResultEntry(candidate: unknown): candidate is SavedResultEntry {
  if (!candidate || typeof candidate !== 'object') return false;
  const e = candidate as Partial<SavedResultEntry>;
  if (
    typeof e.id !== 'string' ||
    !SAFE_ID_RE.test(e.id) ||
    typeof e.experimentName !== 'string' ||
    e.experimentName.length === 0 ||
    e.experimentName.length > 160 ||
    typeof e.presetId !== 'string' ||
    !SAFE_ID_RE.test(e.presetId) ||
    typeof e.executedAtIso !== 'string' ||
    e.executedAtIso.length === 0 ||
    e.executedAtIso.length > 64 ||
    (e.executionEnvironment !== undefined &&
      (typeof e.executionEnvironment !== 'string' || e.executionEnvironment.length > 512)) ||
    (e.kind !== 'single_run' && e.kind !== 'locked_suite')
  ) {
    return false;
  }

  if (!e.config || typeof e.config !== 'object') return false;
  if (
    typeof e.config.condition !== 'string' ||
    !VALID_CONDITION_SET.has(e.config.condition) ||
    !validateConfig(e.config).valid
  ) {
    return false;
  }

  if (
    !Array.isArray(e.generations) ||
    e.generations.length > MAX_GENERATIONS_LEN ||
    !Number.isFinite(Date.parse(e.executedAtIso))
  ) {
    return false;
  }

  if (
    !Array.isArray(e.genealogy) ||
    e.genealogy.length > MAX_GENEALOGY_LEN ||
    !e.genealogy.every(isValidGenealogyNode)
  ) {
    return false;
  }

  if (!Array.isArray(e.interventions) || !e.interventions.every((v, i) =>
    v && v.index === i && count(v.globalStep) && count(v.generation) &&
    v.generation < e.config!.generations && ['training', 'archive_exposure'].includes(v.phase) &&
    ['delete_archive_fraction', 'scramble_archive', 'force_population_turnover'].includes(v.action) &&
    v.details && typeof v.details === 'object' && !Array.isArray(v.details) &&
    Object.values(v.details).every(x => typeof x === 'string' || typeof x === 'boolean' || isFiniteNum(x)))) {
    return false;
  }

  if (
    !Array.isArray(e.finalAgents) ||
    e.finalAgents.length > MAX_AGENTS_LEN ||
    !e.finalAgents.every(isValidAgentSnapshot)
  ) {
    return false;
  }

  const config = e.config;
  if (e.kind === 'locked_suite') {
    return !e.generations.length && !e.genealogy.length && !e.finalAgents.length &&
      !e.interventions.length && validSuite(e.suiteResult ?? null, config);
  }
  // Older libraries also contain empty single-run placeholders.
  if (!e.generations.length) {
    return e.suiteResult === null && !e.finalAgents.length && !e.genealogy.length && !e.interventions.length;
  }
  return e.suiteResult === null && validHistory(e.generations, config) &&
    e.genealogy.length === config.generations &&
    e.genealogy.every((node, i) => node.generation === i && node.evalAccuracy === e.generations![i]!.evalAccuracy) &&
    e.finalAgents.length === config.numSenders + config.numReceivers &&
    e.finalAgents.every(a => a.generation === config.generations - 1 && a.architecture === config.agentArchitecture) &&
    (config.mode === 'sandbox' || !e.interventions.length);
}

const DATABASE_MARKER = '{"storage":"indexedDB"}';

type Change = SavedResultEntry | null; // null clears the library

function applyChange(rows: SavedResultEntry[], change: Change) {
  if (!change) return [];
  return [change, ...rows.filter(row => row?.id !== change.id)].slice(0, MAX_STORED_RESULTS);
}

function decode(raw: string): SavedResultEntry[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Invalid library');
  return parsed;
}

// The readwrite transaction serializes the read and mutation across tabs, including
// the transition from the legacy localStorage array to per-result IndexedDB keys.
function transact(change?: Change): Promise<SavedResultEntry[]> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(RESULTS_STORAGE_KEY, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('library');
    open.onerror = () => reject(open.error);
    let blocked = false;
    open.onblocked = () => {
      blocked = true;
      reject(new Error('Close other tabs and retry storage.'));
    };
    open.onsuccess = () => {
      const db = open.result;
      if (blocked) return db.close();
      const tx = db.transaction('library', change === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('library');
      db.close();
      let result: SavedResultEntry[] = [];
      let migrated = false;
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        try {
          if (migrated) localStorage.setItem(RESULTS_STORAGE_KEY, DATABASE_MARKER);
          resolve(result);
        } catch (error) {
          reject(error);
        }
      };
      // Read the latest state only after this transaction has acquired its turn.
      const index = store.get('order');
      index.onsuccess = () => {
        try {
          const ids: string[] | undefined = index.result;
          if (ids) {
            const next = change === undefined ? ids : change === null ? [] :
              [change.id, ...ids.filter(id => id !== change.id)].slice(0, MAX_STORED_RESULTS);
            if (change !== undefined) {
              for (const id of ids) if (!next.includes(id)) store.delete('run/' + id);
              if (change) store.put(change, 'run/' + change.id);
              store.put(next, 'order');
            }
            for (const id of next) {
              const read = store.get('run/' + id);
              read.onsuccess = () => result.push(read.result);
            }
            return;
          }

          const raw = localStorage.getItem(RESULTS_STORAGE_KEY);
          const update = (rows: SavedResultEntry[]) => {
            result = change === undefined ? rows : applyChange(rows, change);
            if (change === undefined) return;
            if (raw !== DATABASE_MARKER) {
              try {
                localStorage.setItem(RESULTS_STORAGE_KEY, JSON.stringify(result));
                return;
              } catch {
                migrated = true;
              }
            }
            for (const row of result) store.put(row, 'run/' + row.id);
            store.put(result.map(row => row.id), 'order');
            store.delete('entries');
          };
          if (change === null || !raw) update([]);
          else if (raw !== DATABASE_MARKER) update(decode(raw));
          else {
            const legacy = store.get('entries');
            legacy.onsuccess = () => update(decode(legacy.result));
          }
        } catch {
          tx.abort();
        }
      };
    };
  });
}

export class ResultsStore {
  private entries: SavedResultEntry[] = [];
  private pending: Change[] = [];
  private writing = false;
  private revision = 0;
  private restoreFailed = false;
  private readonly channel?: BroadcastChannel;
  public readonly ready: Promise<void>;

  constructor(private readonly notify: (message: string) => void = () => {},
              private readonly onRefresh?: () => void) {
    if (typeof indexedDB !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(RESULTS_STORAGE_KEY);
      this.channel.onmessage = () => void this.restore(true);
    }
    this.ready = this.restore();
  }

  public dispose() {
    this.channel?.close();
  }

  public list(): readonly SavedResultEntry[] {
    return this.entries;
  }

  public getById(id: string): SavedResultEntry | undefined {
    return this.entries.find((e) => e.id === id);
  }

  public save(entry: SavedResultEntry): void {
    if (!isValidSavedResultEntry(entry)) {
      this.entries = applyChange(this.entries, entry);
      this.restoreFailed = true;
      this.notify('A result failed validation. Changes are in memory only. Export before leaving.');
      return;
    }
    this.enqueue(entry);
  }

  public clear(): void {
    this.restoreFailed = false;
    this.enqueue(null);
  }

  public buildExportBundle(entry: SavedResultEntry): ReproducibleExportBundle {
    return {
      schemaVersion: EXPORT_SCHEMA_VERSION,
      softwareVersion: SOFTWARE_VERSION,
      exportedAtIso: new Date().toISOString(),
      executionEnvironment:
        entry.executionEnvironment ??
        (typeof navigator !== 'undefined' ? navigator.userAgent : 'headless-node'),
      mode: entry.config.mode,
      seed: entry.config.seed,
      agentArchitecture: entry.config.agentArchitecture,
      config: { ...entry.config },
      interventionHistory: entry.interventions,
      generations: entry.generations,
      genealogy: entry.genealogy,
      finalAgents: entry.finalAgents,
      rawObservations: [],
      rawObservationsTruncated: Boolean(entry.rawObservationsTruncated),
      rawObservationsDropped: entry.rawObservationsDropped ?? 0,
      suiteResult: entry.suiteResult,
    };
  }

  public exportCSV(entry: SavedResultEntry): string {
    return exportMetricsToCSV(this.buildExportBundle(entry));
  }

  public exportContrastsCSV(entry: SavedResultEntry): string | null {
    if (!entry.suiteResult) return null;
    return exportContrastsToCSV(entry.suiteResult);
  }

  private accept(rows: SavedResultEntry[]) {
    const valid = rows.filter(isValidSavedResultEntry);
    this.entries = valid.slice(0, MAX_STORED_RESULTS);
    if (valid.length !== rows.length) {
      this.notify('Some saved records failed validation and were hidden. Export your current results.');
    } else {
      this.notify('');
    }
  }

  private async restore(refresh = false): Promise<void> {
    if (this.pending.length) return;
    const revision = ++this.revision;
    try {
      const rows = typeof indexedDB === 'undefined'
        ? decode(localStorage.getItem(RESULTS_STORAGE_KEY) ?? '[]') : await transact();
      if (revision !== this.revision) return;
      this.accept(rows);
      if (refresh) this.onRefresh?.();
    } catch {
      this.restoreFailed = true;
      this.notify('Could not load saved results. Export new results before leaving. Reload to retry.');
    }
  }

  private enqueue(change: Change) {
    this.revision++;
    this.entries = applyChange(this.entries, change);
    if (this.restoreFailed) return;
    if (typeof indexedDB === 'undefined') {
      // Synchronous storage-only hosts must also merge against current data.
      try {
        const rows = change ? decode(localStorage.getItem(RESULTS_STORAGE_KEY) ?? '[]') : [];
        const updated = applyChange(rows, change);
        localStorage.setItem(RESULTS_STORAGE_KEY, JSON.stringify(updated));
        this.accept(updated);
      } catch {
        this.notify('Changes could not be saved. Export results before leaving.');
      }
      return;
    }
    this.pending.push(change);
    if (!this.writing) void this.flush();
  }

  private async flush() {
    this.writing = true;
    this.notify('Saving results. Keep this tab open until saving finishes.');
    try {
      while (this.pending.length) {
        const rows = await transact(this.pending[0]);
        this.pending.shift();
        this.channel?.postMessage('refresh');
        if (!this.pending.length) this.accept(rows);
      }
    } catch {
      this.notify('Changes could not be saved. Export results before leaving.');
    } finally {
      this.writing = false;
    }
  }
}
