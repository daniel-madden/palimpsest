import { buildResultsLibrarySafeHtml } from "../../src/ui/resultsView.ts";
import { setSafeHtml } from "../../src/ui/safeHtml.ts";
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG, type ExperimentSuiteConfig } from '../../src/engine/types.ts';
import { PalimpsestSimulation as Simulation, runLockedExperimentSuite } from '../../src/engine/simulation.ts';
import { ResultsStore, isValidSavedResultEntry, type SavedResultEntry } from '../../src/ui/resultsStore.ts';
import { SimRuntime } from '../../src/worker/simRuntime.ts';
import type { WorkerToMainMessage } from '../../src/worker/protocol.ts';

const config = { ...DEFAULT_CONFIG, seed: 17, generations: 1, trainingStepsPerGen: 20, evaluationStepsPerGen: 20 };
function design(): ExperimentSuiteConfig {
  return { baseConfig: { ...config, mode: 'locked_experiment' }, baseSeed: 37,
    trialsPerCondition: 2, pairedSeeds: true, conditions: ['authentic_archive','no_archive'] };
}
function entry(id: string, edits = 0): SavedResultEntry {
  const sim = new Simulation(config);
  sim.step();
  for (let i = 0; i < edits; i++) sim.interveneDeleteArchive(0);
  sim.runToCompletion();
  const b = sim.buildExportBundle();
  return { id, experimentName: '測試 🧪 é', presetId: 'custom_lab', executedAtIso: b.exportedAtIso,
    kind: 'single_run', config, generations: b.generations, genealogy: b.genealogy,
    interventions: b.interventionHistory, finalAgents: b.finalAgents, suiteResult: null };
}
beforeEach(() => localStorage.clear());
afterEach(() => { vi.useRealTimers(); localStorage.clear(); });
async function reload() {
  const store = new ResultsStore();
  await store.ready;
  return store.list().map(e => e.id).sort();
}

it('retains both completed runs when two tabs save sequentially', async () => {
  const a = new ResultsStore(), b = new ResultsStore();
  a.save(entry('a'));
  b.save(entry('b'));
  expect(await reload()).toEqual(['a','b']);
});
it('keeps cleared history deleted after another tab saves', async () => {
  const a = new ResultsStore();
  a.save(entry('old'));
  const b = new ResultsStore();
  a.clear();
  b.save(entry('new'));
  expect(await reload()).toEqual(['new']);
});
it.each([500, 501])('round trips %i legal interventions and Unicode metadata', async n => {
  const record = entry('run', n);
  expect(record.interventions).toHaveLength(n);
  new ResultsStore().save(record);
  const store = new ResultsStore();
  await store.ready;
  expect(store.getById('run')?.experimentName).toBe(record.experimentName);
  expect(store.getById('run')?.interventions).toHaveLength(n);
});
it('rejects incomplete suite records before rendering or exporting', () => {
  const base = { ...entry('suite'), kind: 'locked_suite', generations: [], genealogy: [], finalAgents: [] };
  const invalid = [null, {}, [], '🌐', { trials: [null] }, { trials: {}, aggregates: [] }];
  expect(invalid.filter(suiteResult => isValidSavedResultEntry({ ...base, suiteResult }))).toHaveLength(0);
});
it('rejects impossible saved accuracies', () => {
  const record = entry('a');
  const bad = [-1, -0.01, 1.001, 42, Number.MAX_VALUE, NaN, Infinity, null, '0'];
  expect(bad.filter(evalAccuracy => isValidSavedResultEntry({
    ...record, generations: [{...record.generations[0], evalAccuracy}],
  }))).toEqual([]);
});
it('warns on truncated JSON and preserves the original bytes', () => {
  const key = 'palimpsest.results.v1';
  localStorage.setItem(key, '[{');
  const warn = vi.fn();
  new ResultsStore(warn).save(entry('b'));
  expect(warn).toHaveBeenCalledWith(expect.stringMatching(/export/i));
  expect(localStorage.getItem(key)).toBe('[{');
});
it('locks the requested trial count even if progress updates edit the source form', () => {
  const d = design();
  const result = runLockedExperimentSuite(d, () => { Object.assign(d, { trialsPerCondition: 1 }); });
  expect(result.trials).toHaveLength(4);
});
it('preserves the recorded design after callers reuse their configuration', () => {
  const d = design();
  const original = structuredClone(d);
  const result = runLockedExperimentSuite(d);
  d.baseConfig.trainingStepsPerGen = 300;
  expect(result.suiteConfig).toEqual(original);
});
it('does not attach edits to a finished experiment', () => {
  const sim = new Simulation(config);
  sim.runToCompletion();
  expect(sim.getIsComplete()).toBe(true);
  sim.interveneScrambleArchive();
  sim.interveneDeleteArchive(1);
  expect(sim.buildExportBundle().interventionHistory).toHaveLength(0);
});
it('fallback reset supersedes a queued completion', () => {
  vi.useFakeTimers();
  const events: WorkerToMainMessage[] = [];
  const runtime = new SimRuntime(m => events.push(m), {deferHeavyTasks: true});
  runtime.handleMessage({ type: 'INIT', config });
  runtime.handleMessage({ type: 'RUN_TO_COMPLETION' });
  runtime.handleMessage({ type: 'INIT', config: {...config, seed: 99} });
  vi.runAllTimers();
  runtime.dispose();
  const last = events.filter(m => m.type === 'SNAPSHOT').at(-1)!.snapshot;
  expect(last.config.seed).toBe(99);
  expect(last.globalStep).toBe(0);
});
it('CSV named for seed 17 contains its run after comparing other trials', () => {
  const events: WorkerToMainMessage[] = [];
  const runtime = new SimRuntime(m => events.push(m));
  runtime.handleMessage({ type: 'INIT', config: {...config, mode:'locked_experiment'} });
  runtime.handleMessage({ type: 'RUN_TO_COMPLETION' });
  runtime.handleMessage({ type: 'RUN_SUITE', suiteConfig: design() });
  runtime.handleMessage({ type: 'REQUEST_EXPORT', format: 'csv' });
  runtime.dispose();
  const file = events.find(m => m.type === 'EXPORT_READY')!;
  expect(file.filename).toContain('_s17_');
  const [header, ...rows] = file.content.trim().split(/\r?\n/);
  const col = header!.split(',').indexOf('seed');
  expect(rows.map(r => Number(r.split(',')[col]))).toEqual([17]);
});
it('reordering the same suite cannot change metrics under identical comparison labels', () => {
  const d = design();
  d.baseConfig.generations = 3;
  const suite = runLockedExperimentSuite(d);
  const saved: SavedResultEntry = { ...entry('suite'), kind: 'locked_suite', config: d.baseConfig,
    generations: [], genealogy: [], finalAgents: [], suiteResult: suite };
  const other = entry('other');
  function row(aggregates: typeof suite.aggregates) {
    const root = document.createElement('div');
    setSafeHtml(root, buildResultsLibrarySafeHtml({
      entries: [{ ...saved, suiteResult: { ...suite, aggregates } }, other],
      compareResultIds: ['suite','other'], selectedResultId: null,
    }));
    return Array.from(root.querySelectorAll('table tbody tr:first-child td'), c => c.textContent);
  }
  const a = row(suite.aggregates), b = row([...suite.aggregates].reverse());
  expect(a.length).toBeGreaterThan(0);
  if (a[2] === b[2]) expect(a).toEqual(b);
});
