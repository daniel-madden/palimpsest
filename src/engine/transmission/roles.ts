import { SeededPRNG as RNG } from '../prng.ts';
import { mode } from './dictionary.ts';
import {
  branch,
  targets,
  point,
  fresh,
  freeze,
  replay,
  live,
  type Event,
  type Context,
  type Branch,
} from './core.ts';
import { sum, range, type Code, type Matrix } from './policy.ts';

export const masks = ['tmgr', 'tm', 'mg', 'tgr', 'mr', 'm', 'tmr', 'mgr', ''];
export function project(rows: Event[], fields: string) {
  return rows.map((e) => {
    const visible: Partial<Event> = {};
    for (const key of ['t', 'm', 'g', 'r'] as const) if (fields.includes(key)) visible[key] = e[key];
    return visible;
  });
}
export function rosetta(ctx: Context) {
  const shuffled = RNG.fromDerived(ctx.seed, 'visibility').shuffle(ctx.a.records);
  return masks.map((fields) => {
    const visible = project(shuffled, fields);
    const result = branch(ctx, fields || 'No evidence', fields ? visible : [], {
      extra: {
        visible: fields ? visible : [],
        capabilities: {
          sender: [...'tmr'].every((x) => fields.includes(x)),
          receiver: [...'mgr'].every((x) => fields.includes(x)),
        },
      },
    });
    result.metrics = {
      ...result.metrics,
      'Sender capable (1 yes)': Number([...'tmr'].every((x) => fields.includes(x))),
      'Receiver capable (1 yes)': Number([...'mgr'].every((x) => fields.includes(x))),
    };
    return result;
  });
}
export function distance(a: Matrix, b: Matrix) {
  return sum(a.map((row, i) => sum(row.map((v, j) => Math.abs(v - b[i]![j]!))) / 2)) / a.length;
}
export function interpreter(ctx: Context) {
  const { a, b, d, seed } = ctx;
  const arms = [
    ['Both', 'A', 'A'],
    ['Neither', '', ''],
    ['Sender only', 'A', ''],
    ['Receiver only', '', 'A'],
    ['A sends B reads', 'A', 'B'],
    ['B sends A reads', 'B', 'A'],
    ['Experienced sender', 'copy', ''],
    ['Experienced receiver', '', 'copy'],
  ] as const;
  return arms.map(([label, s, r]) => {
    const p = fresh(d);
    if (s === 'copy') p.send = structuredClone(a.p.send);
    if (r === 'copy') p.read = structuredClone(a.p.read);
    const before = point(freeze(p), a.code, a.code, b.code);
    const exposure = [s, r].map((source, i) =>
      replay(p, source === 'A' ? a.records : source === 'B' ? b.records : [], d.exposure, seed, 1 << i),
    );
    const post = point(freeze(p), a.code, a.code, b.code);
    const { curve, c } = live(p, d.practice, seed, 'practice', { curve: true });
    return {
      label,
      metrics: {
        'Sender replay updates': exposure[0]!.updates[0]!,
        'Receiver replay updates': exposure[1]!.updates[1]!,
        'Sender drift': distance(before.policy.send, post.policy.send),
        'Receiver drift': distance(before.policy.read, post.policy.read),
        'Rounds to 75%':
          post.internal >= 0.75 ? 0 : (curve.find((x) => x.accuracy >= 0.75)?.step ?? null),
      },
      before,
      post,
      final: point(freeze(p), a.code, a.code, b.code),
      detail: {
        exposure,
        practice: c,
        curve,
        acquired: post.internal >= 0.75 ? 0 : (curve.find((x) => x.accuracy >= 0.75)?.step ?? null),
        senderChange: distance(before.policy.send, post.policy.send),
        receiverChange: distance(before.policy.read, post.policy.read),
      },
    };
  });
}
export function identify(a: Code, b: Code, p: Code) {
  return targets.map((t) => {
    const x = mode(a.send[t]!),
      y = mode(b.send[t]!),
      z = mode(p.send[t]!);
    if (x === null || y === null) return 'uncertain ancestors';
    if (x === y) return 'agreement';
    if (z === null || mode(p.read[z]!) === null) return 'uncertain';
    if (mode(p.read[z]!) !== t) return 'neither';
    return z === x ? 'A' : z === y ? 'B' : 'neither';
  });
}
export const shares = [100, 90, 75, 60, 51, 50, 49, 40, 25, 10, 0];
export function* confluenceSteps(ctx: Context, proportions = shares) {
  const { d, a, b, seed } = ctx;
  const rows: Branch[] = [];
  const n = Math.min(d.exposure, a.records.length, b.records.length);
  const same = branch({ ...ctx, b: a }, 'Identical founders · A + A', a.records, {
    n,
    extra: { identical: true },
  });
  same.detail.winners = identify(a.code, a.code, same.final.policy);
  const samples = [a, b].map((f) => RNG.fromDerived(f.seed, 'sample').shuffle(f.records));
  for (const share of proportions) {
    yield;
    const na = Math.round((n * share) / 100);
    const left = samples[0]!.slice(0, na),
      right = samples[1]!.slice(0, n - na);
    const mixed = [...left, ...right];
    // Canonical ordering makes shuffling invariant to exchange of A/B labels.
    const shuffled = RNG.fromDerived(seed, 'mix').shuffle(
      a.seed <= b.seed ? mixed : [...right, ...left],
    );
    for (const [order, records] of [
      ['shuffled', shuffled],
      ['A first', mixed],
      ['B first', [...right, ...left]],
    ] as const) {
      const before = point(freeze(fresh(d)), a.code, a.code, b.code);
      let parent = a.code,
        evidence = [...records];
      const chain: {
        g: number;
        exposure: ReturnType<typeof replay>;
        practice: ReturnType<typeof replay>;
        post: ReturnType<typeof point>;
        final: ReturnType<typeof point>;
        winners: string[];
        minority: number | null;
        hybrid: boolean;
      }[] = [];
      for (let g = 1; g < d.generations; g++) {
        const p = fresh(d);
        const exposure = replay(
          p,
          evidence,
          g === 1 ? n : d.exposure,
          RNG.deriveSeed(seed, 'mix replay', g),
          3,
          g === 1,
        );
        const post = point(freeze(p), a.code, parent, b.code);
        const practice = live(p, d.practice, seed, 'mixture ' + g);
        const final = point(freeze(p), a.code, parent, b.code);
        const winners = identify(a.code, b.code, final.policy);
        const minority =
          na * 2 === n ? null : winners.filter((x) => x === (na * 2 < n ? 'A' : 'B')).length;
        const hybrid = winners.includes('A') && winners.includes('B') && final.internal >= 0.75;
        chain.push({ g, exposure, practice: practice.c, post, final, winners, minority, hybrid });
        parent = final.policy;
        evidence = practice.events.slice(Math.max(0, practice.events.length - d.capacity));
      }
      rows.push({
        metrics: {
          'A examples': na,
          'B examples': n - na,
          'Minority wins': chain[0]!.minority,
          'Hybrid (1 yes)': Number(chain[0]!.hybrid),
          'Last internal': chain.at(-1)!.final.internal,
        },
        label: share + '% A · ' + order,
        before,
        post: chain[0]!.post,
        final: chain[0]!.final,
        detail: {
          na,
          nb: n - na,
          chain,
          recordOrder: records.map((x) =>
            a.records.includes(x) ? a.records.indexOf(x) : -1 - b.records.indexOf(x),
          ),
          persistentHybrid: chain.every((x) => x.hybrid),
          retainedWins: range(4).filter(
            (t) =>
              ['A', 'B'].includes(chain[0]!.winners[t]!) &&
              chain.every((x) => x.winners[t] === chain[0]!.winners[t]),
          ),
        },
      });
    }
  }
  rows.push(same);
  return rows;
}

export function confluence(ctx: Context, proportions = shares) {
  const work = confluenceSteps(ctx, proportions);
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}
