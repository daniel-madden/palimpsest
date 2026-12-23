/**
 * PALIMPSEST — Guided Experiment Presets & Two Differentiated Demonstrations
 *
 * Includes:
 * - Demo A: Known Working Communication (explicitly labeled Fixed-Policy Positive Control)
 * - Experiment 01 / Demo B: First Contact (Learning From Scratch — pilot-calibrated 1S × 1R)
 * - Experiment 02: Radio Silence (Communication Ablation)
 * - Experiment 03: Ancestral Memory (Authentic Archive vs. Reset & Direct Transfer)
 * - Experiment 04: Shattered Archives (Authentic vs. Randomized & Partial Deletion)
 * - Experiment 05: Custom Laboratory (Full configurable researcher environment)
 */

import {
  DEFAULT_CONFIG,
  type ExperimentalCondition,
  type ExperimentSuiteConfig,
  type GenerationMetrics,
  type SimulationConfig,
} from '../engine/types.ts';
import type { SimulationSpeed } from '../worker/protocol.ts';
import type { IconName } from './icons.ts';

export type PresetId =
  | 'demo_working_comm'
  | 'first_contact'
  | 'radio_silence'
  | 'ancestral_memory'
  | 'shattered_archives'
  | 'custom_lab';

export interface ExperimentPreset {
  readonly id: PresetId;
  readonly code: string;
  readonly title: string;
  readonly shortTitle: string;
  readonly badge?: string;
  readonly icon: IconName;
  readonly defaultSpeed: SimulationSpeed;
  readonly researchQuestion: string;
  readonly summary: string;
  readonly objective: string;
  readonly expectedObservations: string;
  readonly nextPresetId: PresetId | null;
  readonly config: SimulationConfig;
  readonly comparisonSuite?: {
    readonly buttonLabel: string;
    readonly description: string;
    readonly conditions: ExperimentalCondition[];
    readonly trialsPerCondition: number;
  };
}

