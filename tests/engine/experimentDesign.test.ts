import { describe, expect, it } from 'vitest';
import {
  aggregateSuiteResults,
  computeConvergenceThreshold,
  computePairedContrasts,
  isConverged,
} from '../../src/engine/metrics.ts';
import { exportContrastsToCSV } from '../../src/engine/observer.ts';
import {
  ConfigValidationError,
  diagnoseConfig,
  PalimpsestSimulation,
  runLockedExperimentSuite,
  validateConfig,
} from '../../src/engine/simulation.ts';
import {
  DEFAULT_CONFIG,
  type ExperimentTrialResult,
  type GenerationMetrics,
  type SimulationConfig,
} from '../../src/engine/types.ts';

function makeStubGen(overrides: Partial<GenerationMetrics>): GenerationMetrics {
  return {
    generation: 1,
    condition: 'authentic_archive',
    chanceBaseline: 0.25,
    evalAccuracy: 0.8,
    evalSampleCount: 100,
    ablatedAccuracy: 0.25,
    ablationDelta: 0.55,
    trainingMeanAccuracy: 0.7,
    earlyTrainingAccuracy: 0.6,
    learningEfficiencyAUC: 0.7,
    stepsToCriterion: 100,
    criterionThreshold: 0.775,
    mutualInformationBits: 1.5,
    normalizedMutualInformation: 0.75,
    symbolEntropyBits: 1.8,
    stateEntropyBits: 2.0,
    compatibilityWithPrev: 0.75,
    compatibilityWithFounder: 0.75,
    ancestralSimilarityPrev: 0.8,
    ancestralSimilarityFounder: 0.8,
    argmaxAgreementPrev: 0.75,
    argmaxAgreementFounder: 0.75,
    semanticDriftStep: 0.2,
    semanticDriftCumulative: 0.2,
    statesComparedPrev: 4,
    statesComparedFounder: 4,
    archiveRecordCount: 100,
    archiveExposureApplied: 100,
    uniqueArchiveRecordsExposed: 100,
    archiveReplayFactor: 1,
    converged: true,
    distribution: {
      jointCounts: [],
      stateCounts: [],
      jointProb: [],
      conditionalSymbolGivenState: [],
      conditionalGuessGivenSymbol: [],
      stateMarginal: [],
      symbolMarginal: [],
      stateEntropyBits: 0,
      symbolEntropyBits: 0,
      mutualInformationBits: 0,
      normalizedMutualInformation: 0,
      sampleCount: 100,
    },
    senderModalSymbols: [0, 1, 2, 3],
    learningCurve: [],
    ...overrides,
  };
}

describe('Phase 2 — Archive exposure modes (fixed_updates vs single_pass)', () => {
  it('halves applied archive updates under single_pass with 50% partial deletion and sets replay factor to 1', () => {
    const base: SimulationConfig = {
      ...DEFAULT_CONFIG,
      seed: 4242,
      mode: 'locked_experiment',
      generations: 2,
      trainingStepsPerGen: 300,
      evaluationStepsPerGen: 100,
      archiveCapacity: 200,
      archiveExposureSteps: 200,
      archiveDeletionFraction: 0.5,
      recordRawObservations: false,
    };

    const singleAuth = new PalimpsestSimulation({
      ...base,
      condition: 'authentic_archive',
      archiveExposureMode: 'single_pass',
    }).runToCompletion();

    const singleDel = new PalimpsestSimulation({
      ...base,
      condition: 'partial_deletion',
      archiveExposureMode: 'single_pass',
    }).runToCompletion();

    const fixedDel = new PalimpsestSimulation({
      ...base,
      condition: 'partial_deletion',
      archiveExposureMode: 'fixed_updates',
    }).runToCompletion();

    const authGen1 = singleAuth[1]!;
    const delSingleGen1 = singleDel[1]!;
    const delFixedGen1 = fixedDel[1]!;

    expect(authGen1.archiveRecordCount).toBe(200);
    expect(authGen1.archiveExposureApplied).toBe(200);
    expect(authGen1.uniqueArchiveRecordsExposed).toBe(200);
    expect(authGen1.archiveReplayFactor).toBeCloseTo(1.0, 10);

    // 50% deletion under single_pass retains 100 records and applies exactly 100 updates (half)
    expect(delSingleGen1.archiveRecordCount).toBe(100);
    expect(delSingleGen1.archiveExposureApplied).toBe(100);
    expect(delSingleGen1.uniqueArchiveRecordsExposed).toBe(100);
    expect(delSingleGen1.archiveReplayFactor).toBeCloseTo(1.0, 10);

    // Default fixed_updates still applies all 200 updates by replaying the 100 retained records twice
    expect(delFixedGen1.archiveRecordCount).toBe(100);
    expect(delFixedGen1.archiveExposureApplied).toBe(200);
    expect(delFixedGen1.uniqueArchiveRecordsExposed).toBe(100);
    expect(delFixedGen1.archiveReplayFactor).toBeCloseTo(2.0, 10);
  });

  it('rejects invalid archiveExposureMode in validateConfig and constructor', () => {
    const bad = {
      ...DEFAULT_CONFIG,
      archiveExposureMode: 'invalid_mode',
    } as unknown as SimulationConfig;
    const check = validateConfig(bad);
    expect(check.valid).toBe(false);
    expect(check.errors.archiveExposureMode).toBeDefined();
    expect(() => new PalimpsestSimulation(bad)).toThrow(ConfigValidationError);
  });
});

