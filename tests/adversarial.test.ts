/**
 * PALIMPSEST — Adversarial Stress, Boundary, Invariant & Security Test Suite
 *
 * Designed from the perspective of a skeptical senior engineer trying to break
 * mathematical invariants, config validation, archive edge cases, sandbox
 * interventions, runtime lifecycle state transitions, and storage hardening.
 */

import { describe, expect, it } from 'vitest';
import {
  ALL_CONDITIONS,
  DEFAULT_CONFIG,
  PalimpsestSimulation,
  SeededPRNG,
  applyPartialDeletion,
  computeConventionSimilarityAndDrift,
  computeLearningEfficiency,
  computeSymbolMeaningDistribution,
  exportMetricsToCSV,
  jensenShannonDivergenceBits,
  randomizeArchiveRecords,
  runLockedExperimentSuite,
  shannonEntropyBits,
  validateConfig,
  type ArchiveRecord,
  type SimulationConfig,
} from '../src/engine/index.ts';
import { EXPERIMENT_PRESETS, buildPresetSuiteConfig, interpretCompletedRun } from '../src/ui/presets.ts';
import { SimRuntime } from '../src/worker/simRuntime.ts';
import type { WorkerToMainMessage } from '../src/worker/protocol.ts';

describe('Adversarial: Configuration validation & boundary enforcement', () => {
  it('rejects seeds exceeding uint32 range, floats, NaN, Infinity, and invalid enums', () => {
    const badSeedOver32 = validateConfig({ ...DEFAULT_CONFIG, seed: 0x1_0000_0000 });
    expect(badSeedOver32.valid).toBe(false);
    expect(badSeedOver32.errors.seed).toBeTruthy();

    const badFloatSeed = validateConfig({ ...DEFAULT_CONFIG, seed: 1988.5 });
    expect(badFloatSeed.valid).toBe(false);
    expect(badFloatSeed.errors.seed).toBeTruthy();

    const badNanLr = validateConfig({
      ...DEFAULT_CONFIG,
      learningRate: Number.NaN,
      explorationRate: Number.POSITIVE_INFINITY,
    });
    expect(badNanLr.valid).toBe(false);
    expect(badNanLr.errors.learningRate).toBeTruthy();
    expect(badNanLr.errors.explorationRate).toBeTruthy();

    const badEnums = validateConfig({
      ...DEFAULT_CONFIG,
      // Intentionally cast invalid runtime payloads as an attacker/corrupt storage could supply
      condition: 'bogus_condition' as SimulationConfig['condition'],
      mode: 'god_mode' as SimulationConfig['mode'],
      agentArchitecture: 'neural_magic' as SimulationConfig['agentArchitecture'],
    });
    expect(badEnums.valid).toBe(false);
    expect(badEnums.errors.condition).toBeTruthy();
    expect(badEnums.errors.mode).toBeTruthy();
    expect(badEnums.errors.agentArchitecture).toBeTruthy();
  });

  it('clamps out-of-range suite trial counts safely in buildPresetSuiteConfig', () => {
    const customPreset = EXPERIMENT_PRESETS.find((p) => p.id === 'custom_lab')!;
    const zeroSuite = buildPresetSuiteConfig(customPreset, customPreset.config, 0);
    expect(zeroSuite.trialsPerCondition).toBe(1);

    const negSuite = buildPresetSuiteConfig(customPreset, customPreset.config, -10);
    expect(negSuite.trialsPerCondition).toBe(1);

    const hugeSuite = buildPresetSuiteConfig(customPreset, customPreset.config, 9999);
    expect(hugeSuite.trialsPerCondition).toBe(25);

    const nanSuite = buildPresetSuiteConfig(customPreset, customPreset.config, Number.NaN);
    expect(nanSuite.trialsPerCondition).toBeGreaterThanOrEqual(1);
    expect(nanSuite.trialsPerCondition).toBeLessThanOrEqual(25);
  });
});

