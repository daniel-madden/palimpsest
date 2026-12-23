import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  PalimpsestSimulation,
  type SimulationConfig,
} from '../../src/engine/index.ts';

describe('Population replacement, learned-state reset, and direct state transfer', () => {
  it('completely resets all sender and receiver Q-tables on generational turnover under no_archive', () => {
    const cfg: SimulationConfig = {
      ...DEFAULT_CONFIG,
      seed: 1988,
      condition: 'no_archive',
      generations: 2,
      trainingStepsPerGen: 300,
      evaluationStepsPerGen: 100,
      initialQValue: 0.5,
    };

    const sim = new PalimpsestSimulation(cfg);
    // Train Gen 0 to completion -> automatically transitions to Gen 1 with reset
    const gen0Pop = sim.getPopulation();
    const gen0Senders = gen0Pop.senders.slice();
    const gen0Receivers = gen0Pop.receivers.slice();

    const gen0Metrics = sim.runCurrentGeneration();
    expect(gen0Metrics).not.toBeNull();

    // Verify Gen 0 actually learned (weights diverged from 0.5)
    const gen0WeightDelta = gen0Senders[0]!
      .snapshot()
      .qTable.some((v) => Math.abs(v - 0.5) > 0.05);
    expect(gen0WeightDelta).toBe(true);

    // Inspect newly created Gen 1 population BEFORE any Gen 1 steps run
    const gen1Pop = sim.getPopulation();
    expect(gen1Pop.generation).toBe(1);

    // Distinct agent instances & IDs
    for (let i = 0; i < gen1Pop.senders.length; i++) {
      expect(gen1Pop.senders[i]).not.toBe(gen0Senders[i]);
      expect(gen1Pop.senders[i]!.id).toBe(`G1-S${i}`);
      const snap = gen1Pop.senders[i]!.snapshot();
      expect(snap.interactionCount).toBe(0);
      expect(snap.archiveUpdates).toBe(0);
      for (const q of snap.qTable) {
        expect(q).toBe(0.5);
      }
    }

    for (let j = 0; j < gen1Pop.receivers.length; j++) {
      expect(gen1Pop.receivers[j]).not.toBe(gen0Receivers[j]);
      expect(gen1Pop.receivers[j]!.id).toBe(`G1-R${j}`);
      const snap = gen1Pop.receivers[j]!.snapshot();
      expect(snap.interactionCount).toBe(0);
      expect(snap.archiveUpdates).toBe(0);
      for (const q of snap.qTable) {
        expect(q).toBe(0.5);
      }
    }
  });

  it('resets weights completely before archive exposure begins under authentic_archive', () => {
    const cfg: SimulationConfig = {
      ...DEFAULT_CONFIG,
      seed: 1988,
      condition: 'authentic_archive',
      generations: 2,
      trainingStepsPerGen: 300,
      evaluationStepsPerGen: 100,
      archiveCapacity: 120,
      archiveExposureSteps: 120,
      initialQValue: 0.5,
    };

    const sim = new PalimpsestSimulation(cfg);
    sim.runCurrentGeneration();

    // Immediately after Gen 0 completes, Gen 1 is in archive_exposure phase with fresh initial weights
    expect(sim.getPhase()).toBe('archive_exposure');
    const gen1Pop = sim.getPopulation();
    for (const s of gen1Pop.senders) {
      for (const q of s.snapshot().qTable) {
        expect(q).toBe(0.5);
      }
    }
    for (const r of gen1Pop.receivers) {
      for (const q of r.snapshot().qTable) {
        expect(q).toBe(0.5);
      }
    }
  });

  it('deep-copies Q-tables without aliasing parent memory under direct_state_transfer', () => {
    const cfg: SimulationConfig = {
      ...DEFAULT_CONFIG,
      seed: 1988,
      condition: 'direct_state_transfer',
      generations: 2,
      trainingStepsPerGen: 300,
      evaluationStepsPerGen: 100,
    };

    const sim = new PalimpsestSimulation(cfg);
    const gen0Pop = sim.getPopulation();
    sim.runCurrentGeneration();

    const parentQBefore = gen0Pop.senders[0]!.snapshot().qTable.slice();
    const gen1Pop = sim.getPopulation();
    expect(gen1Pop.generation).toBe(1);
    expect(gen1Pop.senders[0]!.snapshot().qTable).toEqual(parentQBefore);

    // Advance Gen 1 training -> child Q-table updates must NOT mutate Gen 0 parent Q-table
    sim.stepMany(50);
    expect(gen0Pop.senders[0]!.snapshot().qTable).toEqual(parentQBefore);
    expect(gen1Pop.senders[0]!.snapshot().qTable).not.toEqual(parentQBefore);
  });
});
