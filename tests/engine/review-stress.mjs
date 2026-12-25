// Adversarial review of public engine contracts. Run from the project root on Node 24.
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import {
  CONFIG_BOUNDS,
  PalimpsestSimulation as Simulation,
  runLockedExperimentSuite as suite,
} from '../../src/engine/simulation.ts';
import { ALL_CONDITIONS, DEFAULT_CONFIG } from '../../src/engine/types.ts';
import { SeededPRNG as RNG } from '../../src/engine/prng.ts';
import { defaults, runStudy } from '../../src/engine/culture.ts';
import { initial, intervene } from '../../src/engine/interventions.ts';

const dir = 'test-results/review';
mkdirSync(dir, { recursive: true });
const result = { tested: 0, accepted: [], failures: [] };
const base = {
  ...DEFAULT_CONFIG,
  trainingStepsPerGen: 100,
  evaluationStepsPerGen: 20,
  generations: 2,
  archiveCapacity: 100,
  archiveExposureSteps: 100,
  archiveExposureMode: 'single_pass',
};
const locked = {
  baseConfig: base,
  baseSeed: 123,
  trialsPerCondition: 1,
  pairedSeeds: true,
  conditions: ['no_archive', 'authentic_archive'],
};
function reject(name, fn, obj, key, inputs) {
  for (const input of inputs) {
    result.tested++;
    try {
      fn({ ...obj, [key]: input });
    } catch (e) {
      if (e instanceof RangeError || e.name === 'ConfigValidationError') continue;
      result.failures.push([name, key, String(input), e.message]);
      continue;
    }
    result.accepted.push([name, key, typeof input, String(input)]);
  }
}
const junk = [null, undefined, false, true, 'false', '0', {}, [], NaN, Infinity, -Infinity];
for (const [key, { min, max, integer }] of Object.entries({
  ...CONFIG_BOUNDS,
  seed: { min: 1, max: 4294967295, integer: true },
})) {
  reject('engine', (d) => new Simulation(d), base, key, [
    ...junk,
    min - 1,
    max + 1,
    ...(integer ? [min + 0.5] : []),
  ]);
}
for (const key of [
  'condition',
  'mode',
  'agentArchitecture',
  'archiveExposureMode',
  'recordRawObservations',
])
  reject(
    'engine',
    (d) => new Simulation(d),
    base,
    key,
    junk.filter((x) => typeof x !== 'boolean'),
  );
reject(
  'suite',
  suite,
  locked,
  'pairedSeeds',
  junk.filter((x) => typeof x !== 'boolean'),
);
reject('suite', suite, locked, 'conditions', [[], ['no_archive', 'no_archive'], ['fake'], null]);
for (const key of ['baseSeed', 'trialsPerCondition'])
  reject('suite', suite, locked, key, [...junk, 0, 1.2, 2 ** 32]);
for (const [id, fn, obj] of [
  ['culture', runStudy, defaults],
  ['interventions', intervene, initial],
]) {
  for (const key of Object.keys(obj))
    reject(id, fn, obj, key, [...junk.filter((x) => typeof x !== 'boolean'), -1, 2 ** 33]);
}
result.stringFalse = {};
if (result.accepted.some(([name, key]) => key === 'pairedSeeds')) {
  const wrong = suite({ ...locked, pairedSeeds: 'false' });
  result.stringFalse.paired = wrong.contrasts[0].paired;
  result.stringFalse.seeds = wrong.trials.map((t) => t.seed);
}
if (result.accepted.some(([name, key]) => key === 'recordRawObservations'))
  result.stringFalse.records = new Simulation({
    ...base,
    recordRawObservations: 'false',
  }).config.recordRawObservations;
const singleton = suite(locked);
result.singleton = {
  aggregateSD: singleton.aggregates[0].finalEvalAccuracySD,
  contrastSD: singleton.contrasts[0].sdDiff,
};
const s = new Simulation(base);
s.runCurrentGeneration();
const snap = s.getSnapshot();
try {
  snap.completedGenerations[0].evalAccuracy = 42;
} catch {}
result.snapshotChangedExport = s.buildExportBundle().generations[0].evalAccuracy === 42;
const noPractice = new Simulation(base).interveneForceTurnover();
result.noPractice = {
  mean: noPractice.trainingMeanAccuracy,
  early: noPractice.earlyTrainingAccuracy,
  auc: noPractice.learningEfficiencyAUC,
};
for (const call of ['interveneForceTurnover', 'interveneScrambleArchive', 'interveneDeleteArchive']) {
  const sim = new Simulation({ ...base, mode: 'locked_experiment' });
  const before = sim.getSnapshot();
  assert.throws(() => sim[call](0.25));
  assert.deepEqual(sim.getSnapshot(), before);
}

