import { SeededPRNG as RNG } from '../prng.ts';
import {
  common,
  live,
  fresh,
  point,
  freeze,
  replay,
  prior,
  targets,
  type Context,
  type Event,
  type Pay,
  type Branch,
  type Design,
} from './core.ts';
import { exact, type Code } from './policy.ts';
import { mode } from './dictionary.ts';
export const conflict: Pay = (e) => [e.t < 2 ? Number(e.g === 1 - e.t) : e.r, e.r];
export function criterion(curve: { step: number; accuracy: number }[]) {
  return (
    curve.find((_, i) => i >= 2 && curve.slice(i - 2, i + 1).every((x) => x.accuracy >= 0.75))?.step ??
    null
  );
}
export function* bargain({ a, d, seed }: Context) {
  const rows: Branch[] = [];
  const ancestor = a.code;
  function arm(label: string, pay: Pay, rates = [0.18, 0.18], switchTo?: string) {
    const p = fresh(d);
    const before = point(freeze(p), ancestor);
    const first = live(p, d.rounds, seed, 'bargain', { pay, rates });
    const mid = freeze(p);
    const archive = first.events.slice(Math.max(0, d.rounds - d.capacity));
    const exposure = replay(
      p,
      switchTo && switchTo !== 'absent' ? archive : [],
      d.exposure,
      seed,
      3,
      false,
      switchTo === 'rescored' ? conflict : common,
    );
    const post = point(freeze(p), ancestor, mid);
    const practice = live(p, d.practice, seed, 'second half', {
      pay: switchTo ? conflict : pay,
      rates,
      curve: true,
    });
    const final = point(freeze(p), ancestor, mid);
    const adaptation = criterion(practice.curve);
    rows.push({
      label,
      metrics: {
        'Initial sender payoff': first.payoffs[0]!,
        'Initial receiver payoff': first.payoffs[1]!,
        'Later sender payoff': practice.payoffs[0]!,
        'Later receiver payoff': practice.payoffs[1]!,
        'Sustained by round': adaptation,
        'Midpoint → final': exact(mid.send, final.policy.read),
      },
      before,
      post,
      final,
      detail: {
        rates,
        mid,
        first: first.c,
        firstPay: first.payoffs,
        switchTo: switchTo ?? null,
        exposure,
        practice: practice.c,
        payoffs: practice.payoffs,
        curve: practice.curve,
        adaptation,
        censored: adaptation === null,
        persistence: exact(mid.send, final.policy.read),
      },
    });
  }
  for (const [s, r] of [
    [1, 1],
    [1, 0.25],
    [0.25, 1],
    [0, 1],
    [1, 0],
  ] as const) {
    yield;
    arm('Pay ' + s + ', ' + r, (e) => [s * e.r, r * e.r]);
    if (s * r !== 1) arm('Rate × ' + s + ', ' + r, common, [0.18 * s, 0.18 * r]);
  }
  arm('Conflict', conflict);
  for (const treatment of ['rescored', 'absent', 'obsolete']) {
    yield;
    arm('Reversal · ' + treatment, common, [0.18, 0.18], treatment);
  }
  return rows;
}
function probe(d: Design, c: Code, seed: number) {
  const examples: Event[] = [];
  const rng = RNG.fromDerived(seed, 'balanced probe');
  for (const t of targets) {
    const row = c.send[t]!,
      m = mode(row) ?? rng.argmaxWithTieBreak(row, 0, row.length);
    examples.push({ t, m, g: t, r: 1 });
  }
  const p = fresh(d);
  const exposure = replay(p, examples, 4 * d.agents * 2, seed);
  return { examples, exposure, checkpoint: point(freeze(p), c) };
}
export function* ratchet({ a, d, seed }: Context) {
  const labels = [
    'Transmission',
    'Fresh',
    'Frozen founder',
    'Delete half',
    'Confused channel',
    'Skew',
    'Surplus',
    'Signal cost',
  ];
  const rows: Branch[] = [];
  for (const label of labels) {
    const config = { ...d, symbols: label === 'Surplus' ? 5 : 4 };
    const weights = prior(label === 'Skew' ? 0.7 : 0.25);
    const source =
      label === 'Surplus'
        ? {
            send: a.code.send.map((row) => [...row, 0]),
            read: [...a.code.read, targets.map(() => 0.25)],
          }
        : a.code;
    const pay: Pay = label === 'Signal cost' ? (e) => [e.r - (e.m === 0 ? d.cost : 0), e.r] : common;
    const limit = Math.min(config.capacity, config.practice, a.records.length);
    const tail = (rows: Event[]) => rows.slice(rows.length - limit);
    let parent = source,
      records = tail(a.records);
    const chain = [];
    for (let g = 1; g < d.generations; g++) {
      const p = fresh(config),
        sub = RNG.deriveSeed(seed, 'ratchet', g);
      const measure = () => point(freeze(p), source, parent, undefined, weights);
      const before = measure();
      const evidence =
        label === 'Fresh'
          ? []
          : label === 'Frozen founder'
            ? tail(a.records)
            : label === 'Delete half'
              ? RNG.fromDerived(sub, 'delete')
                  .shuffle(records)
                  .slice(0, Math.floor(limit / 2))
              : records;
      const exposure = replay(p, evidence, d.exposure, sub, 3, false, pay);
      const post = measure();
      const result = live(p, d.practice, sub, 'development', {
        rare: weights[0],
        pay,
        noise: label === 'Confused channel' ? d.noise : 0,
        curve: true,
      });
      const final = measure();
      const reached = criterion(result.curve);
      chain.push({
        g,
        before,
        post,
        final,
        retained: evidence.length,
        exposure,
        practice: result.c,
        curve: result.curve,
        reached,
        censored: reached === null,
        probe: probe(config, final.policy, sub),
      });
      records = tail(result.events);
      parent = final.policy;
      yield;
    }
    const last = chain.at(-1)!;
    rows.push({
      label,
      metrics: {
        'First pre-practice': chain[0]!.post.internal,
        'Last pre-practice': last.post.internal,
        'Sustained by round': last.reached,
        'Censored (1 yes)': Number(last.censored),
        'Probe internal': last.probe.checkpoint.internal,
        'Probe founder → pupil': last.probe.checkpoint.founderIn,
      },
      before: last.before,
      post: last.post,
      final: last.final,
      detail: { chain, receiverA: source, source, founderProbe: probe(config, source, seed) },
    });
  }
  return rows;
}
