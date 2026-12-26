import { createFreshPopulation, createDirectTransferPopulation, type Population } from './agents.ts';
import { SeededPRNG as RNG } from './prng.ts';

export const arms = {
  channel: ['Both intact', 'Random mark', 'Random symbol', 'Both random'],
  ritual: [
    'Shared cue',
    'Opposite cues',
    'Independent cues',
    'Both reversed',
    'Always first',
    'Always second',
  ],
  resume: ['Rest', 'Keep working', 'Competing task', 'Separate memory'],
} as const;
export type Intervention = keyof typeof arms;
export interface Settings {
  study: Intervention;
  seed: number;
  trials: number;
  rounds: number;
  symbols: number;
  interval: number;
}
export const initial: Settings = {
  study: 'channel',
  seed: 1988,
  trials: 20,
  rounds: 800,
  symbols: 4,
  interval: 200,
};
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
function pair(messages: number) {
  return createFreshPopulation({
    generation: 0,
    numSenders: 1,
    numReceivers: 1,
    numStates: 4,
    numSymbols: messages,
    architecture: 'tabular_q',
    initialQValue: 0.5,
  });
}
type Event = [number, number, number, number];
function practice(contexts: Population[], seed: number, n: number, shift = false) {
  const world = RNG.fromDerived(seed, 'targets'),
    cue = RNG.fromDerived(seed, 'cue'),
    rng = RNG.fromDerived(seed, 'choices');
  const events: Event[] = [];
  for (let i = 0; i < n; i++) {
    const t = world.nextInt(4),
      c = cue.nextInt(contexts.length);
    const sender = contexts[c]!.senders[0]!,
      receiver = contexts[c]!.receivers[0]!;
    const m = sender.selectSymbol(t, rng, 0.12, false);
    const g = receiver.selectState(m, rng, 0.12, false);
    const reward = Number(g === (shift ? (t + 1) % 4 : t));
    sender.update(t, m, reward, 0.2);
    receiver.update(m, g, reward, 0.2);
    events.push([c, t, m, g]);
  }
  return events;
}
function greedy(q: Float64Array, width: number) {
  return range(q.length / width).map((i) => {
    const row = Array.from(q.slice(i * width, (i + 1) * width));
    const max = Math.max(...row);
    const winners = row.map((x) => Number(max - x <= 1e-12));
    const count = winners.reduce((a, b) => a + b, 0);
    return winners.map((x) => x / count);
  });
}
function freeze(p: Population) {
  const s = p.senders[0]!,
    r = p.receivers[0]!;
  return { send: greedy(s.cloneQTable(), s.numSymbols), receive: greedy(r.cloneQTable(), 4) };
}
type Policy = ReturnType<typeof freeze>;
export function measure(s: Policy, r: Policy, randomMark = false, randomSymbol = false) {
  let total = 0;
  for (const [t, row] of s.send.entries())
    for (const [m, prob] of row.entries()) {
      const marks = randomMark ? [0, 1] : [m % 2];
      const symbols = randomSymbol ? range(row.length / 2) : [Math.floor(m / 2)];
      for (const a of symbols)
        for (const b of marks)
          total += (prob * r.receive[2 * a + b]![t]!) / (4 * marks.length * symbols.length);
    }
  return total;
}
// Uniform targets. Pool messages that the surviving component cannot distinguish,
// then choose the most likely target independently for each observation.
export function optimalDecoder(s: Policy, randomMark: boolean, randomSymbol: boolean) {
  const masses = new Map<number, number[]>();
  for (const [t, row] of s.send.entries())
    for (const [m, p] of row.entries()) {
      const key = (randomMark ? 0 : m % 2) + (randomSymbol ? 0 : m - (m % 2));
      const weights = masses.get(key) ?? [0, 0, 0, 0];
      weights[t] = weights[t]! + p / 4;
      masses.set(key, weights);
    }
  return [...masses.values()].reduce((sum, w) => sum + Math.max(...w), 0);
}

