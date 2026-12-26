# Experimental methodology

## Exact and sampled cross-play

The [transmission design record](transmission.md#common-design) specifies partner weighting, checkpoint timing, assumptions, paired estimands and falsification checks. Main experiment pages count every live target/message pair. They freeze the end-of-generation tables after sampled evaluation and before turnover, including early turnover. Evaluation has no updates. The new read-only calculation enumerates all messages for every target. It consumes no random draws. [See the simulator map and checks](implementation.md#map-and-decisions).

The original sampled tests below use independent evaluation streams and finite sequences. Their symmetric compatibility can hide directional disagreement. The experimental two-turn and scalar models are isolated extensions of the signaling question. Neither changes the assumptions of the original game.

## How the Simulation Works

Each generation consists of a population of **Sender** and **Receiver** agents playing a repeated referential signaling game:

1. **State Observation:** The environment picks a random world state and pairs one Sender with one Receiver.
2. **Signal Production:** The Sender sees *only* the world state and chooses one arbitrary symbol to transmit based on its internal lookup table.
3. **Signal Decoding:** The Receiver sees *only* the symbol and guesses which world state the Sender observed.
4. **Reinforcement:** Both agents receive a binary reward (success or failure) and update their lookup tables accordingly. Occasionally, agents explore random choices instead of picking their highest-scoring option.

Learning agents start without a shared dictionary. The fixed strategy provides a control where the mapping is supplied in advance.

### Generational Turnover & Archives

At the end of each generation, the entire population is replaced and all learned lookup tables are wiped clean (except in the direct-transfer control). What can survive across generations is an **archive**—a log of past interactions recording the world state, the symbol sent, the guess made, and whether it succeeded. Before live signaling begins, the next generation reviews those historical records to see whether ancestral habits carry forward.

---

## Guided Experiments

PALIMPSEST includes built-in scenarios so you can observe baseline behavior before designing custom runs:

* **Positive Control — Known Working Communication:** A fixed, pre-mapped signaling policy demonstrating intact coordination (and collapse to random guessing when the channel is scrambled) before testing learning from scratch.
* **Experiment 01 — First Contact:** An untrained Sender and Receiver learning a shared code from scratch against a random-guessing baseline.
* **Experiment 02 — Radio Silence:** A communication-ablation check that scrambles symbols mid-evaluation to verify that agents actually rely on the signal rather than hidden shortcuts.
* **Experiment 03 — Ancestral Memory:** Compares agents learning with no history, agents reading authentic logs from their predecessors, and agents receiving copied memory tables directly.
* **Experiment 04 — Shattered Archives:** Tests how well conventions survive when historical archives are partially deleted or scrambled.
* **Experiment 05 — Custom Laboratory:** Full control over population sizes, symbol counts, archive capacities, live sandbox interventions, and multi-trial experiment suites.
* **Scientific Self-Tests:** Live in-browser integrity checks verifying determinism, isolation rules, ablation collapse, and background worker execution.

---

## Experimental Conditions

| Condition | Role | What Happens at Generational Turnover |
| :--- | :--- | :--- |
| `no_archive` | **Baseline** | Agents start completely fresh with zero historical records. |
| `authentic_archive` | **Primary Test** | Fresh agents study verbatim interaction logs from the immediately preceding generation. |
| `randomized_archive` | **Misleading Control** | Fresh agents study logs where symbols have been shuffled. Because successful rewards remain attached to scrambled symbols, this actively misleads learners rather than acting as a neutral baseline. |
| `unrelated_archive` | **Specificity Control** | Fresh agents study authentic logs from a separate, independently trained lineage—separating generic warm-start speedups from true inheritance of a specific convention. |
| `partial_deletion` | **Degradation Test** | A configurable fraction of historical logs is erased before exposure (run either with a fixed replay budget or a single pass with zero replay). |
| `direct_state_transfer` | **Positive Control** | Skips archive reading and copies the previous generation's learned lookup tables directly into the new agents. |

### Sandbox vs. Locked Experiments

* **Sandbox Mode:** Designed for exploration. Step through individual interactions, inspect agent lookup tables, review parameter changes before restarting, delete or scramble archives mid-run, and force generational turnover. All interventions are recorded.
* **Locked Experiment Mode:** Designed for reproducible comparisons. Locks parameters during execution, runs multi-trial suites across conditions using paired random seeds (so conditions share identical founding populations and state sequences), and computes statistical effect sizes and bootstrap confidence intervals. Intervals require at least two usable seed pairs or two trials per group.

---

## What PALIMPSEST Measures

* **Communication Accuracy:** How often Receivers correctly identify the world state during frozen evaluation (with random exploration turned off), compared against random chance.
* **Learning Efficiency:** How quickly agents coordinate early in training, their average performance across the run, and how many steps they take to reach a target accuracy threshold.
* **Mutual Information:** How reliably transmitted symbols correspond to specific world states rather than random noise.
* **Cross-Population Compatibility:** Whether Senders from one generation can still be understood by Receivers from an earlier or later generation.
* **Semantic Drift & Convention Similarity:** How much a population's symbol-to-meaning habits shift across generations compared to its immediate parents and original founders.
* **Communication Ablation:** Repeats evaluation on identical state sequences while replacing transmitted symbols with random noise to measure how much the receiver relies on the message.

---

## Architecture & Guarantees

* **Headless Simulation Engine (`src/engine/`):** Completely decoupled from browser graphics, frame rate, and `Math.random()`. Strict configuration validation rejects invalid parameters instead of silently clamping them.
* **Strict Information Isolation:** Receivers have no access to the Sender's private world state or the ground-truth observer. During archive review, senders study targets and symbols. Receivers study delivered symbols and guesses. Both use the recorded reward.
* **One-Way Observational Subsystem (`src/engine/observer.ts`):** Tracks ground-truth metrics, lineage trees, and sandbox interventions as a read-only tap that agents cannot inspect.
* **Deterministic Reproducibility:** Uses a seeded random number generator split into isolated sub-streams for environment sampling, agent choices, archive perturbations, and evaluation—allowing bit-for-bit identical replay from the same seed and configuration.
* **Web Worker Execution & Read-Only 3D Viewport:** Runs simulations in a background Web Worker (with automatic main-thread failover) while the Three.js isometric view and 2D charts render immutable state snapshots.
* **Security Hardening & Portable Exports:** Enforces build-time Content Security Policy metadata, auto-escaping HTML templates, and schema validation for saved browser runs, alongside self-describing JSON and CSV data exports.

---

## Known Boundaries

PALIMPSEST is intentionally scoped as a transparent, lightweight instrument rather than a simulation of modern large language models:

* **Simplified Learners:** Agents use basic tabular reinforcement learning on single-step signaling games rather than neural networks, compositional grammar, or deep representation learning.
* **Constant Exploration:** Agents maintain a fixed exploration rate throughout live training rather than tapering exploration down over time (exploration is disabled only during frozen evaluation).
* **Extra Update Budget:** Reading an archive gives descendant agents extra learning updates before live interaction begins; a compute-matched extra-practice control is a planned future addition.
* **Finite-Sample Estimation:** Information-theoretic scores use direct empirical probabilities without small-sample bias corrections, and large state spaces require higher training step budgets to converge reliably.

## Background & Origin

PALIMPSEST grew out of two conceptual essays—*What If Neuralese Has Ancestors?* and *Neuralese, Meet Wakese*—which asked three foundational questions:

1. How do shared symbolic conventions emerge between artificial systems from scratch?
2. When earlier populations disappear, can records of their interactions shape the language developed by later generations?
3. How can human observers independently verify what artificial agents are communicating without trusting the agents' own reports?

Rather than leaving those questions purely theoretical, PALIMPSEST turns them into a small, inspectable, reproducible laboratory. The name comes from the historical practice of scraping or washing a manuscript so the parchment can be reused while faint traces of the original writing remain underneath—much like wiping an agent's learned memory clean while leaving behind logs of its past interactions.

---

[Project policy](../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
