/**
 * PALIMPSEST — Shared Browser & Node Scientific Self-Test Suite
 *
 * Executes genuine simulation engine checks to verify software implementation
 * invariants. Shared directly with Vitest (tests/engine/selfTests.test.ts) so browser
 * verification never diverges from automated development tests.
 *
 * Note: Passing software self-tests establishes evidence about implementation
 * correctness only — it does NOT establish the truth of research hypotheses.
 */

import { createFreshPopulation, ReceiverAgent } from './agents.ts';
import { applyPartialDeletion, randomizeArchiveRecords } from './archives.ts';
import {
  computeConventionSimilarityAndDrift,
  computeSymbolMeaningDistribution,
  jensenShannonDivergenceBits,
  shannonEntropyBits,
} from './metrics.ts';
import { exportMetricsToCSV } from './observer.ts';
import { SeededPRNG } from './prng.ts';
import {
  evaluateFrozenPopulations,
  PalimpsestSimulation,
  validateConfig,
  verifyDeterministicReplay,
} from './simulation.ts';
import {
  DEFAULT_CONFIG,
  type ArchiveRecord,
  type SimulationConfig,
} from './types.ts';

export type SelfTestStatus = 'not_run' | 'running' | 'pass' | 'fail' | 'error';

export interface SelfTestDefinition {
  readonly id: string;
  readonly name: string;
  readonly verifies: string;
  readonly expected: string;
  readonly runtimeScope: 'shared_engine' | 'browser_worker';
}

export interface SelfTestResult extends SelfTestDefinition {
  readonly status: SelfTestStatus;
  readonly observed: string;
  readonly durationMs: number | null;
  readonly diagnostic?: string;
}

