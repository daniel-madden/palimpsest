/**
 * PALIMPSEST — Headless Deterministic Simulation Engine
 *
 * Strictly decoupled from rendering, DOM, Web Workers, and browser frame rate.
 *
 * GENERATION LIFECYCLE STATE MACHINE:
 *   Gen 0:        training -> evaluation (normal + paired ablated) -> turnover / complete
 *   Gen g >= 1:   archive_exposure (if retained > 0 && budget > 0)
 *                   -> training
 *                   -> evaluation (normal + paired ablated + cross-gen compatibility)
 *                   -> turnover / complete
 *
 * PRNG STREAM SEPARATION (Paired-Condition Validity):
 *   Each generation derives independent child PRNG streams (`env_train`, `agent_train`,
 *   `archive_expose`, `archive_prep`, `eval_env`, `eval_agent`, `eval_ablate_ch`).
 *   Crucially, normal and ablated frozen evaluations share the EXACT same `eval_env`
 *   target-state sequence, isolating symbol transmission as the sole causal variable.
 *
 * SUPPORTS:
 * - Single-step interactive execution (`Sandbox` mode with logged interventions)
 * - Full deterministic generation / run execution (`Locked Experiment` mode)
 * - Multi-trial experimental suites with paired or unpaired seeds
 * - Bit-for-bit deterministic replay verification across stepping granularities
 */

import { blank, page, type Page } from './transmission/dictionary.ts';
import {
  createDirectTransferPopulation,
  createFreshPopulation,
  type Population,
} from './agents.ts';
import { applyPartialDeletion, prepareArchiveBundle, randomizeArchiveRecords } from './archives.ts';
import {
  aggregateSuiteResults,
  buildLearningCurve,
  computeAccuracy,
  computeChanceBaseline,
  computeConventionSimilarityAndDrift,
  computeLearningEfficiency,
  computeModalSymbols,
  computePairedContrasts,
  computeSymbolMeaningDistribution,
  isConverged,
} from './metrics.ts';
import { ObservationalSubsystem } from './observer.ts';
import { SeededPRNG } from './prng.ts';
import {
  ALL_CONDITIONS,
  EXPORT_SCHEMA_VERSION,
  SOFTWARE_VERSION,
  type ArchiveBundle,
  type ArchiveRecord,
  type ConfigAdvisory,
  type ConfigValidationResult,
  type ExperimentalCondition,
  type ExperimentSuiteConfig,
  type ExperimentSuiteResult,
  type ExperimentTrialResult,
  type GenerationMetrics,
  type InteractionObservation,
  type LearningCurvePoint,
  type ReproducibleExportBundle,
  type SignalVisualEvent,
  type SimulationConfig,
  type SimulationPhase,
  type SimulationSnapshot,
} from './types.ts';

/**
 * Thrown at the engine boundary (`PalimpsestSimulation`, `runLockedExperimentSuite`)
 * whenever a configuration violates documented bounds or invariants instead of
 * silently clamping invalid inputs.
 */
export class ConfigValidationError extends Error {
  public readonly errors: Record<string, string>;

  constructor(errors: Record<string, string>, message?: string) {
    const summary =
      message ??
      `Invalid simulation configuration: ${Object.entries(errors)
        .map(([k, v]) => `${k}: ${v}`)
        .join('; ')}`;
    super(summary);
    this.name = 'ConfigValidationError';
    this.errors = { ...errors };
  }
}

export const SUITE_MAX_TRIALS = 1000;
const VALID_CONDITION_SET: ReadonlySet<string> = new Set<ExperimentalCondition>(ALL_CONDITIONS);

export interface StepResult {
  readonly visualEvent: SignalVisualEvent | null;
  readonly generationCompleted: GenerationMetrics | null;
  readonly isComplete: boolean;
}

export const CONFIG_BOUNDS = {
  numStates: { min: 2, max: 8, integer: true },
  numSymbols: { min: 2, max: 8, integer: true },
  numSenders: { min: 1, max: 12, integer: true },
  numReceivers: { min: 1, max: 12, integer: true },
  generations: { min: 1, max: 20, integer: true },
  trainingStepsPerGen: { min: 20, max: 10000, integer: true },
  evaluationStepsPerGen: { min: 20, max: 4000, integer: true },
  archiveCapacity: { min: 10, max: 4000, integer: true },
  archiveExposureSteps: { min: 0, max: 4000, integer: true },
  archiveDeletionFraction: { min: 0, max: 1, integer: false },
  learningRate: { min: 0.005, max: 1.0, integer: false },
  archiveLearningRate: { min: 0.005, max: 1.0, integer: false },
  explorationRate: { min: 0, max: 1.0, integer: false },
  initialQValue: { min: 0, max: 1.0, integer: false },
} as const;

/**
 * Validate user-entered simulation parameters against documented engine bounds.
 *
 * INVARIANT: Any configuration that passes `validateConfig()` MUST survive
 * `sanitizeConfig()` unchanged — no silent clamping, integer truncation, or
 * 32-bit wraparound is allowed on accepted inputs.
 *
 * Returns per-field error messages instead of silently discarding invalid input.
 */
export function validateConfig(raw: SimulationConfig): ConfigValidationResult {
  const errors: Record<string, string> = {};

  if (typeof raw.recordRawObservations !== 'boolean') {
    errors.recordRawObservations = 'Recording must be a boolean.';
  }

  // NOTE: Mulberry32 consumes a 32-bit unsigned integer state; reject > 0xFFFFFFFF
  // so accepted seeds are never silently truncated by `>>> 0`.
  if (
    !Number.isFinite(raw.seed) ||
    !Number.isInteger(raw.seed) ||
    raw.seed < 1 ||
    raw.seed > 0xffffffff
  ) {
    errors.seed = 'Random seed must be a positive 32-bit integer (1 .. 4,294,967,295).';
  }

  if (raw.mode !== 'sandbox' && raw.mode !== 'locked_experiment') {
    errors.mode = 'Protocol mode must be "sandbox" or "locked_experiment".';
  }

  if (
    raw.condition !== 'no_archive' &&
    raw.condition !== 'authentic_archive' &&
    raw.condition !== 'randomized_archive' &&
    raw.condition !== 'unrelated_archive' &&
    raw.condition !== 'partial_deletion' &&
    raw.condition !== 'direct_state_transfer'
  ) {
    errors.condition = 'Unsupported experimental archive condition.';
  }

  if (raw.agentArchitecture !== 'tabular_q' && raw.agentArchitecture !== 'fixed_optimal_policy') {
    errors.agentArchitecture = 'Unsupported agent policy architecture.';
  }

  if (
    raw.archiveExposureMode !== 'fixed_updates' &&
    raw.archiveExposureMode !== 'single_pass'
  ) {
    errors.archiveExposureMode =
      'Archive exposure mode must be "fixed_updates" or "single_pass".';
  }

  for (const [key, spec] of Object.entries(CONFIG_BOUNDS)) {
    const val = raw[key as keyof typeof CONFIG_BOUNDS];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      errors[key] = `Must be a valid number between ${spec.min} and ${spec.max}.`;
    } else if (spec.integer && !Number.isInteger(val)) {
      errors[key] = `Must be a whole integer between ${spec.min} and ${spec.max}.`;
    } else if (val < spec.min || val > spec.max) {
      errors[key] = `Must be between ${spec.min} and ${spec.max}.`;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitized: sanitizeConfig(raw),
  };
}

