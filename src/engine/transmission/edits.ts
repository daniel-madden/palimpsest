import { matchedSubset } from './subset.ts';
import { SeededPRNG as RNG } from '../prng.ts';
import { branch, targets, type Context, type Branch, type Event, type Point } from './core.ts';
import { fidelity, mean, range, uniform, sum, scores, type Code } from './policy.ts';

export function lastWord(ctx: Context) {
  const { a, d, seed } = ctx;
  const rows = a.records,
    random = matchedSubset(rows, RNG.fromDerived(seed, 'deletion'));
  const one = [d.target],
    two = [...one, (d.target + 1) % 4];
  const keep = (missing: number[]) => rows.filter((e) => !missing.includes(e.t));
  const size = (x: Event[]) => random(x.length);
  const arms: [string, Event[]][] = [
    ['Intact', rows],
    ['None', []],
    ['Remove one', keep(one)],
    ['Random one', size(keep(one))],
    ['Remove two', keep(two)],
    ['Random two', size(keep(two))],
  ];
  return arms.map(([label, records]) => {
    const b = branch(ctx, label, records);
    const compare = (x: Point, missing: number[]) => {
      const other = targets.filter((t) => !missing.includes(t));
      const incoming = fidelity(a.code.send, x.policy.read),
        outgoing = fidelity(x.policy.send, a.code.read);
      const unused = range(d.symbols).filter((m) => !records.some((e) => e.m === m && e.r === 1));
      return {
        missing,
        incoming,
        outgoing,
        unused,
        missingRecovery: mean(missing.map((t) => (incoming[t]! + outgoing[t]!) / 2)),
        collateralDrift: mean(
          other.map((t) => sum(x.policy.send[t]!.map((p, m) => Math.abs(p - a.code.send[t]![m]!))) / 2),
        ),
      };
    };
    const missing = label.endsWith('two') ? two : one;
    const post = compare(b.post, missing),
      final = compare(b.final, missing);
    b.metrics = {
      ...b.metrics,
      Retained: records.length,
      'Missing recovery after exposure': post.missingRecovery,
      'After practice': final.missingRecovery,
      'Other targets drift': final.collateralDrift,
      'Unused successful symbols': post.unused.length,
    };
    b.detail.targets = [one, two].map((missing) => ({
      post: compare(b.post, missing),
      final: compare(b.final, missing),
    }));
    b.detail.retainedRecords = records;
    return b;
  });
}
export function falseDictionary(ctx: Context) {
  const { a, d, seed } = ctx,
    n = d.symbols,
    rows = a.records;
  const shuffle = RNG.fromDerived(seed, 'column').shuffle(rows.map((e) => e.m));
  const random = matchedSubset(rows, RNG.fromDerived(seed, 'filter'));
  const edit = (f: (m: number, i: number) => number) => rows.map((e, i) => ({ ...e, m: f(e.m, i) }));
  const yes = rows.filter((e) => e.r === 1),
    no = rows.filter((e) => e.r === 0);
  const arms: [string, Event[]][] = [
    ['Normal', rows],
    ['Shuffle column', edit((_, i) => shuffle[i]!)],
    ['Translate', edit((m) => (m + 1) % n)],
    ['Success only', yes],
    ['Matched success', random(yes.length)],
    ['Failure only', no],
    ['Matched failure', random(no.length)],
  ];
  const results = arms.map(([label, records]) => {
    const b = branch(ctx, label, records);
    b.detail.records = records;
    if (label === 'Shuffle column')
      b.detail.accidental = records.filter((e, i) => e.m === rows[i]!.m).length;
    if (label === 'Shuffle column')
      b.metrics = { ...b.metrics, 'Unchanged messages': Number(b.detail.accidental) };
    if (label === 'Translate') {
      const inverse = (p: Code) => ({
        send: p.send.map((row) => row.map((_, m) => row[(m + 1) % n]!)),
        read: p.read.map((_, m) => p.read[(m + 1) % n]!),
      });
      const aligned = [b.post, b.final].map((x) => scores(inverse(x.policy), a.code));
      b.detail.aligned = aligned;
      b.metrics = {
        ...b.metrics,
        'Aligned A → current': aligned[1]!.founderIn,
        'Aligned current → A': aligned[1]!.founderOut,
      };
    }
    return b;
  });
  // Apply the receiver-side transformation to every cross-play partner, including ancestors.
  for (const label of ['Randomize', 'Mask 0', 'Swap 0/1']) {
    const channel = (p: Code): Code => ({
      ...p,
      read: p.read.map((row, m) =>
        label === 'Randomize'
          ? targets.map((t) => mean(p.read.map((r) => r[t]!)))
          : label === 'Mask 0'
            ? m === 0
              ? uniform(4)
              : row
            : p.read[m < 2 ? 1 - m : m]!,
      ),
    });
    const b: Branch = structuredClone(results[0]!);
    b.label = 'Evaluation · ' + label;
    b.detail.clean = [b.before, b.post, b.final];
    const modify = (x: Point) => {
      const policy = channel(x.policy);
      return { ...x, policy, ...scores(policy, channel(a.code), channel(a.code), channel(ctx.b.code)) };
    };
    b.before = modify(b.before);
    b.post = modify(b.post);
    b.final = modify(b.final);
    b.detail.receiverA = channel(a.code);
    results.push(b);
  }
  return results;
}
