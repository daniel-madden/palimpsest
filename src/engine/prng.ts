/**
 * PALIMPSEST — Deterministic Seedable PRNG (Mulberry32 + FNV-1a sub-stream derivation)
 *
 * ARCHITECTURE NOTES:
 * - Guarantees bit-for-bit reproducible draws across Node (Vitest), browser main
 *   thread (fallback runtime), and Web Workers by using strictly 32-bit integer
 *   arithmetic (`Math.imul`, unsigned shifts `>>> 0`) instead of `Math.random()`.
 * - TRADE-OFF: Mulberry32 has a 2^32 state period—more than sufficient for tabular
 *   signaling experiments (<= 200k steps per run) and fast with zero dependencies,
 *   but NOT cryptographically secure and NOT suited for multi-billion-step Monte Carlo.
 * - STREAM ISOLATION: `deriveSeed()` uses FNV-1a hashing followed by a SplitMix32
 *   avalanche finalizer so independent domain streams (e.g., `env_train`, `agent_train`,
 *   `eval_env`, `eval_ablate_ch`) never correlate even for adjacent integer seeds.
 */

export class SeededPRNG {
  private state: number;
  public readonly initialSeed: number;

  constructor(seed: number) {
    const normalized = SeededPRNG.normalizeSeed(seed);
    this.initialSeed = normalized;
    this.state = normalized;
  }

  /**
   * Normalize arbitrary numeric seed into a non-zero 32-bit unsigned integer.
   * NOTE: Zero is remapped to the Mulberry32 Weyl increment `0x6d2b79f5` so a
   * degenerate 0 seed never collapses to an all-zero initial state.
   */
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
   * INVARIANT: Paired experimental conditions (e.g., `no_archive` vs. `authentic_archive`)
   * call `deriveSeed(seed, 'env_train', g)` with identical arguments, guaranteeing
   * identical target-state sequences and identical Generation-0 founders across treatments.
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
    // SplitMix32 finalizer avalanche breaks linear correlations across nearby indices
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

  /** Return next uniform float in [0, 1) with 32-bit resolution (1 / 2^32). */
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

  /** Deterministic Fisher-Yates shuffle returning a new shuffled array (non-mutating). */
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

  /**
   * Select argmax with uniform deterministic tie-breaking in O(length) time and O(1) space.
   *
   * NOTE: Uses single-pass reservoir sampling (`nextInt(tieCount) === 0`) with a
   * `1e-12` floating-point tolerance so equal Q-values (e.g., all initialized to 0.5)
   * never bias early exploration toward index 0.
   */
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
