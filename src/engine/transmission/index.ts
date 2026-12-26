import { contrasts } from './contrasts.ts';
import { analogSteps } from './analog.ts';
import { repair } from './repair.ts';
import { bargain, ratchet } from './adaptation.ts';
import { interpreter, confluenceSteps, rosetta } from './roles.ts';
import { lastWord, falseDictionary } from './edits.ts';
import { SeededPRNG as RNG } from '../prng.ts';
import { SOFTWARE_VERSION } from '../types.ts';
import { defaults, founder, practice, paired, type Design, type Branch, type Context } from './core.ts';
import { mode } from './dictionary.ts';
import { mean, range, scores } from './policy.ts';
export const catalog: Record<
  string,
  [string, string, string, ((ctx: Context) => Branch[] | Generator<void, Branch[]>) | null]
> = {
  lastWord: [
    'The Last Word',
    'Can a missing association return?',
    'Remove the selected target and then its successor. Compare against equal-count random deletion.',
    lastWord,
  ],
  falseDictionary: [
    'The False Dictionary',
    'What does a misleading symbol change?',
    'Evaluation rows change delivery only. Translation uses the known cyclic shift.',
    falseDictionary,
  ],
  interpreter: [
    'The Interpreter',
    'Which role carries the code?',
    'Experienced roles are copied and keep learning. Others start fresh.',
    interpreter,
  ],
  confluence: [
    'The Confluence',
    'Can one population coordinate using both codes?',
    'First descendants shown. Inspect the chain for later wins. Screening is conditional and may fail.',
    confluenceSteps,
  ],
  rosetta: [
    'The Rosetta Stone',
    'What can a learner recover from fragments?',
    't target · m message · g guess · r reward. A missing triple prevents that role from updating.',
    rosetta,
  ],
  bargain: [
    'The Unequal Bargain',
    'Who benefits from coordination?',
    'Exposed means after the first phase and any replay. Inspect role payoffs. A is an independent reference.',
    bargain,
  ],
  ratchet: [
    'The Ratchet',
    'Does a code become easier to learn?',
    'Last descendant shown. Inspect each fresh learner. A fifth symbol is available only in Surplus.',
    ratchet,
  ],
  repair: [
    'Come Again?',
    'When is a second message worth its cost?',
    'Single pair. Frozen query controls share learned policies. Extra information is measured in bits.',
    null,
  ],
  analog: [
    'Before the Alphabet',
    'Can learners use nearby values on a continuous channel?',
    'Single pair. 128-cell numerical estimate. Four levels quantizes delivery only. Clusters may reflect initialization.',
    null,
  ],
  practice: [
    'Matched practice',
    'Does replay outperform equal live opportunities?',
    'Extra live matches role counts. Feedback and examples differ.',
    practice,
  ],
};
export const bounds: Record<Exclude<keyof Design, 'study'>, [number, number, number]> = {
  seed: [1, 4294967295, 1],
  trials: [1, 20, 1],
  rounds: [20, 10000, 1],
  practice: [0, 4000, 1],
  agents: [1, 12, 1],
  symbols: [4, 5, 1],
  capacity: [0, 400, 1],
  exposure: [0, 400, 1],
  generations: [2, 6, 1],
  target: [0, 3, 1],
  rare: [0, 1, 0.01],
  cost: [0, 1, 0.01],
  noise: [0, 1, 0.01],
  width: [0.01, 0.5, 0.01],
  bins: [4, 40, 1],
  centers: [2, 20, 1],
  screen: [0, 1, 1],
  offset: [0, 1, 0.01],
};
export function validate(raw: Design) {
  const d = { ...raw };
  if (['analog', 'repair'].includes(d.study) && (d.agents !== 1 || d.symbols !== 4))
    throw RangeError('Single pair with four target labels required');
  if (
    Object.keys(d).length !== Object.keys(defaults).length ||
    typeof d.study !== 'string' ||
    !Object.hasOwn(catalog, d.study)
  )
    throw RangeError('Invalid design');
  for (const key of Object.keys(bounds) as (keyof typeof bounds)[]) {
    const [min, max, step] = bounds[key],
      v = d[key];
    if (!Number.isFinite(v) || v < min || v > max || Math.abs(v / step - Math.round(v / step)) > 1e-8)
      throw RangeError('Invalid ' + key);
  }
  if (d.study === 'confluence' && (d.trials > 5 || d.practice > 800))
    throw RangeError('Confluence allows up to 5 histories and 800 later rounds');
  return d;
}
function* history(d: Design, i: number) {
  const seed = RNG.deriveSeed(d.seed, 'transmission-1', i);
  if (d.study === 'ratchet' && d.symbols !== 4) throw RangeError('Ratchet uses a four-symbol ancestor');
  if (d.study === 'repair' || d.study === 'analog') {
    const model = d.study === 'repair' ? repair(d, seed) : yield* analogSteps(d, seed);
    return {
      seed,
      screening: null,
      a: {
        code: model.a,
        records: model.records,
        seed: RNG.deriveSeed(seed, d.study === 'repair' ? 'founder' : 'parent'),
      },
      b: null,
      compatibility: scores(model.a),
      branches: model.arms,
      ancestor: 'ancestor' in model ? model.ancestor : null,
    };
  }
  const a = founder(d, RNG.deriveSeed(seed, 'A'));
  let b = founder(d, RNG.deriveSeed(seed, 'B'));
  const unselected = b;
  const rejected: number[] = [];
  const exceedsScreenLimit = () =>
    Math.max(scores(a.code, b.code).founderIn!, scores(a.code, b.code).founderOut!) > 0.25;
  if (d.study === 'confluence' && d.screen) {
    while (exceedsScreenLimit() && rejected.length < 12) {
      rejected.push(b.seed);
      yield;
      b = founder(d, RNG.deriveSeed(seed, 'screen', rejected.length));
    }
  }
  yield;
  const work = catalog[d.study]![3]!({ d, seed, a, b });
  const branches = Array.isArray(work) ? work : yield* work;
  if (d.study === 'confluence' && d.screen) {
    const control = (yield* confluenceSteps({ a, b: unselected, d, seed }, [50])).find(
      (x) => x.label === '50% A · shuffled',
    )!;
    control.label = 'Unselected · 50% A';
    control.detail.other = unselected.code;
    branches.push(control);
  }
  const evidence = ({ code, records, seed }: typeof a) => ({ code, records, seed });
  return {
    seed,
    screening: {
      unselected: evidence(unselected),
      rejected,
      qualified: !exceedsScreenLimit(),
      disputes: a.code.send.map((row, t) => [mode(row), mode(b.code.send[t]!)]),
    },
    a: evidence(a),
    b: evidence(b),
    compatibility: scores(a.code, b.code),
    branches,
  };
}
type Trial = ReturnType<typeof history> extends Generator<void, infer T> ? T : never;
export function* steps(raw: Design) {
  const design = validate(raw),
    trials: Trial[] = [];
  for (const i of range(design.trials)) {
    yield;
    trials.push(yield* history(design, i));
  }
  const comparisons = contrasts(design.study, trials);
  const reference = comparisons[0]!.left;
  const summary = trials[0]!.branches.map(({ label }) => {
    const rows = trials.map((t) => t.branches.find((b) => b.label === label)!);
    const average = (k: keyof ReturnType<typeof scores>, phase: 'before' | 'post' | 'final') =>
      rows.some((b) => b[phase][k] === null) ? null : mean(rows.map((b) => b[phase][k]!));
    return {
      label,
      before: average('internal', 'before'),
      post: average('internal', 'post'),
      final: average('internal', 'final'),
      incoming: average('founderIn', 'final'),
      outgoing: average('founderOut', 'final'),
      pairedPostIncoming: paired(
        rows.map(
          (b, i) =>
            b.post.founderIn! - trials[i]!.branches.find((x) => x.label === reference)!.post.founderIn!,
        ),
      ),
    };
  });

  return {
    contrasts: comparisons,
    reference,
    build: { base: 'de2b84a', extension: 'transmission-1' },
    protocol: 'transmission-1',
    schema: 1,
    engine: SOFTWARE_VERSION,
    design,
    streams:
      "SeededPRNG.deriveSeed(base, 'transmission-1', i), i starts at 0. See protocol for stage labels.",
    units: 'Probability fractions, round counts, reward per episode, information in bits',
    lineage:
      'Each branch restarts from its history. A and B are references. Branch stages are chronological.',
    evaluation:
      'Frozen. Partner weights uniform by role. Prior in each checkpoint. Paired SE across histories vs ' +
      reference,
    trials,
    summary,
  };
}
export function run(d: Design) {
  const iterator = steps(d);
  for (;;) {
    const item = iterator.next();
    if (item.done) return item.value;
  }
}
export type Report = ReturnType<typeof run>;
