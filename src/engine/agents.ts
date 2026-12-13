/**
 * PALIMPSEST — Lightweight Tabular Learning Agents
 *
 * INFORMATION ISOLATION INVARIANT:
 * - `SenderAgent` observes ONLY target state `s` during production and emits
 *   discrete symbol `m` in `{0 .. numSymbols - 1}`.
 * - `ReceiverAgent` observes ONLY delivered symbol `m` during decoding and emits
 *   state guess `s_hat` in `{0 .. numStates - 1}`. `ReceiverAgent` NEVER accepts
 *   `targetState` in `selectState()`, nor holds references to `SenderAgent`,
 *   the environment, or `ObservationalSubsystem`.
 *
 * LEARNING MODEL (Contextual Bandit / Stateless Q-Learning):
 * - Because each signaling episode is i.i.d. (horizon = 1, discount gamma = 0),
 *   tabular Q-learning reduces to an exponential moving average of episode reward:
 *       Q(x, a) <- Q(x, a) + alpha * (r - Q(x, a)),   r in {0, 1}
 * - Q-tables are stored as flat row-major `Float64Array` buffers for cache locality,
 *   deterministic IEEE-754 precision, and zero-aliasing deep cloning (`new Float64Array(buf)`).
 * - Read-only telemetry fields (`lastObservedState`, `lastReceivedSymbol`, etc.) are
 *   surfaced ONLY through immutable `AgentSnapshot` objects for the UI inspector and
 *   NEVER read by agent decision methods.
 */

import { SeededPRNG } from './prng.ts';
import type { AgentArchitecture, AgentSnapshot } from './types.ts';

const RECENT_WINDOW = 40;

export class SenderAgent {
  public readonly id: string;
  public readonly index: number;
  public readonly generation: number;
  public readonly numStates: number;
  public readonly numSymbols: number;
  public readonly architecture: AgentArchitecture;

  /** Flattened row-major Q-table of shape [numStates * numSymbols], indexed by `s * numSymbols + m`. */
  private readonly qTable: Float64Array;
  private interactionCount = 0;
  private archiveUpdates = 0;
  private readonly recentRewards: number[] = [];
  // Read-only inspector telemetry (never consulted by selectSymbol/update)
  private lastObservedState: number | null = null;
  private lastTransmittedSymbol: number | null = null;
  private lastReward: number | null = null;

  constructor(params: {
    id: string;
    index: number;
    generation: number;
    numStates: number;
    numSymbols: number;
    architecture: AgentArchitecture;
    initialQValue: number;
    copiedQTable?: Float64Array;
  }) {
    this.id = params.id;
    this.index = params.index;
    this.generation = params.generation;
    this.numStates = params.numStates;
    this.numSymbols = params.numSymbols;
    this.architecture = params.architecture;

    const size = params.numStates * params.numSymbols;
    if (params.copiedQTable) {
      if (params.copiedQTable.length !== size) {
        throw new Error('Copied sender Q-table size mismatch');
      }
      // Deep copy prevents any accidental shared-memory aliasing across generations.
      this.qTable = new Float64Array(params.copiedQTable);
    } else {
      this.qTable = new Float64Array(size);
      this.qTable.fill(params.initialQValue);
      if (params.architecture === 'fixed_optimal_policy') {
        this.qTable.fill(0);
        for (let s = 0; s < params.numStates; s++) {
          const m = s % params.numSymbols;
          this.qTable[s * params.numSymbols + m] = 1.0;
        }
      }
    }
  }

  /**
   * Select a discrete symbol given ONLY the observed target state.
   * When frozen = true, exploration is strictly disabled (greedy policy).
   */
  public selectSymbol(
    targetState: number,
    rng: SeededPRNG,
    explorationRate: number,
    frozen: boolean,
  ): number {
    if (this.architecture === 'fixed_optimal_policy') {
      return targetState % this.numSymbols;
    }
    if (!frozen && explorationRate > 0 && rng.nextFloat() < explorationRate) {
      return rng.nextInt(this.numSymbols);
    }
    const offset = targetState * this.numSymbols;
    return rng.argmaxWithTieBreak(this.qTable, offset, this.numSymbols);
  }

  /**
   * Tabular bandit / Q-learning reinforcement update:
   * Q(s, m) <- Q(s, m) + alpha * (reward - Q(s, m))
   */
  public update(targetState: number, symbol: number, reward: number, learningRate: number): void {
    this.interactionCount += 1;
    this.lastObservedState = targetState;
    this.lastTransmittedSymbol = symbol;
    this.lastReward = reward;
    this.recordRecent(reward);
    if (this.architecture === 'fixed_optimal_policy') {
      return;
    }
    const idx = targetState * this.numSymbols + symbol;
    const current = this.qTable[idx]!;
    this.qTable[idx] = current + learningRate * (reward - current);
  }

