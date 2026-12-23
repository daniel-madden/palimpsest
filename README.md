# PALIMPSEST

**PALIMPSEST** is an open-source, browser-based artificial-life laboratory for studying how symbolic communication emerges, how conventions survive generational turnover, and whether artificial agents can inherit communication habits from earlier populations without inheriting their learned state.

Built with TypeScript, Vite, Three.js, and Web Workers, it runs entirely in your browser with no external AI APIs or heavyweight dependencies.

---

## Background & Origin

PALIMPSEST grew out of two conceptual essays—*What If Neuralese Has Ancestors?* and *Neuralese, Meet Wakese*—which asked three foundational questions:

1. How do shared symbolic conventions emerge between artificial systems from scratch?
2. When earlier populations disappear, can records of their interactions shape the language developed by later generations?
3. How can human observers independently verify what artificial agents are communicating without trusting the agents' own reports?

Rather than leaving those questions purely theoretical, PALIMPSEST turns them into a small, inspectable, reproducible laboratory. The name comes from the historical practice of scraping or washing a manuscript so the parchment can be reused while faint traces of the original writing remain underneath—much like wiping an agent's learned memory clean while leaving behind logs of its past interactions.

---

## Quick Start

Requires **Node.js 20+**.

```bash
# Install dependencies
npm ci

# Start the local development server
npm run dev
```

To build and preview the static production bundle (with build-time Content-Security-Policy enabled):

```bash
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

Open the local URL printed by Vite in your browser. From **Home**, start with **Run the introductory demo** (*First Contact*) or **Watch fixed-policy control** (*Known Working Communication*), or jump directly into **Custom Laboratory** and **Scientific Self-Tests**.

For a plain-language walkthrough of the interface, see [`HELP.md`](HELP.md) (also built directly into the app's **Help** workspace).

---

## First Contact in screenshots

![First Contact running with four possible states, one sender, one receiver, and the activity feed](verification_evidence/guidance/03_active_communication.png)

**Follow one exchange.** The activity feed shows what the sender saw, which symbol it sent, and whether the receiver guessed the right state.

![Paused simulation with the sender’s learned state-to-symbol associations and Q-table in the right panel](verification_evidence/guidance/05_selected_sender_inspector.png)

**Inspect the sender.** Pause and select **Sender 0** to see which symbol it favors for each state. The Q-table shows the estimated reward for each possible choice.

![Results comparing 100% accuracy with the normal channel and 27.5% with randomized symbols](verification_evidence/guidance/08_completed_results.png)

**Test whether the symbols matter.** In this run, the receiver guessed correctly 100% of the time. With both agents’ policies held fixed, randomizing the symbols dropped accuracy to 27.5%, close to the 25% chance baseline.

---

## Configure and reproduce an experiment

![Custom Laboratory showing four applied generations and a pending edit to six](verification_evidence/guidance/07_pending_settings.png)

**Review changes before applying them.** In Custom Laboratory, the inspector shows a proposed change from four generations to six. The current run still shows four. Choose **Apply Configuration** to use six. During a run, **Apply & Restart** asks before discarding progress.

**Check the result.** Open **Results → Reproduce this run** to review the seed, applied settings and intervention history. **Verify Replay** compares two fresh runs. Save the original JSON if you need raw observations. The [data dictionary](DATA_DICTIONARY.md) explains the recording limit and how to interpret missing values.

## How the Simulation Works

Each generation consists of a population of **Sender** and **Receiver** agents playing a repeated referential signaling game:

1. **State Observation:** The environment picks a random world state and pairs one Sender with one Receiver.
2. **Signal Production:** The Sender sees *only* the world state and chooses one arbitrary symbol to transmit based on its internal lookup table.
3. **Signal Decoding:** The Receiver sees *only* the symbol and guesses which world state the Sender observed.
4. **Reinforcement:** Both agents receive a binary reward (success or failure) and update their lookup tables accordingly. Occasionally, agents explore random choices instead of picking their highest-scoring option.

There are no neural networks, language models, or pre-programmed dictionaries. Any shared meaning has to emerge through trial and error.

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

* **Sandbox Mode:** Designed for exploration. Step through individual interactions, inspect agent lookup tables, tweak parameters on the fly, delete or scramble archives mid-run, and force generational turnover. All interventions are recorded.
* **Locked Experiment Mode:** Designed for reproducible comparisons. Locks parameters during execution, runs multi-trial suites across conditions using paired random seeds (so conditions share identical founding populations and state sequences), and computes statistical effect sizes and bootstrap confidence intervals. Intervals require at least two usable seed pairs or two trials per group.

---

## What PALIMPSEST Measures

* **Communication Accuracy:** How often Receivers correctly identify the world state during frozen evaluation (with random exploration turned off), compared against random chance.
* **Learning Efficiency:** How quickly agents coordinate early in training, their average performance across the run, and how many steps they take to reach a target accuracy threshold.
* **Mutual Information:** How reliably transmitted symbols correspond to specific world states rather than random noise.
* **Cross-Population Compatibility:** Whether Senders from one generation can still be understood by Receivers from an earlier or later generation.
* **Semantic Drift & Convention Similarity:** How much a population's symbol-to-meaning habits shift across generations compared to its immediate parents and original founders.
* **Communication Ablation:** Repeats evaluation on identical state sequences while replacing transmitted symbols with random noise—confirming that coordination collapses to chance when the communication channel is severed.

---

## Architecture & Guarantees

* **Headless Simulation Engine (`src/engine/`):** Completely decoupled from browser graphics, frame rate, and `Math.random()`. Strict configuration validation rejects invalid parameters instead of silently clamping them.
* **Strict Information Isolation:** Receivers have no access to the Sender's private world state or the ground-truth observer. During archive review, agents only see recorded symbols, guesses, and rewards—never hidden answers from failed past attempts.
* **One-Way Observational Subsystem (`src/engine/observer.ts`):** Tracks ground-truth metrics, lineage trees, and sandbox interventions as a read-only tap that agents cannot inspect.
* **Deterministic Reproducibility:** Uses a seeded random number generator split into isolated sub-streams for environment sampling, agent choices, archive perturbations, and evaluation—allowing bit-for-bit identical replay from the same seed and configuration.
* **Web Worker Execution & Read-Only 3D Viewport:** Runs simulations in a background Web Worker (with automatic main-thread failover) while the Three.js isometric view and 2D charts render immutable state snapshots.
* **Security Hardening & Portable Exports:** Enforces build-time Content Security Policy headers, auto-escaping HTML templates, and schema validation for saved browser runs, alongside self-describing JSON and CSV data exports.

---

## Known Boundaries

PALIMPSEST is intentionally scoped as a transparent, lightweight instrument rather than a simulation of modern large language models:

* **Simplified Learners:** Agents use basic tabular reinforcement learning on single-step signaling games rather than neural networks, compositional grammar, or deep representation learning.
* **Constant Exploration:** Agents maintain a fixed exploration rate throughout live training rather than tapering exploration down over time (exploration is disabled only during frozen evaluation).
* **Extra Update Budget:** Reading an archive gives descendant agents extra learning updates before live interaction begins; a compute-matched extra-practice control is a planned future addition.
* **Finite-Sample Estimation:** Information-theoretic scores use direct empirical probabilities without small-sample bias corrections, and large state spaces require higher training step budgets to converge reliably.

---

## Development & Verification

The [guidance audit](GUIDANCE_AUDIT.md) covers 90 passing unit and integration tests and [64 passing Chromium scenarios](verification_evidence/guidance/e2e_report.json).

```bash
# Type-check strict TypeScript
npm run typecheck

