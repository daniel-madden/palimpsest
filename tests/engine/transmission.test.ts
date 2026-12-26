import { it, expect } from 'vitest';
import { exact, pool, greedy, uniform, scores } from '../../src/engine/transmission/policy.ts';
import {
  defaults,
  fresh,
  live,
  freeze,
  founder,
  branch,
  replay,
  update,
} from '../../src/engine/transmission/core.ts';
import { run, catalog, steps } from '../../src/engine/transmission/index.ts';
import { inspect, probe } from '../../src/engine/transmission/dictionary.ts';
import { PalimpsestSimulation } from '../../src/engine/simulation.ts';
import { DEFAULT_CONFIG } from '../../src/engine/types.ts';
import { identify, project, confluence } from '../../src/engine/transmission/roles.ts';
import { criterion, conflict } from '../../src/engine/transmission/adaptation.ts';
import { masses, analog } from '../../src/engine/transmission/analog.ts';
import { repair } from '../../src/engine/transmission/repair.ts';
import { contrasts } from '../../src/engine/transmission/contrasts.ts';

const d = { ...defaults, trials: 1, rounds: 100, practice: 40 };
it('integrates priors, ties, unequal populations and asymmetric codes', () => {
  const id = [
      [1, 0],
      [0, 1],
    ],
    both = [
      [1, 0],
      [1, 0],
    ];
  expect(exact(id, id)).toBe(1);
  expect(exact(id, id.slice().reverse())).toBe(0);
  expect(exact(both, id, [0.8, 0.2])).toBe(0.8);
  expect(
    exact(
      id,
      [
        [0, 1],
        [0, 1],
      ],
      [0.8, 0.2],
    ),
  ).toBe(0.2);
  expect(exact(pool([both, id], [0.25, 0.75]), id)).toBe(0.875);
  expect(greedy([1, 1])).toEqual(uniform(2));
  expect(
    exact(
      id,
      id.map(() => uniform(2)),
    ),
  ).toBe(0.5);
  expect(() => exact(id, id, [1, 1])).toThrow();
});
it('frozen measurement leaves practice and history order unchanged', () => {
  const p = fresh(d),
    q = fresh(d);
  const code = freeze(p);
  live(p, 100, 1, 'x');
  live(q, 100, 1, 'x');
  expect(p).toEqual(q);
  expect(code).toEqual(freeze(fresh(d)));
  const ctx = { d, a: founder(d, 12), b: founder(d, 14), seed: 1 };
  const compare = (label: string) => branch(ctx, label, label === 'A' ? ctx.a.records : []);
  expect(['A', 'none'].map(compare)).toEqual(['none', 'A'].map(compare).reverse());
});
it('matches attempts per agent and preserves trial isolation', () => {
  const result = run({ ...d, capacity: 3, exposure: 17 });
  const [a, b] = result.trials[0]!.branches;
  expect(a!.detail.exposure).toMatchObject({
    unique: 3,
    repeats: 14,
    byAgent: [
      [9, 8],
      [9, 8],
    ],
  });
  expect(b!.detail.exposure).toMatchObject({
    live: 17,
    byAgent: [
      [9, 8],
      [9, 8],
    ],
  });
  expect(a!.before).toEqual(b!.before);
  expect(a!.before.policy).not.toBe(b!.before.policy);
  expect(() => run({ ...d, seed: NaN })).toThrow();
});
it('distinguishes loss and recurrence from missing evidence', () => {
  const id = [
      [1, 0],
      [0, 1],
    ],
    p = { send: id, read: id, counts: id, archive: id };
  const h = inspect([p, { ...p, send: id.map(() => uniform(2)) }, p], 0, 0, 0.5, 1);
  expect(h.map((x) => x.status)).toEqual(['established', 'lost', 'recurrent']);
  expect(
    inspect(
      [
        {
          ...p,
          counts: [
            [0, 0],
            [0, 0],
          ],
        },
      ],
      0,
      0,
      0,
      1,
    )[0]?.frequency,
  ).toBeNull();
  const sim = new PalimpsestSimulation(DEFAULT_CONFIG);
  sim.runToCompletion();
  const dict = sim.getSnapshot().dictionary!;
  expect(dict.length).toBe(4);
  expect(dict[0]!.counts.flat().reduce((x, y) => x + y)).toBe(1200);
  dict[0]!.counts[0]![0] = -1;
  expect(sim.getSnapshot().dictionary![0]!.counts[0]![0]).toBeGreaterThanOrEqual(0);
});
it('matches deletions for empty, absent and surplus cases', () => {
  for (const symbols of [4, 5])
    for (const capacity of [0, 1, 80]) {
      const rows = run({ ...d, study: 'lastWord', rare: 0, symbols, capacity }).trials[0]!.branches;
      expect(rows[0]!.post).toEqual(rows[2]!.post);
      expect(rows[2]!.post).toEqual(rows[3]!.post);
      expect(rows[2]!.final).toEqual(rows[3]!.final);
      for (const i of [2, 4]) expect(rows[i]!.detail.retained).toBe(rows[i + 1]!.detail.retained);
    }
});
it('preserves symbol marginals and confines channel edits to testing', () => {
  const rows = run({ ...d, study: 'falseDictionary' }).trials[0]!.branches;
  const symbols = (i: number) => (rows[i]!.detail.records as { m: number }[]).map((x) => x.m).sort();
  expect(symbols(0)).toEqual(symbols(1));
  expect(rows[7]!.final.internal).toBeCloseTo(0.25);
  expect(rows[7]!.detail.clean).toEqual([rows[0]!.before, rows[0]!.post, rows[0]!.final]);
  expect(rows[5]!.post.policy).not.toEqual(rows[5]!.before.policy);
});
it('redacted fields have no effect even under contradictory relabeling', () => {
  const x = fresh(d),
    y = fresh(d),
    a = founder(d, 10);
  const altered = a.records.map((e) => ({ ...e, t: 3 - e.t, r: 1 - e.r, g: 3 - e.g }));
  const first = project(a.records, 'm'),
    second = project(altered, 'm');
  expect(first).toEqual(second);
  expect(Object.keys(first[0]!)).toEqual(['m']);
  replay(x, first, 100, 123);
  replay(y, second, 100, 123);
  expect(x).toEqual(y);
  expect(x).toEqual(fresh(d));
  expect(run({ ...d, study: 'rosetta' }).trials[0]!.branches[6]!.detail.exposure).toMatchObject({
    updates: [80, 0],
  });
});
it('role gates exclude updates and empty archives have no examples', () => {
  const b = run({ ...d, study: 'interpreter' }).trials[0]!.branches[2]!;
  expect(b.post.policy.read).toEqual(b.before.policy.read);
  expect(b.detail.exposure).toMatchObject([{ updates: [80, 0] }, { updates: [0, 0] }]);
  expect(founder({ ...d, capacity: 0 }, 123).records).toEqual([]);
});
it('mixes identical multisets with pure endpoints and symmetric labels', () => {
  const a = founder(d, 7).code,
    b = founder(d, 8).code;
  expect(identify(a, a, a)).not.toContain('A');
  expect(identify(b, a, a)).toEqual(
    identify(a, b, a).map((x) => (x === 'A' ? 'B' : x === 'B' ? 'A' : x)),
  );
  const rows = run({ ...d, study: 'confluence' }).trials[0]!.branches;
  expect(rows[0]!.detail.na).toBe(80);
  expect(rows.filter((x) => x.label.startsWith('0% A')).map((x) => x.detail.na)).toEqual([0, 0, 0]);
  expect(rows.find((x) => x.label.startsWith('Identical'))!.detail.winners).not.toContain('B');
  for (let i = 0; i < 33; i += 3) {
    const sorted = (j: number) => [...(rows[j]!.detail.recordOrder as number[])].sort();
    expect(sorted(i)).toEqual(sorted(i + 1));
    expect(sorted(i)).toEqual(sorted(i + 2));
  }
});
it('zero reward is an update, zero rate is not, and conflict is explicit', () => {
  const row = [0.5];
  update(row, 0, 0, 0);
  expect(row[0]).toBe(0.5);
  update(row, 0, 0);
  expect(row[0]).toBeCloseTo(0.41);
  expect(conflict({ t: 0, g: 1, m: 2, r: 0 })).toEqual([1, 0]);
  const b = run({ ...d, study: 'bargain' }).trials[0]!.branches;
  expect(b.at(-1)!.detail.mid).toEqual(b.at(-3)!.detail.mid);
});
it('censors short curves and replaces every role', () => {
  expect(criterion([{ step: 1, accuracy: 1 }])).toBeNull();
  expect(criterion([20, 40, 60].map((step) => ({ step, accuracy: 0.75 })))).toBe(60);
  const b = run({ ...d, study: 'ratchet' }).trials[0]!.branches;
  expect(b[1]!.post).toEqual(b[1]!.before);
  expect(b[0]!.before.internal).toBeCloseTo(0.25);
});
it('integrates known densities and isolates plot resolution', () => {
  expect(masses(0.5, 0.5, 4)).toEqual([0.25, 0.25, 0.25, 0.25]);
  expect(masses(0, 0.25, 4)).toEqual([1, 0, 0, 0]);
  const a = analog(d, 1),
    b = analog({ ...d, bins: 35 }, 1);
  expect(a.arms.map((x) => x.final)).toEqual(b.arms.map((x) => x.final));
  expect(a.arms[1]!.final.internal).toBeCloseTo(0.25);
});
it('limits turns, matches random query rate and permits costly exploration', () => {
  const result = repair({ ...d, cost: 1, rounds: 2000, capacity: 400 }, 12);
  expect(result.records.some((x) => x.second !== null)).toBe(true);
  expect(result.records.every((x) => x.second === null || Number.isInteger(x.second))).toBe(true);
  const metrics = (i: number) =>
    (result.arms[i]!.detail.checkpoints as { rate: number; extraBits: number }[])[2]!;
  expect(metrics(0).rate).toBeCloseTo(metrics(3).rate);
  expect(metrics(4).extraBits).toBeCloseTo(0);
  expect(metrics(2).rate).toBe(1);
});
it('permits immediate turnover without claiming observations', () => {
  const sim = new PalimpsestSimulation(DEFAULT_CONFIG);
  sim.interveneForceTurnover();
  const p = sim.getSnapshot().dictionary![0]!;
  expect(p.counts.flat().every((n) => n === 0)).toBe(true);
});
it('integrates genuinely different directions and rejects corrupted probabilities', () => {
  const id = [
      [1, 0],
      [0, 1],
    ],
    flip = id.slice().reverse();
  const c = scores({ send: id, read: flip }, { send: id, read: id });
  expect([c.founderIn, c.founderOut, c.parentIn]).toEqual([0, 1, null]);
  expect(() => exact([[NaN, 0]], id)).toThrow();
  expect(() => pool([id, flip], [0.5, -0.5])).toThrow();
});
it('keeps screening evidence and uses identified outcomes only', () => {
  const report = run({ ...d, study: 'confluence', screen: 1, seed: 6 });
  expect(report.trials[0]!.branches.some((x) => x.label.startsWith('Unselected'))).toBe(true);
  expect(() => run({ ...d, study: 'confluence', trials: 20 })).toThrow();
  expect(() => run({ ...d, study: 'repair', agents: 2 })).toThrow();
  const r = run({ ...d, study: 'bargain', practice: 0 });
  expect(r.contrasts[1]!.paired).toBeNull();
});
for (const study of Object.keys(catalog)) {
  it(study + ' replays tiny histories and ignores branch ordering', () => {
    const config = { ...d, study, rounds: 20, agents: 1, practice: 0, exposure: 1, capacity: 1 };
    const expected = run(config);
    const stream = steps(config);
    stream.next();
    config.seed++;
    let item = stream.next();
    while (!item.done) item = stream.next();
    expect(item.value).toEqual(expected);
    expect(JSON.parse(JSON.stringify(expected))).toEqual(expected);
    expect(
      contrasts(
        study,
        expected.trials.map((x) => ({ branches: x.branches.slice().reverse() })),
      ),
    ).toEqual(expected.contrasts);
  });
}
it('counterfactual acts on the selected evidence without changing the source', () => {
  const sim = new PalimpsestSimulation(DEFAULT_CONFIG);
  sim.runToCompletion();
  const pages = sim.getSnapshot().dictionary!;
  const [t, m] = pages[0]!.outgoing![0]!.split(',').map(Number);
  const result = probe(pages, DEFAULT_CONFIG, 0, t!, m!);
  expect(result[0]!.updates).toBe(80);
  expect(result[1]!.updates).toBeLessThan(80);
  expect(result[1]!.updates).toBe(result[2]!.updates);
  expect(result[3]!.internal).toBeCloseTo(0.25);
  const absent = [
    { ...pages[0]!, outgoing: pages[0]!.outgoing!.filter((row) => !row.startsWith(`${t},${m},`)) },
  ];
  const [, removed, random] = probe(absent, DEFAULT_CONFIG, 0, t!, m!);
  expect(random).toEqual({ ...removed, label: 'random' });
  expect(pages).toEqual(sim.getSnapshot().dictionary);
});
it('founder labels do not alter shuffled learning at complementary exact counts', () => {
  const a = founder(d, 2),
    b = founder(d, 3);
  const first = confluence({ d, seed: 1, a, b }, [75])[0]!;
  const second = confluence({ d, seed: 1, a: b, b: a }, [25])[0]!;
  expect(first.final.policy).toEqual(second.final.policy);
  expect(first.final.founderIn).toBe(second.final.otherIn);
});
it('separates contradictions from omission and projects fresh values', () => {
  const rows = [
    { t: 0, m: 1, g: 0, r: 1 },
    { t: 0, m: 1, g: 2, r: 0 },
  ];
  const visible = project(rows, 'tmr');
  rows[0]!.m = 3;
  expect(visible[0]!.m).toBe(1);
  const p = fresh({ ...d, agents: 1 });
  const counts = replay(p, visible, 2, 1, 3, true);
  expect(counts.updates).toEqual([2, 0]);
  expect(p.send[0]![0]![1]).toBeCloseTo((0.5 + 0.18 * 0.5) * 0.82);
});
it('handles extreme analog capacity and distinguishes replay from plotting', () => {
  for (const [centers, width, offset] of [
    [2, 0.01, 0],
    [20, 0.5, 1],
  ] as const) {
    const design = { ...d, study: 'analog', agents: 1, centers, width, offset, noise: 0 };
    const result = run(design).trials[0]!.branches;
    expect(result[0]!.final).toEqual(result[4]!.final);
    for (const row of result[0]!.final.policy.send) expect(row.reduce((a, b) => a + b)).toBeCloseTo(1);
  }
});
it('rejects invalid or surprising settings before generating any trial', () => {
  for (const input of [
    { study: '__proto__' },
    { target: 4 },
    { width: 0 },
    { noise: Infinity },
    { seed: 1.5 },
    { rounds: 1e12 },
    { trials: 0 },
    { screen: 2 },
    { cost: -1 },
    { garbage: 3 },
  ])
    expect(() => run({ ...d, ...input })).toThrow();
});