export const EXPERIMENT_PRESETS: readonly ExperimentPreset[] = [
  {
    id: 'first_contact',
    code: 'Experiment 01',
    title: 'First Contact',
    shortTitle: 'First Contact',
    badge: 'Learning From Scratch',
    icon: 'contact',
    defaultSpeed: 'normal',
    researchQuestion:
      'Can untrained artificial agents learn to communicate without being assigned a predefined language?',
    summary:
      'One untrained sender and one untrained receiver start with neutral lookup tables and attempt to coordinate over 4 world states using 4 arbitrary symbols.',
    objective:
      'Observe whether simple reinforcement (+1 for matches, 0 for misses) enables emergent coordination above the 25% random chance baseline.',
    expectedObservations:
      'Initial interactions typically fluctuate near 25% chance. Over 400 pilot-calibrated interactions, agents often converge on shared mappings—though failure or partial convergence remains a valid outcome under some seeds.',
    nextPresetId: 'radio_silence',
    config: {
      ...DEFAULT_CONFIG,
      seed: 1988,
      mode: 'sandbox',
      condition: 'no_archive',
      agentArchitecture: 'tabular_q',
      numStates: 4,
      numSymbols: 4,
      numSenders: 1,
      numReceivers: 1,
      generations: 1,
      trainingStepsPerGen: 400,
      evaluationStepsPerGen: 200,
      archiveCapacity: 120,
      archiveExposureSteps: 0,
      learningRate: 0.25,
      archiveLearningRate: 0.25,
      explorationRate: 0.12,
    },
  },
  {
    id: 'demo_working_comm',
    code: 'Positive Control',
    title: 'Known Working Communication',
    shortTitle: 'Fixed-Policy Control',
    badge: 'Fixed-Policy +Control',
    icon: 'check',
    defaultSpeed: 'slow',
    researchQuestion:
      'What does reliable sender–receiver signaling look like when a valid code is already established?',
    summary:
      'A predefined fixed-policy positive control (not emergent learning). One sender and one receiver use a fixed one-to-one mapping so you can observe the 8-step signaling cycle clearly.',
    objective:
      'Establish a baseline visual reference of working discrete communication (100% accuracy under normal channel conditions, dropping to ~25% chance under ablation).',
    expectedObservations:
      'Every normal interaction matches (S0→α→S0, S1→β→S1, S2→γ→S2, S3→δ→S3). During frozen evaluation, normal accuracy is 100.0% while ablated accuracy drops to ~25% chance.',
    nextPresetId: 'first_contact',
    config: {
      ...DEFAULT_CONFIG,
      seed: 1988,
      mode: 'sandbox',
      condition: 'no_archive',
      agentArchitecture: 'fixed_optimal_policy',
      numStates: 4,
      numSymbols: 4,
      numSenders: 1,
      numReceivers: 1,
      generations: 1,
      trainingStepsPerGen: 40,
      evaluationStepsPerGen: 200,
      archiveCapacity: 40,
      archiveExposureSteps: 0,
      learningRate: 0.2,
      archiveLearningRate: 0.2,
      explorationRate: 0.0,
    },
  },
  {
    id: 'radio_silence',
    code: 'Experiment 02',
    title: 'Radio Silence',
    shortTitle: 'Radio Silence',
    badge: 'Ablation Control',
    icon: 'radio',
    defaultSpeed: 'fast',
    researchQuestion:
      'Is communication actually responsible for successful coordination?',
    summary:
      'Agents train normally, then undergo two frozen tests without retraining: intact symbol transmission vs. communication ablation (replacing delivered symbols with uniform random symbols).',
    objective:
      'Test causally whether the receiver relies on transmitted symbols rather than any hidden information leakage.',
    expectedObservations:
      'If coordination depends on the channel, frozen accuracy should be high under normal delivery and collapse near the 25% chance baseline under channel ablation.',
    nextPresetId: 'ancestral_memory',
    config: {
      ...DEFAULT_CONFIG,
      seed: 2042,
      mode: 'sandbox',
      condition: 'no_archive',
      agentArchitecture: 'tabular_q',
      numStates: 4,
      numSymbols: 4,
      numSenders: 2,
      numReceivers: 2,
      generations: 1,
      trainingStepsPerGen: 900,
      evaluationStepsPerGen: 400,
      archiveCapacity: 200,
      archiveExposureSteps: 0,
      learningRate: 0.22,
      archiveLearningRate: 0.22,
      explorationRate: 0.1,
    },
  },
  {
    id: 'ancestral_memory',
    code: 'Experiment 03',
    title: 'Ancestral Memory',
    shortTitle: 'Ancestral Memory',
    badge: 'Archive Inheritance',
    icon: 'archive',
    defaultSpeed: 'fast',
    researchQuestion:
      'Can information produced by an earlier population influence the behavior of newly initialized agents?',
    summary:
      'After each generation finishes, agents are replaced and their Q-tables are wiped clean. New agents then observe an authentic archive of past interactions before live training.',
    objective:
      'Measure whether archive exposure changes descendant learning speed, compatibility, or convention similarity—distinct from direct internal-state transfer.',
    expectedObservations:
      'Compare Authentic Archive against No Archive (blank reset baseline) and Direct State Transfer (positive control). Outcomes depend on population size, exposure budget, and seed.',
    nextPresetId: 'shattered_archives',
    config: {
      ...DEFAULT_CONFIG,
      seed: 1988,
      mode: 'sandbox',
      condition: 'authentic_archive',
      agentArchitecture: 'tabular_q',
      numStates: 4,
      numSymbols: 4,
      numSenders: 2,
      numReceivers: 2,
      generations: 3,
      trainingStepsPerGen: 800,
      evaluationStepsPerGen: 300,
      archiveCapacity: 200,
      archiveExposureSteps: 200,
      learningRate: 0.2,
      archiveLearningRate: 0.2,
      explorationRate: 0.12,
    },
    comparisonSuite: {
      buttonLabel: 'Compare Authentic vs. No Archive & Direct Transfer',
      description:
        'Runs paired-seed locked trials comparing de novo reset (no archive), authentic archive exposure, and direct learned-state transfer (positive control).',
      conditions: ['no_archive', 'authentic_archive', 'direct_state_transfer'],
      trialsPerCondition: 3,
    },
  },
  {
    id: 'shattered_archives',
    code: 'Experiment 04',
    title: 'Shattered Archives',
    shortTitle: 'Shattered Archives',
    badge: 'Archive Perturbation',
    icon: 'shattered',
    defaultSpeed: 'fast',
    researchQuestion:
      'How does altering or removing historical information affect subsequent learning?',
    summary:
      'Half of each generation’s archived records are deleted before descendants read the archive, and can be compared against intact and scrambled-symbol matched-exposure controls.',
    objective:
      'Investigate how record erasure or destroyed signal-meaning associations affect early accuracy, semantic drift, and convergence without presuming a specific result.',
    expectedObservations:
      'Partial deletion may retain partial convention bias, delay convergence, or show little effect; randomized symbols test matched exposure with near-zero mutual information.',
    nextPresetId: 'custom_lab',
    config: {
      ...DEFAULT_CONFIG,
      seed: 3141,
      mode: 'sandbox',
      condition: 'partial_deletion',
      agentArchitecture: 'tabular_q',
      numStates: 4,
      numSymbols: 4,
      numSenders: 2,
      numReceivers: 2,
      generations: 3,
      trainingStepsPerGen: 800,
      evaluationStepsPerGen: 300,
      archiveCapacity: 200,
      archiveExposureSteps: 200,
      archiveDeletionFraction: 0.5,
      learningRate: 0.2,
      archiveLearningRate: 0.2,
      explorationRate: 0.12,
    },
    comparisonSuite: {
      buttonLabel: 'Compare Authentic vs. Randomized & 50% Deleted',
      description:
        'Runs paired-seed locked trials comparing intact ancestral records, matched-exposure randomized symbols, and 50% archive deletion.',
      conditions: ['authentic_archive', 'randomized_archive', 'partial_deletion'],
      trialsPerCondition: 3,
    },
  },
  {
    id: 'custom_lab',
    code: 'Experiment 05',
    title: 'Custom Laboratory',
    shortTitle: 'Custom Laboratory',
    badge: 'Full Controls',
    icon: 'sliders',
    defaultSpeed: 'fast',
    researchQuestion:
      'Design and execute custom controlled or exploratory computational signaling experiments.',
    summary:
      'Full access to all six inheritance conditions, random seeds, population dimensions, training/evaluation budgets, sandbox interventions, and multi-trial locked suites.',
    objective:
      'Configure custom hypotheses, separate exploratory sandbox perturbations from locked reproducible runs, and verify bit-for-bit deterministic replay.',
    expectedObservations:
      'Outcomes depend on your chosen parameters and random seeds. Use locked multi-trial suites with paired seeds to evaluate consistency across independent trials.',
    nextPresetId: null,
    config: {
      ...DEFAULT_CONFIG,
    },
    comparisonSuite: {
      buttonLabel: 'Run 6-Condition Locked Suite',
      description:
        'Executes paired-seed locked trials across all selected inheritance conditions.',
      conditions: [
        'no_archive',
        'authentic_archive',
        'randomized_archive',
        'unrelated_archive',
        'partial_deletion',
        'direct_state_transfer',
      ],
      trialsPerCondition: 3,
    },
  },
];

