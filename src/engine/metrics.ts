/**
 * PALIMPSEST — Scientific Metrics and Statistical Calculations
 *
 * Every metric is pure, deterministic, and mathematically documented.
 * See README.md for formal derivations and methodological limitations.
 */

import type {
  ConditionAggregateStats,
  ExperimentalCondition,
  ExperimentTrialResult,
  InteractionObservation,
  LearningCurvePoint,
  SymbolMeaningDistribution,
} from './types.ts';

const EPS = 1e-15;

export function log2Safe(x: number): number {
  return x > EPS ? Math.log2(x) : 0;
}

/**
 * Compute Shannon entropy H(P) = -sum_i p_i log2(p_i) in bits.
 */
export function shannonEntropyBits(probs: readonly number[]): number {
  let h = 0;
  for (let i = 0; i < probs.length; i++) {
    const p = probs[i]!;
    if (p > EPS) {
      h -= p * Math.log2(p);
    }
  }
  return Math.max(0, h);
}

/**
 * Compute Jensen-Shannon Divergence JSD_2(P || Q) in bits, bounded in [0, 1].
 * Returns 0 for identical distributions and 1 for disjoint support.
 *
 * NOTE: Throws if distribution lengths differ or contain non-finite (NaN/Infinity)
 * values so corrupted upstream observations fail loudly rather than collapsing to 0.
 */
export function jensenShannonDivergenceBits(p: readonly number[], q: readonly number[]): number {
  if (p.length !== q.length) {
    throw new Error('Distribution lengths must match for JSD');
  }
  let klPM = 0;
  let klQM = 0;
  for (let i = 0; i < p.length; i++) {
    const rawP = p[i]!;
    const rawQ = q[i]!;
    if (!Number.isFinite(rawP) || !Number.isFinite(rawQ)) {
      throw new Error(`Non-finite probability encountered in JSD at index ${i}`);
    }
    const pi = Math.max(0, rawP);
    const qi = Math.max(0, rawQ);
    const mi = 0.5 * (pi + qi);
    if (pi > EPS && mi > EPS) {
      klPM += pi * Math.log2(pi / mi);
    }
    if (qi > EPS && mi > EPS) {
      klQM += qi * Math.log2(qi / mi);
    }
  }
  const jsd = 0.5 * (klPM + klQM);
  return Math.min(1, Math.max(0, jsd));
}

/**
 * Compute empirical symbol-meaning distributions, entropies, and plug-in
 * Mutual Information I(S; M) from a list of ground-truth observations.
 *
 * Note: Uses transmittedSymbol (sender production) against targetState for I(S; M),
 * and deliveredSymbol against receiverGuess for comprehension P(s_hat | m).
 *
 * LIMITATION (Miller-Madow finite-sample bias): Plug-in MI slightly overestimates
 * true MI on small samples; PALIMPSEST evaluates frozen episodes (typically N >= 200)
 * and pairs MI with frozen channel-ablation controls.
 */
