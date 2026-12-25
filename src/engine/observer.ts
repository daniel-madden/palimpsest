/**
 * PALIMPSEST — Separate Ground-Truth Observational Subsystem
 *
 * Strictly write-only from the simulation engine's perspective: agents never
 * receive references to or queries from the Observer. Stores raw observations,
 * per-generation scientific metrics, genealogy lineage, and intervention history,
 * and formats reproducible JSON and CSV exports.
 */

import {
  EXPORT_SCHEMA_VERSION,
  SOFTWARE_VERSION,
  type AgentSnapshot,
  type ExperimentSuiteResult,
  type GenealogyNode,
  type GenerationMetrics,
  type InteractionObservation,
  type InterventionRecord,
  type ReproducibleExportBundle,
  type SimulationConfig,
  type SimulationPhase,
} from './types.ts';

/** Maximum raw observations buffered in memory to avoid browser OOM on massive runs. */
export const MAX_RAW_OBSERVATIONS = 50_000;

export class ObservationalSubsystem {
  private readonly rawObservations: InteractionObservation[] = [];
  private readonly completedGenerations: GenerationMetrics[] = [];
  private readonly genealogy: GenealogyNode[] = [];
  private readonly interventions: InterventionRecord[] = [];
  private rawRecordEnabled: boolean;
  private rawObservationsDropped = 0;

  constructor(recordRawObservations: boolean) {
    this.rawRecordEnabled = recordRawObservations;
  }

  public setRawRecording(enabled: boolean): void {
    this.rawRecordEnabled = enabled;
  }

  public recordObservation(obs: InteractionObservation): void {
    if (!this.rawRecordEnabled) return;
    if (this.rawObservations.length < MAX_RAW_OBSERVATIONS) {
      this.rawObservations.push(obs);
    } else {
      this.rawObservationsDropped += 1;
    }
  }

  public getRawObservationsDropped(): number {
    return this.rawObservationsDropped;
  }

  public isRawObservationsTruncated(): boolean {
    return this.rawObservationsDropped > 0;
  }

  public recordGenerationMetrics(metrics: GenerationMetrics): void {
    this.completedGenerations.push(structuredClone(metrics));
    const node = this.genealogy.find((g) => g.generation === metrics.generation);
    if (node) {
      const idx = this.genealogy.indexOf(node);
      this.genealogy[idx] = {
        ...node,
        evalAccuracy: metrics.evalAccuracy,
        normalizedMutualInformation: metrics.normalizedMutualInformation,
        compatibilityWithPrev: metrics.compatibilityWithPrev,
        semanticDriftStep: metrics.semanticDriftStep,
        senderModalSymbols: metrics.senderModalSymbols.slice(),
      };
    }
  }

  public registerGenealogyNode(node: GenealogyNode): void {
    const existingIdx = this.genealogy.findIndex((g) => g.generation === node.generation);
    if (existingIdx >= 0) {
      this.genealogy[existingIdx] = node;
    } else {
      this.genealogy.push(node);
    }
  }

  public recordIntervention(params: {
    globalStep: number;
    generation: number;
    phase: SimulationPhase;
    action: string;
    details: Record<string, string | number | boolean>;
  }): InterventionRecord {
    const record: InterventionRecord = {
      index: this.interventions.length,
      globalStep: params.globalStep,
      generation: params.generation,
      phase: params.phase,
      action: params.action,
      details: { ...params.details },
    };
    this.interventions.push(record);
    return record;
  }

  public getRawObservations(): InteractionObservation[] {
    return structuredClone(this.rawObservations);
  }

  public getRawObservationCount(): number {
    return this.rawObservations.length;
  }

  public getCompletedGenerations(): GenerationMetrics[] {
    return structuredClone(this.completedGenerations);
  }

  public getGenealogy(): GenealogyNode[] {
    return structuredClone(this.genealogy);
  }

  public getInterventions(): InterventionRecord[] {
    return structuredClone(this.interventions);
  }

  public buildExportBundle(params: {
    config: SimulationConfig;
    finalAgents: AgentSnapshot[];
    suiteResult?: ExperimentSuiteResult | null;
    executionEnvironment?: string;
  }): ReproducibleExportBundle {
    return {
      schemaVersion: EXPORT_SCHEMA_VERSION,
      softwareVersion: SOFTWARE_VERSION,
      exportedAtIso: new Date().toISOString(),
      executionEnvironment:
        params.executionEnvironment ??
        (typeof navigator !== 'undefined' ? navigator.userAgent : 'headless-node'),
      mode: params.config.mode,
      seed: params.config.seed,
      agentArchitecture: params.config.agentArchitecture,
      config: { ...params.config },
      interventionHistory: this.getInterventions(),
      generations: this.getCompletedGenerations(),
      genealogy: this.getGenealogy(),
      finalAgents: params.finalAgents,
      rawObservations: this.getRawObservations(),
      rawObservationsTruncated: this.rawObservationsDropped > 0,
      rawObservationsDropped: this.rawObservationsDropped,
      suiteResult: params.suiteResult ?? null,
    };
  }
}

/**
 * Escape a single cell per RFC-4180: wrap in double quotes and double internal
 * quotes whenever the value contains commas, quotes, CR, or LF.
 */
