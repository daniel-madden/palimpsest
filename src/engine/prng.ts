/**
 * PALIMPSEST — Deterministic Seedable PRNG (Mulberry32 + FNV-1a sub-stream derivation)
 *
 * Guarantees bit-for-bit reproducible random number generation across Node,
 * browser main thread, and Web Workers without relying on Math.random().
 */

export class SeededPRNG {
  private state: number;
  public readonly initialSeed: number;

  constructor(seed: number) {
    const normalized = SeededPRNG.normalizeSeed(seed);
    this.initialSeed = normalized;
    this.state = normalized;
  }

  /** Normalize arbitrary numeric seed into a 32-bit unsigned integer. */
  public static normalizeSeed(seed: number): number {
    if (!Number.isFinite(seed)) {
      return 0x9e3779b9;
    }
    const intSeed = Math.trunc(seed) >>> 0;
    return intSeed === 0 ? 0x6d2b79f5 : intSeed;
  }

  /**
   * Deterministically derive an independent child seed from a parent seed,
   * domain label, and optional numeric indices using FNV-1a + SplitMix32 mixing.
   *
   * This allows paired experimental conditions to share identical Generation-0
   * trajectories and identical environmental state sequences while isolating
   * condition-specific stochastic draws.
   */
  public static deriveSeed(baseSeed: number, label: string, ...indices: number[]): number {
    let h = 2166136261 ^ SeededPRNG.normalizeSeed(baseSeed);
    for (let i = 0; i < label.length; i++) {
      h ^= label.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    for (const idx of indices) {
      h ^= (Math.trunc(idx) >>> 0) + 0x9e3779b9;
      h = Math.imul(h, 16777619);
    }
    // SplitMix32 finalizer avalanche
    h = (h + 0x9e3779b9) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return h === 0 ? 0x6d2b79f5 : h;
  }

  /** Create a child PRNG with an explicitly derived seed. */
  public static fromDerived(baseSeed: number, label: string, ...indices: number[]): SeededPRNG {
    return new SeededPRNG(SeededPRNG.deriveSeed(baseSeed, label, ...indices));
  }

  /** Return next uniform float in [0, 1). */
  public nextFloat(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Return uniform integer in [0, maxExclusive - 1]. */
  public nextInt(maxExclusive: number): number {
    if (maxExclusive <= 1) return 0;
    return Math.floor(this.nextFloat() * maxExclusive);
  }

  /** Deterministic Fisher-Yates shuffle returning a new shuffled array. */
  public shuffle<T>(items: readonly T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.nextInt(i + 1);
      const tmp = out[i]!;
      out[i] = out[j]!;
      out[j] = tmp;
    }
    return out;
  }

  /** Select argmax with deterministic PRNG tie-breaking among equal maxima. */
  public argmaxWithTieBreak(values: ArrayLike<number>, offset: number, length: number): number {
    let bestVal = -Infinity;
    let tieCount = 0;
    let chosen = 0;
    for (let i = 0; i < length; i++) {
      const v = values[offset + i]!;
      if (v > bestVal + 1e-12) {
        bestVal = v;
        chosen = i;
        tieCount = 1;
      } else if (Math.abs(v - bestVal) <= 1e-12) {
        tieCount += 1;
        if (this.nextInt(tieCount) === 0) {
          chosen = i;
        }
      }
    }
    return chosen;
  }

  /** Deterministic lowest-index argmax (zero randomness, used for canonical policy inspection). */
  public static deterministicArgmax(
    values: ArrayLike<number>,
    offset: number,
    length: number,
  ): number {
    let bestVal = -Infinity;
    let chosen = 0;
    for (let i = 0; i < length; i++) {
      const v = values[offset + i]!;
      if (v > bestVal + 1e-12) {
        bestVal = v;
        chosen = i;
      }
    }
    return chosen;
  }
}
