import { describe, expect, it } from 'vitest';
import { exportContrastsToCSV, exportMetricsToCSV } from '../../src/engine/observer.ts';
import { PalimpsestSimulation, runLockedExperimentSuite } from '../../src/engine/simulation.ts';
import { DEFAULT_CONFIG, type SimulationConfig } from '../../src/engine/types.ts';
import { ResultsStore, type SavedResultEntry } from '../../src/ui/resultsStore.ts';

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

describe('Phase 3 — CSV self-description & executionEnvironment fidelity', () => {
  it('exports self-describing CSV for single runs with matching header and row column counts', () => {
    const cfg: SimulationConfig = {
      ...DEFAULT_CONFIG,
      seed: 31415,
      mode: 'locked_experiment',
      condition: 'partial_deletion',
      generations: 2,
      trainingStepsPerGen: 150,
      evaluationStepsPerGen: 80,
      archiveCapacity: 100,
      archiveExposureSteps: 80,
      archiveExposureMode: 'single_pass',
      archiveDeletionFraction: 0.4,
      learningRate: 0.22,
      archiveLearningRate: 0.16,
      explorationRate: 0.15,
      initialQValue: 0.45,
      numSenders: 2,
      numReceivers: 3,
      recordRawObservations: false,
    };

    const sim = new PalimpsestSimulation(cfg);
    sim.runToCompletion();
    const bundle = sim.buildExportBundle();
    const csv = exportMetricsToCSV(bundle);
    const lines = csv.trim().split('\n');
    expect(lines.length).toBe(3); // header + 2 generations

    const headers = parseCsvLine(lines[0]!);
    const requiredColumns = [
      'learning_rate',
      'archive_learning_rate',
      'exploration_rate',
      'initial_q_value',
      'num_senders',
      'num_receivers',
      'training_steps_per_gen',
      'evaluation_steps_per_gen',
      'archive_capacity',
      'archive_exposure_steps',
      'archive_exposure_mode',
      'archive_deletion_fraction',
      'paired_seeds',
      'suite_base_seed',
      'states_compared_prev',
      'states_compared_founder',
      'unique_archive_records_exposed',
      'archive_replay_factor',
      'converged',
    ];
    for (const col of requiredColumns) {
      expect(headers).toContain(col);
    }

    for (const line of lines.slice(1)) {
      const cols = parseCsvLine(line);
      expect(cols.length).toBe(headers.length);
    }

    const gen1Row = parseCsvLine(lines[2]!);
    const colVal = (name: string) => gen1Row[headers.indexOf(name)];
    expect(colVal('learning_rate')).toBe('0.22');
    expect(colVal('archive_learning_rate')).toBe('0.16');
    expect(colVal('exploration_rate')).toBe('0.15');
    expect(colVal('initial_q_value')).toBe('0.45');
    expect(colVal('num_senders')).toBe('2');
    expect(colVal('num_receivers')).toBe('3');
    expect(colVal('training_steps_per_gen')).toBe('150');
    expect(colVal('evaluation_steps_per_gen')).toBe('80');
    expect(colVal('archive_capacity')).toBe('100');
    expect(colVal('archive_exposure_steps')).toBe('80');
    expect(colVal('archive_exposure_mode')).toBe('single_pass');
    expect(colVal('archive_deletion_fraction')).toBe('0.4');
    expect(colVal('paired_seeds')).toBe('');
    expect(colVal('suite_base_seed')).toBe('');
    expect(Number(colVal('states_compared_prev'))).toBeGreaterThan(0);
    expect(Number(colVal('unique_archive_records_exposed'))).toBe(60);
    expect(Number(colVal('archive_replay_factor'))).toBeCloseTo(1.0, 10);
    expect(['true', 'false']).toContain(colVal('converged'));
  });

  it('exports suite metrics CSV and contrasts CSV with matching column counts and suite metadata', () => {
    const suite = runLockedExperimentSuite({
      baseSeed: 8088,
      trialsPerCondition: 2,
      pairedSeeds: true,
      conditions: ['no_archive', 'authentic_archive'],
      baseConfig: {
        ...DEFAULT_CONFIG,
        generations: 2,
        trainingStepsPerGen: 100,
        evaluationStepsPerGen: 50,
        archiveCapacity: 60,
        archiveExposureSteps: 40,
        archiveExposureMode: 'single_pass',
        recordRawObservations: false,
      },
    });

    const sim = new PalimpsestSimulation({ ...suite.suiteConfig.baseConfig, mode: 'locked_experiment' });
    const bundle = sim.buildExportBundle(suite);

    const metricsCsv = exportMetricsToCSV(bundle);
    const mLines = metricsCsv.trim().split('\n');
    expect(mLines.length).toBe(1 + 2 * 2 * 2); // header + 2 trials * 2 conditions * 2 gens
    const mHeaders = parseCsvLine(mLines[0]!);
    for (const row of mLines.slice(1)) {
      const cols = parseCsvLine(row);
      expect(cols.length).toBe(mHeaders.length);
      expect(cols[mHeaders.indexOf('paired_seeds')]).toBe('true');
      expect(cols[mHeaders.indexOf('suite_base_seed')]).toBe('8088');
      expect(cols[mHeaders.indexOf('archive_exposure_mode')]).toBe('single_pass');
    }

    const contrastsCsv = exportContrastsToCSV(suite);
    const cLines = contrastsCsv.trim().split('\n');
    const cHeaders = parseCsvLine(cLines[0]!);
    for (const row of cLines.slice(1)) {
      expect(parseCsvLine(row).length).toBe(cHeaders.length);
    }
  });

  it('preserves run-time executionEnvironment from SavedResultEntry on export', () => {
    const sim = new PalimpsestSimulation({
      ...DEFAULT_CONFIG,
      generations: 1,
      trainingStepsPerGen: 40,
      evaluationStepsPerGen: 20,
      recordRawObservations: false,
    });
    const gens = sim.runToCompletion();
    const snap = sim.getSnapshot();

    const store = new ResultsStore();
    const entry: SavedResultEntry = {
      id: 'run_env_test_1',
      experimentName: 'Env Fidelity Test',
      presetId: 'first_contact',
      executedAtIso: '2026-12-14T00:00:00.000Z',
      executionEnvironment: 'OriginalRunner/1.0 (TestOS)',
      kind: 'single_run',
      config: snap.config,
      generations: gens,
      genealogy: snap.genealogy,
      interventions: snap.interventions,
      finalAgents: snap.agents,
      suiteResult: null,
    };

    const exported = store.buildExportBundle(entry);
    expect(exported.executionEnvironment).toBe('OriginalRunner/1.0 (TestOS)');
  });
});