const replay = [];
for (const fraction of [null, 0, 0.25, 0.5, 1]) {
  let repeated = 0,
    wrongPhase = 0,
    totalDuplicates = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const sim = new Simulation({ ...base, seed });
    sim.stepMany(110);
    assert.equal(sim.getPhase(), 'archive_exposure');
    if (fraction !== null) sim.interveneDeleteArchive(fraction);
    sim.runToCompletion();
    const data = sim.buildExportBundle();
    const g = data.generations[1];
    const duplicates = g.archiveExposureApplied - g.uniqueArchiveRecordsExposed;
    if (duplicates > 0) repeated++;
    totalDuplicates += duplicates;
    if (fraction !== null && data.interventionHistory[0].phase !== 'archive_exposure') wrongPhase++;
  }
  replay.push({ fraction, repeated, wrongPhase, totalDuplicates });
}
result.singlePass = replay;

// Paired, deliberately extreme settings. Check the full training and test record.
let observations = 0,
  comparisons = 0;
for (let i = 0; i < 240; i++) {
  const r = RNG.fromDerived(2026, 'edge', i);
  const cfg = {
    ...base,
    seed: i + 1,
    condition: ALL_CONDITIONS[i % 6],
    numStates: r.nextInt(2) ? 8 : 2,
    numSymbols: r.nextInt(2) ? 8 : 2,
    numSenders: r.nextInt(2) ? 12 : 1,
    numReceivers: r.nextInt(2) ? 12 : 1,
    trainingStepsPerGen: 20 + r.nextInt(61),
    generations: 3,
    initialQValue: r.nextInt(2),
    explorationRate: r.nextInt(2),
    learningRate: r.nextInt(2) ? 1 : 0.005,
    archiveLearningRate: r.nextInt(2) ? 1 : 0.005,
    archiveDeletionFraction: r.nextInt(2),
    archiveExposureMode: r.nextInt(2) ? 'single_pass' : 'fixed_updates',
    archiveCapacity: r.nextInt(2) ? 10 : 4000,
    archiveExposureSteps: r.nextInt(2) ? 4000 : 0,
  };
  const a = new Simulation(cfg),
    b = new Simulation({ ...cfg, mode: 'locked_experiment', recordRawObservations: false });
  const completed = a.runToCompletion();
  while (!b.getIsComplete()) b.stepMany(1 + r.nextInt(37), 0);
  assert(isDeepStrictEqual(completed, b.getCompletedGenerations()));
  for (const g of completed) {
    if (cfg.archiveExposureMode === 'single_pass')
      assert.equal(g.archiveExposureApplied, g.uniqueArchiveRecordsExposed);
    for (const [phase, metric] of [
      ['training', 'trainingMeanAccuracy'],
      ['evaluation', 'evalAccuracy'],
      ['ablation', 'ablatedAccuracy'],
    ]) {
      const rows = a
        .getRawObservations()
        .filter(
          (x) =>
            x.generation === g.generation &&
            (phase === 'ablation' ? x.ablated : x.phase === phase && !x.ablated),
        );
      assert.equal(
        rows.length,
        phase === 'training' ? cfg.trainingStepsPerGen : cfg.evaluationStepsPerGen,
      );
      let count = 0;
      for (const row of rows) {
        const hit = Number(row.receiverGuess === row.targetState);
        assert.equal(row.reward, hit);
        assert(
          row.receiverGuess >= 0 &&
            row.receiverGuess < cfg.numStates &&
            row.transmittedSymbol >= 0 &&
            row.transmittedSymbol < cfg.numSymbols,
        );
        count += hit;
      }
      assert.equal(count / rows.length, g[metric]);
      observations += rows.length;
    }
  }
  comparisons++;
}
result.edges = { comparisons, observations };
writeFileSync(dir + '/engine.json', JSON.stringify(result, null, 2));
console.log(result);
if (
  result.singleton.aggregateSD !== null ||
  Object.values(result.noPractice).some(value => value !== null) ||
  result.accepted.length ||
  result.failures.length ||
  result.snapshotChangedExport ||
  replay.some((x) => x.repeated || x.wrongPhase)
)
  process.exitCode = 1;
