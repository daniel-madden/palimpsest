import { it, expect, describe } from 'vitest';
import {
  initial,
  intervene,
  measure,
  optimalDecoder,
  type Settings,
} from '../../src/engine/interventions.ts';

const run = (changes: Partial<Settings>) => intervene({ ...initial, trials: 4, rounds: 60, ...changes });
const oneHot = (n: number, i: number) => Array.from({ length: n }, (_, j) => Number(i === j));
it('distinguishes a genuinely redundant mark from a necessary bit', () => {
  const split = {
    send: [0, 1, 2, 3].map((i) => oneHot(4, i)),
    receive: [0, 1, 2, 3].map((i) => oneHot(4, i)),
  };
  const redundant = {
    send: [0, 1, 2, 3].map((i) => oneHot(8, 2 * i)),
    receive: split.receive.flatMap((row) => [row, row]),
  };
  for (const p of [split, redundant]) {
    expect(measure(p, p)).toBe(1);
    expect(measure(p, p, true, true)).toBe(0.25);
  }
  expect(optimalDecoder(split, true, false)).toBe(0.5);
  expect(optimalDecoder(redundant, true, false)).toBe(1);
  expect(measure(split, split, true)).toBe(0.5);
  expect(measure(split, split, false, true)).toBe(0.5);
  expect(measure(redundant, redundant, true)).toBe(1);
  expect(measure(redundant, redundant, false, true)).toBe(0.25);
});
describe.each(['channel', 'ritual', 'resume'] as const)('%s', (study) => {
  it('reproduces all exchanges while varying the seed changes histories', () => {
    const a = run({ study, trials: 1 });
    expect(a).toEqual(run({ study, trials: 1 }));
    expect(a.trials[0]).toEqual(run({ study }).trials[0]);
    expect(a.trials[0]!.training).not.toEqual(run({ study, seed: 1 }).trials[0]!.training);
    expect(a.summary.every((b) => b.sd === null)).toBe(true);
  });
  it('calculates sample spread from paired changes', () => {
    const r = run({ study, trials: 2, seed: 4294967295 });
    r.summary.forEach((b, i) => {
      const diffs = r.trials.map((t) => t.branches[i]!.score - t.baseline);
      expect(b.delta).toBeCloseTo((diffs[0]! + diffs[1]!) / 2, 12);
      expect(b.sd).toBeCloseTo(Math.abs(diffs[0]! - diffs[1]!) / Math.sqrt(2), 12);
    });
  });
});
it.each([2, 4])('respects the information ceiling with %i symbols and one mark', (symbols) => {
  for (const t of run({ symbols, trials: 20, rounds: 10 }).trials) {
    expect(t.branches[1]!.score).toBeLessThanOrEqual(symbols / 4 + 1e-12);
    expect(t.branches[2]!.score).toBeLessThanOrEqual(0.5 + 1e-12);
    expect(t.branches[3]!.score).toBeCloseTo(0.25, 12);
  }
});
it('preserves paired performance when cues are jointly reversed', () => {
  for (const t of run({ study: 'ritual' }).trials) {
    const x = t.branches.map((b) => b.score);
    expect(x[0]).toBe(x[3]);
    expect(x[2]).toBeCloseTo((x[0]! + x[1]!) / 2, 12);
    expect(x[0]).toBeCloseTo((x[4]! + x[5]!) / 2, 12);
  }
});
it('isolates competing updates while preserving matched targets', () => {
  for (const t of run({ study: 'resume' }).trials) {
    const rest = t.branches[0]!,
      separate = t.branches[3]!;
    expect(rest.returning).toEqual(t.policies[0]);
    expect(separate.recovery).toEqual(rest.recovery);
    expect(separate.recovered).toEqual(rest.recovered);
    expect(rest.activity).toEqual([]);
    for (const b of t.branches.slice(1)) {
      expect(b.activity!.map((e) => e[1])).toEqual(t.branches[1]!.activity!.map((e) => e[1]));
      expect(b.recovery!.map((e) => e[1])).toEqual(rest.recovery!.map((e) => e[1]));
    }
  }
});
it.each([
  { trials: 0 },
  { seed: NaN },
  { rounds: 9 },
  { interval: 1001 },
  { symbols: 3 },
  { study: 'constructor' },
])('rejects invalid settings %j', (patch) => {
  expect(() => run(patch as Partial<Settings>)).toThrow(RangeError);
});