describe('Adversarial: Rectangular state-symbol bottlenecks & extreme dimensions', () => {
  it('handles severe information bottleneck (|S|=8 > |M|=2) without crashing or exceeding theoretical MI bound', () => {
    const cfg: SimulationConfig = {
      ...DEFAULT_CONFIG,
      seed: 4242,
      mode: 'locked_experiment',
      condition: 'authentic_archive',
      numStates: 8,
      numSymbols: 2,
      numSenders: 2,
      numReceivers: 2,
      generations: 2,
      trainingStepsPerGen: 120,
      evaluationStepsPerGen: 100,
      archiveCapacity: 60,
      archiveExposureSteps: 60,
    };
    const sim = new PalimpsestSimulation(cfg);
    const gens = sim.runToCompletion();
    expect(gens).toHaveLength(2);
    for (const g of gens) {
      // With only 2 discrete symbols, mutual information I(S; M) <= log2(2) = 1.0 bit
      expect(g.mutualInformationBits).toBeLessThanOrEqual(1.0 + 1e-9);
      expect(g.normalizedMutualInformation).toBeGreaterThanOrEqual(0);
      expect(g.normalizedMutualInformation).toBeLessThanOrEqual(1.0 + 1e-9);
      expect(Number.isFinite(g.evalAccuracy)).toBe(true);
      expect(Number.isFinite(g.ablatedAccuracy)).toBe(true);
    }
  });

  it('handles redundant symbol channel (|S|=2 < |M|=8) and fixed_optimal_policy under asymmetric shapes', () => {
    const cfg: SimulationConfig = {
      ...DEFAULT_CONFIG,
      seed: 9001,
      mode: 'locked_experiment',
      condition: 'no_archive',
      agentArchitecture: 'fixed_optimal_policy',
      numStates: 2,
      numSymbols: 8,
      numSenders: 1,
      numReceivers: 1,
      generations: 1,
      trainingStepsPerGen: 40,
      evaluationStepsPerGen: 100,
    };
    const sim = new PalimpsestSimulation(cfg);
    const gens = sim.runToCompletion();
    expect(gens[0]!.evalAccuracy).toBe(1.0);
    // Mutual information bounded by log2(min(2, 8)) = 1.0 bit
    expect(gens[0]!.mutualInformationBits).toBeLessThanOrEqual(1.0 + 1e-9);

    // Reverse asymmetry: |S|=6 > |M|=2 fixed policy can only reliably distinguish 2/6 states (~33%)
    const narrowSim = new PalimpsestSimulation({
      ...cfg,
      numStates: 6,
      numSymbols: 2,
      evaluationStepsPerGen: 300,
    });
    const narrowGens = narrowSim.runToCompletion();
    expect(narrowGens[0]!.evalAccuracy).toBeGreaterThan(0.2);
    expect(narrowGens[0]!.evalAccuracy).toBeLessThan(0.5);
  });

  it('handles archiveDeletionFraction=1.0 (100% deletion) and archiveExposureSteps=0 without hanging or NaN', () => {
    for (const cond of ALL_CONDITIONS) {
      const sim = new PalimpsestSimulation({
        ...DEFAULT_CONFIG,
        seed: 555,
        mode: 'locked_experiment',
        condition: cond,
        generations: 2,
        trainingStepsPerGen: 40,
        evaluationStepsPerGen: 40,
        archiveCapacity: 20,
        archiveExposureSteps: cond === 'partial_deletion' ? 40 : 0,
        archiveDeletionFraction: 1.0,
      });
      const gens = sim.runToCompletion();
      expect(gens).toHaveLength(2);
      if (cond === 'partial_deletion') {
        expect(gens[1]!.archiveRecordCount).toBe(0);
        expect(gens[1]!.archiveExposureApplied).toBe(0);
      }
    }
  });
});

