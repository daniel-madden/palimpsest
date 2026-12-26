import { createDirectTransferPopulation, createFreshPopulation, type Population } from './agents.ts';
import { SeededPRNG as RNG } from './prng.ts';

export const studies = {
  daughter: ['Blank', 'One sender', 'Collective', 'Curated', 'Unrelated', 'Copied pair'],
  school: ['No lessons', 'Random', 'Balanced', 'Learned', 'Matched random'],
  museum: ['Cleared', 'Intact', 'Moved', 'Foreign', 'Restored', 'Edited'],
} as const;
export type Study = keyof typeof studies;
export interface Design {
  study: Study;
  seed: number;
  trials: number;
  rounds: number;
  budget: number;
  cost: number;
  erasedSites: number;
}
export const defaults: Design = {
  study: 'daughter',
  seed: 1988,
  trials: 20,
  rounds: 800,
  budget: 8,
  cost: 0.02,
  erasedSites: 1,
};
const ids = [0, 1, 2, 3];
function fresh(size: number) {
  return createFreshPopulation({
    generation: size === 2 ? 0 : 1,
    numSenders: size,
    numReceivers: size,
    numStates: 4,
    numSymbols: 4,
    architecture: 'tabular_q',
    initialQValue: 0.5,
  });
}
interface Exchange {
  sender: number;
  receiver: number;
  target: number;
  symbol: number;
  guess: number;
}
function learn(p: Population, e: Exchange) {
  const reward = Number(e.target === e.guess);
  p.senders[0]!.update(e.target, e.symbol, reward, 0.2);
  p.receivers[0]!.update(e.symbol, e.guess, reward, 0.2);
}
function train(p: Population, seed: number, rounds: number) {
  const world = RNG.fromDerived(seed, 'world');
  const choices = RNG.fromDerived(seed, 'choices');
  const log: Exchange[] = [];
  for (let i = 0; i < rounds; i++) {
    const sender = world.nextInt(p.senders.length);
    const receiver = world.nextInt(p.receivers.length);
    const target = world.nextInt(4);
    const s = p.senders[sender]!,
      r = p.receivers[receiver]!;
    const symbol = s.selectSymbol(target, choices, 0.12, false);
    const guess = r.selectState(symbol, choices, 0.12, false);
    const reward = Number(target === guess);
    s.update(target, symbol, reward, 0.2);
    r.update(symbol, guess, reward, 0.2);
    log.push({ sender, receiver, target, symbol, guess });
  }
  return log;
}

// Uniformly resolve greedy ties, including completely unobserved rows.
function policy(table: Float64Array) {
  return ids.map((i) => {
    const row = Array.from(table.slice(i * 4, i * 4 + 4));
    let best = -Infinity;
    for (const value of row) if (value > best + 1e-12) best = value;
    const ties = row.filter((x) => Math.abs(x - best) <= 1e-12).length;
    return row.map((x) => (Math.abs(x - best) <= 1e-12 ? 1 / ties : 0));
  });
}
function snapshot(p: Population) {
  return {
    send: p.senders.map((a) => policy(a.cloneQTable())),
    receive: p.receivers.map((a) => policy(a.cloneQTable())),
  };
}
type Policies = ReturnType<typeof snapshot>;
export function accuracy(a: Policies, b: Policies) {
  let correct = 0;
  for (const s of a.send)
    for (const r of b.receive)
      for (const t of ids) for (const m of ids) correct += s[t]![m]! * r[m]![t]!;
  return correct / (4 * a.send.length * b.receive.length);
}
function evaluate(p: Population, founder: Policies) {
  const student = snapshot(p);
  const forward = accuracy(founder, student),
    reverse = accuracy(student, founder);
  return {
    student,
    forward,
    reverse,
    compatibility: (forward + reverse) / 2,
    internal: accuracy(student, student),
  };
}

// A site retains only its last mark. The learner treats marks as examples,
// without access to the founding receiver's guess or reward.
function sites(records: Exchange[]) {
  const marks: (number | null)[] = ids.map(() => null);
  for (const e of records) marks[e.target] = e.symbol;
  return marks;
}
function curriculum(pool: Exchange[], budget: number) {
  const selected: Exchange[] = [];
  for (const t of ids) {
    const example = pool.find((e) => e.target === t && e.guess === t);
    if (example) selected.push(example);
  }
  return [...selected, ...pool.filter((e) => !selected.includes(e))].slice(0, budget);
}
function student(records: Exchange[]) {
  const p = fresh(1);
  records.forEach((e) => learn(p, e));
  return p;
}

// Learn whether to spend a full lesson budget and how to select examples.
// Each training episode has independent founders and a new pupil.
function* teacher(d: Design) {
  const actions = ['No lessons', 'Random', 'Balanced'];
  const means = [0, 0, 0],
    counts = [0, 0, 0];
  const history = [];
  const rng = RNG.fromDerived(d.seed, 'teacher');
  for (let i = 0; i < 72; i++) {
    const p = fresh(2);
    const records = rng.shuffle(train(p, RNG.deriveSeed(d.seed, 'school training', i), d.rounds));
    const action =
      i < 3 ? i : rng.nextFloat() < 0.25 ? rng.nextInt(3) : rng.argmaxWithTieBreak(means, 0, 3);
    const examples =
      action === 0 ? [] : action === 1 ? records.slice(0, d.budget) : curriculum(records, d.budget);
    const score = evaluate(student(examples), snapshot(p)).compatibility;
    const utility = score - d.cost * examples.length;
    counts[action] = counts[action]! + 1;
    means[action] = means[action]! + (utility - means[action]!) / counts[action]!;
    history.push({ action, score, utility, founder: snapshot(p), examples });
    yield;
  }
  return { actions, means, counts, history, choice: actions[means.indexOf(Math.max(...means))]! };
}

