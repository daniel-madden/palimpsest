import { paired, type Branch } from './core.ts';

// Fixed comparators, independent of table sort order. No selection on outcomes.
const comparisons: Record<string, [string, string, string][]> = {
  practice: [
    ['Authentic', 'Extra live', 'A → current after exposure'],
    ['Authentic', 'Unrelated', 'A → current after exposure'],
  ],
  lastWord: [
    ['Remove one', 'Random one', 'Missing recovery after exposure'],
    ['Remove two', 'Random two', 'Missing recovery after exposure'],
  ],
  falseDictionary: [
    ['Normal', 'Shuffle column', 'A → current after exposure'],
    ['Success only', 'Matched success', 'A → current after exposure'],
    ['Failure only', 'Matched failure', 'A → current after exposure'],
  ],
  interpreter: [
    ['Sender only', 'Receiver only', 'Current → A after exposure'],
    ['Sender only', 'Receiver only', 'A → current after exposure'],
  ],
  confluence: [
    ['50% A · shuffled', '50% A · A first', 'Hybrid (1 yes)'],
    ['50% A · shuffled', '50% A · B first', 'Hybrid (1 yes)'],
  ],
  rosetta: [
    ['tmgr', 'tmr', 'A → current after exposure'],
    ['tmgr', 'mgr', 'Current → A after exposure'],
    ['m', 'No evidence', 'Internal after practice'],
  ],
  bargain: [
    ['Pay 0.25, 1', 'Rate × 0.25, 1', 'Internal after practice'],
    ['Reversal · obsolete', 'Reversal · rescored', 'Later sender payoff'],
  ],
  ratchet: [
    ['Transmission', 'Frozen founder', 'Last pre-practice'],
    ['Transmission', 'Fresh', 'Probe internal'],
  ],
  repair: [
    ['Both · Learned', 'Both · Random', 'Utility'],
    ['Both · Learned', 'Neither · Learned', 'Internal after practice'],
  ],
  analog: [
    ['Intact', 'Untrained', 'Internal after practice'],
    ['Intact', 'Incomplete', 'A → current after exposure'],
    ['Intact', 'Noisy', 'A → current after exposure'],
  ],
};
function measure(b: Branch, key: string) {
  if (key === 'A → current after exposure') return b.post.founderIn;
  if (key === 'Current → A after exposure') return b.post.founderOut;
  if (key === 'Internal after practice') return b.final.internal;
  return b.metrics?.[key];
}
export function contrasts(study: string, histories: { branches: Branch[] }[]) {
  return comparisons[study]!.map(([left, right, metric]) => {
    const differences = histories.map(({ branches }) => {
      const a = measure(
        branches.find((x) => x.label === left)!,
        metric,
      );
      const b = measure(
        branches.find((x) => x.label === right)!,
        metric,
      );
      if (a === undefined || b === undefined) throw Error('Missing contrast measure');
      return a === null || b === null ? null : a - b;
    });
    const identified = differences.filter((x) => x !== null);
    return {
      left,
      right,
      metric,
      differences,
      paired: identified.length ? paired(identified) : null,
      missing: differences.length - identified.length,
    };
  });
}
