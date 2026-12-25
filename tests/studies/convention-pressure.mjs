// Test-only archive interventions. The environment and reward function never change.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { PalimpsestSimulation as Sim } from '../../src/engine/simulation.ts';
import { DEFAULT_CONFIG } from '../../src/engine/types.ts';
import { SeededPRNG as RNG } from '../../src/engine/prng.ts';
import { computeConvergenceThreshold, isConverged } from '../../src/engine/metrics.ts';
const out = 'test-results/review';
mkdirSync(out, { recursive: true });
const config = {
  ...DEFAULT_CONFIG,
  numSenders: 1,
  numReceivers: 1,
  condition: 'no_archive',
  generations: 1,
  trainingStepsPerGen: 800,
  evaluationStepsPerGen: 20,
  learningRate: 0.2,
  archiveLearningRate: 0.2,
  recordRawObservations: false,
};
const inputs = [0, 1, 2, 3];
function unique(row) {
  const best = Math.max(...row);
  return row.filter((x) => best - x <= 1e-12).length === 1 ? row.indexOf(best) : -1;
}
// Count a convention only if every input has an unambiguous, correct round trip.
function mapping({ senders: [s], receivers: [r] }) {
  const messages = inputs.map((t) => unique(inputs.map((m) => s.getQValue(t, m))));
  if (messages.includes(-1) || new Set(messages).size !== 4) return null;
  return messages.every((m, t) => unique(inputs.map((g) => r.getQValue(m, g))) === t)
    ? messages.join('')
    : null;
}
const schedules = ['blank', 0, 1, 5, 9, 10, 11, 15, 19, 20];
const summary = {},
  codes = {},
  examples = {},
  csv = ['seed,rotatedPerTarget,code,observedAccuracy'];
for (const condition of schedules) {
  const counts = { original: 0, rival: 0, other: 0, unresolved: 0, perfectSampleOnly: 0 };
  for (let seed = 1; seed <= 500; seed++) {
    const sim = new Sim({ ...config, seed });
    const {
      senders: [s],
      receivers: [r],
    } = sim.getPopulation();
    if (condition !== 'blank') {
      const records = [];
      for (const t of inputs)
        for (let i = 0; i < 20; i++) records.push([t, i < condition ? (t + 1) % 4 : t]);
      for (const [t, m] of RNG.fromDerived(seed, 'competing conventions').shuffle(records)) {
        s.observeArchiveRecord(t, m, 1, 0.2);
        r.observeArchiveRecord(m, t, 1, 0.2);
      }
    }
    const [g] = sim.runToCompletion();
    const key = mapping(sim.getPopulation());
    const category = !key
      ? 'unresolved'
      : key === '0123'
        ? 'original'
        : key === '1230'
          ? 'rival'
          : 'other';
    counts[category]++;
    if (!key && g.evalAccuracy === 1) counts.perfectSampleOnly++;
    if (condition === 'blank' && key) codes[key] = (codes[key] ?? 0) + 1;
    if (!examples[condition + category]) examples[condition + category] = { seed, key };
    csv.push([seed, condition, key ?? 'unresolved', g.evalAccuracy].join(','));
  }
  summary[condition] = counts;
}
assert.equal(
  Object.values(codes).reduce((a, b) => a + b, 0),
  500 - summary.blank.unresolved,
);
assert(Object.keys(codes).length <= 24);

// Unmodified engine, no injected examples. Successors inherit only the preceding
// generation's ordinary actions. All four arms have identical founders per seed.
const lineage = [];
const paths = ['seed,updates,g0,g1,g2,g3,g4,g5'];
const founders = new Map();
for (const exposure of [0, 4, 20, 200]) {
  let changed = 0,
    completeBreak = 0,
    incompatibleWithFounderButMatchesParent = 0,
    unresolved = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const sim = new Sim({
      ...config,
      seed,
      mode: 'locked_experiment',
      generations: 6,
      condition: 'authentic_archive',
      archiveExposureSteps: exposure,
      archiveCapacity: 200,
      archiveExposureMode: 'single_pass',
    });
    const codes = [];
    while (!sim.getIsComplete()) {
      const population = sim.getPopulation();
      sim.runCurrentGeneration();
      codes.push(mapping(population));
    }
    if (!exposure) founders.set(seed, codes[0]);
    assert.equal(codes[0], founders.get(seed));
    paths.push([seed, exposure, ...codes].join(','));
    if (codes.includes(null)) {
      unresolved++;
      continue;
    }
    if (codes[0] !== codes[5]) changed++;
    if (inputs.every((t) => codes[0][t] !== codes[5][t])) {
      completeBreak++;
      if (codes[4] === codes[5]) incompatibleWithFounderButMatchesParent++;
    }
  }
  lineage.push({
    exposure,
    changed,
    completeBreak,
    incompatibleWithFounderButMatchesParent,
    unresolved,
  });
}
writeFileSync(out + '/lineage.csv', paths.join('\n') + '\n');
console.log(lineage);
// A null sender and receiver always using zero convey no information.
// Compare the shipped convergence rule with its exact binomial false-positive probability.
const chance = [];
for (const rounds of [20, 100, 400]) {
  let flagged = 0;
  for (let seed = 1; seed <= 10000; seed++) {
    const rng = RNG.fromDerived(seed, 'null targets');
    let hits = 0;
    for (let i = 0; i < rounds; i++) hits += Number(rng.nextInt(8) === 0);
    flagged += Number(isConverged(hits / rounds, 8, 2));
  }
  const threshold = computeConvergenceThreshold(8, 2);
  let p = (7 / 8) ** rounds,
    tail = 0;
  for (let k = 0; k <= rounds; k++) {
    if (k >= Math.ceil(rounds * threshold)) tail += p;
    p *= (rounds - k) / (k + 1) / 7;
  }
  assert(Math.abs(tail - flagged / 10000) < 0.02);
  chance.push({ rounds, threshold, flagged, exactProbability: tail });
}
writeFileSync(out + '/conventions.csv', csv.join('\n') + '\n');
writeFileSync(
  out + '/pressure.json',
  JSON.stringify({ config, summary, codes, examples, chance, lineage }, null, 2),
);
console.table(summary);
console.log('Distinct codes', Object.keys(codes).length, examples['10other'], chance);
