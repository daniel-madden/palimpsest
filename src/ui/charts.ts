/**
 * PALIMPSEST — Lightweight High-DPI Scientific Canvas Plotters
 *
 * Strictly renders actual generated simulation data; displays explicit empty
 * states when no data exists (never fabricates illustrative curves).
 */

import {
  CONDITION_SHORT_LABELS,
  type ConditionAggregateStats,
  type ExperimentSuiteResult,
  type GenerationMetrics,
  type SimulationSnapshot,
} from '../engine/types.ts';
import { LAB_COLORS } from '../viz/palette.ts';

function setupCanvas(canvas: HTMLCanvasElement): {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
} | null {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(240, Math.floor(rect.width || canvas.clientWidth || 420));
  const h = Math.max(160, Math.floor(rect.height || canvas.clientHeight || 200));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function drawEmptyState(ctx: CanvasRenderingContext2D, w: number, h: number, label: string): void {
  ctx.fillStyle = '#161719';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = LAB_COLORS.border;
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  ctx.fillStyle = LAB_COLORS.inkMuted;
  ctx.font = '11px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, h / 2);
}

/**
 * Plot live rolling training accuracy across global steps, with generation
 * boundaries, chance baseline (1/|S|), frozen eval points, and ablated markers.
 */
export function renderLearningCurveChart(
  canvas: HTMLCanvasElement,
  snapshot: SimulationSnapshot,
): void {
  const setup = setupCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;

  const pts = snapshot.liveLearningCurve;
  if (pts.length === 0) {
    drawEmptyState(ctx, w, h, 'NO TRAINING DATA RECORDED — STEP OR PLAY SIMULATION');
    return;
  }

  const pad = { top: 24, right: 16, bottom: 28, left: 42 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  ctx.fillStyle = '#161719';
  ctx.fillRect(0, 0, w, h);

  const maxStep = Math.max(
    pts[pts.length - 1]!.globalStep,
    snapshot.config.trainingStepsPerGen,
    10,
  );
  const xOf = (s: number) => pad.left + (s / maxStep) * plotW;
  const yOf = (v: number) => pad.top + (1 - Math.min(1, Math.max(0, v))) * plotH;

  // Horizontal grid & Y labels
  ctx.font = '10px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const tick of [0, 0.25, 0.5, 0.75, 1.0]) {
    const y = yOf(tick);
    ctx.strokeStyle = '#25282c';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();

    ctx.fillStyle = LAB_COLORS.inkMuted;
    ctx.fillText(tick.toFixed(2), pad.left - 6, y);
  }

  // Chance baseline dashed line (1 / |S|)
  const chance = 1 / snapshot.config.numStates;
  ctx.save();
  ctx.strokeStyle = LAB_COLORS.vermilion;
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, yOf(chance));
  ctx.lineTo(pad.left + plotW, yOf(chance));
  ctx.stroke();
  ctx.restore();

  // Generation dividers & frozen eval / ablation markers
  for (const gen of snapshot.completedGenerations) {
    const lastPt = gen.learningCurve[gen.learningCurve.length - 1];
    if (!lastPt) continue;
    const gx = xOf(lastPt.globalStep);

    ctx.save();
    ctx.strokeStyle = '#3c4842';
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(gx, pad.top);
    ctx.lineTo(gx, pad.top + plotH);
    ctx.stroke();
    ctx.restore();

    // Eval accuracy diamond (teal)
    const ey = yOf(gen.evalAccuracy);
    ctx.fillStyle = LAB_COLORS.teal;
    ctx.beginPath();
    ctx.moveTo(gx, ey - 4.5);
    ctx.lineTo(gx + 4.5, ey);
    ctx.lineTo(gx, ey + 4.5);
    ctx.lineTo(gx - 4.5, ey);
    ctx.closePath();
    ctx.fill();

    // Ablated accuracy hollow circle (vermilion)
    const ay = yOf(gen.ablatedAccuracy);
    ctx.strokeStyle = LAB_COLORS.vermilion;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(gx, ay, 3.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Rolling training accuracy segmented by generation (breaks cleanly across turnover)
  ctx.strokeStyle = LAB_COLORS.amber;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  let prevGen = -1;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const x = xOf(p.globalStep);
    const y = yOf(p.rollingAccuracy);
    if (p.generation !== prevGen) {
      ctx.moveTo(x, y);
      prevGen = p.generation;
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.stroke();

  // Axes frame
  ctx.strokeStyle = LAB_COLORS.borderStrong;
  ctx.lineWidth = 1;
  ctx.strokeRect(pad.left, pad.top, plotW, plotH);

  // X-axis label
  ctx.fillStyle = LAB_COLORS.inkSecondary;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`GLOBAL STEP (0 .. ${maxStep})`, pad.left + plotW / 2, pad.top + plotH + 9);

  // Legend row
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const items: Array<{ label: string; color: string }> = [
    { label: 'Train (roll-40)', color: LAB_COLORS.amber },
    { label: 'Frozen Eval', color: LAB_COLORS.teal },
    { label: `Chance (${chance.toFixed(2)}) / Ablated`, color: LAB_COLORS.vermilion },
  ];
  let lx = pad.left;
  for (const item of items) {
    ctx.fillStyle = item.color;
    ctx.fillRect(lx, 9, 8, 4);
    ctx.fillStyle = LAB_COLORS.inkSecondary;
    ctx.fillText(item.label, lx + 12, 11);
    lx += ctx.measureText(item.label).width + 24;
  }
}

/**
 * Plot per-generation summary trajectories: Eval Accuracy, NMI, Ancestral Similarity,
 * Semantic Drift, and Ablated Accuracy.
 */
export function renderGenerationMetricsChart(
  canvas: HTMLCanvasElement,
  generations: readonly GenerationMetrics[],
  numStates: number,
): void {
  const setup = setupCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;

  if (generations.length === 0) {
    drawEmptyState(ctx, w, h, 'NO COMPLETED GENERATIONS — RUN AT LEAST ONE GENERATION');
    return;
  }

  const pad = { top: 26, right: 16, bottom: 28, left: 42 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  ctx.fillStyle = '#161719';
  ctx.fillRect(0, 0, w, h);

  const maxGen = Math.max(1, generations[generations.length - 1]!.generation);
  const xOf = (g: number) =>
    generations.length === 1 ? pad.left + plotW / 2 : pad.left + (g / maxGen) * plotW;
  const yOf = (v: number) => pad.top + (1 - Math.min(1, Math.max(0, v))) * plotH;

  ctx.font = '10px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const tick of [0, 0.25, 0.5, 0.75, 1.0]) {
    const y = yOf(tick);
    ctx.strokeStyle = '#25282c';
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();
    ctx.fillStyle = LAB_COLORS.inkMuted;
    ctx.fillText(tick.toFixed(2), pad.left - 6, y);
  }

  // Chance baseline
  const chance = 1 / numStates;
  ctx.save();
  ctx.strokeStyle = '#5c3c36';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(pad.left, yOf(chance));
  ctx.lineTo(pad.left + plotW, yOf(chance));
  ctx.stroke();
  ctx.restore();

  const series: Array<{
    name: string;
    color: string;
    getVal: (g: GenerationMetrics) => number | null;
  }> = [
    { name: 'Eval Acc', color: LAB_COLORS.teal, getVal: (g) => g.evalAccuracy },
    { name: 'NMI', color: LAB_COLORS.amber, getVal: (g) => g.normalizedMutualInformation },
    { name: 'Anc. Sim', color: LAB_COLORS.slateBlue, getVal: (g) => g.ancestralSimilarityPrev },
    { name: 'Drift', color: LAB_COLORS.ochre, getVal: (g) => g.semanticDriftStep },
    { name: 'Ablated', color: LAB_COLORS.vermilion, getVal: (g) => g.ablatedAccuracy },
  ];

  for (const s of series) {
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    let started = false;
    for (const g of generations) {
      const v = s.getVal(g);
      if (v === null) {
        started = false;
        continue;
      }
      const x = xOf(g.generation);
      const y = yOf(v);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();

    for (const g of generations) {
      const v = s.getVal(g);
      if (v === null) continue;
      ctx.beginPath();
      ctx.arc(xOf(g.generation), yOf(v), 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // X ticks
  ctx.fillStyle = LAB_COLORS.inkSecondary;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const g of generations) {
    ctx.fillText(`G${g.generation}`, xOf(g.generation), pad.top + plotH + 7);
  }

  ctx.strokeStyle = LAB_COLORS.borderStrong;
  ctx.lineWidth = 1;
  ctx.strokeRect(pad.left, pad.top, plotW, plotH);

  // Legend
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let lx = pad.left;
  for (const s of series) {
    ctx.fillStyle = s.color;
    ctx.fillRect(lx, 10, 7, 4);
    ctx.fillStyle = LAB_COLORS.inkSecondary;
    ctx.fillText(s.name, lx + 10, 12);
    lx += ctx.measureText(s.name).width + 18;
  }
}

/**
 * Plot locked multi-trial experiment suite comparison across conditions (Mean ± SD).
 */
export function renderSuiteComparisonChart(
  canvas: HTMLCanvasElement,
  suite: ExperimentSuiteResult | null,
): void {
  const setup = setupCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;

  if (!suite || suite.aggregates.length === 0) {
    drawEmptyState(
      ctx,
      w,
      h,
      'NO LOCKED SUITE DATA — SWITCH TO LOCKED EXPERIMENT & RUN SUITE',
    );
    return;
  }

  const pad = { top: 28, right: 16, bottom: 38, left: 42 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  ctx.fillStyle = '#161719';
  ctx.fillRect(0, 0, w, h);

  const yOf = (v: number) => pad.top + (1 - Math.min(1, Math.max(0, v))) * plotH;

  ctx.font = '10px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const tick of [0, 0.25, 0.5, 0.75, 1.0]) {
    const y = yOf(tick);
    ctx.strokeStyle = '#25282c';
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();
    ctx.fillStyle = LAB_COLORS.inkMuted;
    ctx.fillText(tick.toFixed(2), pad.left - 6, y);
  }

  const chance = 1 / suite.suiteConfig.baseConfig.numStates;
  ctx.save();
  ctx.strokeStyle = LAB_COLORS.vermilion;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(pad.left, yOf(chance));
  ctx.lineTo(pad.left + plotW, yOf(chance));
  ctx.stroke();
  ctx.restore();

  const metrics: Array<{
    label: string;
    color: string;
    get: (a: ConditionAggregateStats) => { mean: number; sd: number } | null;
  }> = [
    {
      label: 'Final Acc',
      color: LAB_COLORS.teal,
      get: (a) =>
        a.finalEvalAccuracyMean !== null
          ? { mean: a.finalEvalAccuracyMean, sd: a.finalEvalAccuracySD ?? 0 }
          : null,
    },
    {
      label: 'Early Acc',
      color: LAB_COLORS.amber,
      get: (a) =>
        a.postGenEarlyAccuracyMean !== null
          ? { mean: a.postGenEarlyAccuracyMean, sd: a.postGenEarlyAccuracySD ?? 0 }
          : null,
    },
    {
      label: 'Anc. Sim',
      color: LAB_COLORS.slateBlue,
      get: (a) =>
        a.postGenAncestralSimilarityPrevMean !== null
          ? {
              mean: a.postGenAncestralSimilarityPrevMean,
              sd: a.postGenAncestralSimilarityPrevSD ?? 0,
            }
          : null,
    },
    {
      label: 'Ablated',
      color: LAB_COLORS.vermilion,
      get: (a) =>
        a.finalAblatedAccuracyMean !== null
          ? { mean: a.finalAblatedAccuracyMean, sd: a.finalAblatedAccuracySD ?? 0 }
          : null,
    },
  ];

  const groupW = plotW / suite.aggregates.length;
  const barAreaW = Math.min(groupW * 0.78, 84);
  const barW = Math.max(6, barAreaW / metrics.length - 2);

  for (let i = 0; i < suite.aggregates.length; i++) {
    const agg = suite.aggregates[i]!;
    const cx = pad.left + groupW * (i + 0.5);
    const startX = cx - (metrics.length * (barW + 2)) / 2;

    for (let m = 0; m < metrics.length; m++) {
      const stat = metrics[m]!.get(agg);
      if (!stat) continue;
      const bx = startX + m * (barW + 2);
      const topY = yOf(stat.mean);
      const botY = yOf(0);
      ctx.fillStyle = metrics[m]!.color;
      ctx.fillRect(bx, topY, barW, Math.max(1, botY - topY));

      // ±1 SD error bar
      if (stat.sd > 0) {
        const errTop = yOf(Math.min(1, stat.mean + stat.sd));
        const errBot = yOf(Math.max(0, stat.mean - stat.sd));
        const midX = bx + barW / 2;
        ctx.strokeStyle = LAB_COLORS.inkPrimary;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(midX, errTop);
        ctx.lineTo(midX, errBot);
        ctx.moveTo(midX - 2.5, errTop);
        ctx.lineTo(midX + 2.5, errTop);
        ctx.moveTo(midX - 2.5, errBot);
        ctx.lineTo(midX + 2.5, errBot);
        ctx.stroke();
      }
    }

    ctx.fillStyle = LAB_COLORS.inkSecondary;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(CONDITION_SHORT_LABELS[agg.condition], cx, pad.top + plotH + 8);
  }

  ctx.strokeStyle = LAB_COLORS.borderStrong;
  ctx.strokeRect(pad.left, pad.top, plotW, plotH);

  // Legend
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let lx = pad.left;
  for (const m of metrics) {
    ctx.fillStyle = m.color;
    ctx.fillRect(lx, 11, 8, 4);
    ctx.fillStyle = LAB_COLORS.inkSecondary;
    ctx.fillText(m.label, lx + 11, 13);
    lx += ctx.measureText(m.label).width + 20;
  }
}