  /**
   * Learn from a historical archive interaction record (state, symbol, reward).
   */
  public observeArchiveRecord(
    state: number,
    symbol: number,
    reward: number,
    archiveLearningRate: number,
  ): void {
    this.archiveUpdates += 1;
    if (this.architecture === 'fixed_optimal_policy') {
      return;
    }
    const idx = state * this.numSymbols + symbol;
    const current = this.qTable[idx]!;
    this.qTable[idx] = current + archiveLearningRate * (reward - current);
  }

  /** Produce a deep copy of the internal Q-table (used only for direct_state_transfer control). */
  public cloneQTable(): Float64Array {
    return new Float64Array(this.qTable);
  }

  /** Read-only copy of Q-table for inspection and verification tests. */
  public getQValue(state: number, symbol: number): number {
    return this.qTable[state * this.numSymbols + symbol]!;
  }

  /** Canonical modal symbol for each state under greedy policy. */
  public getModalSymbols(): number[] {
    const out: number[] = [];
    for (let s = 0; s < this.numStates; s++) {
      out.push(SeededPRNG.deterministicArgmax(this.qTable, s * this.numSymbols, this.numSymbols));
    }
    return out;
  }

  public snapshot(): AgentSnapshot {
    const recentAccuracy =
      this.recentRewards.length === 0
        ? 0
        : this.recentRewards.reduce((a, b) => a + b, 0) / this.recentRewards.length;
    return {
      id: this.id,
      role: 'sender',
      index: this.index,
      generation: this.generation,
      architecture: this.architecture,
      rows: this.numStates,
      cols: this.numSymbols,
      qTable: Array.from(this.qTable),
      interactionCount: this.interactionCount,
      archiveUpdates: this.archiveUpdates,
      recentAccuracy,
      lastObservedState: this.lastObservedState,
      lastTransmittedSymbol: this.lastTransmittedSymbol,
      lastReceivedSymbol: null,
      lastChosenState: null,
      lastReward: this.lastReward,
    };
  }

  private recordRecent(reward: number): void {
    this.recentRewards.push(reward);
    if (this.recentRewards.length > RECENT_WINDOW) {
      this.recentRewards.shift();
    }
  }
}

export class ReceiverAgent {
  public readonly id: string;
  public readonly index: number;
  public readonly generation: number;
  public readonly numSymbols: number;
  public readonly numStates: number;
  public readonly architecture: AgentArchitecture;

  /** Flattened Q-table of shape [numSymbols * numStates]. */
  private readonly qTable: Float64Array;
  private interactionCount = 0;
  private archiveUpdates = 0;
  private readonly recentRewards: number[] = [];
  private lastReceivedSymbol: number | null = null;
  private lastChosenState: number | null = null;
  private lastReward: number | null = null;

  constructor(params: {
    id: string;
    index: number;
    generation: number;
    numSymbols: number;
    numStates: number;
    architecture: AgentArchitecture;
    initialQValue: number;
    copiedQTable?: Float64Array;
  }) {
    this.id = params.id;
    this.index = params.index;
    this.generation = params.generation;
    this.numSymbols = params.numSymbols;
    this.numStates = params.numStates;
    this.architecture = params.architecture;

    const size = params.numSymbols * params.numStates;
    if (params.copiedQTable) {
      if (params.copiedQTable.length !== size) {
        throw new Error('Copied receiver Q-table size mismatch');
      }
      this.qTable = new Float64Array(params.copiedQTable);
    } else {
      this.qTable = new Float64Array(size);
      this.qTable.fill(params.initialQValue);
      if (params.architecture === 'fixed_optimal_policy') {
        this.qTable.fill(0);
        for (let m = 0; m < params.numSymbols; m++) {
          const s = m % params.numStates;
          this.qTable[m * params.numStates + s] = 1.0;
        }
      }
    }
  }

  /**
   * Select a state interpretation given ONLY the discrete delivered symbol.
   * Target state is NEVER accepted as a parameter.
   */
  public selectState(
    deliveredSymbol: number,
    rng: SeededPRNG,
    explorationRate: number,
    frozen: boolean,
  ): number {
    if (this.architecture === 'fixed_optimal_policy') {
      return deliveredSymbol % this.numStates;
    }
    if (!frozen && explorationRate > 0 && rng.nextFloat() < explorationRate) {
      return rng.nextInt(this.numStates);
    }
    const offset = deliveredSymbol * this.numStates;
    return rng.argmaxWithTieBreak(this.qTable, offset, this.numStates);
  }