/**
 * Return non-blocking regime advisory warnings for configurations that are
 * scientifically valid to run but prone to under-training, instability, or sparse archives.
 */
export function diagnoseConfig(config: SimulationConfig): ConfigAdvisory[] {
  const advisories: ConfigAdvisory[] = [];

  if (config.numStates >= 7 && config.trainingStepsPerGen < 3000) {
    advisories.push({
      code: 'large_state_short_training',
      field: 'trainingStepsPerGen',
      severity: 'warning',
      message: `With ${config.numStates} target states and ${config.trainingStepsPerGen} training steps/gen (< 3,000), populations are often under-trained and may not converge.`,
    });
  }

  if (config.initialQValue >= 0.95) {
    advisories.push({
      code: 'high_initial_q',
      field: 'initialQValue',
      severity: 'warning',
      message: `Initial Q-value (${config.initialQValue.toFixed(2)} >= 0.95) is strongly optimistic and can delay unlearning of mismatched conventions.`,
    });
  }

  if (config.learningRate >= 0.8) {
    advisories.push({
      code: 'high_learning_rate',
      field: 'learningRate',
      severity: 'warning',
      message: `High learning rate (${config.learningRate.toFixed(2)} >= 0.80) can cause Q-values to oscillate between competing symbol mappings.`,
    });
  }

  if (config.archiveCapacity < 20) {
    advisories.push({
      code: 'tiny_archive_capacity',
      field: 'archiveCapacity',
      severity: 'warning',
      message: `Small archive capacity (${config.archiveCapacity} < 20 records) may omit target states from ancestral records.`,
    });
  }

  if (config.numSymbols < config.numStates) {
    advisories.push({ code: 'limited_symbols', field: 'numSymbols', severity: 'warning',
      message: 'Some targets must share a symbol. Perfect one-symbol communication is impossible.' });
  }
  if (config.generations === 1 && config.condition !== 'no_archive') {
    advisories.push({ code: 'no_successor', field: 'generations', severity: 'warning',
      message: 'Add a second generation to observe inheritance.' });
  }
  if (config.condition === 'partial_deletion' && config.archiveDeletionFraction === 1) {
    advisories.push({ code: 'full_deletion', field: 'archiveDeletionFraction', severity: 'warning',
      message: 'No records survive complete deletion.' });
  }
  if (config.explorationRate >= 0.8 && config.agentArchitecture === 'tabular_q') {
    advisories.push({ code: 'high_exploration', field: 'explorationRate', severity: 'warning',
      message: 'At least 80% exploration can obscure a stable strategy during practice.' });
  }
  if (config.evaluationStepsPerGen < 100) {
    advisories.push({ code: 'few_tests', field: 'evaluationStepsPerGen', severity: 'warning',
      message: 'Fewer than 100 test rounds may give noisy accuracy estimates.' });
  }
  if (config.agentArchitecture === 'fixed_optimal_policy') {
    advisories.push({ code: 'fixed_policy', field: 'agentArchitecture', severity: 'warning',
      message: 'A predefined strategy tests communication, not learning.' });
  }
  if (config.condition === 'direct_state_transfer') {
    advisories.push({ code: 'direct_copy', field: 'condition', severity: 'warning',
      message: 'This control copies learned tables and bypasses learning from records.' });
  }
  if (config.archiveExposureSteps === 0 && !['no_archive', 'direct_state_transfer'].includes(config.condition)) {
    advisories.push({ code: 'no_exposure', field: 'archiveExposureSteps', severity: 'warning',
      message: 'No record updates will be applied.' });
  }
  return advisories;
}

/**
 * Validate and sanitize a SimulationConfig so parameters stay within safe bounds.
 */
export function sanitizeConfig(raw: SimulationConfig): SimulationConfig {
  const clampInt = (v: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.round(Number.isFinite(v) ? v : min)));
  const clampFloat = (v: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));

  return {
    ...raw,
    seed: SeededPRNG.normalizeSeed(raw.seed),
    numStates: clampInt(raw.numStates, 2, 8),
    numSymbols: clampInt(raw.numSymbols, 2, 8),
    numSenders: clampInt(raw.numSenders, 1, 12),
    numReceivers: clampInt(raw.numReceivers, 1, 12),
    generations: clampInt(raw.generations, 1, 20),
    trainingStepsPerGen: clampInt(raw.trainingStepsPerGen, 20, 10000),
    evaluationStepsPerGen: clampInt(raw.evaluationStepsPerGen, 20, 4000),
    archiveCapacity: clampInt(raw.archiveCapacity, 10, 4000),
    archiveExposureSteps: clampInt(raw.archiveExposureSteps, 0, 4000),
    archiveExposureMode:
      raw.archiveExposureMode === 'single_pass' ? 'single_pass' : 'fixed_updates',
    archiveDeletionFraction: clampFloat(raw.archiveDeletionFraction, 0, 1),
    learningRate: clampFloat(raw.learningRate, 0.005, 1.0),
    archiveLearningRate: clampFloat(raw.archiveLearningRate, 0.005, 1.0),
    explorationRate: clampFloat(raw.explorationRate, 0, 1.0),
    initialQValue: clampFloat(raw.initialQValue, 0, 1.0),
    recordRawObservations: raw.recordRawObservations === true,
  };
}

/**
 * Evaluate a frozen sender population communicating with a frozen receiver population.
 * Neither population mutates its Q-tables; exploration is forced to 0.
 * When ablated = true, the delivered symbol is replaced by a uniform random symbol,
 * empirically testing the information isolation invariant.
 */