export function computeSymbolMeaningDistribution(
  observations: readonly Pick<
    InteractionObservation,
    'targetState' | 'transmittedSymbol' | 'deliveredSymbol' | 'receiverGuess'
  >[],
  numStates: number,
  numSymbols: number,
): SymbolMeaningDistribution {
  const jointCounts: number[][] = Array.from({ length: numStates }, () =>
    Array<number>(numSymbols).fill(0),
  );
  const compCounts: number[][] = Array.from({ length: numSymbols }, () =>
    Array<number>(numStates).fill(0),
  );
  const stateCounts = Array<number>(numStates).fill(0);
  const symbolCounts = Array<number>(numSymbols).fill(0);
  const deliveredCounts = Array<number>(numSymbols).fill(0);

  const n = observations.length;
  for (let i = 0; i < n; i++) {
    const obs = observations[i]!;
    if (
      obs.targetState < 0 ||
      obs.targetState >= numStates ||
      obs.receiverGuess < 0 ||
      obs.receiverGuess >= numStates ||
      obs.transmittedSymbol < 0 ||
      obs.transmittedSymbol >= numSymbols ||
      obs.deliveredSymbol < 0 ||
      obs.deliveredSymbol >= numSymbols
    ) {
      throw new RangeError(`Observation index out of bounds at episode ${i}`);
    }
    jointCounts[obs.targetState]![obs.transmittedSymbol]! += 1;
    stateCounts[obs.targetState]! += 1;
    symbolCounts[obs.transmittedSymbol]! += 1;
    compCounts[obs.deliveredSymbol]![obs.receiverGuess]! += 1;
    deliveredCounts[obs.deliveredSymbol]! += 1;
  }

  const jointProb: number[][] = Array.from({ length: numStates }, (_, s) =>
    Array.from({ length: numSymbols }, (_, m) => (n > 0 ? jointCounts[s]![m]! / n : 0)),
  );
  const stateMarginal = stateCounts.map((c) => (n > 0 ? c / n : 0));
  const symbolMarginal = symbolCounts.map((c) => (n > 0 ? c / n : 0));

  const conditionalSymbolGivenState: number[][] = Array.from({ length: numStates }, (_, s) => {
    const denom = stateCounts[s]!;
    return Array.from({ length: numSymbols }, (_, m) =>
      denom > 0 ? jointCounts[s]![m]! / denom : 1 / numSymbols,
    );
  });

  const conditionalGuessGivenSymbol: number[][] = Array.from({ length: numSymbols }, (_, m) => {
    const denom = deliveredCounts[m]!;
    return Array.from({ length: numStates }, (_, s) =>
      denom > 0 ? compCounts[m]![s]! / denom : 1 / numStates,
    );
  });

  const stateEntropyBits = shannonEntropyBits(stateMarginal);
  const symbolEntropyBits = shannonEntropyBits(symbolMarginal);

  let mi = 0;
  if (n > 0) {
    for (let s = 0; s < numStates; s++) {
      const ps = stateMarginal[s]!;
      if (ps <= EPS) continue;
      for (let m = 0; m < numSymbols; m++) {
        const pm = symbolMarginal[m]!;
        const psm = jointProb[s]![m]!;
        if (psm > EPS && pm > EPS) {
          mi += psm * Math.log2(psm / (ps * pm));
        }
      }
    }
  }
  const mutualInformationBits = Math.max(0, mi);
  const maxPossibleMI = Math.log2(Math.max(2, Math.min(numStates, numSymbols)));
  const normalizedMutualInformation =
    maxPossibleMI > EPS ? Math.min(1, mutualInformationBits / maxPossibleMI) : 0;

  return {
    jointCounts,
    stateCounts,
    jointProb,
    conditionalSymbolGivenState,
    conditionalGuessGivenSymbol,
    stateMarginal,
    symbolMarginal,
    stateEntropyBits,
    symbolEntropyBits,
    mutualInformationBits,
    normalizedMutualInformation,
    sampleCount: n,
  };
}

/**
 * Compute communication accuracy: fraction of episodes where receiverGuess === targetState.
 */
export function computeAccuracy(
  observations: readonly Pick<InteractionObservation, 'reward'>[],
): number {
  if (observations.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < observations.length; i++) {
    sum += observations[i]!.reward;
  }
  return sum / observations.length;
}

/**
 * Theoretical uniform chance baseline: 1 / |S|.
 */
export function computeChanceBaseline(numStates: number): number {
  return numStates > 0 ? 1 / numStates : 0;
}

/**
 * Sentinel value returned by `computeModalSymbols()` for any state that had
 * zero evaluation observations (instead of spuriously defaulting to symbol 0).
 */
export const UNOBSERVED_MODAL_SYMBOL = -1;

/**
 * Compute modal symbol per state from conditional P(m | s).
 * When `stateCounts` is provided, states with count <= 0 receive
 * `UNOBSERVED_MODAL_SYMBOL` (-1) instead of defaulting to symbol 0.
 */
