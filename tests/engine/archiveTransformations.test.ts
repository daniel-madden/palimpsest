import { describe, expect, it } from 'vitest';
import {
  applyPartialDeletion,
  computeSymbolMeaningDistribution,
  DEFAULT_CONFIG,
  PalimpsestSimulation,
  prepareArchiveBundle,
  randomizeArchiveRecords,
  SeededPRNG,
  type ArchiveRecord,
  type SimulationConfig,
} from '../../src/engine/index.ts';

function makeBijectiveArchive(count: number, numStates = 4): ArchiveRecord[] {
  const records: ArchiveRecord[] = [];
  for (let i = 0; i < count; i++) {
    const state = i % numStates;
    const symbol = (state + 1) % numStates;
    records.push({
      sourceGeneration: 0,
      stepIndex: i + 1,
      state,
      symbol,
      receiverAction: state,
      reward: 1,
    });
  }
  return records;
}

describe('Archive transformations & experimental condition controls', () => {
  it('preserves matched exposure & marginals while destroying state-symbol MI in randomized_archive', () => {
    const authentic = makeBijectiveArchive(400, 4);
    const rng = new SeededPRNG(12345);
    const randomized = randomizeArchiveRecords(authentic, 4, rng);

    expect(randomized.length).toBe(authentic.length);

    // State marginal & reward distribution must be preserved verbatim
    expect(randomized.map((r) => r.state)).toEqual(authentic.map((r) => r.state));
    expect(randomized.map((r) => r.reward)).toEqual(authentic.map((r) => r.reward));

    // Symbol marginal must be preserved (permutation of original symbol column)
    const countSymbols = (recs: ArchiveRecord[]) => {
      const counts = [0, 0, 0, 0];
      for (const r of recs) counts[r.symbol]! += 1;
      return counts;
    };
    expect(countSymbols(randomized)).toEqual(countSymbols(authentic));

    // Mutual information must drop from 2.0 bits to near 0 bits
    const miAuth = computeSymbolMeaningDistribution(
      authentic.map((r) => ({
        targetState: r.state,
        transmittedSymbol: r.symbol,
        deliveredSymbol: r.symbol,
        receiverGuess: r.receiverAction,
      })),
      4,
      4,
    ).mutualInformationBits;

    const miRand = computeSymbolMeaningDistribution(
      randomized.map((r) => ({
        targetState: r.state,
        transmittedSymbol: r.symbol,
        deliveredSymbol: r.symbol,
        receiverGuess: r.receiverAction,
      })),
      4,
      4,
    ).mutualInformationBits;

    expect(miAuth).toBeCloseTo(2.0, 5);
    expect(miRand).toBeLessThan(0.15);
  });

  it('deterministically deletes the configured fraction of records in partial_deletion', () => {
    const authentic = makeBijectiveArchive(200, 4);
    const { retained, actualDeletionFraction } = applyPartialDeletion(
      authentic,
      0.35,
      new SeededPRNG(88),
    );
    expect(retained.length).toBe(130);
    expect(actualDeletionFraction).toBeCloseTo(0.35, 6);

    // Every retained record must belong to the authentic set in chronological order
    const stepSet = new Set(authentic.map((r) => r.stepIndex));
    for (let i = 0; i < retained.length; i++) {
      expect(stepSet.has(retained[i]!.stepIndex)).toBe(true);
      if (i > 0) {
        expect(retained[i]!.stepIndex).toBeGreaterThan(retained[i - 1]!.stepIndex);
      }
    }

    // Identical seed produces exact same retained subset
    const second = applyPartialDeletion(authentic, 0.35, new SeededPRNG(88));
    expect(second.retained).toEqual(retained);
  });

  it('matches exposure step budgets across authentic_archive, randomized_archive, and unrelated_archive', () => {
    const authentic = makeBijectiveArchive(120, 4);
    const unrelated = makeBijectiveArchive(120, 4);
    const cfg: SimulationConfig = { ...DEFAULT_CONFIG, archiveExposureSteps: 200 };

    const authBundle = prepareArchiveBundle({
      condition: 'authentic_archive',
      config: cfg,
      sourceGeneration: 0,
      authenticRecords: authentic,
      rng: new SeededPRNG(1),
    });
    const randBundle = prepareArchiveBundle({
      condition: 'randomized_archive',
      config: cfg,
      sourceGeneration: 0,
      authenticRecords: authentic,
      rng: new SeededPRNG(1),
    });
    const unrelBundle = prepareArchiveBundle({
      condition: 'unrelated_archive',
      config: cfg,
      sourceGeneration: 0,
      authenticRecords: authentic,
      unrelatedRecords: unrelated,
      rng: new SeededPRNG(1),
    });

    expect(authBundle.exposureStepBudget).toBe(200);
    expect(randBundle.exposureStepBudget).toBe(200);
    expect(unrelBundle.exposureStepBudget).toBe(200);
    expect(randBundle.retainedRecordCount).toBe(authBundle.retainedRecordCount);
  });

  it('produces an independent unrelated archive when running unrelated_archive condition', () => {
    const cfg: SimulationConfig = {
      ...DEFAULT_CONFIG,
      seed: 404,
      condition: 'unrelated_archive',
      generations: 2,
      trainingStepsPerGen: 200,
      evaluationStepsPerGen: 100,
      archiveCapacity: 80,
      archiveExposureSteps: 80,
    };

    const sim = new PalimpsestSimulation(cfg);
    sim.runCurrentGeneration();
    const active = sim.getActiveArchive();
    expect(active).not.toBeNull();
    expect(active!.conditionApplied).toBe('unrelated_archive');
    expect(active!.retainedRecordCount).toBe(80);
  });
});