describe('Adversarial: Sandbox interventions, edge-case timing & locked-mode defenses', () => {
  it('handles 100% sandbox archive deletion mid-exposure and preserves monotonic learning curve globalStep', () => {
    const sim = new PalimpsestSimulation({
      ...DEFAULT_CONFIG,
      seed: 1337,
      mode: 'sandbox',
      condition: 'authentic_archive',
      generations: 2,
      trainingStepsPerGen: 60,
      evaluationStepsPerGen: 40,
      archiveCapacity: 40,
      archiveExposureSteps: 40,
    });

    // Run Gen 0 to completion -> enters Gen 1 archive_exposure
    sim.runCurrentGeneration();
    expect(sim.getPhase()).toBe('archive_exposure');

    // Execute 10 exposure steps, then delete 100% of the archive mid-exposure
    sim.stepMany(10);
    const stepBeforeDelete = sim.getSnapshot().globalStep;
    sim.interveneDeleteArchive(1.0);
    expect(sim.getPhase()).toBe('training');

    const gen1 = sim.runCurrentGeneration();
    expect(gen1).not.toBeNull();
    // Learning curve globalStep must start strictly after stepBeforeDelete (not overlap Gen 0!)
    expect(gen1!.learningCurve[0]!.globalStep).toBe(stepBeforeDelete + 1);
  });

  it('logs 0 trainingStepsCompleted when force turnover is triggered during archive_exposure', () => {
    const sim = new PalimpsestSimulation({
      ...DEFAULT_CONFIG,
      seed: 2025,
      mode: 'sandbox',
      condition: 'authentic_archive',
      generations: 2,
      trainingStepsPerGen: 50,
      evaluationStepsPerGen: 30,
      archiveCapacity: 30,
      archiveExposureSteps: 30,
    });
    sim.runCurrentGeneration();
    sim.stepMany(12);
    expect(sim.getPhase()).toBe('archive_exposure');
    sim.interveneForceTurnover();

    const interventions = sim.getSnapshot().interventions;
    const turnover = interventions[interventions.length - 1]!;
    expect(turnover.action).toBe('force_population_turnover');
    expect(turnover.details.trainingStepsCompleted).toBe(0);
  });

  it('handles interventions on empty archive / post-completion gracefully and rejects all in locked mode', () => {
    const sandboxSim = new PalimpsestSimulation({
      ...DEFAULT_CONFIG,
      mode: 'sandbox',
      generations: 1,
      trainingStepsPerGen: 20,
      evaluationStepsPerGen: 20,
    });
    // Step 0: archive buffer is empty — must not throw
    sandboxSim.interveneDeleteArchive(0.5);
    sandboxSim.interveneScrambleArchive();
    sandboxSim.runToCompletion();
    // Post-completion force turnover must return null safely
    expect(sandboxSim.interveneForceTurnover()).toBeNull();

    const lockedSim = new PalimpsestSimulation({
      ...DEFAULT_CONFIG,
      mode: 'locked_experiment',
      generations: 1,
      trainingStepsPerGen: 20,
      evaluationStepsPerGen: 20,
    });
    expect(() => lockedSim.interveneDeleteArchive(0.5)).toThrow(/locked_experiment/);
    expect(() => lockedSim.interveneScrambleArchive()).toThrow(/locked_experiment/);
    expect(() => lockedSim.interveneForceTurnover()).toThrow(/locked_experiment/);
  });

  it('handles stepMany with negative, zero, fractional, and NaN counts safely', () => {
    const sim = new PalimpsestSimulation({
      ...DEFAULT_CONFIG,
      generations: 1,
      trainingStepsPerGen: 20,
      evaluationStepsPerGen: 20,
    });
    expect(sim.stepMany(0).visualEvents).toHaveLength(0);
    expect(sim.stepMany(-10).visualEvents).toHaveLength(0);
    expect(sim.stepMany(Number.NaN).visualEvents).toHaveLength(0);
    expect(sim.getSnapshot().globalStep).toBe(0);

    sim.stepMany(2.9);
    expect(sim.getSnapshot().globalStep).toBe(2);
  });
});