export function evaluateFrozenPopulations(params: {
  senders: Population['senders'];
  receivers: Population['receivers'];
  numStates: number;
  numSymbols: number;
  steps: number;
  envRng: SeededPRNG;
  agentRng: SeededPRNG;
  ablationRng?: SeededPRNG;
  ablated: boolean;
  generation: number;
  startGlobalStep: number;
}): {
  accuracy: number;
  observations: InteractionObservation[];
} {
  const {
    senders,
    receivers,
    numStates,
    numSymbols,
    steps,
    envRng,
    agentRng,
    ablationRng,
    ablated,
    generation,
    startGlobalStep,
  } = params;

  const observations: InteractionObservation[] = [];
  let correct = 0;

  for (let i = 0; i < steps; i++) {
    const targetState = envRng.nextInt(numStates);
    const senderIdx = envRng.nextInt(senders.length);
    const receiverIdx = envRng.nextInt(receivers.length);
    const sender = senders[senderIdx]!;
    const receiver = receivers[receiverIdx]!;

    const transmittedSymbol = sender.selectSymbol(targetState, agentRng, 0, true);
    const deliveredSymbol =
      ablated && ablationRng ? ablationRng.nextInt(numSymbols) : transmittedSymbol;

    // INFORMATION ISOLATION: receiver receives ONLY deliveredSymbol.
    const receiverGuess = receiver.selectState(deliveredSymbol, agentRng, 0, true);
    const reward = receiverGuess === targetState ? 1 : 0;
    correct += reward;

    observations.push({
      globalStep: startGlobalStep + i,
      generation,
      generationStep: i + 1,
      phase: 'evaluation',
      senderId: sender.id,
      receiverId: receiver.id,
      senderIndex: senderIdx,
      receiverIndex: receiverIdx,
      targetState,
      transmittedSymbol,
      deliveredSymbol,
      receiverGuess,
      reward,
      ablated,
    });
  }

  return {
    accuracy: steps > 0 ? correct / steps : 0,
    observations,
  };
}

/**
 * Generate an authentic archive from an independent, unrelated population trained
 * under a separate derived seed with identical domain and training budget.
 */
function generateUnrelatedPopulationArchive(
  config: SimulationConfig,
  forGeneration: number,
): ArchiveRecord[] {
  const unrelatedSeed = SeededPRNG.deriveSeed(config.seed, 'unrelated_population', forGeneration);
  const unrelatedConfig: SimulationConfig = {
    ...config,
    seed: unrelatedSeed,
    generations: 1,
    condition: 'no_archive',
    mode: 'locked_experiment',
    recordRawObservations: false,
  };
  const sim = new PalimpsestSimulation(unrelatedConfig);
  sim.runToCompletion();
  return sim.getLastArchivedRecords();
}

export class PalimpsestSimulation {
  public readonly config: SimulationConfig;
  private readonly observer: ObservationalSubsystem;

  private population: Population;
  private founderPopulation: Population | null = null;
  private previousPopulation: Population | null = null;
  private founderMetrics: GenerationMetrics | null = null;
  private previousMetrics: GenerationMetrics | null = null;

  private globalStep = 0;
  private readonly dictionary: Page[] = [];
  private counts: number[][];
  private generation = 0;
  private generationStep = 0;
  private generationStartGlobalStep = 0;
  private phase: SimulationPhase = 'training';
  private isComplete = false;

  // Per-generation deterministic PRNG streams
  private envTrainRng: SeededPRNG;
  private agentTrainRng: SeededPRNG;
  private archiveExposeRng: SeededPRNG;

  // Active archive delivered to the current generation
  private activeArchive: ArchiveBundle | null = null;
  private archiveExposureIndex = 0;
  // Deletions can remove already-read records without undoing their updates.
  private singlePassCursor = 0;
  private shuffledArchiveOrder: number[] = [];
  private exposedArchiveRecordKeys = new Set<string>();

  // Current generation training telemetry & archive capture buffer
  private currentTrainingRewards: number[] = [];
  private currentArchiveBuffer: ArchiveRecord[] = [];
  private liveLearningCurve: LearningCurvePoint[] = [];
  private recentInteractions: SignalVisualEvent[] = [];
  private rollingWindowSum = 0;
  /** O(1) running sum of currentTrainingRewards to avoid O(N^2) re-summing during training. */
  private cumulativeRewardSum = 0;
  private readonly liveRollingWindow = 40;
  private readonly maxRecentInteractions = 24;

  constructor(rawConfig: SimulationConfig) {
    const validation = validateConfig(rawConfig);
    if (!validation.valid) {
      throw new ConfigValidationError(validation.errors);
    }
    this.config = { ...validation.sanitized };
    this.counts = blank(this.config.numStates, this.config.numSymbols);
    this.observer = new ObservationalSubsystem(this.config.recordRawObservations);

    this.population = createFreshPopulation({
      generation: 0,
      numSenders: this.config.numSenders,
      numReceivers: this.config.numReceivers,
      numStates: this.config.numStates,
      numSymbols: this.config.numSymbols,
      architecture: this.config.agentArchitecture,
      initialQValue: this.config.initialQValue,
    });

    this.envTrainRng = SeededPRNG.fromDerived(this.config.seed, 'env_train', 0);
    this.agentTrainRng = SeededPRNG.fromDerived(this.config.seed, 'agent_train', 0);
    this.archiveExposeRng = SeededPRNG.fromDerived(this.config.seed, 'archive_expose', 0);

    this.observer.registerGenealogyNode({
      generation: 0,
      parentGeneration: null,
      transmissionType: 'founder',
      archiveRecordsReceived: 0,
      archiveRecordsOriginal: 0,
      resetOccurred: true,
      evalAccuracy: null,
      normalizedMutualInformation: null,
      compatibilityWithPrev: null,
      semanticDriftStep: null,
      senderModalSymbols: [],
    });
  }

  /** Access live Population reference (read-only inspection / unit testing). */
  public getPopulation(): Population {
    return this.population;
  }

  public getPhase(): SimulationPhase {
    return this.phase;
  }

  public getIsComplete(): boolean {
    return this.isComplete;
  }

  public getLastArchivedRecords(): ArchiveRecord[] {
    return structuredClone(this.currentArchiveBuffer);
  }

  public getActiveArchive(): ArchiveBundle | null {
    return structuredClone(this.activeArchive);
  }

  public getCompletedGenerations(): GenerationMetrics[] {
    return this.observer.getCompletedGenerations();
  }

  public getRawObservations(): readonly InteractionObservation[] {
    return this.observer.getRawObservations();
  }

  /**
   * Advance the simulation by one atomic step (archive exposure step OR training step).
   * Automatically runs frozen evaluation and generational turnover at generation boundaries.
   */
  public step(): StepResult {
    if (this.isComplete) {
      return { visualEvent: null, generationCompleted: null, isComplete: true };
    }

    if (this.phase === 'archive_exposure') {
      const visualEvent = this.stepArchiveExposure();
      return {
        visualEvent,
        generationCompleted: null,
        isComplete: this.isComplete,
      };
    }

    if (this.phase === 'training') {
      const visualEvent = this.stepTraining();
      if (this.generationStep >= this.config.trainingStepsPerGen) {
        const metrics = this.finishCurrentGeneration();
        return {
          visualEvent,
          generationCompleted: metrics,
          isComplete: this.isComplete,
        };
      }
      return {
        visualEvent,
        generationCompleted: null,
        isComplete: this.isComplete,
      };
    }

    return { visualEvent: null, generationCompleted: null, isComplete: this.isComplete };
  }

