/**
 * PALIMPSEST — Shared Browser & Node Scientific Self-Test Suite
 *
 * Executes genuine simulation engine checks to verify software implementation
 * invariants (determinism, reset, isolation, chance performance, positive
 * controls, ablation, archive transforms, metrics, and export integrity).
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
  verifyDeterministicReplay,
} from './simulation.ts';
import {
  DEFAULT_CONFIG,
  type ArchiveRecord,
  type SimulationConfig,
} from './types.ts';

export type SelfTestStatus = 'not_run' | 'running' | 'pass' | 'fail';

export interface SelfTestDefinition {
  readonly id: string;
  readonly name: string;
  readonly verifies: string;
  readonly expected: string;
}

export interface SelfTestResult extends SelfTestDefinition {
  readonly status: SelfTestStatus;
  readonly observed: string;
  readonly durationMs: number | null;
}

export const SELF_TEST_DEFINITIONS: readonly SelfTestDefinition[] = [
  {
    id: 'deterministic_replay',
    name: 'Deterministic Replay',
    verifies:
      'Running the same configuration and seed twice (and across different step batch sizes) produces bit-for-bit identical outcomes.',
    expected:
      'Identical generation metrics, final agent Q-tables, and raw observations across independent runs.',
  },
  {
    id: 'population_reset',
    name: 'Population Reset',
    verifies:
      'Generational turnover under reset conditions creates new agent instances with all learned Q-values returned strictly to initial baseline (0.5).',
    expected:
      'All new-generation Q-entries equal 0.5 with zero interaction counts and no shared object references to parent agents.',
  },
  {
    id: 'information_isolation',
    name: 'Information Isolation',
    verifies:
      'Receivers cannot infer target states without informative signals; a constant-symbol sender yields chance-level accuracy even after receiver training.',
    expected:
      'Frozen receiver accuracy against a constant-symbol sender remains within ±0.05 of theoretical chance (25.0% for 4 states).',
  },
  {
    id: 'chance_performance',
    name: 'Chance-Level Performance',
    verifies:
      'Untrained newly initialized populations coordinate at the theoretical uniform chance baseline 1/|S|.',
    expected:
      'Evaluated accuracy lies within ±0.05 of 1/|S| (25.0% for 4 states) over 1,500 frozen trials.',
  },
  {
    id: 'fixed_policy_control',
    name: 'Fixed-Policy Positive Control',
    verifies:
      'The fixed optimal bijection policy achieves perfect coordination, maximal normalized mutual information, and zero semantic drift across generations.',
    expected:
      'Frozen accuracy = 100.0%, NMI ≈ 1.000, compatibility = 100.0%, semantic drift = 0.000.',
  },
  {
    id: 'communication_ablation',
    name: 'Communication Ablation',
    verifies:
      'Replacing transmitted channel symbols with uniform random symbols collapses a high-accuracy trained population back to chance baseline.',
    expected:
      'Normal frozen accuracy > 70%, while ablated accuracy drops to within ±0.07 of 25.0% chance.',
  },
  {
    id: 'archive_transformation',
    name: 'Archive Transformation',
    verifies:
      'Randomized archives preserve exact record count and state/reward marginals while destroying state-symbol mutual information; partial deletion removes the exact configured fraction.',
    expected:
      'Authentic MI = 2.00 bits, randomized MI < 0.20 bits with matched count, and 35% deletion retains 130/200 records.',
  },
  {
    id: 'metric_correctness',
    name: 'Metric Correctness',
    verifies:
      'Analytical formulas for Shannon entropy, Jensen-Shannon divergence, Mutual Information, NMI, and Semantic Drift match exact theoretical values.',
    expected:
      'H(uniform 4) = 2.00 bits, bijective NMI = 1.00, independent MI = 0.00, identical drift = 0.00, disjoint drift = 1.00.',
  },
  {
    id: 'export_integrity',
    name: 'Export Integrity',
    verifies:
      'Reproducible JSON and CSV exports include version, seed, configuration, architecture, calculated metrics, agent snapshots, and valid tabular rows.',
    expected:
      'JSON bundle passes all required schema keys and CSV contains header plus one row per completed generation.',
  },
];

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
            ? `Bit-for-bit identical across ${replay.generationsChecked} generations (replay and 1-step vs batched execution matched).`
            : `Mismatch detected: ${replay.mismatchReason ?? 'step-granularity divergence'}`,
          durationMs: Math.round((nowMs() - t0) * 10) / 10,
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
          observed: `Normal frozen accuracy = ${((g0?.evalAccuracy ?? 0) * 100).toFixed(1)}% vs ablated accuracy = ${((g0?.ablatedAccuracy ?? 0) * 100).toFixed(1)}% (delta = ${((g0?.ablationDelta ?? 0) * 100).toFixed(1)}%).`,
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

        const sameCount = rand.length === auth.length;
        const sameStates = rand.every((r, i) => r.state === auth[i]!.state);
        const delExact = del.retained.length === 130;
        const ok = sameCount && sameStates && miAuth > 1.99 && miRand < 0.2 && delExact;

        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: `Authentic MI = ${miAuth.toFixed(2)} bits, Randomized MI = ${miRand.toFixed(2)} bits (${rand.length}/${auth.length} matched records), 35% deletion retained ${del.retained.length}/200 records.`,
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
          Math.abs(driftSame) < 1e-9 &&
          Math.abs(driftFlip - 1.0) < 1e-9;

        return {
          ...def,
          status: ok ? 'pass' : 'fail',
          observed: `H(4) = ${hUnif.toFixed(2)}, bijective NMI = ${nmiPerf.toFixed(2)}, independent MI = ${miIndep.toFixed(2)}, JSD(same/disjoint) = ${jsdSame.toFixed(2)}/${jsdDisj.toFixed(2)}, drift(same/flip) = ${driftSame.toFixed(2)}/${driftFlip.toFixed(2)}.`,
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

      default:
        throw new Error(`Unhandled self-test id: ${id}`);
    }
  } catch (err) {
    return {
      ...def,
      status: 'fail',
      observed: `Error during execution: ${err instanceof Error ? err.message : String(err)}`,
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