describe('Adversarial: Metrics, JSD, Archive & CSV Edge Cases', () => {
  it('handles empty observations, constant symbols, and NaN protection in metrics', () => {
    const emptyDist = computeSymbolMeaningDistribution([], 4, 4);
    expect(emptyDist.mutualInformationBits).toBe(0);
    expect(emptyDist.normalizedMutualInformation).toBe(0);
    expect(emptyDist.sampleCount).toBe(0);

    // Constant symbol -> H(M)=0, MI=0, NMI=0 (no 0/0 NaN)
    const constObs = Array.from({ length: 40 }, (_, i) => ({
      targetState: i % 4,
      transmittedSymbol: 0,
      deliveredSymbol: 0,
      receiverGuess: 0,
    }));
    const constDist = computeSymbolMeaningDistribution(constObs, 4, 4);
    expect(constDist.symbolEntropyBits).toBe(0);
    expect(constDist.mutualInformationBits).toBe(0);
    expect(constDist.normalizedMutualInformation).toBe(0);

    // JSD symmetry and strict [0, 1] bounds
    const p = [0.7, 0.2, 0.1, 0.0];
    const q = [0.0, 0.3, 0.3, 0.4];
    expect(jensenShannonDivergenceBits(p, q)).toBeCloseTo(jensenShannonDivergenceBits(q, p), 12);
    expect(jensenShannonDivergenceBits(p, p)).toBe(0);
    expect(shannonEntropyBits([1, 0, 0, 0])).toBe(0);
    expect(() => jensenShannonDivergenceBits([0.5, 0.5], [1])).toThrow();
    expect(() => jensenShannonDivergenceBits([Number.NaN, 1], [0.5, 0.5])).toThrow();

    // Convention similarity dimension mismatch returns safe sentinel
    const mismatch = computeConventionSimilarityAndDrift([[1, 0]], [[1, 0], [0, 1]]);
    expect(mismatch).toEqual({ similarity: 0, drift: 1, argmaxAgreement: 0 });

    // Learning efficiency on empty reward array
    const emptyEff = computeLearningEfficiency([], 4);
    expect(emptyEff.stepsToCriterion).toBeNull();
    expect(emptyEff.learningEfficiencyAUC).toBe(0);
  });

  it('handles single-record and all-identical-symbol archive randomization & deletion', () => {
    const rng = new SeededPRNG(12345);
    const sameSymbolRecs: ArchiveRecord[] = Array.from({ length: 20 }, (_, i) => ({
      sourceGeneration: 0,
      stepIndex: i + 1,
      state: i % 4,
      symbol: 2,
      receiverAction: i % 4,
      reward: 1,
    }));
    const randomized = randomizeArchiveRecords(sameSymbolRecs, 4, rng);
    expect(randomized).toHaveLength(20);
    // Resampling must introduce >1 distinct symbol across 20 draws (prob of all equal = 4^-19)
    expect(new Set(randomized.map((r) => r.symbol)).size).toBeGreaterThan(1);

    // Empty deletion & full deletion
    expect(applyPartialDeletion([], 0.5, rng).retained).toEqual([]);
    expect(applyPartialDeletion(sameSymbolRecs, 1.0, rng).retained).toEqual([]);
    expect(applyPartialDeletion(sameSymbolRecs, 0.0, rng).retained).toHaveLength(20);
  });

  it('RFC-4180 escapes commas, quotes, and newlines in CSV exports', () => {
    const sim = new PalimpsestSimulation({
      ...DEFAULT_CONFIG,
      generations: 1,
      trainingStepsPerGen: 20,
      evaluationStepsPerGen: 20,
    });
    sim.runToCompletion();
    const bundle = sim.buildExportBundle();
    const mutated = {
      ...bundle,
      softwareVersion: '0.1.0, "beta"\ntest',
    };
    const csv = exportMetricsToCSV(mutated);
    const secondLineStart = csv.split('\n')[1]!;
    expect(secondLineStart.startsWith('"0.1.0, ""beta""')).toBe(true);
  });

  it('does not mislabel a tabular_q run on the demo_working_comm preset as a fixed-policy control', () => {
    const fixedPreset = EXPERIMENT_PRESETS.find((p) => p.id === 'demo_working_comm')!;
    const sim = new PalimpsestSimulation({
      ...fixedPreset.config,
      agentArchitecture: 'tabular_q',
      trainingStepsPerGen: 40,
      evaluationStepsPerGen: 40,
    });
    const gens = sim.runToCompletion();
    const interp = interpretCompletedRun(fixedPreset, gens, 'tabular_q');
    expect(interp.headline.toLowerCase()).not.toContain('fixed-policy');
    expect(interp.limitations.toLowerCase()).not.toContain('predefined fixed-policy');
  });
});

