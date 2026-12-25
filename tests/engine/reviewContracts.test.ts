import { expect, it } from 'vitest';
import { PalimpsestSimulation as Simulation, runLockedExperimentSuite } from '../../src/engine/simulation.ts';
import { DEFAULT_CONFIG } from '../../src/engine/types.ts';
import { computeLearningEfficiency, meanAndSD } from '../../src/engine/metrics.ts';

const config = {
  ...DEFAULT_CONFIG,
  trainingStepsPerGen: 100,
  evaluationStepsPerGen: 20,
  generations: 2,
  archiveCapacity: 100,
  archiveExposureSteps: 100,
  archiveExposureMode: 'single_pass' as const,
};

it('keeps seeded learning unchanged when deletion removes nothing', () => {
  const control = new Simulation(config);
  const edited = new Simulation(config);
  edited.stepMany(110);
  edited.interveneDeleteArchive(0);
  edited.runToCompletion();
  control.runToCompletion();
  expect(edited.getCompletedGenerations()).toEqual(control.getCompletedGenerations());
  expect(edited.getSnapshot().agents).toEqual(control.getSnapshot().agents);
});

it('never replays previously read records across successive edits', () => {
  const sim = new Simulation(config);
  sim.stepMany(110);
  sim.interveneDeleteArchive(0.25);
  sim.stepMany(5);
  sim.interveneScrambleArchive();
  sim.interveneDeleteArchive(0.5);
  const [last] = sim.runToCompletion();
  expect(last!.archiveExposureApplied).toBeGreaterThan(15);
  expect(last!.archiveExposureApplied).toBe(last!.uniqueArchiveRecordsExposed);
});

it('isolates nested snapshot, archive and raw observation data', () => {
  const sim = new Simulation(config);
  sim.stepMany(110);
  sim.interveneDeleteArchive(0.25);
  const before = sim.getSnapshot();
  const snapshot = sim.getSnapshot();
  snapshot.completedGenerations[0]!.senderModalSymbols.fill(42);
  Object.assign(snapshot.interventions[0]!.details, { requestedFraction: 42 });
  Object.assign(snapshot.recentInteractions[0]!, { reward: 42 });
  Object.assign(sim.getActiveArchive()!.records[0]!, { state: 42 });
  Object.assign(sim.getRawObservations()[0]!, { reward: 42 });
  expect(sim.getSnapshot()).toEqual(before);
  expect(sim.buildExportBundle().rawObservations[0]!.reward).not.toBe(42);
});

it('distinguishes missing evidence from observed zero', () => {
  expect(meanAndSD([])).toEqual({ mean: null, sd: null });
  expect(meanAndSD([0])).toEqual({ mean: 0, sd: null });
  expect(meanAndSD([0, 0])).toEqual({ mean: 0, sd: 0 });
  expect(computeLearningEfficiency([0], 4).trainingMeanAccuracy).toBe(0);
  const suite = runLockedExperimentSuite({
    baseConfig: config, baseSeed: 1, trialsPerCondition: 1, pairedSeeds: true,
    conditions: ['authentic_archive'],
  });
  for (const [key, value] of Object.entries(suite.aggregates[0]!)) {
    if (key.endsWith('SD')) expect(value).toBeNull();
  }
});
