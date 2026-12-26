import type { SeededPRNG } from '../prng.ts';

// Randomize inclusion only. The common exposure stream controls replay order.
// Sample positions so identical records retain their original multiplicity.
export function matchedSubset<T>(rows: T[], rng: SeededPRNG) {
  const order = rng.shuffle(rows.map((_, i) => i));
  return (count: number) => {
    const keep = new Set(order.slice(0, count));
    return rows.filter((_, i) => keep.has(i));
  };
}