# Run automated unit, security & integration tests
npm test

# Run tests with code coverage report
npm run test:coverage

# Run automated browser E2E regression suite (requires `npm run preview` running on port 4173)
PALIMPSEST_EVIDENCE_DIR="$(mktemp -d)" CHROME_PATH=/usr/bin/chromium npm run test:e2e
```

The browser suite uses Python Playwright. Set `CHROME_PATH` to the installed Chromium executable. The example writes a fresh evidence directory and prints its location at completion.

### Repository Documentation

* [Export data dictionary](DATA_DICTIONARY.md) — JSON provenance, CSV columns, comparison intervals and reconstruction limits.
* [Guidance audit](GUIDANCE_AUDIT.md) — Source findings, validation and limitations for this revision.

* [`HELP.md`](HELP.md) — Plain-language user guide (mirrored inside the app's Help workspace).
* [`CHANGELOG.md`](CHANGELOG.md) — Release history and export schema notes.
* [`AUDIT.md`](AUDIT.md) — Functional audit and UI control inventory.
* [`ADVERSARIAL_AUDIT.md`](ADVERSARIAL_AUDIT.md) — Security, scientific-integrity, and state-machine audit log.
* [`USER_ACCEPTANCE_TESTS.md`](USER_ACCEPTANCE_TESTS.md) — Persona-based acceptance verification.
* [`TEST_REPORT.md`](TEST_REPORT.md) — Automated unit, coverage, in-browser self-test, and E2E test report.
* `verification_evidence/` — Captured browser screenshots, machine-readable E2E results, and sample JSON/CSV exports.

---

## License

Licensed under the **Apache License, Version 2.0**. See [`LICENSE`](LICENSE) for details.
