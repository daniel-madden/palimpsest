/**
 * PALIMPSEST — Completed Experiment Results Library Store
 *
 * Persists completed experiment summaries and supports reopening,
 * side-by-side comparison of compatible runs, and genuine JSON/CSV export.
 */

import { exportContrastsToCSV, exportMetricsToCSV } from '../engine/observer.ts';
import { validateConfig } from '../engine/simulation.ts';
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
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_GENERATIONS_LEN = 32;
const MAX_GENEALOGY_LEN = 32;
const MAX_AGENTS_LEN = 64;
const MAX_INTERVENTIONS_LEN = 500;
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

function isValidGenerationMetric(candidate: unknown): boolean {
  if (!candidate || typeof candidate !== 'object') return false;
  const g = candidate as Partial<GenerationMetrics>;
  return (
    isFiniteNum(g.generation) &&
    typeof g.condition === 'string' &&
    VALID_CONDITION_SET.has(g.condition) &&
    isFiniteNum(g.chanceBaseline) &&
    isFiniteNum(g.evalAccuracy) &&
    isFiniteNum(g.evalSampleCount) &&
    isFiniteNum(g.ablatedAccuracy) &&
    isFiniteNum(g.ablationDelta) &&
    isFiniteNum(g.trainingMeanAccuracy) &&
    isFiniteNum(g.earlyTrainingAccuracy) &&
    isFiniteNum(g.learningEfficiencyAUC) &&
    isNullableFiniteNum(g.stepsToCriterion) &&
    isFiniteNum(g.mutualInformationBits) &&
    isFiniteNum(g.normalizedMutualInformation) &&
    isFiniteNum(g.symbolEntropyBits) &&
    isFiniteNum(g.stateEntropyBits) &&
    isNullableFiniteNum(g.compatibilityWithPrev) &&
    isNullableFiniteNum(g.compatibilityWithFounder) &&
    isNullableFiniteNum(g.ancestralSimilarityPrev) &&
    isNullableFiniteNum(g.ancestralSimilarityFounder) &&
    isNullableFiniteNum(g.argmaxAgreementPrev) &&
    isNullableFiniteNum(g.argmaxAgreementFounder) &&
    isNullableFiniteNum(g.semanticDriftStep) &&
    isNullableFiniteNum(g.semanticDriftCumulative) &&
    isFiniteNum(g.archiveRecordCount) &&
    isFiniteNum(g.archiveExposureApplied) &&
    Array.isArray(g.learningCurve) &&
    g.learningCurve.length <= 10000 &&
    g.learningCurve.every(point => point && isFiniteNum(point.globalStep) &&
      isFiniteNum(point.generation) && isFiniteNum(point.rollingAccuracy)) &&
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
    isNullableFiniteNum(n.evalAccuracy) &&
    isNullableFiniteNum(n.normalizedMutualInformation) &&
    isNullableFiniteNum(n.compatibilityWithPrev) &&
    isNullableFiniteNum(n.semanticDriftStep) &&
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
    a.qTable.length <= 256 &&
    a.qTable.every(isFiniteNum) &&
    isFiniteNum(a.interactionCount) &&
    isFiniteNum(a.archiveUpdates) &&
    isFiniteNum(a.recentAccuracy)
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
    !e.generations.every(isValidGenerationMetric)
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

  if (!Array.isArray(e.interventions) || e.interventions.length > MAX_INTERVENTIONS_LEN) {
    return false;
  }

  if (
    !Array.isArray(e.finalAgents) ||
    e.finalAgents.length > MAX_AGENTS_LEN ||
    !e.finalAgents.every(isValidAgentSnapshot)
  ) {
    return false;
  }

  return true;
}

export class ResultsStore {
  private entries: SavedResultEntry[] = [];

  constructor() {
    this.entries = this.load();
  }

  public list(): readonly SavedResultEntry[] {
    return this.entries;
  }

  public getById(id: string): SavedResultEntry | undefined {
    return this.entries.find((e) => e.id === id);
  }

  public save(entry: SavedResultEntry): void {
    // Avoid duplicating the exact same run ID
    this.entries = [entry, ...this.entries.filter((e) => e.id !== entry.id)].slice(
      0,
      MAX_STORED_RESULTS,
    );
    this.persist();
  }

  public clear(): void {
    this.entries = [];
    try {
      localStorage.removeItem(RESULTS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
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

  private load(): SavedResultEntry[] {
    try {
      const raw = localStorage.getItem(RESULTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(isValidSavedResultEntry).slice(0, MAX_STORED_RESULTS);
    } catch {
      return [];
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(RESULTS_STORAGE_KEY, JSON.stringify(this.entries));
    } catch {
      try {
        const trimmed = this.entries.slice(0, 8);
        localStorage.setItem(RESULTS_STORAGE_KEY, JSON.stringify(trimmed));
      } catch {
        // Ignore quota exceeded
      }
    }
  }
}