export function computeModalSymbols(
  conditionalSymbolGivenState: readonly (readonly number[])[],
  stateCounts?: readonly number[],
): number[] {
  return conditionalSymbolGivenState.map((row, s) => {
    if (stateCounts && (stateCounts[s] ?? 0) <= 0) {
      return UNOBSERVED_MODAL_SYMBOL;
    }
    if (row.length === 0) {
      return UNOBSERVED_MODAL_SYMBOL;
    }
    let rowSum = 0;
    let bestIdx = 0;
    let bestVal = -Infinity;
    for (let m = 0; m < row.length; m++) {
      const val = row[m]!;
      rowSum += val;
      if (val > bestVal + 1e-12) {
        bestVal = val;
        bestIdx = m;
      }
    }
    if (rowSum <= EPS) {
      return UNOBSERVED_MODAL_SYMBOL;
    }
    return bestIdx;
  });
}

/**
 * Compute ancestral convention similarity and semantic drift between two
 * sender conditional distributions P_curr(m | s) and P_ref(m | s).
 *
 * Only states observed in BOTH distributions (`currentStateCounts[s] > 0 &&
 * referenceStateCounts[s] > 0`) are included so uniform fallback rows for unseen
 * states cannot dilute drift or inflate similarity and argmax agreement.
 *
 * Returns `null` metrics and `statesCompared: 0` when no states are comparable.
 *
 * Similarity = 1 - (1 / statesCompared) * sum_{s in S_both} JSD_2(P_curr(.|s) || P_ref(.|s))
 * SemanticDrift = 1 - Similarity
 *
 * Note: Symbol identities are NOT permuted. Two populations with distinct optimal
 * bijections will have high semantic drift and low ancestral similarity.
 */
export function computeConventionSimilarityAndDrift(
  currentCond: readonly (readonly number[])[],
  referenceCond: readonly (readonly number[])[],
  currentStateCounts?: readonly number[],
  referenceStateCounts?: readonly number[],
): {
  similarity: number | null;
  drift: number | null;
  argmaxAgreement: number | null;
  statesCompared: number;
} {
  const numStates = currentCond.length;
  if (numStates === 0 || numStates !== referenceCond.length) {
    return { similarity: null, drift: null, argmaxAgreement: null, statesCompared: 0 };
  }
  let totalJsd = 0;
  let argmaxMatches = 0;
  let statesCompared = 0;
  const currModal = computeModalSymbols(currentCond, currentStateCounts);
  const refModal = computeModalSymbols(referenceCond, referenceStateCounts);

  for (let s = 0; s < numStates; s++) {
    const currSeen = currentStateCounts
      ? (currentStateCounts[s] ?? 0) > 0
      : currModal[s] !== UNOBSERVED_MODAL_SYMBOL;
    const refSeen = referenceStateCounts
      ? (referenceStateCounts[s] ?? 0) > 0
      : refModal[s] !== UNOBSERVED_MODAL_SYMBOL;
    if (!currSeen || !refSeen) {
      continue;
    }
    statesCompared += 1;
    totalJsd += jensenShannonDivergenceBits(currentCond[s]!, referenceCond[s]!);
    if (currModal[s] === refModal[s]) {
      argmaxMatches += 1;
    }
  }

  if (statesCompared === 0) {
    return { similarity: null, drift: null, argmaxAgreement: null, statesCompared: 0 };
  }

  const drift = Math.min(1, Math.max(0, totalJsd / statesCompared));
  const similarity = Math.min(1, Math.max(0, 1 - drift));
  const argmaxAgreement = argmaxMatches / statesCompared;
  return { similarity, drift, argmaxAgreement, statesCompared };
}

/**
 * Compute learning efficiency metrics from a training reward sequence:
 * - learningEfficiencyAUC: mean training reward over all T steps (normalized AUC in [0, 1])
 * - earlyTrainingAccuracy: mean reward over first 20% of training steps (min 1)
 * - stepsToCriterion: first 1-indexed step where rolling window accuracy >= criterionThreshold
 */
