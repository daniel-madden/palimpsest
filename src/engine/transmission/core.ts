import { SeededPRNG as RNG } from '../prng.ts';
import { greedy, pool, range, uniform, mean, scores, type Matrix, type Code } from './policy.ts';

export const defaults = {
  study: 'practice',
  seed: 1988,
  trials: 3,
  rounds: 800,
  practice: 200,
  agents: 2,
  symbols: 4,
  capacity: 80,
  exposure: 80,
  generations: 3,
  target: 0,
  rare: 0.25,
  cost: 0.1,
  noise: 0.05,
  width: 0.12,
  bins: 16,
  centers: 9,
  screen: 0,
  offset: 1,
};
export type Design = typeof defaults;
export type Event = { t: number; m: number; g: number; r: number };
export type Pay = (e: Event) => [number, number];
export const common: Pay = (e) => [e.r, e.r];
export type Population = { send: Matrix[]; read: Matrix[] };
export const targets = range(4);
export function fresh(d: Design): Population {
  const roles = (a: number, b: number) =>
    range(d.agents).map(() => range(a).map(() => range(b).fill(0.5)));
  return { send: roles(4, d.symbols), read: roles(d.symbols, 4) };
}
export function freeze(p: Population): Code {
  const role = (agents: Matrix[]) => pool(agents.map((x) => x.map(greedy)));
  return { send: role(p.send), read: role(p.read) };
}
export function tally(n: number) {
  const counts = () => range(n).fill(0);
  return {
    live: 0,
    unique: 0,
    repeats: 0,
    offered: 0,
    attempts: [0, 0],
    updates: [0, 0],
    changed: [0, 0],
    byAgent: [counts(), counts()],
  };
}
type Counts = ReturnType<typeof tally>;
export function update(row: number[], i: number, r: number, alpha = 0.18) {
  const old = row[i]!;
  row[i] = old + alpha * (r - old);
  return old !== row[i];
}
// Only the projected fields enter this function. No inferred reward.
export function absorb(
  p: Population,
  e: Partial<Event>,
  ids: number[],
  c: Counts,
  role = 3,
  pay?: [number, number],
  rates = [0.18, 0.18],
) {
  const { t, m, g, r } = e;
  c.offered++;
  for (const j of [0, 1]) {
    if (!(role & (1 << j))) continue;
    c.attempts[j]!++;
    const x = j ? m : t,
      y = j ? g : m;
    if (x === undefined || y === undefined || r === undefined) continue;
    const id = ids[j]!;
    c.byAgent[j]![id]!++;
    c.updates[j]!++;
    if (update((j ? p.read : p.send)[id]![x]!, y, pay ? pay[j]! : r, rates[j]!)) c.changed[j]!++;
  }
}
export const act = (row: number[], rng: RNG) =>
  rng.nextFloat() < 0.12 ? rng.nextInt(row.length) : rng.argmaxWithTieBreak(row, 0, row.length);
