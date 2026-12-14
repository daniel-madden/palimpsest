/**
 * PALIMPSEST — Completed Experiment Results Library Store
 *
 * Persists completed experiment summaries and supports reopening,
 * side-by-side comparison of compatible runs, and genuine JSON/CSV export.
 */

import { exportContrastsToCSV, exportMetricsToCSV } from '../engine/observer.ts';
import {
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

const RESULTS_STORAGE_KEY = 'palimpsest.results.v1';
const MAX_STORED_RESULTS = 25;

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

/**
 * Escape untrusted or persisted text before interpolating into HTML templates
 * to prevent stored DOM XSS from tampered localStorage records or error strings.
 */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Runtime type guard validating entries deserialized from localStorage so
 * malformed or schema-drifted payloads are dropped instead of crashing the UI.
 */
export function isValidSavedResultEntry(candidate: unknown): candidate is SavedResultEntry {
  if (!candidate || typeof candidate !== 'object') return false;
  const e = candidate as Partial<SavedResultEntry>;
  return (
    typeof e.id === 'string' &&
    e.id.length > 0 &&
    typeof e.experimentName === 'string' &&
    typeof e.presetId === 'string' &&
    typeof e.executedAtIso === 'string' &&
    (e.kind === 'single_run' || e.kind === 'locked_suite') &&
    Boolean(e.config) &&
    typeof e.config === 'object' &&
    typeof e.config?.seed === 'number' &&
    typeof e.config?.condition === 'string' &&
    Array.isArray(e.generations) &&
    Array.isArray(e.genealogy) &&
    Array.isArray(e.interventions) &&
    Array.isArray(e.finalAgents)
  );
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