  /**
   * Run N atomic steps and collect sampled visual events and completed generation records.
   * Non-finite, negative, or fractional counts are floored safely to a non-negative integer.
   */
  public stepMany(count: number, maxVisualEvents = 24): {
    visualEvents: SignalVisualEvent[];
    completedGenerations: GenerationMetrics[];
    isComplete: boolean;
  } {
    const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
    const safeMaxVisual = Number.isFinite(maxVisualEvents)
      ? Math.max(0, Math.floor(maxVisualEvents))
      : 0;
    const visualEvents: SignalVisualEvent[] = [];
    const completedGenerations: GenerationMetrics[] = [];
    const stride =
      safeMaxVisual > 0 && safeCount > safeMaxVisual
        ? Math.max(1, Math.floor(safeCount / safeMaxVisual))
        : 1;

    for (let i = 0; i < safeCount; i++) {
      if (this.isComplete) break;
      const res = this.step();
      if (res.visualEvent && safeMaxVisual > 0 && (i % stride === 0 || i === safeCount - 1)) {
        if (visualEvents.length < safeMaxVisual) {
          visualEvents.push(res.visualEvent);
        }
      }
      if (res.generationCompleted) {
        completedGenerations.push(res.generationCompleted);
      }
    }

    return { visualEvents, completedGenerations, isComplete: this.isComplete };
  }

  /** Advance until the current generation finishes its frozen evaluation. */
  public runCurrentGeneration(): GenerationMetrics | null {
    if (this.isComplete) return null;
    const startGen = this.generation;
    while (!this.isComplete && this.generation === startGen) {
      const res = this.step();
      if (res.generationCompleted) {
        return res.generationCompleted;
      }
    }
    return null;
  }

  /** Run all remaining generations to completion. */
  public runToCompletion(): GenerationMetrics[] {
    const completed: GenerationMetrics[] = [];
    while (!this.isComplete) {
      const res = this.step();
      if (res.generationCompleted) {
        completed.push(res.generationCompleted);
      }
    }
    return completed;
  }