export function computeLearningEfficiency(
  trainingRewards: readonly number[],
  numStates: number,
  rollingWindow = 50,
): {
  trainingMeanAccuracy: number;
  earlyTrainingAccuracy: number;
  learningEfficiencyAUC: number;
  stepsToCriterion: number | null;
  criterionThreshold: number;
} {
  const chance = computeChanceBaseline(numStates);
  // Criterion is 70% of the way from chance to perfection (e.g. 0.775 for 4 states)
  const criterionThreshold = Number((chance + 0.7 * (1 - chance)).toFixed(4));

  const n = trainingRewards.length;
  if (n === 0) {
    return {
      trainingMeanAccuracy: 0,
      earlyTrainingAccuracy: 0,
      learningEfficiencyAUC: 0,
      stepsToCriterion: null,
      criterionThreshold,
    };
  }

  let total = 0;
  const earlyLen = Math.max(1, Math.floor(n * 0.2));
  let earlySum = 0;

  let windowSum = 0;
  let stepsToCriterion: number | null = null;
  const effectiveWindow = Math.min(rollingWindow, n);

  for (let i = 0; i < n; i++) {
    const r = trainingRewards[i]!;
    total += r;
    if (i < earlyLen) {
      earlySum += r;
    }
    windowSum += r;
    if (i >= effectiveWindow) {
      windowSum -= trainingRewards[i - effectiveWindow]!;
    }
    if (stepsToCriterion === null && i + 1 >= effectiveWindow) {
      if (windowSum / effectiveWindow >= criterionThreshold) {
        stepsToCriterion = i + 1;
      }
    }
  }

  const mean = total / n;
  return {
    trainingMeanAccuracy: mean,
    earlyTrainingAccuracy: earlySum / earlyLen,
    learningEfficiencyAUC: mean,
    stepsToCriterion,
    criterionThreshold,
  };
}

/**
 * Downsample training rewards into a compact rolling learning curve for plotting.
 */
export function buildLearningCurve(
  trainingRewards: readonly number[],
  generation: number,
  generationStartGlobalStep: number,
  rollingWindow = 40,
  sampleStride = 10,
): LearningCurvePoint[] {
  const points: LearningCurvePoint[] = [];
  let cumulative = 0;
  let winSum = 0;

  for (let i = 0; i < trainingRewards.length; i++) {
    const r = trainingRewards[i]!;
    cumulative += r;
    winSum += r;
    if (i >= rollingWindow) {
      winSum -= trainingRewards[i - rollingWindow]!;
    }
    const step = i + 1;
    const isLast = i === trainingRewards.length - 1;
    if (step % sampleStride === 0 || step === 1 || isLast) {
      const denom = Math.min(step, rollingWindow);
      points.push({
        generation,
        step,
        globalStep: generationStartGlobalStep + step,
        rollingAccuracy: winSum / denom,
        cumulativeAccuracy: cumulative / step,
      });
    }
  }
  return points;
}

/** Mean and sample standard deviation helper (returns 0 SD when n <= 1). */
export function meanAndSD(values: readonly number[]): { mean: number; sd: number } {
  if (values.length === 0) return { mean: 0, sd: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (values.length === 1) return { mean, sd: 0 };
  let sumSq = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i]! - mean;
    sumSq += d * d;
  }
  return { mean, sd: Math.sqrt(sumSq / (values.length - 1)) };
}

/**
 * Aggregate multi-trial locked experiment results by condition.
 * Post-generation metrics average strictly over generations g >= 1 (where inheritance
 * applies); when a run has only 1 generation (g = 0), post-generation stats are null.
 * When a condition has zero trials, all numeric statistics are null (never 0).
 */
