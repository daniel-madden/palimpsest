import { SeededPRNG as RNG } from '../prng.ts';
import { act, update, point, targets, type Design, type Branch } from './core.ts';
import { range, greedy, mean, sum, exact } from './policy.ts';

function fresh() {
  const table = (n: number, w = 4) => range(n).map(() => range(w).fill(0.5));
  return { first: table(4), second: table(16), accept: table(4), answer: table(16), query: table(4, 2) };
}
type Pair = ReturnType<typeof fresh>;
type Turn = { t: number; m: number; second: number | null; g: number; r: number };
function teach(p: Pair, e: Turn, cost: number, first = true, repair = true) {
  const { t, m, second, g, r } = e;
  if (first) {
    update(p.first[t]!, m, r);
    if (second === null) update(p.accept[m]!, g, r);
  }
  if (repair) {
    update(p.query[m]!, Number(second !== null), r - (second === null ? 0 : cost));
    if (second !== null) {
      update(p.second[t * 4 + m]!, second, r);
      update(p.answer[m * 4 + second]!, g, r);
    }
  }
}
export function practiceTurns(p: Pair, n: number, seed: number, d: Design) {
  const env = RNG.fromDerived(seed, 'repair environment'),
    s = RNG.fromDerived(seed, 'repair sender'),
    r = RNG.fromDerived(seed, 'repair receiver'),
    q = RNG.fromDerived(seed, 'request');
  const turns: Turn[] = [];
  for (let i = 0; i < n; i++) {
    const t = env.nextInt(4),
      m = act(p.first[t]!, s);
    const second = act(p.query[m]!, q) === 1 ? act(p.second[t * 4 + m]!, s) : null;
    const g = act(second === null ? p.accept[m]! : p.answer[m * 4 + second]!, r);
    const e = { t, m, second, g, r: Number(t === g) };
    teach(p, e, d.cost);
    turns.push(e);
  }
  return turns;
}
function information(rows: number[][]) {
  return sum(
    rows.map((row) =>
      sum(row.map((p, i) => (p === 0 ? 0 : 0.25 * p * Math.log2(p / mean(rows.map((r) => r[i]!)))))),
    ),
  );
}
export function protocol(p: Pair, mode: string, cost: number) {
  const first = p.first.map(greedy),
    second = p.second.map(greedy),
    accept = p.accept.map(greedy);
  const learned = p.query.map((row) => greedy(row)[1]!);
  const marginal = mean(first.map((row) => sum(row.map((x, i) => x * learned[i]!))));
  const rates = learned.map((x) =>
    mode === 'Single' ? 0 : mode === 'Compulsory' ? 1 : mode === 'Random' ? marginal : x,
  );
  const messages = range(16);
  const send = first.map((row, t) =>
    messages.map((k) => {
      const m = k >> 2,
        j = k % 4;
      return row[m]! * (mode === 'Repeat' ? Number(m === j) : second[t * 4 + m]![j]!);
    }),
  );
  const read = p.answer.map((row, k) => {
    const m = k >> 2,
      prob = rates[m]!,
      answer = greedy(row);
    return targets.map((t) => (1 - prob) * accept[m]![t]! + prob * answer[t]!);
  });
  const transcript = first.map((row, t) => [
    ...row.map((x, m) => x * (1 - rates[m]!)),
    ...send[t]!.map((x, k) => x * rates[k >> 2]!),
  ]);
  const byTarget = first.map((row) => sum(row.map((x, m) => x * rates[m]!)));
  const rate = mean(byTarget),
    accuracy = exact(send, read);
  return {
    code: { send, read },
    rates,
    byTarget,
    rate,
    messages: 1 + rate,
    utility: accuracy - rate * cost,
    gain: accuracy - exact(first, accept),
    extraBits: information(transcript) - information(first),
  };
}
export function repair(d: Design, seed: number) {
  const founder = fresh();
  const history = practiceTurns(founder, d.rounds, RNG.deriveSeed(seed, 'founder'), d);
  const records = history.slice(Math.max(0, d.rounds - d.capacity));
  const a = protocol(founder, 'Learned', d.cost).code;
  const arms: Branch[] = [];
  for (const inheritance of ['Both', 'First only', 'Repair only', 'Neither']) {
    const p = fresh();
    const before = structuredClone(p);
    const order = RNG.fromDerived(seed, 'repair archive').shuffle(records);
    const exposure = inheritance === 'Neither' || !records.length ? 0 : d.exposure;
    let queries = 0;
    for (let i = 0; i < exposure; i++) {
      const e = order[i % records.length]!;
      if (e.second !== null) queries++;
      teach(p, e, d.cost, inheritance !== 'Repair only', inheritance !== 'First only');
    }
    const post = structuredClone(p);
    const turns = practiceTurns(p, d.practice, seed, d);
    for (const condition of ['Learned', 'Single', 'Compulsory', 'Random', 'Repeat']) {
      const checkpoints = [before, post, p].map((x) => protocol(x, condition, d.cost));
      const score = (i: number) => point(checkpoints[i]!.code, a);
      const first = inheritance === 'Both' || inheritance === 'First only',
        repair = inheritance === 'Both' || inheritance === 'Repair only';
      const end = checkpoints[2]!;
      arms.push({
        metrics: {
          'Query rate': end.rate,
          'Messages per round': end.messages,
          Utility: end.utility,
          'Gain over single': end.gain,
          'Extra bits': end.extraBits,
        },
        label: inheritance + ' · ' + condition,
        before: score(0),
        post: score(1),
        final: score(2),
        detail: {
          exposure,
          queries,
          updates: {
            first: first ? exposure : 0,
            accept: first ? exposure - queries : 0,
            query: repair ? exposure : 0,
            second: repair ? queries : 0,
            answer: repair ? queries : 0,
          },
          practice: turns.length,
          liveQueries: turns.filter((e) => e.second !== null).length,
          checkpoints: checkpoints.map(({ code, ...rest }) => ({
            ...rest,
            accuracy: exact(code.send, code.read),
          })),
        },
      });
    }
  }
  return { a, records, arms };
}