export const prior = (rare = 0.25) => [rare, ...[1, 2, 3].map(() => (1 - rare) / 3)];
export function live(
  p: Population,
  n: number,
  seed: number,
  label: string,
  opt: {
    rare?: number;
    pay?: Pay;
    rates?: number[];
    noise?: number;
    balanced?: boolean;
    curve?: boolean;
  } = {},
) {
  const env = RNG.fromDerived(seed, label + ' targets'),
    pair = RNG.fromDerived(seed, label + ' partners'),
    s = RNG.fromDerived(seed, label + ' send'),
    r = RNG.fromDerived(seed, label + ' read'),
    channel = RNG.fromDerived(seed, label + ' channel');
  const events: Event[] = [],
    curve: { step: number; accuracy: number }[] = [],
    c = tally(p.send.length),
    payoffs = [0, 0];
  const weights = prior(opt.rare);
  for (let i = 0; i < n; i++) {
    const pick = () => (opt.balanced ? i % p.send.length : pair.nextInt(p.send.length));
    const a = pick(),
      b =
        opt.balanced && i < n - (n % p.send.length)
          ? (a + Math.floor(i / p.send.length)) % p.send.length
          : pick();
    const t = env.nextFloat() < weights[0]! ? 0 : 1 + env.nextInt(3);
    const m = act(p.send[a]![t]!, s);
    const delivered = channel.nextFloat() < (opt.noise ?? 0) ? (m + 1) % p.read[0]!.length : m;
    const g = act(p.read[b]![delivered]!, r);
    const e = { t, m, g, r: Number(g === t) };
    events.push(e);
    const pay = (opt.pay ?? common)(e);
    payoffs[0]! += pay[0];
    payoffs[1]! += pay[1];
    absorb(p, e, [a, b], c, 1, pay, opt.rates);
    absorb(p, { ...e, m: delivered }, [a, b], c, 2, pay, opt.rates);
    c.offered--;
    if (opt.curve && ((i + 1) % 20 === 0 || i + 1 === n))
      curve.push({
        step: i + 1,
        accuracy: scores(freeze(p), undefined, undefined, undefined, weights).internal,
      });
  }
  c.unique = c.live = n;
  return { events, c, curve, payoffs: payoffs.map((x) => (n ? x / n : null)) };
}
export function replay(
  p: Population,
  records: Partial<Event>[],
  n: number,
  seed: number,
  role = 3,
  ordered = false,
  pay?: Pay,
) {
  const c = tally(p.send.length),
    rng = RNG.fromDerived(seed, 'replay');
  if (!records.length) return c;
  let order = records;
  for (let i = 0; i < n; i++) {
    if (!ordered && i % records.length === 0) order = rng.shuffle(records);
    const e = order[i % records.length]!,
      j = i % p.send.length;
    absorb(p, e, [j, j], c, role, pay?.(e as Event));
  }
  c.unique = Math.min(records.length, n);
  c.repeats = n - c.unique;
  return c;
}
export function point(policy: Code, a: Code, parent = a, b?: Code, weights = uniform(4)) {
  return { policy, prior: weights, ...scores(policy, a, parent, b, weights) };
}
export type Point = ReturnType<typeof point>;
export interface Branch {
  metrics?: Record<string, number | null>;
  label: string;
  before: Point;
  post: Point;
  final: Point;
  detail: Record<string, unknown>;
}
export function founder(d: Design, seed: number) {
  const p = fresh(d);
  const { events } = live(p, d.rounds, seed, 'founder', { rare: d.rare });
  const records = events.slice(Math.max(0, events.length - d.capacity)).map((e) => Object.freeze(e));
  return { p, code: freeze(p), records, seed };
}
export type Founder = ReturnType<typeof founder>;
export interface Context {
  d: Design;
  seed: number;
  a: Founder;
  b: Founder;
}
export function branch(
  ctx: Context,
  label: string,
  records: Partial<Event>[],
  options: {
    role?: number;
    live?: boolean;
    p?: Population;
    ordered?: boolean;
    n?: number;
    extra?: Record<string, unknown>;
  } = {},
): Branch {
  const { a, b, d, seed } = ctx,
    p = options.p ?? fresh(d);
  const snapshot = () => point(freeze(p), a.code, a.code, b.code);
  const before = snapshot();
  const exposure = options.live
    ? live(p, d.exposure, seed, 'extra', { balanced: true }).c
    : replay(p, records, options.n ?? d.exposure, seed, options.role, options.ordered);
  const post = snapshot();
  const practice = live(p, d.practice, seed, 'practice', { curve: true });
  return {
    label,
    metrics: {
      'Live extras': exposure.live,
      'Distinct examples': exposure.unique,
      'Repeated examples': exposure.repeats,
      'Sender updates': exposure.updates[0]!,
      'Receiver updates': exposure.updates[1]!,
      'Sender changes': exposure.changed[0]!,
      'Receiver changes': exposure.changed[1]!,
    },
    before,
    post,
    final: snapshot(),
    detail: {
      retained: records.length,
      exposure,
      practice: practice.c,
      curve: practice.curve,
      ...options.extra,
    },
  };
}
export function practice(ctx: Context) {
  return [
    branch(ctx, 'Authentic', ctx.a.records),
    branch(ctx, 'Extra live', [], { live: true }),
    branch(ctx, 'Unrelated', ctx.b.records),
    branch(ctx, 'None', []),
  ];
}
export function paired(delta: number[]) {
  const estimate = mean(delta);
  return {
    estimate,
    n: delta.length,
    se:
      delta.length === 1
        ? null
        : Math.sqrt(
            delta.reduce((v, x) => v + (x - estimate) ** 2, 0) / (delta.length * (delta.length - 1)),
          ),
  };
}