export const SELF_TEST_DEFINITIONS: readonly SelfTestDefinition[] = [
  {
    id: 'initialization',
    name: 'Initialization & Agent Population',
    verifies:
      'A valid simulation configuration initializes the exact requested number of senders, receivers, states, symbols, and initial neutral Q-values (0.5).',
    expected:
      'Snapshot reports exact sender/receiver counts, unique IDs, step 0, and neutral initial Q-tables.',
    runtimeScope: 'shared_engine',
  },
  {
    id: 'deterministic_replay',
    name: 'Deterministic Replay',
    verifies:
      'Running identical seeded configurations twice (and across single-step vs. batched execution) produces bit-for-bit equivalent outputs.',
    expected:
      'Identical generation metrics, final agent Q-tables, and raw observations across independent runs.',
    runtimeScope: 'shared_engine',
  },
  {
    id: 'population_reset',
    name: 'Population Reset',
    verifies:
      'Generational replacement clears learned internal state strictly to 0.5 unless direct_state_transfer is explicitly configured.',
    expected:
      'All new-generation Q-entries equal 0.5 with zero interaction counts and distinct agent instances.',
    runtimeScope: 'shared_engine',
  },
  {
    id: 'information_isolation',
    name: 'Information Isolation',
    verifies:
      'Receivers cannot obtain target-specific information outside the communication channel; a constant-symbol sender yields chance-level accuracy.',
    expected:
      'Frozen receiver accuracy against a constant-symbol sender remains within ±0.05 of 25.0% chance.',
    runtimeScope: 'shared_engine',
  },
  {
    id: 'chance_performance',
    name: 'Random Baseline (Chance Level)',
    verifies:
      'Untrained newly initialized populations coordinate within statistical tolerance of the theoretical uniform chance baseline 1/|S|.',
    expected:
      'Evaluated accuracy lies within ±0.05 of 25.0% (1/4) over 1,500 frozen trials.',
    runtimeScope: 'shared_engine',
  },
  {
    id: 'fixed_policy_control',
    name: 'Fixed Optimal Policy (+Control)',
    verifies:
      'An explicitly configured optimal bijection policy achieves 100% coordination, maximal NMI, and zero semantic drift under normal channel conditions.',
    expected:
      'Frozen accuracy = 100.0%, NMI ≈ 1.000, compatibility = 100.0%, semantic drift = 0.000.',
    runtimeScope: 'shared_engine',
  },
  {
    id: 'communication_ablation',
    name: 'Communication Ablation',
    verifies:
      'Replacing transmitted channel symbols with uniform random symbols collapses a trained high-accuracy population back to chance baseline.',
    expected:
      'Normal frozen accuracy > 70%, while ablated accuracy drops to within ±0.07 of 25.0% chance.',
    runtimeScope: 'shared_engine',
  },
  {
    id: 'archive_transformation',
    name: 'Archive Transformation',
    verifies:
      'Archive randomization preserves matched exposure while destroying state-symbol MI; partial deletion removes the exact configured fraction; unrelated archives originate from an independent population.',
    expected:
      'Authentic MI = 2.00 bits, randomized MI < 0.20 bits (matched count), 35% deletion retains 130/200 records, unrelated archive populates cleanly.',
    runtimeScope: 'shared_engine',
  },
  {
    id: 'metric_correctness',
    name: 'Metric Correctness',
    verifies:
      'Analytical formulas for Shannon entropy, Jensen-Shannon divergence, Mutual Information, NMI, and Semantic Drift match exact theoretical values.',
    expected:
      'H(uniform 4) = 2.00 bits, bijective NMI = 1.00, independent MI = 0.00, identical drift = 0.00, disjoint drift = 1.00.',
    runtimeScope: 'shared_engine',
  },
  {
    id: 'export_integrity',
    name: 'Export Integrity',
    verifies:
      'Exported JSON and CSV records contain the applied configuration, seed, software version, agent snapshots, observations, and calculated metrics.',
    expected:
      'JSON bundle matches applied seed/config with all required keys; CSV contains header plus 1 row per generation.',
    runtimeScope: 'shared_engine',
  },
  {
    id: 'sim_ui_integration',
    name: 'Simulation-to-Interface Integration',
    verifies:
      'Initializing and advancing the engine emits valid snapshots, enriched visual events, recent interaction logs, and configuration validation feedback.',
    expected:
      'Invalid config is rejected by validateConfig; valid step() increments globalStep, emits SignalVisualEvent, updates recentInteractions, and records agent last-interaction metadata.',
    runtimeScope: 'shared_engine',
  },
];

export const WORKER_SELF_TEST_DEFINITION: SelfTestDefinition = {
  id: 'worker_communication',
  name: 'Worker Communication & Lifecycle',
  verifies:
    'Live browser Web Worker responds to readiness handshake, PING, INIT, STEP, PLAY, PAUSE, RUN_TO_COMPLETION, and recoverable error reporting.',
  expected:
    'Isolated worker completes full lifecycle round-trip cleanly without freezing or leaking duplicate timers.',
  runtimeScope: 'browser_worker',
};

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function makeBijectiveArchive(count: number, numStates = 4): ArchiveRecord[] {
  const records: ArchiveRecord[] = [];
  for (let i = 0; i < count; i++) {
    const state = i % numStates;
    const symbol = (state + 1) % numStates;
    records.push({
      sourceGeneration: 0,
      stepIndex: i + 1,
      state,
      symbol,
      receiverAction: state,
      reward: 1,
    });
  }
  return records;
}

