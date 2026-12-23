import { describe, expect, it } from 'vitest';
import {
  computeAccuracy,
  computeChanceBaseline,
  computeConventionSimilarityAndDrift,
  computeLearningEfficiency,
  computeSymbolMeaningDistribution,
  DEFAULT_CONFIG,
  exportMetricsToCSV,
  jensenShannonDivergenceBits,
  PalimpsestSimulation,
  shannonEntropyBits,
} from '../../src/engine/index.ts';

describe('Mathematical metric calculations', () => {
  it('computes exact Shannon entropy and Jensen-Shannon divergence', () => {
    expect(shannonEntropyBits([0.25, 0.25, 0.25, 0.25])).toBeCloseTo(2.0, 10);
    expect(shannonEntropyBits([1, 0, 0, 0])).toBeCloseTo(0.0, 10);

    // Identical distributions -> JSD = 0
    expect(jensenShannonDivergenceBits([0.5, 0.5], [0.5, 0.5])).toBeCloseTo(0.0, 10);
    // Disjoint deterministic distributions -> JSD = 1 bit
    expect(jensenShannonDivergenceBits([1, 0], [0, 1])).toBeCloseTo(1.0, 10);
  });

  it('computes exact MI = log2(|S|) and NMI = 1 for a noiseless bijection, and MI = 0 for independence', () => {
    // Perfect bijection over 4 states (10 samples each)
    const perfectObs = [];
    for (let s = 0; s < 4; s++) {
      for (let k = 0; k < 10; k++) {
        perfectObs.push({
          targetState: s,
          transmittedSymbol: (s + 2) % 4,
          deliveredSymbol: (s + 2) % 4,
          receiverGuess: s,
        });
      }
    }
    const distPerf = computeSymbolMeaningDistribution(perfectObs, 4, 4);
    expect(distPerf.stateEntropyBits).toBeCloseTo(2.0, 10);
    expect(distPerf.symbolEntropyBits).toBeCloseTo(2.0, 10);
    expect(distPerf.mutualInformationBits).toBeCloseTo(2.0, 10);
    expect(distPerf.normalizedMutualInformation).toBeCloseTo(1.0, 10);

    // Exact statistical independence: every (s, m) pair appears equally often
    const indepObs = [];
    for (let s = 0; s < 4; s++) {
      for (let m = 0; m < 4; m++) {
        indepObs.push({
          targetState: s,
          transmittedSymbol: m,
          deliveredSymbol: m,
          receiverGuess: (m + 1) % 4,
        });
      }
    }
    const distIndep = computeSymbolMeaningDistribution(indepObs, 4, 4);
    expect(distIndep.mutualInformationBits).toBeCloseTo(0.0, 10);
    expect(distIndep.normalizedMutualInformation).toBeCloseTo(0.0, 10);
  });

  it('computes ancestral convention similarity and semantic drift accurately', () => {
    const idMap = [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ];
    const shiftedMap = [
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
      [1, 0, 0, 0],
    ];
    const halfMatchMap = [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 0, 1],
      [0, 0, 1, 0],
    ];

    const same = computeConventionSimilarityAndDrift(idMap, idMap);
    expect(same.similarity).toBeCloseTo(1.0, 10);
    expect(same.drift).toBeCloseTo(0.0, 10);
    expect(same.argmaxAgreement).toBe(1.0);

    const disjoint = computeConventionSimilarityAndDrift(shiftedMap, idMap);
    expect(disjoint.similarity).toBeCloseTo(0.0, 10);
    expect(disjoint.drift).toBeCloseTo(1.0, 10);
    expect(disjoint.argmaxAgreement).toBe(0.0);

    const half = computeConventionSimilarityAndDrift(halfMatchMap, idMap);
    expect(half.similarity).toBeCloseTo(0.5, 10);
    expect(half.drift).toBeCloseTo(0.5, 10);
    expect(half.argmaxAgreement).toBe(0.5);
  });

  it('computes accuracy, chance baseline, learning efficiency AUC, and steps-to-criterion', () => {
    expect(computeChanceBaseline(4)).toBeCloseTo(0.25, 10);
    expect(computeAccuracy([{ reward: 1 }, { reward: 0 }, { reward: 1 }, { reward: 1 }])).toBeCloseTo(
      0.75,
      10,
    );

    // 20 zeros followed by 80 ones
    const rewards = [...Array<number>(20).fill(0), ...Array<number>(80).fill(1)];
    const eff = computeLearningEfficiency(rewards, 4, 20);
    expect(eff.earlyTrainingAccuracy).toBeCloseTo(0.0, 10);
    expect(eff.learningEfficiencyAUC).toBeCloseTo(0.8, 10);
    // Criterion for 4 states is 0.25 + 0.7 * 0.75 = 0.775 -> needs 16/20 = 0.80 at step 20 + 16 = 36
    expect(eff.stepsToCriterion).toBe(36);
  });

  it('exports complete reproducible JSON bundle and valid CSV rows', () => {
    const sim = new PalimpsestSimulation({
      ...DEFAULT_CONFIG,
      seed: 55,
      generations: 2,
      trainingStepsPerGen: 100,
      evaluationStepsPerGen: 60,
    });
    sim.runToCompletion();
    const bundle = sim.buildExportBundle();

    expect(bundle.softwareVersion).toBeTruthy();
    expect(bundle.seed).toBe(55);
    expect(bundle.config.seed).toBe(55);
    expect(bundle.generations.length).toBe(2);
    expect(bundle.finalAgents.length).toBe(
      DEFAULT_CONFIG.numSenders + DEFAULT_CONFIG.numReceivers,
    );

    const csv = exportMetricsToCSV(bundle);
    const lines = csv.trim().split('\n');
    expect(lines.length).toBe(3); // header + 2 generations
    expect(lines[0]).toContain('eval_accuracy');
    expect(lines[0]).toContain('mutual_information_bits');
    expect(lines[0]).toContain('semantic_drift_step');
  });
});