  /**
   * Sandbox-only intervention: delete a fraction of the current archive buffer or active archive.
   */
  public interveneDeleteArchive(fraction: number): void {
    this.assertSandboxMode('delete_archive');
    if (this.isComplete) return;
    const phase = this.phase;
    const clamped = Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 0));
    const rng = SeededPRNG.fromDerived(
      this.config.seed,
      'intervention_delete',
      this.globalStep,
      this.observer.getInterventions().length,
    );

    if (this.phase === 'archive_exposure' && this.activeArchive && this.activeArchive.records.length > 0) {
      const { retained, actualDeletionFraction } = applyPartialDeletion(
        this.activeArchive.records,
        clamped,
        rng,
      );
      let newExposureBudget = this.activeArchive.exposureStepBudget;
      if (this.config.archiveExposureMode === 'single_pass') {
        const oldRecords = this.activeArchive.records;
        const positions = new Map(retained.map((record, i) => [record, i]));
        const nextOrder: number[] = [];
        let read = 0;
        this.shuffledArchiveOrder.forEach((index, i) => {
          const position = positions.get(oldRecords[index]!);
          if (position === undefined) return;
          nextOrder.push(position);
          if (i < this.singlePassCursor) read++;
        });
        this.singlePassCursor = read;
        this.shuffledArchiveOrder = nextOrder;
        newExposureBudget = Math.min(newExposureBudget, this.archiveExposureIndex + nextOrder.length - read);
      } else if (actualDeletionFraction > 0) {
        this.shuffledArchiveOrder = this.buildArchiveOrder(retained.length);
      }
      this.activeArchive = {
        ...this.activeArchive,
        retainedRecordCount: retained.length,
        exposureStepBudget: newExposureBudget,
        deletionFractionApplied: actualDeletionFraction,
        records: retained,
        metadataNote: `${this.activeArchive.metadataNote} [Sandbox deletion ${(actualDeletionFraction * 100).toFixed(0)}%]`,
      };
      if (retained.length === 0 || this.archiveExposureIndex >= newExposureBudget) {
        // NOTE: Advance generationStartGlobalStep so training learningCurve globalSteps
        // remain strictly monotonic after premature archive exhaustion.
        this.phase = 'training';
        this.generationStep = 0;
        this.generationStartGlobalStep = this.globalStep;
      }
    } else if (this.currentArchiveBuffer.length > 0) {
      const { retained } = applyPartialDeletion(this.currentArchiveBuffer, clamped, rng);
      this.currentArchiveBuffer = retained;
    }

    this.observer.recordIntervention({
      globalStep: this.globalStep,
      generation: this.generation,
      phase,
      action: 'delete_archive_fraction',
      details: {
        requestedFraction: clamped,
        remainingArchiveBuffer: phase === 'archive_exposure' ? this.activeArchive!.records.length : this.currentArchiveBuffer.length,
      },
    });
  }

  /**
   * Sandbox-only intervention: scramble symbol associations in the current archive buffer / active archive.
   */
  public interveneScrambleArchive(): void {
    this.assertSandboxMode('scramble_archive');
    if (this.isComplete) return;
    const rng = SeededPRNG.fromDerived(
      this.config.seed,
      'intervention_scramble',
      this.globalStep,
      this.observer.getInterventions().length,
    );

    if (this.phase === 'archive_exposure' && this.activeArchive && this.activeArchive.records.length > 0) {
      const scrambled = randomizeArchiveRecords(
        this.activeArchive.records,
        this.config.numSymbols,
        rng,
      );
      this.activeArchive = {
        ...this.activeArchive,
        records: scrambled,
        metadataNote: `${this.activeArchive.metadataNote} [Sandbox scrambled]`,
      };
    } else if (this.currentArchiveBuffer.length > 0) {
      this.currentArchiveBuffer = randomizeArchiveRecords(
        this.currentArchiveBuffer,
        this.config.numSymbols,
        rng,
      );
    }

    this.observer.recordIntervention({
      globalStep: this.globalStep,
      generation: this.generation,
      phase: this.phase,
      action: 'scramble_archive',
      details: {
        affectedRecords:
          this.phase === 'archive_exposure'
            ? (this.activeArchive?.records.length ?? 0)
            : this.currentArchiveBuffer.length,
      },
    });
  }

  /**
   * Sandbox-only intervention: trigger immediate frozen evaluation and generation turnover.
   */
  public interveneForceTurnover(): GenerationMetrics | null {
    this.assertSandboxMode('force_turnover');
    if (this.isComplete) return null;

    this.observer.recordIntervention({
      globalStep: this.globalStep,
      generation: this.generation,
      phase: this.phase,
      action: 'force_population_turnover',
      details: {
        // NOTE: Use currentTrainingRewards.length rather than generationStep, because
        // during archive_exposure generationStep tracks archive updates (0 training steps).
        trainingStepsCompleted: this.currentTrainingRewards.length,
      },
    });

    return this.finishCurrentGeneration();
  }

  /**
   * Produce an immutable UI/visualization snapshot without exposing mutable engine internals.
   */
  public getSnapshot(): SimulationSnapshot {
    const agents = [
      ...this.population.senders.map((s) => s.snapshot()),
      ...this.population.receivers.map((r) => r.snapshot()),
    ];

    const records = this.activeArchive?.records ?? [];
    const sampleCount = Math.min(records.length, 48);
    const recordStateSamples: number[] = [];
    const recordSymbolSamples: number[] = [];
    const recordRewardSamples: number[] = [];
    for (let i = 0; i < sampleCount; i++) {
      const idx = Math.floor((i * records.length) / sampleCount);
      const rec = records[idx]!;
      recordStateSamples.push(rec.state);
      recordSymbolSamples.push(rec.symbol);
      recordRewardSamples.push(rec.reward);
    }

    return {
      dictionary: structuredClone(this.dictionary),
      softwareVersion: SOFTWARE_VERSION,
      config: { ...this.config },
      globalStep: this.globalStep,
      generation: this.generation,
      generationStep: this.generationStep,
      phase: this.phase,
      isComplete: this.isComplete,
      agents,
      activeArchiveSummary: {
        conditionApplied: this.activeArchive ? this.activeArchive.conditionApplied : 'none',
        originalRecordCount: this.activeArchive ? this.activeArchive.originalRecordCount : 0,
        retainedRecordCount: this.activeArchive ? this.activeArchive.retainedRecordCount : 0,
        exposureStepBudget: this.activeArchive ? this.activeArchive.exposureStepBudget : 0,
        deletionFractionApplied: this.activeArchive
          ? this.activeArchive.deletionFractionApplied
          : 0,
        recordStateSamples,
        recordSymbolSamples,
        recordRewardSamples,
      },
      liveLearningCurve: structuredClone(this.liveLearningCurve),
      completedGenerations: this.observer.getCompletedGenerations(),
      genealogy: this.observer.getGenealogy(),
      interventions: this.observer.getInterventions(),
      recentInteractions: structuredClone(this.recentInteractions),
      rawObservationCount: this.observer.getRawObservationCount(),
      rawObservationsTruncated: this.observer.isRawObservationsTruncated(),
      rawObservationsDropped: this.observer.getRawObservationsDropped(),
    };
  }

  private pushRecentInteraction(ev: SignalVisualEvent): void {
    this.recentInteractions.push(ev);
    if (this.recentInteractions.length > this.maxRecentInteractions) {
      this.recentInteractions.shift();
    }
  }

  /**
   * Build a full reproducible JSON export bundle.
   */
  public buildExportBundle(suiteResult?: ExperimentSuiteResult | null): ReproducibleExportBundle {
    const finalAgents = [
      ...this.population.senders.map((s) => s.snapshot()),
      ...this.population.receivers.map((r) => r.snapshot()),
    ];
    return this.observer.buildExportBundle({
      config: this.config,
      finalAgents,
      suiteResult: suiteResult ?? null,
    });
  }

  private assertSandboxMode(action: string): void {
    if (this.config.mode !== 'sandbox') {
      throw new Error(
        `Intervention "${action}" is disabled in locked_experiment mode to preserve experimental validity.`,
      );
    }
  }

  private buildArchiveOrder(length: number): number[] {
    if (length === 0) return [];
    const base = Array.from({ length }, (_, i) => i);
    return this.archiveExposeRng.shuffle(base);
  }

  private stepArchiveExposure(): SignalVisualEvent | null {
    const archive = this.activeArchive;
    if (
      !archive ||
      archive.records.length === 0 ||
      this.archiveExposureIndex >= archive.exposureStepBudget
    ) {
      this.phase = 'training';
      this.generationStep = 0;
      this.generationStartGlobalStep = this.globalStep;
      return null;
    }

    if (this.shuffledArchiveOrder.length !== archive.records.length) {
      this.shuffledArchiveOrder = this.buildArchiveOrder(archive.records.length);
    }

    const singlePass = this.config.archiveExposureMode === 'single_pass';
    const orderPos = singlePass ? this.singlePassCursor++ : this.archiveExposureIndex % this.shuffledArchiveOrder.length;
    if (!singlePass && this.archiveExposureIndex > 0 && orderPos === 0) {
      this.shuffledArchiveOrder = this.buildArchiveOrder(archive.records.length);
    }

    const record = archive.records[this.shuffledArchiveOrder[orderPos]!]!;
    this.exposedArchiveRecordKeys.add(`${record.sourceGeneration}:${record.stepIndex}`);
    const senderIdx = this.archiveExposureIndex % this.population.senders.length;
    const receiverIdx = this.archiveExposureIndex % this.population.receivers.length;
    const sender = this.population.senders[senderIdx]!;
    const receiver = this.population.receivers[receiverIdx]!;

    sender.observeArchiveRecord(
      record.state,
      record.symbol,
      record.reward,
      this.config.archiveLearningRate,
    );
    receiver.observeArchiveRecord(
      record.symbol,
      record.receiverAction,
      record.reward,
      this.config.archiveLearningRate,
    );

    this.archiveExposureIndex += 1;
    this.generationStep = this.archiveExposureIndex;
    this.globalStep += 1;

    const visualEvent: SignalVisualEvent = {
      globalStep: this.globalStep,
      generation: this.generation,
      generationStep: this.generationStep,
      phase: 'archive_exposure',
      senderId: sender.id,
      receiverId: receiver.id,
      senderIndex: senderIdx,
      receiverIndex: receiverIdx,
      targetState: record.state,
      symbol: record.symbol,
      deliveredSymbol: record.symbol,
      receiverGuess: record.receiverAction,
      reward: record.reward,
      success: record.reward === 1,
      ablated: false,
      learningUpdated: this.config.agentArchitecture !== 'fixed_optimal_policy',
    };
    this.pushRecentInteraction(visualEvent);

    if (this.archiveExposureIndex >= archive.exposureStepBudget) {
      this.phase = 'training';
      this.generationStep = 0;
      this.generationStartGlobalStep = this.globalStep;
    }

    return visualEvent;
  }

  private stepTraining(): SignalVisualEvent {
    const targetState = this.envTrainRng.nextInt(this.config.numStates);
    const senderIdx = this.envTrainRng.nextInt(this.population.senders.length);
    const receiverIdx = this.envTrainRng.nextInt(this.population.receivers.length);

    const sender = this.population.senders[senderIdx]!;
    const receiver = this.population.receivers[receiverIdx]!;

    const transmittedSymbol = sender.selectSymbol(
      targetState,
      this.agentTrainRng,
      this.config.explorationRate,
      false,
    );

    // INFORMATION ISOLATION: receiver receives ONLY transmittedSymbol.
    const receiverGuess = receiver.selectState(
      transmittedSymbol,
      this.agentTrainRng,
      this.config.explorationRate,
      false,
    );

    const reward = receiverGuess === targetState ? 1 : 0;

    sender.update(targetState, transmittedSymbol, reward, this.config.learningRate);
    receiver.update(transmittedSymbol, receiverGuess, reward, this.config.learningRate);

    this.generationStep += 1;
    this.globalStep += 1;

    // Track training rewards and live rolling learning curve in O(1) per step
    this.currentTrainingRewards.push(reward);
    this.rollingWindowSum += reward;
    this.cumulativeRewardSum += reward;
    const len = this.currentTrainingRewards.length;
    if (len > this.liveRollingWindow) {
      this.rollingWindowSum -= this.currentTrainingRewards[len - 1 - this.liveRollingWindow]!;
    }
    const stride = Math.max(5, Math.floor(this.config.trainingStepsPerGen / 100));
    if (
      len === 1 ||
      len % stride === 0 ||
      len === this.config.trainingStepsPerGen
    ) {
      const winDenom = Math.min(len, this.liveRollingWindow);
      this.liveLearningCurve.push({
        generation: this.generation,
        step: len,
        globalStep: this.globalStep,
        rollingAccuracy: this.rollingWindowSum / winDenom,
        cumulativeAccuracy: this.cumulativeRewardSum / len,
      });
    }

    this.counts[targetState]![transmittedSymbol]!++;
    // Record into ring buffer for end-of-generation archive
    this.currentArchiveBuffer.push({
      sourceGeneration: this.generation,
      stepIndex: this.generationStep,
      state: targetState,
      symbol: transmittedSymbol,
      receiverAction: receiverGuess,
      reward,
    });
    if (this.currentArchiveBuffer.length > this.config.archiveCapacity) {
      this.currentArchiveBuffer.shift();
    }

    // Record into separate ground-truth observational subsystem
    this.observer.recordObservation({
      globalStep: this.globalStep,
      generation: this.generation,
      generationStep: this.generationStep,
      phase: 'training',
      senderId: sender.id,
      receiverId: receiver.id,
      senderIndex: senderIdx,
      receiverIndex: receiverIdx,
      targetState,
      transmittedSymbol,
      deliveredSymbol: transmittedSymbol,
      receiverGuess,
      reward,
      ablated: false,
    });

    const visualEvent: SignalVisualEvent = {
      globalStep: this.globalStep,
      generation: this.generation,
      generationStep: this.generationStep,
      phase: 'training',
      senderId: sender.id,
      receiverId: receiver.id,
      senderIndex: senderIdx,
      receiverIndex: receiverIdx,
      targetState,
      symbol: transmittedSymbol,
      deliveredSymbol: transmittedSymbol,
      receiverGuess,
      reward,
      success: reward === 1,
      ablated: false,
      learningUpdated: this.config.agentArchitecture !== 'fixed_optimal_policy',
    };
    this.pushRecentInteraction(visualEvent);
    return visualEvent;
  }

  private finishCurrentGeneration(): GenerationMetrics {
    this.phase = 'evaluation';

    // 1. Frozen standard evaluation
    const stdEnvRng = SeededPRNG.fromDerived(this.config.seed, 'eval_env', this.generation);
    const stdAgentRng = SeededPRNG.fromDerived(this.config.seed, 'eval_agent', this.generation);
    const stdEval = evaluateFrozenPopulations({
      senders: this.population.senders,
      receivers: this.population.receivers,
      numStates: this.config.numStates,
      numSymbols: this.config.numSymbols,
      steps: this.config.evaluationStepsPerGen,
      envRng: stdEnvRng,
      agentRng: stdAgentRng,
      ablated: false,
      generation: this.generation,
      startGlobalStep: this.globalStep,
    });

    for (const obs of stdEval.observations) {
      this.observer.recordObservation(obs);
    }

    // 2. Frozen communication ablation evaluation (identical env sequence, random channel symbol)
    const ablEnvRng = SeededPRNG.fromDerived(this.config.seed, 'eval_env', this.generation);
    const ablAgentRng = SeededPRNG.fromDerived(this.config.seed, 'eval_agent_abl', this.generation);
    const ablChannelRng = SeededPRNG.fromDerived(this.config.seed, 'eval_ablate_ch', this.generation);
    const ablEval = evaluateFrozenPopulations({
      senders: this.population.senders,
      receivers: this.population.receivers,
      numStates: this.config.numStates,
      numSymbols: this.config.numSymbols,
      steps: this.config.evaluationStepsPerGen,
      envRng: ablEnvRng,
      agentRng: ablAgentRng,
      ablationRng: ablChannelRng,
      ablated: true,
      generation: this.generation,
      startGlobalStep: this.globalStep,
    });

    for (const obs of ablEval.observations) {
      this.observer.recordObservation(obs);
    }

    // 3. Distributions, MI, and learning efficiency
    const distribution = computeSymbolMeaningDistribution(
      stdEval.observations,
      this.config.numStates,
      this.config.numSymbols,
    );
    const senderModalSymbols = computeModalSymbols(
      distribution.conditionalSymbolGivenState,
      distribution.stateCounts,
    );
    const efficiency = computeLearningEfficiency(
      this.currentTrainingRewards,
      this.config.numStates,
    );
    const learningCurve = buildLearningCurve(
      this.currentTrainingRewards,
      this.generation,
      this.generationStartGlobalStep,
      40,
      Math.max(5, Math.floor(this.config.trainingStepsPerGen / 60)),
    );

    // 4. Cross-population compatibility & ancestral convention similarity / semantic drift
    let compatibilityWithPrev: number | null = null;
    let compatibilityWithFounder: number | null = null;
    let ancestralSimilarityPrev: number | null = null;
    let ancestralSimilarityFounder: number | null = null;
    let argmaxAgreementPrev: number | null = null;
    let argmaxAgreementFounder: number | null = null;
    let semanticDriftStep: number | null = null;
    let semanticDriftCumulative: number | null = null;
    let statesComparedPrev: number | null = null;
    let statesComparedFounder: number | null = null;

    if (this.previousPopulation && this.previousMetrics) {
      compatibilityWithPrev = this.computeBidirectionalCompatibility(
        this.population,
        this.previousPopulation,
        'compat_prev',
      );
      const prevComp = computeConventionSimilarityAndDrift(
        distribution.conditionalSymbolGivenState,
        this.previousMetrics.distribution.conditionalSymbolGivenState,
        distribution.stateCounts,
        this.previousMetrics.distribution.stateCounts,
      );
      ancestralSimilarityPrev = prevComp.similarity;
      semanticDriftStep = prevComp.drift;
      argmaxAgreementPrev = prevComp.argmaxAgreement;
      statesComparedPrev = prevComp.statesCompared;
    }

    if (this.founderPopulation && this.founderMetrics) {
      compatibilityWithFounder = this.computeBidirectionalCompatibility(
        this.population,
        this.founderPopulation,
        'compat_founder',
      );
      const founderComp = computeConventionSimilarityAndDrift(
        distribution.conditionalSymbolGivenState,
        this.founderMetrics.distribution.conditionalSymbolGivenState,
        distribution.stateCounts,
        this.founderMetrics.distribution.stateCounts,
      );
      ancestralSimilarityFounder = founderComp.similarity;
      semanticDriftCumulative = founderComp.drift;
      argmaxAgreementFounder = founderComp.argmaxAgreement;
      statesComparedFounder = founderComp.statesCompared;
    }

    const evalAccuracy = computeAccuracy(stdEval.observations);
    const ablatedAccuracy = computeAccuracy(ablEval.observations);
    const uniqueArchiveRecordsExposed = this.exposedArchiveRecordKeys.size;
    const archiveReplayFactor =
      uniqueArchiveRecordsExposed > 0
        ? this.archiveExposureIndex / uniqueArchiveRecordsExposed
        : 0;
    const converged = isConverged(
      evalAccuracy,
      this.config.numStates,
      this.config.numSymbols,
    );

    const metrics: GenerationMetrics = {
      generation: this.generation,
      condition: this.config.condition,
      chanceBaseline: computeChanceBaseline(this.config.numStates),
      evalAccuracy,
      evalSampleCount: stdEval.observations.length,
      ablatedAccuracy,
      ablationDelta: evalAccuracy - ablatedAccuracy,
      trainingMeanAccuracy: efficiency.trainingMeanAccuracy,
      earlyTrainingAccuracy: efficiency.earlyTrainingAccuracy,
      learningEfficiencyAUC: efficiency.learningEfficiencyAUC,
      stepsToCriterion: efficiency.stepsToCriterion,
      criterionThreshold: efficiency.criterionThreshold,
      mutualInformationBits: distribution.mutualInformationBits,
      normalizedMutualInformation: distribution.normalizedMutualInformation,
      symbolEntropyBits: distribution.symbolEntropyBits,
      stateEntropyBits: distribution.stateEntropyBits,
      compatibilityWithPrev,
      compatibilityWithFounder,
      ancestralSimilarityPrev,
      ancestralSimilarityFounder,
      argmaxAgreementPrev,
      argmaxAgreementFounder,
      semanticDriftStep,
      semanticDriftCumulative,
      statesComparedPrev,
      statesComparedFounder,
      archiveRecordCount: this.activeArchive ? this.activeArchive.retainedRecordCount : 0,
      archiveExposureApplied: this.archiveExposureIndex,
      uniqueArchiveRecordsExposed,
      archiveReplayFactor,
      converged,
      distribution,
      senderModalSymbols,
      learningCurve,
    };

    this.dictionary.push(
      page(this.population, this.counts, this.activeArchive?.records ?? [], this.currentArchiveBuffer),
    );
    this.counts = blank(this.config.numStates, this.config.numSymbols);
    this.observer.recordGenerationMetrics(metrics);

    // Save references for next generation comparisons
    if (this.generation === 0) {
      this.founderPopulation = this.population;
      this.founderMetrics = metrics;
    }
    this.previousPopulation = this.population;
    this.previousMetrics = metrics;

    // Transition to next generation or mark complete
    if (this.generation + 1 >= this.config.generations) {
      this.phase = 'complete';
      this.isComplete = true;
    } else {
      this.transitionToNextGeneration();
    }

    return metrics;
  }

  private computeBidirectionalCompatibility(
    popA: Population,
    popB: Population,
    label: string,
  ): number {
    const steps = this.config.evaluationStepsPerGen;
    const ab = evaluateFrozenPopulations({
      senders: popA.senders,
      receivers: popB.receivers,
      numStates: this.config.numStates,
      numSymbols: this.config.numSymbols,
      steps,
      envRng: SeededPRNG.fromDerived(this.config.seed, `${label}_ab_env`, this.generation),
      agentRng: SeededPRNG.fromDerived(this.config.seed, `${label}_ab_agent`, this.generation),
      ablated: false,
      generation: this.generation,
      startGlobalStep: this.globalStep,
    });

    const ba = evaluateFrozenPopulations({
      senders: popB.senders,
      receivers: popA.receivers,
      numStates: this.config.numStates,
      numSymbols: this.config.numSymbols,
      steps,
      envRng: SeededPRNG.fromDerived(this.config.seed, `${label}_ba_env`, this.generation),
      agentRng: SeededPRNG.fromDerived(this.config.seed, `${label}_ba_agent`, this.generation),
      ablated: false,
      generation: this.generation,
      startGlobalStep: this.globalStep,
    });

    return 0.5 * (ab.accuracy + ba.accuracy);
  }

  private transitionToNextGeneration(): void {
    const parentGen = this.generation;
    const nextGen = parentGen + 1;
    const parentArchive = this.currentArchiveBuffer.slice();

    const archivePrepRng = SeededPRNG.fromDerived(this.config.seed, 'archive_prep', nextGen);
    let unrelatedRecords: ArchiveRecord[] | undefined;
    if (this.config.condition === 'unrelated_archive') {
      unrelatedRecords = generateUnrelatedPopulationArchive(this.config, nextGen);
    }

    this.activeArchive = prepareArchiveBundle({
      condition: this.config.condition,
      config: this.config,
      sourceGeneration: parentGen,
      authenticRecords: parentArchive,
      unrelatedRecords,
      rng: archivePrepRng,
    });

    // Population replacement: complete learned-state reset EXCEPT under direct_state_transfer
    const resetOccurred = this.config.condition !== 'direct_state_transfer';
    if (resetOccurred) {
      this.population = createFreshPopulation({
        generation: nextGen,
        numSenders: this.config.numSenders,
        numReceivers: this.config.numReceivers,
        numStates: this.config.numStates,
        numSymbols: this.config.numSymbols,
        architecture: this.config.agentArchitecture,
        initialQValue: this.config.initialQValue,
      });
    } else {
      this.population = createDirectTransferPopulation(
        this.population,
        nextGen,
        this.config.initialQValue,
      );
    }

    this.generation = nextGen;
    this.generationStep = 0;
    this.archiveExposureIndex = 0;
    this.singlePassCursor = 0;
    this.exposedArchiveRecordKeys.clear();
    this.currentTrainingRewards = [];
    this.currentArchiveBuffer = [];
    this.rollingWindowSum = 0;
    this.cumulativeRewardSum = 0;

    // Initialize deterministic per-generation PRNG streams
    this.envTrainRng = SeededPRNG.fromDerived(this.config.seed, 'env_train', nextGen);
    this.agentTrainRng = SeededPRNG.fromDerived(this.config.seed, 'agent_train', nextGen);
    this.archiveExposeRng = SeededPRNG.fromDerived(this.config.seed, 'archive_expose', nextGen);
    this.shuffledArchiveOrder = this.buildArchiveOrder(this.activeArchive.records.length);

    this.observer.registerGenealogyNode({
      generation: nextGen,
      parentGeneration: parentGen,
      transmissionType: this.config.condition,
      archiveRecordsReceived: this.activeArchive.retainedRecordCount,
      archiveRecordsOriginal: this.activeArchive.originalRecordCount,
      resetOccurred,
      evalAccuracy: null,
      normalizedMutualInformation: null,
      compatibilityWithPrev: null,
      semanticDriftStep: null,
      senderModalSymbols: [],
    });

    if (this.activeArchive.records.length > 0 && this.activeArchive.exposureStepBudget > 0) {
      this.phase = 'archive_exposure';
    } else {
      this.phase = 'training';
      this.generationStartGlobalStep = this.globalStep;
    }
  }
}

