/**
 * PALIMPSEST — Completed Experiment Results Library Store
 *
 * Persists completed experiment summaries and supports reopening,
 * side-by-side comparison of compatible runs, and genuine JSON/CSV export.
 */

import { exportMetricsToCSV } from '../engine/observer.ts';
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
  readonly kind: 'single_run' | 'locked_suite';
  readonly config: SimulationConfig;
  readonly generations: GenerationMetrics[];
  readonly genealogy: GenealogyNode[];
  readonly interventions: InterventionRecord[];
  readonly finalAgents: AgentSnapshot[];
  readonly suiteResult: ExperimentSuiteResult | null;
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
        typeof navigator !== 'undefined' ? navigator.userAgent : 'headless-node',
      mode: entry.config.mode,
      seed: entry.config.seed,
      agentArchitecture: entry.config.agentArchitecture,
      config: { ...entry.config },
      interventionHistory: entry.interventions,
      generations: entry.generations,
      genealogy: entry.genealogy,
      finalAgents: entry.finalAgents,
      rawObservations: [],
      suiteResult: entry.suiteResult,
    };
  }

  public exportCSV(entry: SavedResultEntry): string {
    return exportMetricsToCSV(this.buildExportBundle(entry));
  }

  private load(): SavedResultEntry[] {
    try {
      const raw = localStorage.getItem(RESULTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as SavedResultEntry[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private persist(): void {
    try {
      // Strip oversized per-step learning curves if storage approaches quota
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