export function getPresetById(id: PresetId): ExperimentPreset {
  return EXPERIMENT_PRESETS.find((p) => p.id === id) ?? EXPERIMENT_PRESETS[0]!;
}

export function buildPresetSuiteConfig(
  preset: ExperimentPreset,
  currentConfig: SimulationConfig,
  overrideTrials?: number,
  overrideConditions?: ExperimentalCondition[],
  pairedSeeds = true,
): ExperimentSuiteConfig {
  const conditions =
    overrideConditions && overrideConditions.length > 0
      ? overrideConditions
      : preset.comparisonSuite?.conditions ?? ['no_archive', 'authentic_archive'];
  const rawTrials =
    overrideTrials !== undefined && Number.isFinite(overrideTrials)
      ? overrideTrials
      : preset.comparisonSuite?.trialsPerCondition ?? 3;
  // Clamp trials/condition to [1, 25] so zero/negative or runaway inputs cannot hang execution
  const trialsPerCondition = Math.min(25, Math.max(1, Math.round(rawTrials)));

  return {
    baseSeed: currentConfig.seed,
    trialsPerCondition,
    pairedSeeds,
    conditions,
    baseConfig: {
      ...currentConfig,
      mode: 'locked_experiment',
    },
  };
}

/**
 * Generate proportionate, non-presumptive plain-language interpretation of
 * completed single-run metrics (distinguishing fixed-policy controls from
 * emergent learning and never claiming statistical significance on N=1 trials).
 */