describe('Phase 2 — Paired & unpaired contrasts with deterministic bootstrap CIs', () => {
  const buildTrial = (
    trialIndex: number,
    condition: 'no_archive' | 'authentic_archive',
    evalAcc: number,
    earlyAcc: number,
    auc: number,
    compat: number,
  ): ExperimentTrialResult => ({
    trialIndex,
    seed: 100 + trialIndex,
    condition,
    converged: evalAcc >= 0.775,
    generations: [
      makeStubGen({ generation: 0, condition, evalAccuracy: 0.8 }),
      makeStubGen({
        generation: 1,
        condition,
        evalAccuracy: evalAcc,
        earlyTrainingAccuracy: earlyAcc,
        learningEfficiencyAUC: auc,
        compatibilityWithPrev: compat,
      }),
    ],
  });

  it('matches hand-computed paired mean diff, SD, SE, Cohen dz, and reproducible bootstrap CI', () => {
    // authentic_archive evalAccuracy: [0.9, 0.8, 1.0, 0.7]
    // no_archive evalAccuracy:        [0.5, 0.6, 0.4, 0.5]
    // paired diffs:                   [0.4, 0.2, 0.6, 0.2]
    // mean = 0.35, sample var = ((0.05^2 + (-0.15)^2 + 0.25^2 + (-0.15)^2) / 3) = 0.11 / 3
    const trials: ExperimentTrialResult[] = [
      buildTrial(0, 'no_archive', 0.5, 0.3, 0.5, 0.25),
      buildTrial(1, 'no_archive', 0.6, 0.35, 0.55, 0.25),
      buildTrial(2, 'no_archive', 0.4, 0.25, 0.45, 0.25),
      buildTrial(3, 'no_archive', 0.5, 0.3, 0.5, 0.25),
      buildTrial(0, 'authentic_archive', 0.9, 0.7, 0.8, 0.85),
      buildTrial(1, 'authentic_archive', 0.8, 0.65, 0.75, 0.8),
      buildTrial(2, 'authentic_archive', 1.0, 0.75, 0.85, 0.9),
      buildTrial(3, 'authentic_archive', 0.7, 0.6, 0.7, 0.75),
    ];

    const contrastsA = computePairedContrasts({
      conditions: ['no_archive', 'authentic_archive'],
      trials,
      pairedSeeds: true,
      baseSeed: 9999,
      bootstrapSamples: 2000,
    });
    const contrastsB = computePairedContrasts({
      conditions: ['no_archive', 'authentic_archive'],
      trials,
      pairedSeeds: true,
      baseSeed: 9999,
      bootstrapSamples: 2000,
    });

    expect(contrastsA).toEqual(contrastsB);
    expect(contrastsA).toHaveLength(4);

    const evalContrast = contrastsA.find((c) => c.metric === 'finalEvalAccuracy')!;
    const expectedMean = 0.35;
    const expectedSd = Math.sqrt(0.11 / 3);
    const expectedSe = expectedSd / Math.sqrt(4);
    const expectedDz = expectedMean / expectedSd;

    expect(evalContrast.paired).toBe(true);
    expect(evalContrast.n).toBe(4);
    expect(evalContrast.meanDiff).toBeCloseTo(expectedMean, 12);
    expect(evalContrast.sdDiff).toBeCloseTo(expectedSd, 12);
    expect(evalContrast.seDiff).toBeCloseTo(expectedSe, 12);
    expect(evalContrast.cohensDz).toBeCloseTo(expectedDz, 12);
    expect(evalContrast.ci95Low!).toBeGreaterThanOrEqual(0.2 - 1e-12);
    expect(evalContrast.ci95High!).toBeLessThanOrEqual(0.6 + 1e-12);
    expect(evalContrast.ci95Low!).toBeLessThanOrEqual(expectedMean);
    expect(evalContrast.ci95High!).toBeGreaterThanOrEqual(expectedMean);
  });

  it('computes unpaired contrasts with Welch SE, pooled Cohen d, and unpaired bootstrap CI', () => {
    // X = [0.8, 0.9, 1.0] (mean 0.9, var = 0.01)
    // Y = [0.4, 0.5, 0.6] (mean 0.5, var = 0.01)
    // meanDiff = 0.4, pooledSD = 0.1, cohens d = 4.0, Welch SE = sqrt(0.01/3 + 0.01/3) = sqrt(0.02/3)
    const trials: ExperimentTrialResult[] = [
      buildTrial(0, 'no_archive', 0.4, 0.3, 0.4, 0.2),
      buildTrial(1, 'no_archive', 0.5, 0.35, 0.5, 0.25),
      buildTrial(2, 'no_archive', 0.6, 0.4, 0.6, 0.3),
      buildTrial(0, 'authentic_archive', 0.8, 0.7, 0.8, 0.8),
      buildTrial(1, 'authentic_archive', 0.9, 0.75, 0.85, 0.85),
      buildTrial(2, 'authentic_archive', 1.0, 0.8, 0.9, 0.9),
    ];

    const contrasts = computePairedContrasts({
      conditions: ['no_archive', 'authentic_archive'],
      trials,
      pairedSeeds: false,
      baseSeed: 7777,
    });
    const evalC = contrasts.find((c) => c.metric === 'finalEvalAccuracy')!;
    expect(evalC.paired).toBe(false);
    expect(evalC.n).toBe(3);
    expect(evalC.meanDiff).toBeCloseTo(0.4, 12);
    expect(evalC.seDiff).toBeCloseTo(Math.sqrt(0.02 / 3), 12);
    expect(evalC.cohensDz).toBeCloseTo(4.0, 12);
    expect(evalC.ci95Low!).toBeGreaterThan(0.15);
    expect(evalC.ci95High!).toBeLessThanOrEqual(0.6 + 1e-12);
  });

  it('attaches contrasts to runLockedExperimentSuite and exports valid Contrasts CSV', () => {
    const suite = runLockedExperimentSuite({
      baseSeed: 2026,
      trialsPerCondition: 2,
      pairedSeeds: true,
      conditions: ['no_archive', 'authentic_archive'],
      baseConfig: {
        ...DEFAULT_CONFIG,
        generations: 2,
        trainingStepsPerGen: 120,
        evaluationStepsPerGen: 60,
        archiveCapacity: 60,
        archiveExposureSteps: 40,
        recordRawObservations: false,
      },
    });

    expect(suite.contrasts).toHaveLength(4);
    expect(suite.contrasts.every((c) => c.referenceCondition === 'no_archive')).toBe(true);
    expect(suite.contrasts.every((c) => c.n === 2 && c.meanDiff !== null)).toBe(true);

    const csv = exportContrastsToCSV(suite);
    const lines = csv.trim().split('\n');
    expect(lines).toHaveLength(5); // header + 4 rows
    const headerCols = lines[0]!.split(',').length;
    for (const row of lines.slice(1)) {
      expect(row.split(',').length).toBe(headerCols);
    }
  });
});

