import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  PalimpsestSimulation,
  validateConfig,
} from '../../src/engine/index.ts';
import { EXPERIMENT_PRESETS, interpretCompletedRun } from '../../src/ui/presets.ts';

describe('Integration: config validation, observational telemetry, and preset validity', () => {
  it('rejects out-of-range configuration values with per-field diagnostic messages', () => {
    const res = validateConfig({
      ...DEFAULT_CONFIG,
      seed: 0,
      numStates: 99,
      numSymbols: 1,
      learningRate: 2.5,
      explorationRate: -0.2,
    });
    expect(res.valid).toBe(false);
    expect(res.errors.seed).toBeTruthy();
    expect(res.errors.numStates).toBeTruthy();
    expect(res.errors.numSymbols).toBeTruthy();
    expect(res.errors.learningRate).toBeTruthy();
    expect(res.errors.explorationRate).toBeTruthy();
  });

  it('validates every guided experiment preset against engine bounds', () => {
    for (const preset of EXPERIMENT_PRESETS) {
      const check = validateConfig(preset.config);
      expect(check.valid, `Preset ${preset.id} invalid: ${JSON.stringify(check.errors)}`).toBe(true);
    }
  });

  it('records recentInteractions and per-agent last observed/received values on every step', () => {
    const sim = new PalimpsestSimulation({
      ...DEFAULT_CONFIG,
      seed: 1988,
      numSenders: 1,
      numReceivers: 1,
      generations: 1,
      trainingStepsPerGen: 40,
    });

    const initial = sim.getSnapshot();
    expect(initial.recentInteractions.length).toBe(0);
    expect(initial.agents[0]!.lastObservedState).toBeNull();
    expect(initial.agents[1]!.lastReceivedSymbol).toBeNull();

    const step1 = sim.step();
    const after1 = sim.getSnapshot();
    expect(step1.visualEvent).not.toBeNull();
    expect(after1.recentInteractions.length).toBe(1);
    expect(after1.agents[0]!.lastObservedState).toBe(step1.visualEvent!.targetState);
    expect(after1.agents[0]!.lastTransmittedSymbol).toBe(step1.visualEvent!.symbol);
    expect(after1.agents[1]!.lastReceivedSymbol).toBe(step1.visualEvent!.deliveredSymbol);
    expect(after1.agents[1]!.lastChosenState).toBe(step1.visualEvent!.receiverGuess);
  });

  it('distinguishes fixed-policy positive controls from emergent learning in run interpretations', () => {
    const fixedPreset = EXPERIMENT_PRESETS.find((p) => p.id === 'demo_working_comm')!;
    const sim = new PalimpsestSimulation(fixedPreset.config);
    const gens = sim.runToCompletion();
    const interp = interpretCompletedRun(fixedPreset, gens, fixedPreset.config.agentArchitecture);
    expect(interp.headline.toLowerCase()).toContain('fixed-policy');
    expect(interp.limitations.toLowerCase()).toContain('does not demonstrate emergent learning');
  });

  it('executes full SimRuntime message protocol cleanly for worker and fallback modes', async () => {
    const { SimRuntime } = await import('../../src/worker/simRuntime.ts');
    const received: import('../../src/worker/protocol.ts').WorkerToMainMessage[] = [];
    const runtime = new SimRuntime((msg) => received.push(msg));
    runtime.emitReady();
    runtime.handleMessage({ type: 'PING', requestId: 42 });
    runtime.handleMessage({
      type: 'INIT',
      config: {
        ...DEFAULT_CONFIG,
        seed: 777,
        numSenders: 1,
        numReceivers: 1,
        generations: 1,
        trainingStepsPerGen: 20,
        evaluationStepsPerGen: 20,
      },
    });
    runtime.handleMessage({ type: 'STEP', count: 1 });
    runtime.handleMessage({ type: 'PLAY', speed: 'normal' });
    runtime.handleMessage({ type: 'PAUSE' });
    runtime.handleMessage({ type: 'RUN_TO_COMPLETION' });
    runtime.handleMessage({ type: 'SIMULATE_ERROR', reason: 'test-error' });
    runtime.dispose();

    expect(received.some((m) => m.type === 'WORKER_READY')).toBe(true);
    expect(received.some((m) => m.type === 'PONG' && m.requestId === 42)).toBe(true);
    expect(received.some((m) => m.type === 'SNAPSHOT' && m.snapshot.globalStep === 0)).toBe(true);
    expect(received.some((m) => m.type === 'SNAPSHOT' && m.snapshot.globalStep === 1)).toBe(true);
    expect(received.some((m) => m.type === 'SNAPSHOT' && m.isPlaying)).toBe(true);
    expect(received.some((m) => m.type === 'SNAPSHOT' && m.snapshot.isComplete)).toBe(true);
    expect(received.some((m) => m.type === 'ERROR' && m.recoverable)).toBe(true);
  });
});