/**
 * Run a locked multi-trial experimental suite across selected conditions.
 * When pairedSeeds = true, trial `t` shares the exact same derived trial seed across
 * all conditions, guaranteeing identical Generation-0 founders and identical live
 * environmental sequences across conditions.
 */
export function runLockedExperimentSuite(
  suiteConfig: ExperimentSuiteConfig,
  onProgress?: (completedTrials: number, totalTrials: number, label: string) => void,
): ExperimentSuiteResult {
  // Snapshot before validation so progress callbacks cannot change the design.
  suiteConfig = structuredClone(suiteConfig);
  const suiteErrors: Record<string, string> = {};
  if (typeof suiteConfig.pairedSeeds !== 'boolean') {
    suiteErrors.pairedSeeds = 'Paired seeds must be a boolean.';
  }

  const baseCheck = validateConfig(suiteConfig.baseConfig);
  if (!baseCheck.valid) {
    for (const [k, v] of Object.entries(baseCheck.errors)) {
      suiteErrors[`baseConfig.${k}`] = v;
    }
  }

  if (
    !Number.isFinite(suiteConfig.baseSeed) ||
    !Number.isInteger(suiteConfig.baseSeed) ||
    suiteConfig.baseSeed < 1 ||
    suiteConfig.baseSeed > 0xffffffff
  ) {
    suiteErrors.baseSeed = 'Suite baseSeed must be a positive 32-bit integer (1 .. 4,294,967,295).';
  }

  if (
    !Number.isFinite(suiteConfig.trialsPerCondition) ||
    !Number.isInteger(suiteConfig.trialsPerCondition) ||
    suiteConfig.trialsPerCondition < 1 ||
    suiteConfig.trialsPerCondition > SUITE_MAX_TRIALS
  ) {
    suiteErrors.trialsPerCondition = `trialsPerCondition must be an integer between 1 and ${SUITE_MAX_TRIALS}.`;
  }

  if (!Array.isArray(suiteConfig.conditions) || suiteConfig.conditions.length === 0) {
    suiteErrors.conditions = 'Suite must specify at least one experimental condition.';
  } else {
    const seen = new Set<string>();
    for (const cond of suiteConfig.conditions) {
      if (!VALID_CONDITION_SET.has(cond)) {
        suiteErrors.conditions = `Invalid experimental condition: "${String(cond)}".`;
        break;
      }
      if (seen.has(cond)) {
        suiteErrors.conditions = `Duplicate experimental condition: "${cond}".`;
        break;
      }
      seen.add(cond);
    }
  }

  if (Object.keys(suiteErrors).length > 0) {
    throw new ConfigValidationError(suiteErrors);
  }

  const trials: ExperimentTrialResult[] = [];
  const totalTrials = suiteConfig.conditions.length * suiteConfig.trialsPerCondition;
  let completed = 0;

  for (let t = 0; t < suiteConfig.trialsPerCondition; t++) {
    const pairedSeed = SeededPRNG.deriveSeed(suiteConfig.baseSeed, 'suite_trial', t);

    for (let cIdx = 0; cIdx < suiteConfig.conditions.length; cIdx++) {
      const condition = suiteConfig.conditions[cIdx]!;
      const trialSeed = suiteConfig.pairedSeeds
        ? pairedSeed
        : SeededPRNG.deriveSeed(suiteConfig.baseSeed, 'suite_trial_unpaired', t, cIdx);

      const trialConfig: SimulationConfig = {
        ...suiteConfig.baseConfig,
        seed: trialSeed,
        condition,
        mode: 'locked_experiment',
        recordRawObservations: false,
      };

      const sim = new PalimpsestSimulation(trialConfig);
      const generations = sim.runToCompletion();
      const finalGen = generations.length > 0 ? generations[generations.length - 1]! : null;
      trials.push({
        trialIndex: t,
        seed: trialSeed,
        condition,
        converged: finalGen ? finalGen.converged : false,
        generations,
      });

      completed += 1;
      onProgress?.(completed, totalTrials, `Trial ${t + 1}/${suiteConfig.trialsPerCondition} · ${condition}`);
    }
  }

  const aggregates = aggregateSuiteResults(suiteConfig.conditions, trials);
  const contrasts = computePairedContrasts({
    conditions: suiteConfig.conditions,
    trials,
    pairedSeeds: suiteConfig.pairedSeeds,
    baseSeed: suiteConfig.baseSeed,
  });

  return {
    softwareVersion: SOFTWARE_VERSION,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    suiteConfig,
    trials,
    aggregates,
    contrasts,
  };
}

