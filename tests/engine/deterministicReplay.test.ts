import { describe, expect, it } from 'vitest';
import {
  ALL_CONDITIONS,
  DEFAULT_CONFIG,
  PalimpsestSimulation,
  runLockedExperimentSuite,
  verifyDeterministicReplay,
  type SimulationConfig,
} from '../../src/engine/index.ts';

const FAST_CONFIG: SimulationConfig = {
  ...DEFAULT_CONFIG,
  seed: 4242,
  generations: 3,
  trainingStepsPerGen: 300,
  evaluationStepsPerGen: 150,
  archiveCapacity: 100,
  archiveExposureSteps: 100,
  recordRawObservations: true,
};

describe('Deterministic replay & frame-rate independence', () => {
  it('reproduces bit-for-bit identical metrics, Q-tables, and raw observations for every condition', () => {
    for (const condition of ALL_CONDITIONS) {
      const cfg: SimulationConfig = { ...FAST_CONFIG, condition, mode: 'locked_experiment' };
      const check = verifyDeterministicReplay(cfg);
      expect(check.identical, `Condition ${condition} replay failed: ${check.mismatchReason}`).toBe(
        true,
      );
      expect(check.generationsChecked).toBe(cfg.generations);

      const simA = new PalimpsestSimulation(cfg);
      const simB = new PalimpsestSimulation(cfg);
      simA.runToCompletion();
      simB.runToCompletion();
      expect(simA.getRawObservations()).toEqual(simB.getRawObservations());
    }
  });

  it('produces identical results regardless of stepping granularity (1-step vs batched vs runToCompletion)', () => {
    const cfg: SimulationConfig = {
      ...FAST_CONFIG,
      condition: 'authentic_archive',
      mode: 'locked_experiment',
    };

    const simSingle = new PalimpsestSimulation(cfg);
    while (!simSingle.getIsComplete()) {
      simSingle.step();
    }

    const simBatched = new PalimpsestSimulation(cfg);
    const batchSizes = [7, 13, 1, 29, 64, 3];
    let bIdx = 0;
    while (!simBatched.getIsComplete()) {
      simBatched.stepMany(batchSizes[bIdx % batchSizes.length]!);
      bIdx += 1;
    }

    const simFull = new PalimpsestSimulation(cfg);
    simFull.runToCompletion();

    expect(simSingle.getCompletedGenerations()).toEqual(simFull.getCompletedGenerations());
    expect(simBatched.getCompletedGenerations()).toEqual(simFull.getCompletedGenerations());
    expect(simSingle.getSnapshot().agents).toEqual(simFull.getSnapshot().agents);
    expect(simBatched.getSnapshot().agents).toEqual(simFull.getSnapshot().agents);
  });

  it('produces distinct trajectories for distinct random seeds', () => {
    const simA = new PalimpsestSimulation({ ...FAST_CONFIG, seed: 101 });
    const simB = new PalimpsestSimulation({ ...FAST_CONFIG, seed: 202 });
    const gensA = simA.runToCompletion();
    const gensB = simB.runToCompletion();
    expect(JSON.stringify(gensA)).not.toEqual(JSON.stringify(gensB));
  });

  it('guarantees identical Generation 0 across conditions in paired-seed locked suites', () => {
    const suite = runLockedExperimentSuite({
      baseSeed: 777,
      trialsPerCondition: 2,
      pairedSeeds: true,
      conditions: ['no_archive', 'authentic_archive', 'randomized_archive', 'direct_state_transfer'],
      baseConfig: { ...FAST_CONFIG, generations: 2 },
    });

    const trial0NoArch = suite.trials.find(
      (t) => t.trialIndex === 0 && t.condition === 'no_archive',
    )!;
    const trial0Auth = suite.trials.find(
      (t) => t.trialIndex === 0 && t.condition === 'authentic_archive',
    )!;
    const trial0Rand = suite.trials.find(
      (t) => t.trialIndex === 0 && t.condition === 'randomized_archive',
    )!;

    // Gen 0 metrics must match identically (except condition tag) under paired seeds
    expect(trial0Auth.generations[0]!.evalAccuracy).toBe(trial0NoArch.generations[0]!.evalAccuracy);
    expect(trial0Rand.generations[0]!.evalAccuracy).toBe(trial0NoArch.generations[0]!.evalAccuracy);
    expect(trial0Auth.generations[0]!.distribution).toEqual(
      trial0NoArch.generations[0]!.distribution,
    );
  });

  it('blocks exploratory interventions in locked_experiment mode', () => {
    const lockedSim = new PalimpsestSimulation({
      ...FAST_CONFIG,
      mode: 'locked_experiment',
    });
    lockedSim.stepMany(50);
    expect(() => lockedSim.interveneDeleteArchive(0.5)).toThrow();
    expect(() => lockedSim.interveneScrambleArchive()).toThrow();
    expect(() => lockedSim.interveneForceTurnover()).toThrow();
  });
});