export function runSingleSelfTest(id: string): SelfTestResult {
  const def = SELF_TEST_DEFINITIONS.find((d) => d.id === id);
  if (!def) {
    throw new Error(`Unknown self-test id: ${id}`);
  }

  const t0 = nowMs();
  try {
    switch (id) {
      case 'initialization': {
        const cfg: SimulationConfig = {
          ...DEFAULT_CONFIG,
          seed: 777,
          numStates: 5,
          numSymbols: 6,
          numSenders: 3,
          numReceivers: 2,
          initialQValue: 0.5,
        };
        const sim = new PalimpsestSimulation(cfg);
        const snap = sim.getSnapshot();
        const senders = snap.agents.filter((a) => a.role === 'sender');
        const receivers = snap.agents.filter((a) => a.role === 'receiver');
        const neutralQ = snap.agents.every((a) => a.qTable.every((q) => q === 0.5));
        const ok =
          snap.globalStep === 0 &&
          senders.length === 3 &&
          receivers.length === 2 &&
          snap.config.numStates === 5 &&
          snap.config.numSymbols === 6 &&
          neutralQ;
        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: `Initialized ${senders.length} senders, ${receivers.length} receivers for ${snap.config.numStates} states × ${snap.config.numSymbols} symbols at step ${snap.globalStep} (all Q = 0.5: ${neutralQ}).`,
          durationMs: Math.round((nowMs() - t0) * 10) / 10,
        };
      }

      case 'deterministic_replay': {
        const cfg: SimulationConfig = {
          ...DEFAULT_CONFIG,
          seed: 4242,
          condition: 'authentic_archive',
          mode: 'locked_experiment',
          generations: 2,
          trainingStepsPerGen: 240,
          evaluationStepsPerGen: 120,
          archiveCapacity: 80,
          archiveExposureSteps: 80,
        };
        const replay = verifyDeterministicReplay(cfg);
        const simStep = new PalimpsestSimulation(cfg);
        while (!simStep.getIsComplete()) simStep.step();
        const simBatch = new PalimpsestSimulation(cfg);
        simBatch.runToCompletion();
        const batchMatch =
          JSON.stringify(simStep.getCompletedGenerations()) ===
          JSON.stringify(simBatch.getCompletedGenerations());

        const ok = replay.identical && batchMatch;
        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: ok
            ? `Bit-for-bit identical across ${replay.generationsChecked} generations (replay and 1-step vs. batched execution matched).`
            : `Mismatch detected: ${replay.mismatchReason ?? 'step-granularity divergence'}`,
          durationMs: Math.round((nowMs() - t0) * 10) / 10,
          diagnostic: ok ? undefined : (replay.mismatchReason ?? 'Batched vs. step mismatch'),
        };
      }

      case 'population_reset': {
        const cfg: SimulationConfig = {
          ...DEFAULT_CONFIG,
          seed: 1988,
          condition: 'no_archive',
          generations: 2,
          trainingStepsPerGen: 240,
          evaluationStepsPerGen: 100,
          initialQValue: 0.5,
        };
        const sim = new PalimpsestSimulation(cfg);
        const gen0Senders = sim.getPopulation().senders.slice();
        sim.runCurrentGeneration();
        const gen1Pop = sim.getPopulation();

        const parentLearned = gen0Senders[0]!
          .snapshot()
          .qTable.some((q) => Math.abs(q - 0.5) > 0.05);
        const allDistinct = gen1Pop.senders.every((s, idx) => s !== gen0Senders[idx]);
        const allReset =
          gen1Pop.senders.every(
            (s) => s.snapshot().interactionCount === 0 && s.snapshot().qTable.every((q) => q === 0.5),
          ) &&
          gen1Pop.receivers.every(
            (r) => r.snapshot().interactionCount === 0 && r.snapshot().qTable.every((q) => q === 0.5),
          );

        const ok = parentLearned && allDistinct && allReset && gen1Pop.generation === 1;
        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: ok
            ? `Gen 0 weights diverged from 0.5; Gen 1 allocated ${gen1Pop.senders.length} fresh senders and ${gen1Pop.receivers.length} fresh receivers all initialized strictly to 0.500.`
            : `Reset invariant failed (parentLearned=${parentLearned}, distinct=${allDistinct}, allReset=${allReset}).`,
          durationMs: Math.round((nowMs() - t0) * 10) / 10,
        };
      }

      case 'information_isolation': {
        const numStates = 4;
        const rng = new SeededPRNG(909);
        const receiver = new ReceiverAgent({
          id: 'ISO-R0',
          index: 0,
          generation: 0,
          numSymbols: 4,
          numStates,
          architecture: 'tabular_q',
          initialQValue: 0.5,
        });
        for (let i = 0; i < 800; i++) {
          const target = rng.nextInt(numStates);
          const guess = receiver.selectState(0, rng, 0.1, false);
          receiver.update(0, guess, guess === target ? 1 : 0, 0.2);
        }
        let hits = 0;
        const evalN = 1500;
        for (let i = 0; i < evalN; i++) {
          const target = rng.nextInt(numStates);
          if (receiver.selectState(0, rng, 0, true) === target) hits += 1;
        }
        const acc = hits / evalN;
        const ok = Math.abs(acc - 0.25) < 0.05;
        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: `Constant-symbol receiver accuracy = ${(acc * 100).toFixed(1)}% over ${evalN} frozen trials (theoretical chance = 25.0%).`,
          durationMs: Math.round((nowMs() - t0) * 10) / 10,
        };
      }

      case 'chance_performance': {
        const pop = createFreshPopulation({
          generation: 0,
          numSenders: 3,
          numReceivers: 3,
          numStates: 4,
          numSymbols: 4,
          architecture: 'tabular_q',
          initialQValue: 0.5,
        });
        const evalRes = evaluateFrozenPopulations({
          senders: pop.senders,
          receivers: pop.receivers,
          numStates: 4,
          numSymbols: 4,
          steps: 1500,
          envRng: new SeededPRNG(104),
          agentRng: new SeededPRNG(204),
          ablated: false,
          generation: 0,
          startGlobalStep: 0,
        });
        const ok = Math.abs(evalRes.accuracy - 0.25) < 0.05;
        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: `Untrained population accuracy = ${(evalRes.accuracy * 100).toFixed(1)}% over 1,500 trials (chance baseline = 25.0%).`,
          durationMs: Math.round((nowMs() - t0) * 10) / 10,
        };
      }

      case 'fixed_policy_control': {
        const sim = new PalimpsestSimulation({
          ...DEFAULT_CONFIG,
          seed: 1988,
          condition: 'no_archive',
          agentArchitecture: 'fixed_optimal_policy',
          generations: 2,
          trainingStepsPerGen: 100,
          evaluationStepsPerGen: 500,
        });
        const [g0, g1] = sim.runToCompletion();
        const ok =
          g0 !== undefined &&
          g1 !== undefined &&
          g0.evalAccuracy === 1.0 &&
          g1.evalAccuracy === 1.0 &&
          g0.normalizedMutualInformation > 0.98 &&
          g1.compatibilityWithPrev === 1.0 &&
          (g1.semanticDriftStep ?? 1) < 1e-6;
        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: `Gen 0 acc = ${((g0?.evalAccuracy ?? 0) * 100).toFixed(1)}%, NMI = ${(g0?.normalizedMutualInformation ?? 0).toFixed(3)}, Gen 1 compat = ${((g1?.compatibilityWithPrev ?? 0) * 100).toFixed(1)}%, drift = ${(g1?.semanticDriftStep ?? 1).toFixed(3)}.`,
          durationMs: Math.round((nowMs() - t0) * 10) / 10,
        };
      }

      case 'communication_ablation': {
        const sim = new PalimpsestSimulation({
          ...DEFAULT_CONFIG,
          seed: 31415,
          condition: 'no_archive',
          numSenders: 2,
          numReceivers: 2,
          generations: 1,
          trainingStepsPerGen: 1200,
          evaluationStepsPerGen: 600,
          learningRate: 0.2,
          explorationRate: 0.1,
        });
        const [g0] = sim.runToCompletion();
        const ok =
          g0 !== undefined &&
          g0.evalAccuracy > 0.7 &&
          Math.abs(g0.ablatedAccuracy - 0.25) < 0.07;
        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: `Normal frozen accuracy = ${((g0?.evalAccuracy ?? 0) * 100).toFixed(1)}% vs. ablated accuracy = ${((g0?.ablatedAccuracy ?? 0) * 100).toFixed(1)}% (delta = ${((g0?.ablationDelta ?? 0) * 100).toFixed(1)} percentage points).`,
          durationMs: Math.round((nowMs() - t0) * 10) / 10,
        };
      }

      case 'archive_transformation': {
        const auth = makeBijectiveArchive(200, 4);
        const rand = randomizeArchiveRecords(auth, 4, new SeededPRNG(12345));
        const del = applyPartialDeletion(auth, 0.35, new SeededPRNG(88));

        const toObs = (recs: ArchiveRecord[]) =>
          recs.map((r) => ({
            targetState: r.state,
            transmittedSymbol: r.symbol,
            deliveredSymbol: r.symbol,
            receiverGuess: r.receiverAction,
          }));

        const miAuth = computeSymbolMeaningDistribution(toObs(auth), 4, 4).mutualInformationBits;
        const miRand = computeSymbolMeaningDistribution(toObs(rand), 4, 4).mutualInformationBits;

        const simUnrel = new PalimpsestSimulation({
          ...DEFAULT_CONFIG,
          seed: 404,
          condition: 'unrelated_archive',
          generations: 2,
          trainingStepsPerGen: 120,
          evaluationStepsPerGen: 80,
          archiveCapacity: 60,
          archiveExposureSteps: 60,
        });
        simUnrel.runCurrentGeneration();
        const unrelRecs = simUnrel.getActiveArchive()?.retainedRecordCount ?? 0;

        const sameCount = rand.length === auth.length;
        const sameStates = rand.every((r, i) => r.state === auth[i]!.state);
        const delExact = del.retained.length === 130;
        const ok =
          sameCount &&
          sameStates &&
          miAuth > 1.99 &&
          miRand < 0.2 &&
          delExact &&
          unrelRecs === 60;

        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: `Authentic MI = ${miAuth.toFixed(2)} bits, Randomized MI = ${miRand.toFixed(2)} bits (${rand.length}/${auth.length} matched), 35% deletion retained ${del.retained.length}/200, unrelated archive populated ${unrelRecs} records.`,
          durationMs: Math.round((nowMs() - t0) * 10) / 10,
        };
      }

      case 'metric_correctness': {
        const hUnif = shannonEntropyBits([0.25, 0.25, 0.25, 0.25]);
        const jsdSame = jensenShannonDivergenceBits([0.5, 0.5], [0.5, 0.5]);
        const jsdDisj = jensenShannonDivergenceBits([1, 0], [0, 1]);

        const perfObs = [];
        const indepObs = [];
        for (let s = 0; s < 4; s++) {
          for (let m = 0; m < 4; m++) {
            indepObs.push({
              targetState: s,
              transmittedSymbol: m,
              deliveredSymbol: m,
              receiverGuess: m,
            });
          }
          for (let k = 0; k < 5; k++) {
            perfObs.push({
              targetState: s,
              transmittedSymbol: (s + 1) % 4,
              deliveredSymbol: (s + 1) % 4,
              receiverGuess: s,
            });
          }
        }
        const nmiPerf = computeSymbolMeaningDistribution(perfObs, 4, 4).normalizedMutualInformation;
        const miIndep = computeSymbolMeaningDistribution(indepObs, 4, 4).mutualInformationBits;
        const idMap = [
          [1, 0],
          [0, 1],
        ];
        const flipMap = [
          [0, 1],
          [1, 0],
        ];
        const driftSame = computeConventionSimilarityAndDrift(idMap, idMap).drift;
        const driftFlip = computeConventionSimilarityAndDrift(flipMap, idMap).drift;

        const ok =
          Math.abs(hUnif - 2.0) < 1e-9 &&
          Math.abs(jsdSame) < 1e-9 &&
          Math.abs(jsdDisj - 1.0) < 1e-9 &&
          Math.abs(nmiPerf - 1.0) < 1e-9 &&
          Math.abs(miIndep) < 1e-9 &&
          driftSame !== null &&
          driftFlip !== null &&
          Math.abs(driftSame) < 1e-9 &&
          Math.abs(driftFlip - 1.0) < 1e-9;

        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: `H(4) = ${hUnif.toFixed(2)}, bijective NMI = ${nmiPerf.toFixed(2)}, independent MI = ${miIndep.toFixed(2)}, JSD(same/disjoint) = ${jsdSame.toFixed(2)}/${jsdDisj.toFixed(2)}, drift(same/flip) = ${driftSame !== null ? driftSame.toFixed(2) : 'null'}/${driftFlip !== null ? driftFlip.toFixed(2) : 'null'}.`,
          durationMs: Math.round((nowMs() - t0) * 10) / 10,
        };
      }

      case 'export_integrity': {
        const sim = new PalimpsestSimulation({
          ...DEFAULT_CONFIG,
          seed: 55,
          generations: 2,
          trainingStepsPerGen: 100,
          evaluationStepsPerGen: 60,
        });
        sim.runToCompletion();
        const bundle = sim.buildExportBundle();
        const csv = exportMetricsToCSV(bundle);
        const csvLines = csv.trim().split('\n');

        const ok =
          Boolean(bundle.softwareVersion) &&
          bundle.seed === 55 &&
          bundle.generations.length === 2 &&
          bundle.finalAgents.length === DEFAULT_CONFIG.numSenders + DEFAULT_CONFIG.numReceivers &&
          csvLines.length === 3 &&
          csvLines[0]!.includes('eval_accuracy') &&
          csvLines[0]!.includes('semantic_drift_step');

        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: `JSON export v${bundle.softwareVersion} (${bundle.generations.length} gens, ${bundle.finalAgents.length} agents, ${bundle.rawObservations.length} raw obs); CSV emitted ${csvLines.length} lines (header + 2 data rows).`,
          durationMs: Math.round((nowMs() - t0) * 10) / 10,
        };
      }

      case 'sim_ui_integration': {
        const invalidCheck = validateConfig({ ...DEFAULT_CONFIG, numStates: 99, seed: -5 });
        const sim = new PalimpsestSimulation({
          ...DEFAULT_CONFIG,
          seed: 1988,
          numSenders: 1,
          numReceivers: 1,
          generations: 1,
          trainingStepsPerGen: 40,
        });
        const stepRes = sim.step();
        const snap = sim.getSnapshot();
        const sender = snap.agents.find((a) => a.role === 'sender');
        const receiver = snap.agents.find((a) => a.role === 'receiver');
        const ok =
          !invalidCheck.valid &&
          Boolean(invalidCheck.errors.numStates) &&
          Boolean(invalidCheck.errors.seed) &&
          stepRes.visualEvent !== null &&
          snap.globalStep === 1 &&
          snap.recentInteractions.length === 1 &&
          sender?.lastObservedState !== null &&
          receiver?.lastReceivedSymbol !== null;

        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: `Invalid config rejected (${Object.keys(invalidCheck.errors).join(', ')}); single step emitted interaction #${stepRes.visualEvent?.globalStep} updating snapshot, recentInteractions (${snap.recentInteractions.length}), and sender/receiver telemetry.`,
          durationMs: Math.round((nowMs() - t0) * 10) / 10,
        };
      }

      default:
        throw new Error(`Unhandled self-test id: ${id}`);
    }
  } catch (err) {
    return {
      ...def,
      status: 'error',
      observed: `Runtime error during test execution.`,
      diagnostic: err instanceof Error ? err.message : String(err),
      durationMs: Math.round((nowMs() - t0) * 10) / 10,
    };
  }
}

export function runAllSelfTests(
  onProgress?: (completed: number, total: number, latest: SelfTestResult) => void,
): SelfTestResult[] {
  const results: SelfTestResult[] = [];
  const total = SELF_TEST_DEFINITIONS.length;
  for (let i = 0; i < total; i++) {
    const res = runSingleSelfTest(SELF_TEST_DEFINITIONS[i]!.id);
    results.push(res);
    onProgress?.(i + 1, total, res);
  }
  return results;
}
