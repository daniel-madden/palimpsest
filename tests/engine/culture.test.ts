import { describe, expect, it } from 'vitest';
import { accuracy, defaults, runStudy, type Design } from '../../src/engine/culture.ts';

const run = (patch: Partial<Design> = {}) => runStudy({ ...defaults, trials: 3, rounds: 200, ...patch });
const branch = (t: ReturnType<typeof run>['trials'][number], label: string) =>
  t.branches.find((b) => b.label === label)!;
const matrix = (shift: number) =>
  Array.from({ length: 4 }, (_, i) => [0, 1, 2, 3].map((j) => Number((i + shift) % 4 === j)));
const code = (shift: number) => ({ send: [matrix(shift)], receive: [matrix(4 - shift)] });

describe('exact evaluation', () => {
  it('distinguishes within-group coordination from cross-play', () => {
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) expect(accuracy(code(i), code(j))).toBe(Number(i === j));
  });
  it('weights each partner equally', () => {
    expect(accuracy({ ...code(0), send: [matrix(0), matrix(1)] }, code(0))).toBe(0.5);
  });
  it('uses missing SD for one trial and exact chance before exposure', () => {
    const result = run({ trials: 1 });
    expect(result.summary.every((r) => r.sd === null)).toBe(true);
    expect(result.summary[0]!.before).toBe(0.25);
  });
  it('uses the sample denominator across paired histories', () => {
    const r = run({ trials: 2 });
    for (const row of r.summary) {
      const [a, b] = r.trials.map((t) => branch(t, row.label).before.compatibility) as [number, number];
      expect(row.sd).toBeCloseTo(Math.abs(a - b) / Math.sqrt(2), 12);
    }
  });
});

describe.each(['daughter', 'school', 'museum'] as const)('%s checkpoints', (study) => {
  it('replays exactly and preserves earlier trials as the sample grows', () => {
    const r = run({ study });
    expect(run({ study })).toEqual(r);
    const more = run({ study, trials: 4 });
    expect(more.trials.slice(0, 3)).toEqual(r.trials);
    expect(more.instructor).toEqual(r.instructor);
  });
  it('holds practice targets constant, includes all histories and bounds all probabilities', () => {
    const r = run({ study, seed: 4294967295, rounds: 100, budget: 32, trials: 7 });
    expect(r.trials).toHaveLength(7);
    for (const t of r.trials)
      for (const b of t.branches) {
        expect(b.practice.map((e) => e.target)).toEqual(t.branches[0]!.practice.map((e) => e.target));
        for (const ev of [b.before, b.after, b.descendant]) {
          expect(ev.compatibility).toBe((ev.forward + ev.reverse) / 2);
          for (const x of [ev.forward, ev.reverse, ev.internal])
            expect(x >= 0 && x <= 1 + 1e-12).toBe(true);
        }
      }
  });
});
it('selects records from the intended sources and covers available successful targets', () => {
  for (const t of run().trials) {
    expect(branch(t, 'One sender').examples.every((e) => e.sender === 0)).toBe(true);
    for (const e of branch(t, 'Unrelated').examples) expect(t.foreign).toContain(e);
    const targets = (pool: typeof t.records) =>
      new Set(pool.filter((e) => e.guess === e.target).map((e) => e.target));
    expect(targets(branch(t, 'Curated').examples)).toEqual(targets(t.records));
    expect(branch(t, 'Copied pair').before.student.send[0]).toEqual(t.founder.send[0]);
  }
});
it('learns to abstain at prohibitive cost and matches exposure exactly', () => {
  for (const cost of [0, 1]) {
    const r = run({ study: 'school', cost });
    if (cost === 1) expect(r.instructor!.choice).toBe('No lessons');
    else expect(r.instructor!.choice).not.toBe('No lessons');
    for (const t of r.trials) {
      const learned = branch(t, 'Learned');
      expect(learned.before).toEqual(branch(t, r.instructor!.choice).before);
      expect(learned.examples.length).toBe(branch(t, 'Matched random').examples.length);
    }
  }
});
it('changes only the edited branch when site removal changes', () => {
  const base = run({ study: 'museum', erasedSites: 0 });
  for (let mask = 0; mask < 16; mask++) {
    const r = run({ study: 'museum', erasedSites: mask });
    for (const [i, t] of r.trials.entries()) {
      expect(t.branches.slice(0, -1)).toEqual(base.trials[i]!.branches.slice(0, -1));
      expect(branch(t, 'Edited').artifacts).toEqual(t.marks.map((m, j) => (mask & (1 << j) ? null : m)));
      expect(branch(t, 'Restored').after).toEqual(branch(t, 'Intact').after);
      if (mask === 15) expect(branch(t, 'Edited').after).toEqual(branch(t, 'Cleared').after);
    }
  }
});
it.each([
  { seed: 0 },
  { trials: 1.5 },
  { trials: 101 },
  { rounds: 99 },
  { cost: NaN },
  { budget: 33 },
  { erasedSites: 16 },
])('rejects invalid settings %j', (patch) => {
  expect(() => run(patch)).toThrow(RangeError);
});