export function aggregateSuiteResults(
  conditions: readonly ExperimentalCondition[],
  trials: readonly ExperimentTrialResult[],
): ConditionAggregateStats[] {
  return conditions.map((condition) => {
    const condTrials = trials.filter((t) => t.condition === condition);
    const finalAccs: number[] = [];
    const finalAblated: number[] = [];
    const finalNMIs: number[] = [];
    const postGenEarly: number[] = [];
    const postGenAUC: number[] = [];
    const postGenCompat: number[] = [];
    const postGenSim: number[] = [];
    const postGenDrift: number[] = [];

    for (const trial of condTrials) {
      const gens = trial.generations;
      if (gens.length === 0) continue;
      const last = gens[gens.length - 1]!;
      finalAccs.push(last.evalAccuracy);
      finalAblated.push(last.ablatedAccuracy);
      finalNMIs.push(last.normalizedMutualInformation);

      const postGens = gens.filter((g) => g.generation >= 1);
      if (postGens.length > 0) {
        postGenEarly.push(
          postGens.reduce((s, g) => s + g.earlyTrainingAccuracy, 0) / postGens.length,
        );
        postGenAUC.push(
          postGens.reduce((s, g) => s + g.learningEfficiencyAUC, 0) / postGens.length,
        );
      }

      const compatVals = postGens
        .map((g) => g.compatibilityWithPrev)
        .filter((v): v is number => v !== null);
      if (compatVals.length > 0) {
        postGenCompat.push(compatVals.reduce((a, b) => a + b, 0) / compatVals.length);
      }

      const simVals = postGens
        .map((g) => g.ancestralSimilarityPrev)
        .filter((v): v is number => v !== null);
      if (simVals.length > 0) {
        postGenSim.push(simVals.reduce((a, b) => a + b, 0) / simVals.length);
      }

      const driftVals = postGens
        .map((g) => g.semanticDriftStep)
        .filter((v): v is number => v !== null);
      if (driftVals.length > 0) {
        postGenDrift.push(driftVals.reduce((a, b) => a + b, 0) / driftVals.length);
      }
    }

    const accStats = finalAccs.length > 0 ? meanAndSD(finalAccs) : null;
    const ablStats = finalAblated.length > 0 ? meanAndSD(finalAblated) : null;
    const nmiStats = finalNMIs.length > 0 ? meanAndSD(finalNMIs) : null;
    const earlyStats = postGenEarly.length > 0 ? meanAndSD(postGenEarly) : null;
    const aucStats = postGenAUC.length > 0 ? meanAndSD(postGenAUC) : null;
    const compatStats = postGenCompat.length > 0 ? meanAndSD(postGenCompat) : null;
    const simStats = postGenSim.length > 0 ? meanAndSD(postGenSim) : null;
    const driftStats = postGenDrift.length > 0 ? meanAndSD(postGenDrift) : null;

    return {
      condition,
      trialCount: condTrials.length,
      finalEvalAccuracyMean: accStats ? accStats.mean : null,
      finalEvalAccuracySD: accStats ? accStats.sd : null,
      finalAblatedAccuracyMean: ablStats ? ablStats.mean : null,
      finalAblatedAccuracySD: ablStats ? ablStats.sd : null,
      postGenEarlyAccuracyMean: earlyStats ? earlyStats.mean : null,
      postGenEarlyAccuracySD: earlyStats ? earlyStats.sd : null,
      postGenLearningAUCMean: aucStats ? aucStats.mean : null,
      postGenLearningAUCSD: aucStats ? aucStats.sd : null,
      finalNMIMean: nmiStats ? nmiStats.mean : null,
      finalNMISD: nmiStats ? nmiStats.sd : null,
      postGenCompatibilityPrevMean: compatStats ? compatStats.mean : null,
      postGenCompatibilityPrevSD: compatStats ? compatStats.sd : null,
      postGenAncestralSimilarityPrevMean: simStats ? simStats.mean : null,
      postGenAncestralSimilarityPrevSD: simStats ? simStats.sd : null,
      postGenSemanticDriftStepMean: driftStats ? driftStats.mean : null,
      postGenSemanticDriftStepSD: driftStats ? driftStats.sd : null,
    };
  });
}