describe('Adversarial: SimRuntime rapid state-machine chaos & suite determinism', () => {
  it('survives rapid INIT/PLAY/PAUSE/SET_SPEED/EXPORT/DISPOSE ordering without leaking timers or throwing', async () => {
    const messages: WorkerToMainMessage[] = [];
    const rt = new SimRuntime((m) => messages.push(m));
    rt.emitReady();

    // Export at step 0 before any generation completes
    rt.handleMessage({ type: 'REQUEST_EXPORT', format: 'json' });
    rt.handleMessage({ type: 'REQUEST_EXPORT', format: 'csv' });

    // Rapid PLAY -> SET_SPEED -> PLAY -> PAUSE -> INIT -> PLAY -> DISPOSE
    rt.handleMessage({
      type: 'INIT',
      config: {
        ...DEFAULT_CONFIG,
        seed: 888,
        generations: 1,
        trainingStepsPerGen: 25,
        evaluationStepsPerGen: 25,
      },
    });
    rt.handleMessage({ type: 'PLAY', speed: 'fast' });
    rt.handleMessage({ type: 'SET_SPEED', speed: 'slow' });
    rt.handleMessage({ type: 'PLAY', speed: 'max' });
    rt.handleMessage({ type: 'PAUSE' });
    rt.handleMessage({
      type: 'INIT',
      config: {
        ...DEFAULT_CONFIG,
        seed: 999,
        generations: 1,
        trainingStepsPerGen: 25,
        evaluationStepsPerGen: 25,
      },
    });
    rt.handleMessage({ type: 'PLAY', speed: 'normal' });
    rt.dispose();

    const countAtDispose = messages.length;
    await new Promise((r) => setTimeout(r, 300));
    // After dispose(), zero late timer callbacks may emit messages
    expect(messages.length).toBe(countAtDispose);
    expect(messages.some((m) => m.type === 'EXPORT_READY' && m.format === 'json')).toBe(true);
    expect(messages.some((m) => m.type === 'EXPORT_READY' && m.format === 'csv')).toBe(true);
  });

  it('produces bit-for-bit identical locked suite aggregates across repeated paired executions', () => {
    const suiteCfg = {
      baseSeed: 4040,
      trialsPerCondition: 2,
      pairedSeeds: true,
      conditions: ['no_archive', 'authentic_archive', 'randomized_archive'] as const,
      baseConfig: {
        ...DEFAULT_CONFIG,
        mode: 'locked_experiment' as const,
        generations: 2,
        numSenders: 2,
        numReceivers: 2,
        trainingStepsPerGen: 60,
        evaluationStepsPerGen: 40,
        archiveCapacity: 30,
        archiveExposureSteps: 30,
      },
    };
    const run1 = runLockedExperimentSuite({
      ...suiteCfg,
      conditions: [...suiteCfg.conditions],
    });
    const run2 = runLockedExperimentSuite({
      ...suiteCfg,
      conditions: [...suiteCfg.conditions],
    });
    expect(JSON.stringify(run1.aggregates)).toBe(JSON.stringify(run2.aggregates));
    // Paired seeds must yield identical Gen-0 eval accuracy across all 3 conditions for trial 0
    const t0Gens = run1.trials.filter((t) => t.trialIndex === 0).map((t) => t.generations[0]!.evalAccuracy);
    expect(t0Gens[0]).toBe(t0Gens[1]);
    expect(t0Gens[1]).toBe(t0Gens[2]);
  });
});

describe('Adversarial: Storage schema validation, XSS escaping & Archive inspector accuracy', () => {
  it('escapes HTML injection payloads and rejects corrupted localStorage result entries', async () => {
    const { escapeHtml, isValidSavedResultEntry } = await import('../src/ui/resultsStore.ts');

    const payload = `<img src=x onerror="alert('xss')">&`;
    const escaped = escapeHtml(payload);
    expect(escaped).not.toContain('<');
    expect(escaped).not.toContain('>');
    expect(escaped).toBe('&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;&amp;');

    expect(isValidSavedResultEntry(null)).toBe(false);
    expect(isValidSavedResultEntry({})).toBe(false);
    expect(isValidSavedResultEntry({ id: 'x', experimentName: 'bad' })).toBe(false);
    expect(
      isValidSavedResultEntry({
        id: 'valid_1',
        experimentName: 'First Contact',
        presetId: 'first_contact',
        executedAtIso: new Date().toISOString(),
        kind: 'single_run',
        config: DEFAULT_CONFIG,
        generations: [],
        genealogy: [],
        interventions: [],
        finalAgents: [],
        suiteResult: null,
      }),
    ).toBe(true);
  });

  it('reports accurate archive origin metadata for unrelated_archive and direct_state_transfer', async () => {
    const { renderArchiveInspectorHTML } = await import('../src/ui/inspector.ts');

    const unrelatedSim = new PalimpsestSimulation({
      ...DEFAULT_CONFIG,
      seed: 333,
      condition: 'unrelated_archive',
      generations: 2,
      trainingStepsPerGen: 30,
      evaluationStepsPerGen: 20,
      archiveCapacity: 20,
      archiveExposureSteps: 10,
    });
    unrelatedSim.runCurrentGeneration();
    const htmlUnrelated = renderArchiveInspectorHTML(unrelatedSim.getSnapshot());
    expect(htmlUnrelated).toContain('Independent unrelated population');
    expect(htmlUnrelated).not.toContain('>Generation 0<');

    const directSim = new PalimpsestSimulation({
      ...DEFAULT_CONFIG,
      seed: 333,
      condition: 'direct_state_transfer',
      generations: 2,
      trainingStepsPerGen: 30,
      evaluationStepsPerGen: 20,
    });
    directSim.runCurrentGeneration();
    const htmlDirect = renderArchiveInspectorHTML(directSim.getSnapshot());
    expect(htmlDirect).toContain('Direct Q-table copy (Gen 0)');
  });
});