  /**
   * Tabular reinforcement update using ONLY the symbol received, the receiver's
   * own chosen state, and scalar reinforcement signal (0 or 1).
   */
  public update(
    deliveredSymbol: number,
    chosenState: number,
    reward: number,
    learningRate: number,
  ): void {
    this.interactionCount += 1;
    this.lastReceivedSymbol = deliveredSymbol;
    this.lastChosenState = chosenState;
    this.lastReward = reward;
    this.recordRecent(reward);
    if (this.architecture === 'fixed_optimal_policy') {
      return;
    }
    const idx = deliveredSymbol * this.numStates + chosenState;
    const current = this.qTable[idx]!;
    this.qTable[idx] = current + learningRate * (reward - current);
  }

  /**
   * Learn from a historical archive interaction record (symbol, receiverAction, reward).
   * Note: updates on the archived receiverAction paired with archived outcome reward,
   * never inspecting hidden target states on failed episodes.
   */
  public observeArchiveRecord(
    symbol: number,
    archivedReceiverAction: number,
    reward: number,
    archiveLearningRate: number,
  ): void {
    this.archiveUpdates += 1;
    if (this.architecture === 'fixed_optimal_policy') {
      return;
    }
    const idx = symbol * this.numStates + archivedReceiverAction;
    const current = this.qTable[idx]!;
    this.qTable[idx] = current + archiveLearningRate * (reward - current);
  }

  /** Produce a deep copy of the internal Q-table (used only for direct_state_transfer control). */
  public cloneQTable(): Float64Array {
    return new Float64Array(this.qTable);
  }

  public getQValue(symbol: number, state: number): number {
    return this.qTable[symbol * this.numStates + state]!;
  }

  public snapshot(): AgentSnapshot {
    const recentAccuracy =
      this.recentRewards.length === 0
        ? 0
        : this.recentRewards.reduce((a, b) => a + b, 0) / this.recentRewards.length;
    return {
      id: this.id,
      role: 'receiver',
      index: this.index,
      generation: this.generation,
      architecture: this.architecture,
      rows: this.numSymbols,
      cols: this.numStates,
      qTable: Array.from(this.qTable),
      interactionCount: this.interactionCount,
      archiveUpdates: this.archiveUpdates,
      recentAccuracy,
      lastObservedState: null,
      lastTransmittedSymbol: null,
      lastReceivedSymbol: this.lastReceivedSymbol,
      lastChosenState: this.lastChosenState,
      lastReward: this.lastReward,
    };
  }

  private recordRecent(reward: number): void {
    this.recentRewards.push(reward);
    if (this.recentRewards.length > RECENT_WINDOW) {
      this.recentRewards.shift();
    }
  }
}

export interface Population {
  readonly generation: number;
  readonly senders: SenderAgent[];
  readonly receivers: ReceiverAgent[];
}

/**
 * Create a completely fresh population with reset tabular weights.
 */
export function createFreshPopulation(params: {
  generation: number;
  numSenders: number;
  numReceivers: number;
  numStates: number;
  numSymbols: number;
  architecture: AgentArchitecture;
  initialQValue: number;
}): Population {
  const senders: SenderAgent[] = [];
  const receivers: ReceiverAgent[] = [];
  for (let i = 0; i < params.numSenders; i++) {
    senders.push(
      new SenderAgent({
        id: `G${params.generation}-S${i}`,
        index: i,
        generation: params.generation,
        numStates: params.numStates,
        numSymbols: params.numSymbols,
        architecture: params.architecture,
        initialQValue: params.initialQValue,
      }),
    );
  }
  for (let j = 0; j < params.numReceivers; j++) {
    receivers.push(
      new ReceiverAgent({
        id: `G${params.generation}-R${j}`,
        index: j,
        generation: params.generation,
        numSymbols: params.numSymbols,
        numStates: params.numStates,
        architecture: params.architecture,
        initialQValue: params.initialQValue,
      }),
    );
  }
  return { generation: params.generation, senders, receivers };
}

/**
 * Positive control: create a new generation whose learned Q-tables are deep-copied
 * directly from the parent population.
 */
export function createDirectTransferPopulation(
  parent: Population,
  nextGeneration: number,
  initialQValue: number,
): Population {
  const senders = parent.senders.map(
    (s, i) =>
      new SenderAgent({
        id: `G${nextGeneration}-S${i}`,
        index: i,
        generation: nextGeneration,
        numStates: s.numStates,
        numSymbols: s.numSymbols,
        architecture: s.architecture,
        initialQValue,
        copiedQTable: s.cloneQTable(),
      }),
  );
  const receivers = parent.receivers.map(
    (r, j) =>
      new ReceiverAgent({
        id: `G${nextGeneration}-R${j}`,
        index: j,
        generation: nextGeneration,
        numSymbols: r.numSymbols,
        numStates: r.numStates,
        architecture: r.architecture,
        initialQValue,
        copiedQTable: r.cloneQTable(),
      }),
  );
  return { generation: nextGeneration, senders, receivers };
}
