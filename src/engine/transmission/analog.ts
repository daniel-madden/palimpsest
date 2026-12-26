import { SeededPRNG as RNG } from '../prng.ts';
import { targets, point, act, type Design, type Branch } from './core.ts';
import { range, sum, mean, greedy, exact } from './policy.ts';
const clip = (x: number) => Math.min(1, Math.max(0, x));
function fresh(d: Design, seed: number) {
  const rng = RNG.fromDerived(seed, 'locations');
  return {
    locations: targets.map(() => 0.5 + (rng.nextFloat() - 0.5) * d.offset),
    weights: range(d.centers).map(() => targets.map(() => 0.5)),
  };
}
type Pair = ReturnType<typeof fresh>;
type Record1 = { t: number; x: number; g: number; r: number };
function kernels(p: Pair, x: number, width: number) {
  const logs = p.weights.map((_, i) => -((x - i / (p.weights.length - 1)) ** 2) / (2 * width ** 2));
  const top = Math.max(...logs),
    v = logs.map((l) => Math.exp(l - top)),
    total = sum(v);
  return v.map((y) => y / total);
}
function decode(p: Pair, x: number, d: Design) {
  const kernel = kernels(p, x, d.width);
  return targets.map((t) => sum(kernel.map((k, i) => k * p.weights[i]![t]!)));
}
function learn(p: Pair, { t, x, g, r }: Record1, d: Design) {
  const old = p.locations[t]!;
  p.locations[t] = clip(old + 0.12 * (r - 0.25) * (x - old));
  kernels(p, x, d.width).forEach((w, i) => {
    const row = p.weights[i]!;
    row[g]! += 0.18 * w * (r - row[g]!);
  });
}
export function interval(mu: number, w: number) {
  return [clip(mu - w), clip(mu + w)] as const;
}
function train(p: Pair, n: number, seed: number, d: Design) {
  const env = RNG.fromDerived(seed, 'analog targets'),
    s = RNG.fromDerived(seed, 'analog send'),
    r = RNG.fromDerived(seed, 'analog read');
  const events: Record1[] = [];
  for (let i = 0; i < n; i++) {
    const t = env.nextInt(4),
      [l, h] = interval(p.locations[t]!, d.width);
    const x = l + s.nextFloat() * (h - l),
      g = act(decode(p, x, d), r);
    const e = { t, x, g, r: Number(g === t) };
    learn(p, e, d);
    events.push(e);
  }
  return events;
}
export function masses(mu: number, width: number, n: number) {
  const [l, h] = interval(mu, width);
  return range(n).map((i) => Math.max(0, Math.min(h, (i + 1) / n) - Math.max(l, i / n)) / (h - l));
}
function sample(p: Pair, d: Design, n: number, quantized = false) {
  const read = range(n).map((i) => {
    const x = (i + 0.5) / n;
    return greedy(decode(p, quantized ? (Math.floor(x * 4) + 0.5) / 4 : x, d));
  });
  return { send: p.locations.map((mu) => masses(mu, d.width, n)), read };
}
function describe(p: Pair, d: Design, quantized: boolean) {
  const code = sample(p, d, 128, quantized),
    coarse = sample(p, d, 64, quantized);
  const overlaps = code.send.flatMap((row, i) =>
    code.send.slice(i + 1).map((other) => sum(row.map((v, j) => Math.min(v, other[j]!)))),
  );
  const boundaries = code.read.flatMap((row, i) =>
    i && row.some((x, j) => x !== code.read[i - 1]![j]) ? [i / 128] : [],
  );
  return {
    locations: p.locations.slice(),
    density: p.locations.map((mu) => masses(mu, d.width, d.bins).map((x) => x * d.bins)),
    overlaps,
    meanOverlap: mean(overlaps),
    boundaries,
    gridDifference: Math.abs(exact(code.send, code.read) - exact(coarse.send, coarse.read)),
  };
}
export function* analogSteps(d: Design, seed: number) {
  const parentSeed = RNG.deriveSeed(seed, 'parent');
  const ancestor = fresh(d, parentSeed);
  const records = train(ancestor, d.rounds, parentSeed, d).slice(Math.max(0, d.rounds - d.capacity));
  const a = sample(ancestor, d, 128);
  const arms: Branch[] = [];
  for (const label of ['Intact', 'Untrained', 'No evidence', 'Incomplete', 'Noisy', 'Four levels']) {
    yield;
    const p = fresh(d, seed),
      q = label === 'Four levels';
    const before = point(sample(p, d, 128, q), a);
    const noise = RNG.fromDerived(seed, 'analog noise');
    const evidence = RNG.fromDerived(seed, 'analog replay')
      .shuffle(records)
      .filter((e) => label !== 'Incomplete' || e.t !== 0)
      .map((e) =>
        label === 'Noisy' ? { ...e, x: clip(e.x + d.noise * (2 * noise.nextFloat() - 1)) } : e,
      );
    const exposure =
      label === 'Untrained' || label === 'No evidence' || !evidence.length ? 0 : d.exposure;
    for (let i = 0; i < exposure; i++) learn(p, evidence[i % evidence.length]!, d);
    const post = point(sample(p, d, 128, q), a),
      afterReplay = describe(p, d, q);
    const practice = label === 'Untrained' ? 0 : d.practice;
    train(p, practice, seed, d);
    const final = point(sample(p, d, 128, q), a);
    const observed = describe(p, d, q);
    const boundaryDisplacement =
      observed.boundaries.length === afterReplay.boundaries.length && observed.boundaries.length
        ? mean(observed.boundaries.map((x, i) => Math.abs(x - afterReplay.boundaries[i]!)))
        : null;
    arms.push({
      metrics: {
        'Average overlap': observed.meanOverlap,
        'Decision boundaries': observed.boundaries.length,
        'Boundary displacement': boundaryDisplacement,
        'Grid discrepancy': observed.gridDifference,
      },
      label,
      before,
      post,
      final,
      detail: { retained: evidence.length, exposure, practice, afterReplay, final: observed },
    });
  }
  return { a, records, arms, ancestor: describe(ancestor, d, false) };
}

export function analog(d: Design, seed: number) {
  const work = analogSteps(d, seed);
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}
