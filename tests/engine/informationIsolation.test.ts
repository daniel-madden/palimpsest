import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  evaluateFrozenPopulations,
  PalimpsestSimulation,
  ReceiverAgent,
  SeededPRNG,
  SenderAgent,
  type SimulationConfig,
} from '../../src/engine/index.ts';

describe('Information isolation & communication channel ablation', () => {
  it('collapses high-accuracy trained populations to chance baseline under channel ablation', () => {
    const cfg: SimulationConfig = {
      ...DEFAULT_CONFIG,
      seed: 31415,
      condition: 'no_archive',
      generations: 1,
      numStates: 4,
      numSymbols: 4,
      numSenders: 2,
      numReceivers: 2,
      trainingStepsPerGen: 1500,
      evaluationStepsPerGen: 1000,
      learningRate: 0.2,
      explorationRate: 0.1,
    };

    const sim = new PalimpsestSimulation(cfg);
    const [gen0] = sim.runToCompletion();
    expect(gen0).toBeDefined();

    // Agents should achieve strong accuracy through the intact channel
    expect(gen0!.evalAccuracy).toBeGreaterThan(0.75);
    expect(gen0!.ablationDelta).toBeGreaterThan(0.45);

    // Ablated channel MUST stay near theoretical chance 1/4 = 0.25 (within ~5 sigma binomial band)
    const chance = 1 / cfg.numStates;
    expect(Math.abs(gen0!.ablatedAccuracy - chance)).toBeLessThan(0.06);
  });

  it('prevents learning receivers from exceeding chance when sender emits a constant symbol', () => {
    const numStates = 4;
    const numSymbols = 4;
    const rng = new SeededPRNG(909);
    const receiver = new ReceiverAgent({
      id: 'R0',
      index: 0,
      generation: 0,
      numSymbols,
      numStates,
      architecture: 'tabular_q',
      initialQValue: 0.5,
    });

    // Train receiver against a constant symbol (0) for 1000 episodes
    for (let t = 0; t < 1000; t++) {
      const targetState = rng.nextInt(numStates);
      const constantSymbol = 0;
      const guess = receiver.selectState(constantSymbol, rng, 0.1, false);
      const reward = guess === targetState ? 1 : 0;
      receiver.update(constantSymbol, guess, reward, 0.2);
    }

    // Frozen evaluation over 2000 trials must remain near chance 0.25
    let hits = 0;
    const evalSteps = 2000;
    for (let t = 0; t < evalSteps; t++) {
      const targetState = rng.nextInt(numStates);
      const guess = receiver.selectState(0, rng, 0, true);
      if (guess === targetState) hits += 1;
    }
    const accuracy = hits / evalSteps;
    expect(Math.abs(accuracy - 1 / numStates)).toBeLessThan(0.04);
  });

  it('does not mutate agent Q-tables or interaction counters during frozen evaluation', () => {
    const sender = new SenderAgent({
      id: 'S0',
      index: 0,
      generation: 0,
      numStates: 4,
      numSymbols: 4,
      architecture: 'tabular_q',
      initialQValue: 0.5,
    });
    const receiver = new ReceiverAgent({
      id: 'R0',
      index: 0,
      generation: 0,
      numSymbols: 4,
      numStates: 4,
      architecture: 'tabular_q',
      initialQValue: 0.5,
    });

    sender.update(0, 2, 1, 0.2);
    receiver.update(2, 0, 1, 0.2);
    const senderSnapBefore = sender.snapshot();
    const receiverSnapBefore = receiver.snapshot();

    evaluateFrozenPopulations({
      senders: [sender],
      receivers: [receiver],
      numStates: 4,
      numSymbols: 4,
      steps: 200,
      envRng: new SeededPRNG(11),
      agentRng: new SeededPRNG(22),
      ablated: false,
      generation: 0,
      startGlobalStep: 0,
    });

    expect(sender.snapshot()).toEqual(senderSnapBefore);
    expect(receiver.snapshot()).toEqual(receiverSnapBefore);
  });
});