describe('Phase 2 — Convergence flags and regime advisories', () => {
  it('computes convergence threshold respecting channel bottleneck ceiling', () => {
    // 4 states, 4 symbols: chance=0.25, ceiling=1.0 -> threshold = 0.25 + 0.7*0.75 = 0.775
    expect(computeConvergenceThreshold(4, 4)).toBeCloseTo(0.775, 12);
    expect(isConverged(0.775, 4, 4)).toBe(true);
    expect(isConverged(0.774, 4, 4)).toBe(false);

    // 4 states, 2 symbols: chance=0.25, ceiling=0.5 -> threshold = 0.25 + 0.7*0.25 = 0.425
    expect(computeConvergenceThreshold(4, 2)).toBeCloseTo(0.425, 12);
    expect(isConverged(0.425, 4, 2)).toBe(true);
    expect(isConverged(0.42, 4, 2)).toBe(false);
  });

  it('aggregates convergedFraction per condition and returns null for 0 trials', () => {
    const trials: ExperimentTrialResult[] = [
      {
        trialIndex: 0,
        seed: 1,
        condition: 'no_archive',
        converged: true,
        generations: [makeStubGen({ generation: 0, condition: 'no_archive', converged: true })],
      },
      {
        trialIndex: 1,
        seed: 2,
        condition: 'no_archive',
        converged: false,
        generations: [makeStubGen({ generation: 0, condition: 'no_archive', converged: false })],
      },
    ];
    const aggs = aggregateSuiteResults(['no_archive', 'authentic_archive'], trials);
    expect(aggs[0]!.convergedFraction).toBeCloseTo(0.5, 12);
    expect(aggs[1]!.convergedFraction).toBeNull();
  });

  it('returns non-blocking regime advisories for risky configurations without blocking execution', () => {
    expect(diagnoseConfig(DEFAULT_CONFIG)).toHaveLength(0);

    const risky: SimulationConfig = {
      ...DEFAULT_CONFIG,
      numStates: 7,
      trainingStepsPerGen: 1500,
      initialQValue: 0.95,
      learningRate: 0.85,
      archiveCapacity: 15,
      generations: 1,
      evaluationStepsPerGen: 40,
      recordRawObservations: false,
    };
    const advisories = diagnoseConfig(risky);
    const codes = advisories.map((a) => a.code);
    expect(codes).toContain('large_state_short_training');
    expect(codes).toContain('high_initial_q');
    expect(codes).toContain('high_learning_rate');
    expect(codes).toContain('tiny_archive_capacity');

    // Advisories are warnings only and MUST NOT block instantiation or execution
    expect(validateConfig(risky).valid).toBe(true);
    const sim = new PalimpsestSimulation(risky);
    expect(sim.runToCompletion()).toHaveLength(1);
  });
});