function trial(d: Design, index: number, choice?: string) {
  const seed = RNG.deriveSeed(d.seed, 'culture test', index);
  const parents = fresh(2);
  const records = train(parents, seed, d.rounds);
  const foreign = train(fresh(2), RNG.deriveSeed(seed, 'foreign'), d.rounds);
  const founder = snapshot(parents);
  const pool = RNG.fromDerived(seed, 'examples').shuffle(records);
  const marks = sites(records);
  const moved = RNG.fromDerived(seed, 'movement').shuffle(marks);
  const practiceSeed = RNG.deriveSeed(seed, 'practice');
  const restored = moved.slice();
  marks.forEach((mark, i) => {
    restored[i] = mark;
  });
  const branches = studies[d.study].map((label) => {
    const method = label === 'Learned' ? choice : label;
    let examples: Exchange[] = [];
    let artifacts: (number | null)[] | undefined;
    if (d.study === 'museum') {
      artifacts =
        method === 'Cleared'
          ? ids.map(() => null)
          : method === 'Moved'
            ? moved
            : method === 'Edited'
              ? marks.map((m, i) => (d.erasedSites & (1 << i) ? null : m))
              : method === 'Foreign'
                ? sites(foreign)
                : method === 'Restored'
                  ? restored
                  : marks.slice();
      artifacts.forEach((symbol, target) => {
        if (symbol !== null) examples.push({ target, symbol, guess: target, sender: 0, receiver: 0 });
      });
    } else if (method === 'One sender') examples = pool.filter((e) => e.sender === 0).slice(0, d.budget);
    else if (method === 'Collective' || method === 'Random') examples = pool.slice(0, d.budget);
    else if (method === 'Curated' || method === 'Balanced') examples = curriculum(pool, d.budget);
    else if (method === 'Unrelated')
      examples = RNG.fromDerived(seed, 'examples').shuffle(foreign).slice(0, d.budget);
    else if (method === 'Matched random' && choice !== 'No lessons')
      examples = RNG.fromDerived(seed, 'matched').shuffle(records).slice(0, d.budget);
    const pupil =
      method === 'Copied pair'
        ? createDirectTransferPopulation(
            {
              generation: 0,
              senders: [parents.senders[0]!],
              receivers: [parents.receivers[0]!],
            },
            1,
            0.5,
          )
        : student(examples);
    const before = evaluate(pupil, founder);
    const practice = train(pupil, practiceSeed, 40);
    const after = evaluate(pupil, founder);
    const utility = before.compatibility - (d.study === 'school' ? d.cost * examples.length : 0);
    // Only the final eight live exchanges reach the second successor.
    const descendant = evaluate(student(practice.slice(-8)), founder);
    return { label, examples, artifacts, before, practice, after, utility, descendant };
  });
  return {
    seed,
    records,
    foreign,
    founder,
    founderAccuracy: accuracy(founder, founder),
    marks,
    branches,
  };
}
export function runStudy(d: Design) {
  const steps = studySteps(d);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

// Yield between independent episodes so browsers without workers can share time with the UI.
export function* studySteps(d: Design) {
  if (
    !Object.hasOwn(studies, d.study) ||
    typeof d.study !== 'string' ||
    !Number.isInteger(d.seed) ||
    d.seed < 1 ||
    d.seed > 4294967295 ||
    !Number.isInteger(d.trials) ||
    d.trials < 1 ||
    d.trials > 100 ||
    !Number.isInteger(d.rounds) ||
    d.rounds < 100 ||
    d.rounds > 4000 ||
    !Number.isInteger(d.budget) ||
    d.budget < 1 ||
    d.budget > 32 ||
    !Number.isInteger(d.erasedSites) ||
    d.erasedSites < 0 ||
    d.erasedSites > 15 ||
    !Number.isFinite(d.cost) ||
    d.cost < 0 ||
    d.cost > 1
  )
    throw new RangeError('Invalid study settings');
  const instructor = d.study === 'school' ? yield* teacher(d) : undefined;
  const trials: ReturnType<typeof trial>[] = [];
  for (let i = 0; i < d.trials; i++) {
    trials.push(trial(d, i, instructor?.choice));
    yield;
  }
  const summary = studies[d.study].map((label, i) => {
    const rows = trials.map((t) => t.branches[i]!);
    const mean = (f: (b: (typeof rows)[number]) => number) =>
      rows.reduce((s, b) => s + f(b), 0) / rows.length;
    const delta = rows.map(
      (b, j) => b.before.compatibility - trials[j]!.branches[0]!.before.compatibility,
    );
    const difference = delta.reduce((s, x) => s + x, 0) / rows.length;
    const sd =
      rows.length === 1
        ? null
        : Math.sqrt(delta.reduce((s, x) => s + (x - difference) ** 2, 0) / (rows.length - 1));
    return {
      label,
      examples: mean((b) => b.examples.length),
      before: mean((b) => b.before.compatibility),
      after: mean((b) => b.after.compatibility),
      descendant: mean((b) => b.descendant.compatibility),
      internal: mean((b) => b.after.internal),
      utility: mean((b) => b.utility),
      difference,
      sd,
    };
  });
  return { protocol: 'culture-1', design: { ...d }, instructor, trials, summary };
}