function escapeCsvCell(value: string | number | null): string {
  if (value === null) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serialize per-generation metrics (or multi-trial suite results) into clean RFC-4180 CSV.
 * Includes full configuration parameters and suite metadata so every exported table is
 * self-describing and replayable without external context.
 */
export function exportMetricsToCSV(bundle: ReproducibleExportBundle): string {
  const headers = [
    'software_version',
    'mode',
    'trial_index',
    'seed',
    'condition',
    'agent_architecture',
    'generation',
    'num_states',
    'num_symbols',
    'num_senders',
    'num_receivers',
    'learning_rate',
    'archive_learning_rate',
    'exploration_rate',
    'initial_q_value',
    'training_steps_per_gen',
    'evaluation_steps_per_gen',
    'archive_capacity',
    'archive_exposure_steps',
    'archive_exposure_mode',
    'archive_deletion_fraction',
    'paired_seeds',
    'suite_base_seed',
    'chance_baseline',
    'eval_accuracy',
    'ablated_accuracy',
    'ablation_delta',
    'training_mean_accuracy',
    'early_training_accuracy',
    'learning_efficiency_auc',
    'steps_to_criterion',
    'mutual_information_bits',
    'normalized_mutual_information',
    'symbol_entropy_bits',
    'state_entropy_bits',
    'compatibility_with_prev',
    'compatibility_with_founder',
    'ancestral_similarity_prev',
    'ancestral_similarity_founder',
    'argmax_agreement_prev',
    'argmax_agreement_founder',
    'semantic_drift_step',
    'semantic_drift_cumulative',
    'states_compared_prev',
    'states_compared_founder',
    'archive_record_count',
    'archive_exposure_applied',
    'unique_archive_records_exposed',
    'archive_replay_factor',
    'converged',
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  const pushGenRow = (
    trialIndex: number,
    seed: number,
    g: GenerationMetrics,
    cfg: SimulationConfig,
    suiteMeta: { pairedSeeds: boolean; baseSeed: number } | null,
  ) => {
    const vals: (string | number | null)[] = [
      bundle.softwareVersion,
      bundle.mode,
      trialIndex,
      seed,
      g.condition,
      cfg.agentArchitecture,
      g.generation,
      cfg.numStates,
      cfg.numSymbols,
      cfg.numSenders,
      cfg.numReceivers,
      cfg.learningRate,
      cfg.archiveLearningRate,
      cfg.explorationRate,
      cfg.initialQValue,
      cfg.trainingStepsPerGen,
      cfg.evaluationStepsPerGen,
      cfg.archiveCapacity,
      cfg.archiveExposureSteps,
      cfg.archiveExposureMode,
      cfg.archiveDeletionFraction,
      suiteMeta ? (suiteMeta.pairedSeeds ? 'true' : 'false') : null,
      suiteMeta ? suiteMeta.baseSeed : null,
      g.chanceBaseline,
      g.evalAccuracy,
      g.ablatedAccuracy,
      g.ablationDelta,
      g.trainingMeanAccuracy,
      g.earlyTrainingAccuracy,
      g.learningEfficiencyAUC,
      g.stepsToCriterion,
      g.mutualInformationBits,
      g.normalizedMutualInformation,
      g.symbolEntropyBits,
      g.stateEntropyBits,
      g.compatibilityWithPrev,
      g.compatibilityWithFounder,
      g.ancestralSimilarityPrev,
      g.ancestralSimilarityFounder,
      g.argmaxAgreementPrev,
      g.argmaxAgreementFounder,
      g.semanticDriftStep,
      g.semanticDriftCumulative,
      g.statesComparedPrev,
      g.statesComparedFounder,
      g.archiveRecordCount,
      g.archiveExposureApplied,
      g.uniqueArchiveRecordsExposed,
      g.archiveReplayFactor,
      g.converged ? 'true' : 'false',
    ];
    rows.push(vals.map(escapeCsvCell).join(','));
  };

  if (bundle.suiteResult && bundle.generations.length) {
    throw new Error('Select a single run or a comparison suite for CSV export.');
  }
  if (bundle.suiteResult) {
    const suiteMeta = {
      pairedSeeds: bundle.suiteResult.suiteConfig.pairedSeeds,
      baseSeed: bundle.suiteResult.suiteConfig.baseSeed,
    };
    for (const trial of bundle.suiteResult.trials) {
      for (const g of trial.generations) {
        pushGenRow(
          trial.trialIndex,
          trial.seed,
          g,
          bundle.suiteResult.suiteConfig.baseConfig,
          suiteMeta,
        );
      }
    }
  } else {
    for (const g of bundle.generations) {
      pushGenRow(0, bundle.seed, g, bundle.config, null);
    }
  }

  return rows.join('\n') + '\n';
}

/**
 * Serialize paired/unpaired suite contrasts against the reference condition into RFC-4180 CSV.
 */
export function exportContrastsToCSV(suite: ExperimentSuiteResult): string {
  const headers = [
    'software_version',
    'schema_version',
    'suite_base_seed',
    'paired_seeds',
    'condition',
    'reference_condition',
    'metric',
    'paired',
    'n',
    'mean_diff',
    'sd_diff',
    'se_diff',
    'cohens_dz',
    'ci95_low',
    'ci95_high',
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const c of suite.contrasts) {
    const vals: (string | number | null)[] = [
      suite.softwareVersion,
      suite.schemaVersion,
      suite.suiteConfig.baseSeed,
      suite.suiteConfig.pairedSeeds ? 'true' : 'false',
      c.condition,
      c.referenceCondition,
      c.metric,
      c.paired ? 'true' : 'false',
      c.n,
      c.meanDiff,
      c.sdDiff,
      c.seDiff,
      c.cohensDz,
      c.ci95Low,
      c.ci95High,
    ];
    rows.push(vals.map(escapeCsvCell).join(','));
  }

  return rows.join('\n') + '\n';
}