export function interpretCompletedRun(
  preset: ExperimentPreset,
  generations: readonly GenerationMetrics[],
  architecture?: SimulationConfig['agentArchitecture'],
): {
  headline: string;
  summary: string;
  guidance: string;
  limitations: string;
} {
  if (generations.length === 0) {
    return {
      headline: 'No evaluation data yet',
      summary: 'Run the experiment to completion to inspect measured results.',
      guidance: 'Use Play or Step in the bottom transport bar to begin.',
      limitations: 'No observations have been recorded.',
    };
  }

  const last = generations[generations.length - 1]!;
  const chancePct = (last.chanceBaseline * 100).toFixed(1);
  const accPct = (last.evalAccuracy * 100).toFixed(1);
  const ablPct = (last.ablatedAccuracy * 100).toFixed(1);
  const marginAboveChance = last.evalAccuracy - last.chanceBaseline;
  // NOTE: Prefer actual run architecture over preset default so switching a preset
  // from fixed_optimal_policy to tabular_q is never misclassified as a fixed control.
  const effectiveArchitecture = architecture ?? preset.config.agentArchitecture;
  const isFixed = effectiveArchitecture === 'fixed_optimal_policy';

  let headline: string;
  let summary: string;

  if (isFixed) {
    headline = 'Fixed-policy positive control verified';
    summary = `Using a predefined strategy (not emergent learning), frozen evaluation achieved ${accPct}% accuracy vs. ${chancePct}% chance (NMI: ${last.normalizedMutualInformation.toFixed(2)}).`;
  } else if (marginAboveChance >= 0.4) {
    headline = 'Strong coordination observed in this run';
    summary = `In Generation ${last.generation}, frozen evaluation accuracy reached ${accPct}% compared to the ${chancePct}% theoretical chance baseline (NMI: ${last.normalizedMutualInformation.toFixed(2)}).`;
  } else if (marginAboveChance >= 0.15) {
    headline = 'Partial coordination observed in this run';
    summary = `In Generation ${last.generation}, frozen accuracy reached ${accPct}% vs. ${chancePct}% chance (NMI: ${last.normalizedMutualInformation.toFixed(2)}). Compare this score with randomized delivery to check how much the messages helped.`;
  } else {
    headline = 'No clear coordination above chance in this run';
    summary = `In Generation ${last.generation}, frozen accuracy was ${accPct}% compared to the ${chancePct}% chance baseline. Non-convergence is a valid scientific outcome in emergent signaling rather than a software error.`;
  }

  const guidanceParts: string[] = [];
  if (last.ablationDelta > 0.15) {
    guidanceParts.push(
      `Randomizing the delivered message without retraining reduced accuracy from ${accPct}% to ${ablPct}%, a drop of ${(last.ablationDelta * 100).toFixed(1)} percentage points. This suggests the receiver relied on the message.`,
    );
  } else {
    guidanceParts.push(
      `With random messages, accuracy was ${ablPct}% against ${chancePct}% chance. The intact channel had no large advantage in this run.`,
    );
  }

  if (last.generation >= 1 && last.ancestralSimilarityPrev !== null) {
    const simPct = (last.ancestralSimilarityPrev * 100).toFixed(1);
    const percent = (value: number | null) =>
      value === null ? 'unavailable' : (value * 100).toFixed(1) + '%';
    guidanceParts.push(
      `Relative to Generation ${last.generation - 1}, cross-generation compatibility was ${percent(last.compatibilityWithPrev)}, ancestral convention similarity was ${simPct}%, and stepwise semantic drift was ${percent(last.semanticDriftStep)}.`,
    );
  }

  const limitations = isFixed
    ? 'This run used a predefined fixed-policy positive control to demonstrate working signaling; it does not demonstrate emergent learning. Switch to First Contact to test untrained learning agents.'
    : 'This is an individual trial (N = 1) and does not establish statistical significance. Use a locked multi-trial suite with paired seeds to measure consistency across seeds. Findings apply strictly to this simplified tabular signaling model.';

  return {
    headline,
    summary,
    guidance: guidanceParts.join(' '),
    limitations,
  };
}
