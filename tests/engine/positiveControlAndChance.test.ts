import { describe, expect, it } from 'vitest';
import {
  createFreshPopulation,
  DEFAULT_CONFIG,
  evaluateFrozenPopulations,
  PalimpsestSimulation,
  SeededPRNG,
  type SimulationConfig,
} from '../../src/engine/index.ts';

describe('Expected chance performance & positive controls', () => {
  it('evaluates untrained fresh agents at expected chance baseline 1/|S|', () => {
    for (const numStates of [2, 4, 6]) {
      const pop = createFreshPopulation({
        generation: 0,
        numSenders: 3,
        numReceivers: 3,
        numStates,
        numSymbols: numStates,
        architecture: 'tabular_q',
        initialQValue: 0.5,
      });

      const res = evaluateFrozenPopulations({
        senders: pop.senders,
        receivers: pop.receivers,
        numStates,
        numSymbols: numStates,
        steps: 2500,
        envRng: new SeededPRNG(100 + numStates),
        agentRng: new SeededPRNG(200 + numStates),
        ablated: false,
        generation: 0,
        startGlobalStep: 0,
      });

      const expectedChance = 1 / numStates;
      expect(Math.abs(res.accuracy - expectedChance)).toBeLessThan(0.04);
    }
  });

  it('passes fixed_optimal_policy positive control (100% accuracy, NMI=1, zero drift, chance ablation)', () => {
    const cfg: SimulationConfig = {
      ...DEFAULT_CONFIG,
      seed: 1988,
      condition: 'no_archive',
      agentArchitecture: 'fixed_optimal_policy',
      numStates: 4,
      numSymbols: 4,
      generations: 2,
      trainingStepsPerGen: 120,
      evaluationStepsPerGen: 800,
    };

    const sim = new PalimpsestSimulation(cfg);
    const [gen0, gen1] = sim.runToCompletion();

    expect(gen0!.evalAccuracy).toBe(1.0);
    expect(gen0!.normalizedMutualInformation).toBeCloseTo(1.0, 2);
    expect(Math.abs(gen0!.ablatedAccuracy - 0.25)).toBeLessThan(0.06);

    expect(gen1!.evalAccuracy).toBe(1.0);
    expect(gen1!.compatibilityWithPrev).toBe(1.0);
    expect(gen1!.ancestralSimilarityPrev).toBeCloseTo(1.0, 5);
    expect(gen1!.semanticDriftStep).toBeCloseTo(0.0, 5);
  });

  it('confirms direct_state_transfer positive control preserves convention and early accuracy across turnover', () => {
    const base: SimulationConfig = {
      ...DEFAULT_CONFIG,
      seed: 2026,
      numStates: 4,
      numSymbols: 4,
      numSenders: 2,
      numReceivers: 2,
      generations: 2,
      trainingStepsPerGen: 1400,
      evaluationStepsPerGen: 400,
      learningRate: 0.2,
      explorationRate: 0.1,
    };

    const simDirect = new PalimpsestSimulation({ ...base, condition: 'direct_state_transfer' });
    const simNone = new PalimpsestSimulation({ ...base, condition: 'no_archive' });

    const gensDirect = simDirect.runToCompletion();
    const gensNone = simNone.runToCompletion();

    // Gen 1 early training accuracy & compatibility must be substantially higher under direct transfer
    expect(gensDirect[1]!.earlyTrainingAccuracy).toBeGreaterThan(
      gensNone[1]!.earlyTrainingAccuracy! + 0.15,
    );
    expect(gensDirect[1]!.compatibilityWithPrev!).toBeGreaterThan(0.75);
    expect(gensDirect[1]!.ancestralSimilarityPrev!).toBeGreaterThan(0.8);
  });
});
