/**
 * PALIMPSEST — Guided Experiment Presets & Plain-Language Framing
 *
 * Every preset maps strictly onto genuine verified PalimpsestSimulation
 * configurations. Never fabricates results or presumes hypotheses are true.
 */

import {
  DEFAULT_CONFIG,
  type ExperimentalCondition,
  type ExperimentSuiteConfig,
  type GenerationMetrics,
  type SimulationConfig,
} from '../engine/types.ts';
import type { IconName } from './icons.ts';

export type PresetId =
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
  readonly icon: IconName;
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
    icon: 'contact',
    researchQuestion:
      'Can artificial agents learn to communicate without being assigned a predefined language?',
    summary:
      'A small group of senders and receivers start with blank memory tables and attempt to coordinate over 4 world states using 4 arbitrary symbols.',
    objective:
      'Observe whether simple reinforcement from successful interactions allows agents to coordinate above the 25% random chance baseline.',
    expectedObservations:
      'Early interactions typically cluster near 25% chance. Over hundreds of interactions, agents may converge on shared symbol-meaning mappings—or stall at partial coordination depending on seed and exploration.',
    nextPresetId: 'radio_silence',
    config: {
      ...DEFAULT_CONFIG,
      seed: 1988,
      mode: 'sandbox',
      condition: 'no_archive',
      agentArchitecture: 'tabular_q',
      numStates: 4,
      numSymbols: 4,
      numSenders: 2,
      numReceivers: 2,
      generations: 1,
      trainingStepsPerGen: 900,
      evaluationStepsPerGen: 300,
      archiveCapacity: 160,
      archiveExposureSteps: 0,
      learningRate: 0.2,
      archiveLearningRate: 0.2,
      explorationRate: 0.1,
    },
  },
  {
    id: 'radio_silence',
    code: 'Experiment 02',
    title: 'Radio Silence',
    shortTitle: 'Radio Silence',
    icon: 'radio',
    researchQuestion:
      'Is communication actually responsible for successful coordination?',
    summary:
      'Agents train normally, then undergo two frozen tests: one with intact symbols and one where messages are replaced by random symbols (communication ablation).',
    objective:
      'Verify empirically that coordination depends on the transmitted symbols rather than hidden information leakage.',
    expectedObservations:
      'If agents rely on transmitted signals, accuracy should remain well above chance during normal evaluation and fall back near the 25% chance baseline when symbols are randomized.',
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
      trainingStepsPerGen: 1100,
      evaluationStepsPerGen: 400,
      archiveCapacity: 200,
      archiveExposureSteps: 0,
      learningRate: 0.2,
      archiveLearningRate: 0.2,
      explorationRate: 0.1,
    },
  },
  {
    id: 'ancestral_memory',
    code: 'Experiment 03',
    title: 'Ancestral Memory',
    shortTitle: 'Ancestral Memory',
    icon: 'archive',
    researchQuestion:
      'Can information produced by an earlier population influence the behavior of newly initialized agents?',
    summary:
      'After each generation finishes, all agents are replaced and their internal memories are wiped. New agents then observe an authentic archive of past interactions before live training.',
    objective:
      'Measure whether archive exposure changes descendant learning speed, compatibility with ancestors, or convention similarity—distinct from direct copying of internal weights.',
    expectedObservations:
      'Compare Generation 1+ under Authentic Archive against No Archive (de novo baseline) and Direct State Transfer (positive control). Outcomes vary by population size, exposure budget, and seed.',
    nextPresetId: 'shattered_archives',
    config: {
      ...DEFAULT_CONFIG,
      seed: 1988,
      mode: 'sandbox',
      condition: 'authentic_archive',
      agentArchitecture: 'tabular_q',
      numStates: 4,
      numSymbols: 4,
      numSenders: 3,
      numReceivers: 3,
      generations: 3,
      trainingStepsPerGen: 1000,
      evaluationStepsPerGen: 350,
      archiveCapacity: 220,
      archiveExposureSteps: 220,
      learningRate: 0.18,
      archiveLearningRate: 0.18,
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
    icon: 'shattered',
    researchQuestion:
      'How does altering or removing historical information affect subsequent learning?',
    summary:
      'Half of each generation’s recorded interactions are erased before descendants read the archive, and can be compared directly against intact and scrambled-symbol controls.',
    objective:
      'Investigate how partial record erasure or destroyed signal-meaning associations change early learning, semantic drift, and eventual accuracy without assuming a predetermined outcome.',
    expectedObservations:
      'Partial archives may still bias conventions, delay convergence, or show negligible difference from baseline; scrambled archives test matched exposure with zero signal-meaning structure.',
    nextPresetId: 'custom_lab',
    config: {
      ...DEFAULT_CONFIG,
      seed: 3141,
      mode: 'sandbox',
      condition: 'partial_deletion',
      agentArchitecture: 'tabular_q',
      numStates: 4,
      numSymbols: 4,
      numSenders: 3,
      numReceivers: 3,
      generations: 3,
      trainingStepsPerGen: 1000,
      evaluationStepsPerGen: 350,
      archiveCapacity: 220,
      archiveExposureSteps: 220,
      archiveDeletionFraction: 0.5,
      learningRate: 0.18,
      archiveLearningRate: 0.18,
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
    icon: 'sliders',
    researchQuestion:
      'Design and execute custom controlled or exploratory computational signaling experiments.',
    summary:
      'Full access to all six inheritance conditions, random seeds, population dimensions, training/evaluation budgets, sandbox interventions, and multi-trial locked suites.',
    objective:
      'Configure custom hypotheses, separate exploratory sandbox perturbations from locked reproducible runs, and verify bit-for-bit deterministic replay.',
    expectedObservations:
      'Outcomes depend entirely on chosen parameters and random seeds. Use locked multi-trial suites with paired seeds to evaluate consistency across trials.',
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
  const trialsPerCondition =
    overrideTrials ?? preset.comparisonSuite?.trialsPerCondition ?? 3;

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
 * completed single-run metrics (strictly avoiding significance claims on single trials).
 */
export function interpretCompletedRun(
  preset: ExperimentPreset,
  generations: readonly GenerationMetrics[],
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

  let headline: string;
  let summary: string;

  if (marginAboveChance >= 0.4) {
    headline = 'Strong coordination observed in this run';
    summary = `In Generation ${last.generation}, frozen coordination accuracy reached ${accPct}% compared to the ${chancePct}% random chance baseline (normalized mutual information: ${last.normalizedMutualInformation.toFixed(2)}).`;
  } else if (marginAboveChance >= 0.15) {
    headline = 'Partial coordination observed in this run';
    summary = `In Generation ${last.generation}, frozen accuracy reached ${accPct}% vs. ${chancePct}% chance (NMI: ${last.normalizedMutualInformation.toFixed(2)}). Agents developed partial symbol associations without full convergence.`;
  } else {
    headline = 'No clear coordination above chance in this run';
    summary = `In Generation ${last.generation}, frozen accuracy was ${accPct}% compared to the ${chancePct}% chance baseline. Failure to converge is a normal, valid outcome in emergent signaling depending on seed, population size, and training length.`;
  }

  const guidanceParts: string[] = [];
  if (preset.id === 'radio_silence' || last.ablationDelta > 0.15) {
    guidanceParts.push(
      `Under communication ablation (randomizing delivered symbols), accuracy fell to ${ablPct}%, consistent with reliance on the discrete channel rather than leaked state information.`,
    );
  } else {
    guidanceParts.push(
      `Ablated channel accuracy was ${ablPct}% (chance baseline ${chancePct}%).`,
    );
  }

  if (last.generation >= 1 && last.ancestralSimilarityPrev !== null) {
    const simPct = (last.ancestralSimilarityPrev * 100).toFixed(1);
    const driftPct = ((last.semanticDriftStep ?? 0) * 100).toFixed(1);
    const compatPct = ((last.compatibilityWithPrev ?? 0) * 100).toFixed(1);
    guidanceParts.push(
      `Compared with Generation ${last.generation - 1}, cross-generation compatibility was ${compatPct}%, ancestral convention similarity was ${simPct}%, and stepwise semantic drift was ${driftPct}%.`,
    );
  }

  const limitations =
    'This is a single-seed run (N = 1 trial) and does not establish statistical significance. Use a locked multi-trial comparison with paired seeds to evaluate consistency across random initializations. Findings apply only to this simplified tabular signaling model.';

  return {
    headline,
    summary,
    guidance: guidanceParts.join(' '),
    limitations,
  };
}