/**
 * Verify bit-for-bit deterministic replay from the same configuration and seed.
 */
export function verifyDeterministicReplay(config: SimulationConfig): {
  identical: boolean;
  mismatchReason: string | null;
  generationsChecked: number;
} {
  const runA = new PalimpsestSimulation({ ...config, mode: 'locked_experiment' });
  const runB = new PalimpsestSimulation({ ...config, mode: 'locked_experiment' });

  const gensA = runA.runToCompletion();
  const gensB = runB.runToCompletion();

  if (gensA.length !== gensB.length) {
    return {
      identical: false,
      mismatchReason: `Generation count mismatch: ${gensA.length} vs ${gensB.length}`,
      generationsChecked: Math.min(gensA.length, gensB.length),
    };
  }

  const jsonA = JSON.stringify(gensA);
  const jsonB = JSON.stringify(gensB);
  if (jsonA !== jsonB) {
    return {
      identical: false,
      mismatchReason: 'Generation metrics diverged between independent replays.',
      generationsChecked: gensA.length,
    };
  }

  const snapA = JSON.stringify(runA.getSnapshot().agents);
  const snapB = JSON.stringify(runB.getSnapshot().agents);
  if (snapA !== snapB) {
    return {
      identical: false,
      mismatchReason: 'Final agent Q-tables diverged between independent replays.',
      generationsChecked: gensA.length,
    };
  }

  return {
    identical: true,
    mismatchReason: null,
    generationsChecked: gensA.length,
  };
}