function history(d: Settings, i: number) {
  const seed = RNG.deriveSeed(d.seed, 'interventions', i);
  const contexts = range(d.study === 'ritual' ? 2 : 1).map(() =>
    pair(d.study === 'channel' ? d.symbols * 2 : 4),
  );
  const training = practice(contexts, seed, d.rounds);
  const policies = contexts.map(freeze);
  const a = policies[0]!,
    b = policies[1] ?? a;
  const same = (measure(a, a) + measure(b, b)) / 2;
  // Enumerate the possible public cue and the independent receiver coin.
  const cuePairs = {
    'Shared cue': [
      [a, a],
      [b, b],
    ],
    'Opposite cues': [
      [a, b],
      [b, a],
    ],
    'Independent cues': [
      [a, a],
      [a, b],
      [b, a],
      [b, b],
    ],
    'Both reversed': [
      [b, b],
      [a, a],
    ],
    'Always first': [[a, a]],
    'Always second': [[b, b]],
  } as const;
  const branches = arms[d.study].map((label) => {
    if (d.study === 'channel') {
      const mark = label === 'Random mark' || label === 'Both random';
      const symbol = label === 'Random symbol' || label === 'Both random';
      return { label, score: measure(a, a, mark, symbol), optimal: optimalDecoder(a, mark, symbol) };
    }
    if (d.study === 'ritual') {
      const pairs = cuePairs[label as keyof typeof cuePairs];
      return { label, score: pairs.reduce((sum, [s, r]) => sum + measure(s, r), 0) / pairs.length };
    }
    const worker = createDirectTransferPopulation(contexts[0]!, 1, 0.5);
    const other = label === 'Separate memory' ? pair(4) : worker;
    const activity =
      label === 'Rest'
        ? []
        : practice([other], RNG.deriveSeed(seed, 'break'), d.interval, label !== 'Keep working');
    const returning = freeze(worker);
    const recovery = practice([worker], RNG.deriveSeed(seed, 'recovery'), 40);
    const recovered = freeze(worker);
    return {
      label,
      score: measure(returning, returning),
      activity,
      returning,
      recovery,
      recovered,
      after: measure(recovered, recovered),
    };
  });
  return { seed, training, policies, baseline: same, branches };
}
export function intervene(d: Settings) {
  const steps = interventionSteps(d);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

// Yield between independent episodes so browsers without workers can share time with the UI.
export function* interventionSteps(d: Settings) {
  for (const [x, min, max] of [
    [d.seed, 1, 4294967295],
    [d.trials, 1, 100],
    [d.rounds, 10, 4000],
    [d.interval, 1, 1000],
  ] as const)
    if (!Number.isInteger(x) || x < min || x > max) throw new RangeError('Invalid experiment setting');
  if (typeof d.study !== 'string' || !Object.hasOwn(arms, d.study) || ![2, 4].includes(d.symbols))
    throw new RangeError('Invalid protocol');
  const trials: ReturnType<typeof history>[] = [];
  for (let i = 0; i < d.trials; i++) {
    trials.push(history(d, i));
    yield;
  }
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const summary = arms[d.study].map((label, i) => {
    const rows = trials.map((t) => t.branches[i]!);
    const differences = rows.map((b, j) => b.score - trials[j]!.baseline);
    const delta = mean(differences);
    const sd =
      d.trials === 1
        ? null
        : Math.sqrt(differences.reduce((s, x) => s + (x - delta) ** 2, 0) / (d.trials - 1));
    const after =
      d.study === 'resume'
        ? mean(
            rows.map((b) => {
              if (b.after === undefined) throw new Error('Missing recovery');
              return b.after;
            }),
          )
        : null;
    const optimal = d.study === 'channel' ? mean(rows.map((b) => b.optimal!)) : null;
    return { label, score: mean(rows.map((b) => b.score)), delta, sd, after, optimal };
  });
  return { protocol: 'interventions-1', design: { ...d }, trials, summary };
}
