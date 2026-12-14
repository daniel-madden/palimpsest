# PALIMPSEST

**PALIMPSEST** (`v0.2.0`) is a lightweight, open-source, browser-based artificial-life signaling laboratory built with TypeScript, Vite, Three.js, and Web Workers.

It is designed as a **minimum viable scientific laboratory** for investigating emergent symbolic communication, informational inheritance across generational turnover, semantic drift, and reproducible computational experimentation—without external LLM APIs or heavyweight dependencies.

---

## Quick Start

Requires **Node.js 20+**.

```bash
# Install dependencies
npm install

# Start the local development server
npm run dev
```

To build and preview the static production bundle (with build-time Content-Security-Policy enabled):

```bash
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

Open the URL printed by Vite in your browser. From **Home**, choose **Run the introductory demo** (*First Contact*, genuine untrained learning agents) or **Watch fixed-policy control** (*Known Working Communication*, a predefined positive control), or jump directly to **Custom Laboratory** and **Scientific Self-Tests**.

For a plain-language walkthrough of the interface, see [`HELP.md`](HELP.md) (also integrated inside the app's **Help** workspace).

---

## 1. Scientific Objective

PALIMPSEST investigates the following empirical question:

> *Do newly initialized, learned-state-reset artificial agents develop measurably different symbolic communication conventions (or different learning dynamics, cross-generational compatibility, and semantic drift) after exposure to interaction records produced by earlier agent populations?*

The simulator makes **no assumption** that informational inheritance improves coordination, preserves ancestral conventions, or outperforms de novo learning across all hyperparameter regimes. Depending on population size, archive capacity, exposure mode, exploration rate, learning rate, and state-space cardinality, experiments can yield **positive, negative, or inconclusive** results.

### Guided Experiments & Built-In Verification

- **Positive Control — Known Working Communication:** Fixed one-to-one policy demonstrating reliable sender–receiver signaling (`100%` intact, ~`25%` ablated) before testing emergence.
- **Experiment 01 — First Contact:** Untrained sender and receiver learning from scratch against a `25%` chance baseline.
- **Experiment 02 — Radio Silence:** Frozen communication-ablation control verifying causal reliance on transmitted symbols.
- **Experiment 03 — Ancestral Memory:** Multi-generation archive inheritance comparing `no_archive`, `authentic_archive`, and `direct_state_transfer`.
- **Experiment 04 — Shattered Archives:** Archive perturbation comparing `authentic_archive`, `randomized_archive`, and `partial_deletion`.
- **Experiment 05 — Custom Laboratory:** Full parameter configuration, regime advisories, sandbox interventions, and locked multi-trial suites across all six conditions.
- **Scientific Self-Tests:** 12 live in-browser software correctness checks (11 shared directly with Vitest in `src/engine/selfTests.ts` + 1 live browser worker round-trip check).

---

## 2. Simulation Architecture

### 2.1 Headless Engine Independence & Resilient Transport

All simulation dynamics live in `src/engine/` with zero dependency on `window`, the DOM, Three.js, `Math.random()`, or graphical frame rate. Engine entry points (`PalimpsestSimulation`, `runLockedExperimentSuite`) strictly validate all inputs via `validateConfig()` and throw `ConfigValidationError` on out-of-range parameters rather than silently clamping.

In the browser, `SimulationTransport` (`src/worker/simTransport.ts`) runs `SimRuntime` inside an inline bundled IIFE Web Worker (`src/worker/simWorker.ts?worker&inline`) with pre-ready message queuing and automatic failover to an asynchronous main-thread `SimRuntime` if a host blocks Web Workers. The Three.js isometric viewport (`src/viz/WorldViewport.ts`) and 2D charts (`src/ui/charts.ts`) consume only immutable snapshots and read-only visual event batches; visualization never mutates simulation state or PRNG streams.

### 2.2 Referential Signaling Game & Tabular Learning

Each generation consists of $N_S$ discrete **Sender** agents and $N_R$ discrete **Receiver** agents interacting over $|S|$ world states and $|M|$ arbitrary discrete symbols:

1. **State Observation**: The environment samples a target state $s \sim \text{Uniform}(\{0, \dots, |S|-1\})$, a sender $i$, and a receiver $j$.
2. **Signal Production**: Sender $i$ observes *only* $s$ and selects symbol $m \in \{0, \dots, |M|-1\}$ via $\varepsilon$-greedy selection over its tabular value table $Q_S^{(i)}(s, m)$ (with deterministic PRNG tie-breaking).
3. **Signal Decoding**: Receiver $j$ observes *only* $m$ and selects state guess $\hat{s} \in \{0, \dots, |S|-1\}$ via $\varepsilon$-greedy selection over $Q_R^{(j)}(m, \hat{s})$.
4. **Reinforcement**: Both agents receive binary coordination reward $r = \mathbb{I}(\hat{s} = s) \in \{0, 1\}$ and apply incremental tabular updates:
   $$Q_S^{(i)}(s, m) \leftarrow Q_S^{(i)}(s, m) + \alpha \big(r - Q_S^{(i)}(s, m)\big)$$
   $$Q_R^{(j)}(m, \hat{s}) \leftarrow Q_R^{(j)}(m, \hat{s}) + \alpha \big(r - Q_R^{(j)}(m, \hat{s})\big)$$

All Q-tables initialize uniformly to $Q_0 = 0.5$ (configurable). No neural networks or external LLM APIs are used.

### 2.3 Information Isolation Invariant

To prevent unintended information leakage between senders and receivers:

- `ReceiverAgent.selectState(deliveredSymbol, rng, explorationRate, frozen)` does **not** accept `targetState` and holds no reference to any sender, the environment, or the observational subsystem.
- During archive exposure, receivers update $Q_R(m, a_{\text{arch}})$ using only the archived symbol $m$, archived receiver action $a_{\text{arch}}$, and scalar outcome $r$, never inspecting hidden ground-truth target states on failed ancestral episodes.
- Every generation undergoes a **communication ablation evaluation** where delivered channel symbols are replaced with uniform random symbols; accuracy must collapse to chance $1/|S|$.

### 2.4 Population Replacement & Complete Learned-State Reset

At each generation boundary $g \to g+1$:

- The concluding generation undergoes frozen evaluation ($\varepsilon = 0$, no Q-table updates) and records its tail interaction buffer (up to `archiveCapacity` episodes) as `(state, symbol, receiverAction, reward)`.
- Under all conditions except `direct_state_transfer`, brand-new `SenderAgent` and `ReceiverAgent` instances are allocated with fresh IDs and all Q-table entries reset strictly to `initialQValue`.
- If an archive bundle is provided, the new generation completes either `archiveExposureSteps` updates (replaying retained records if fewer, under default `archiveExposureMode = 'fixed_updates'`) or $\min(\text{archiveExposureSteps}, \text{retainedRecordCount})$ updates with zero replay (under `archiveExposureMode = 'single_pass'`) before live signaling begins.

### 2.5 Separate Observational Subsystem

`ObservationalSubsystem` (`src/engine/observer.ts`) records ground-truth observations, per-generation metrics, genealogy lineage, and sandbox interventions strictly as a one-way tap; agents have no read access to it. Raw per-step observations are capped in memory at `MAX_RAW_OBSERVATIONS = 50,000` to prevent browser OOM on long runs; whenever the cap is exceeded, `rawObservationsTruncated` and `rawObservationsDropped` are recorded in snapshots/exports and surfaced visibly in the export UI and diagnostics while aggregate generation metrics remain exact.

### 2.6 Security Hardening

- All dynamic UI HTML rendering routes through `src/ui/safeHtml.ts` (`html` auto-escaping tagged template, explicit `raw()` for static icons, and prototype-safe `safeLabel()`).
- Persisted `localStorage` entries are strictly validated on load by `isValidSavedResultEntry()` (`src/ui/resultsStore.ts`), dropping tampered or schema-invalid payloads.
- Production builds inject a build-only `Content-Security-Policy` meta tag via `vite.config.ts` (`default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; connect-src 'self'`).

---

## 3. Experimental Conditions

| # | Condition ID | Scientific Role | Mechanism |
|---|---|---|---|
| 1 | `no_archive` | De novo negative baseline | Complete learned-state reset; zero archive exposure. |
| 2 | `authentic_archive` | Primary experimental condition | Complete reset followed by exposure to verbatim interaction records from Generation $g-1$. |
| 3 | `randomized_archive` | Misleading-information control (matched exposure) | Complete reset followed by exposure to ancestral records whose symbol column is randomly permuted, preserving exact record count, state marginal, symbol marginal, and reward distribution while destroying $I(S; M)$. **Important:** Because positive rewards (`r = 1`) are paired with scrambled symbols, `randomized_archive` acts as a *misleading-information* control that can actively pull Q-values toward inconsistent mappings and reduce early accuracy below `no_archive`; it is **not** a neutral baseline. |
| 4 | `unrelated_archive` | Specificity / convention control | Complete reset followed by exposure to authentic records produced by an independent population trained under a separate derived seed. Because the archive encodes a coherent but *different* emergent convention, comparing `authentic_archive` against `unrelated_archive` separates general learning-speedup effects from true convention inheritance (compatibility & low semantic drift with the parent population). |
| 5 | `partial_deletion` | Degradation perturbation | Deterministic erasure of `archiveDeletionFraction` of authentic ancestral records prior to exposure. Under `archiveExposureMode = 'fixed_updates'` (default), the fixed update budget replays surviving records so partial deletion is largely masked until severe erasure ($\gtrsim 95\%$); switch to `archiveExposureMode = 'single_pass'` to cap updates at $\min(\text{archiveExposureSteps}, \text{retained records})$ with zero replay (`archiveReplayFactor = 1.0`). |
| 6 | `direct_state_transfer` | Positive control | Bypasses reset and archive mediation by deep-copying ancestral Q-tables directly into the new generation. |

### Control Interpretation & Recommended Future Controls

- **`randomized_archive` vs. `no_archive`:** Treat `randomized_archive` as a matched-exposure *misleading-information* control (not a neutral zero-information control); negative early-training contrasts relative to `no_archive` reflect interference from contradictory reinforced tuples.
- **`partial_deletion` & `archiveExposureMode`:** Always report `archiveExposureMode`, `uniqueArchiveRecordsExposed`, and `archiveReplayFactor` alongside `archiveRecordCount` (retained records). Under `fixed_updates`, deletion primarily increases replay factor rather than reducing Q-updates; `single_pass` isolates record-count reduction directly.
- **`unrelated_archive`:** Separates generic warm-start speedup (coherence of any well-formed signaling archive) from lineage-specific convention inheritance (compatibility with and similarity to the actual ancestral population).
- **Recommended future control (not implemented):** A *compute-matched extra-practice control* (giving `no_archive` descendants additional live interaction steps equal to `archiveExposureSteps`) would isolate offline historical-record exposure from extra total Q-updates without introducing misleading tuples.

### Sandbox vs. Locked Experiments

- **SANDBOX** mode allows interactive stepping, playback, live parameter changes, and logged interventions (delete 25% of archive, scramble archive, force turnover).
- **LOCKED EXPERIMENT** mode disables mid-run parameter mutation and sandbox interventions, supports multi-trial randomized suites across selected conditions, computes deterministic paired/unpaired contrasts with 95% percentile bootstrap CIs (2,000 resamples), and offers **paired seeds** (each trial $t$ derives an identical Generation-0 founder and identical live environmental state sequences across conditions so divergence begins strictly at generational transmission).

---

## 4. Metric Definitions & Limitations

1. **Communication Accuracy**
   $$\text{Acc} = \frac{1}{N} \sum_{t=1}^{N} \mathbb{I}(\hat{s}_t = s_t)$$
   Measured during frozen evaluation ($\varepsilon = 0$, no updates).
   *Limitation*: High accuracy indicates functional coordination within a generation, not whether ancestral conventions were preserved or re-invented.

2. **Chance Baseline**
   $$\text{Acc}_{\text{chance}} = \frac{1}{|S|}$$
   Exact expected accuracy under uniform target-state sampling without channel information.
   *Limitation*: Individual finite-sample evaluations exhibit binomial sampling variance $\text{Var} = \frac{p(1-p)}{N}$.

3. **Learning Efficiency**
   - **Normalized AUC**: $\text{AUC} = \frac{1}{T}\sum_{t=1}^{T} r_t \in [0, 1]$ across training steps.
   - **Early-Phase Accuracy**: Mean reward over the first 20% of training steps (sensitive to archive head-start or interference).
   - **Steps to Criterion**: First training step where rolling-window (50-step) accuracy reaches $\theta = \frac{1}{|S|} + 0.7(1 - \frac{1}{|S|})$ (`null` if unreached).
   *Limitation*: Sensitive to exploration rate $\varepsilon$ and window size; early accuracy can be depressed even if asymptotic accuracy is high.

4. **Symbol-Meaning Distributions & Mutual Information**
   Empirical joint $P(s, m)$, conditional production $P(m \mid s)$, comprehension $P(\hat{s} \mid m)$, Shannon entropies $H(S), H(M)$, and plug-in mutual information:
   $$I(S; M) = \sum_{s, m} P(s, m) \log_2 \frac{P(s, m)}{P(s)P(m)}, \qquad \text{NMI} = \frac{I(S; M)}{\log_2 \min(|S|, |M|)}$$
   *Limitation*: Plug-in MI has positive finite-sample bias (mitigated by large frozen evaluation $N$) and is invariant to arbitrary symbol relabeling.

5. **Cross-Population Compatibility**
   $$\text{Compat}(g, g') = \frac{1}{2}\big[\text{Acc}(S_g \to R_{g'}) + \text{Acc}(S_{g'} \to R_g)\big]$$
   Measured against both immediate parent ($g-1$) and founding population ($0$) under frozen policies.
   *Limitation*: Combines sender production and receiver decoding shifts; asymmetric drift requires inspecting $P(m \mid s)$ and $P(\hat{s} \mid m)$ separately.

6. **Ancestral Convention Similarity & Semantic Drift**
   Using base-2 Jensen-Shannon Divergence $\text{JSD}_2 \in [0, 1]$ without permuting symbol identities, evaluated strictly over states $S_{\text{both}}$ observed in **both** distributions (`statesCompared`):
   $$\text{Drift}(g, g_{\text{ref}}) = \frac{1}{|S_{\text{both}}|} \sum_{s \in S_{\text{both}}} \text{JSD}_2\big(P_g(\cdot \mid s) \,\|\, P_{g_{\text{ref}}}(\cdot \mid s)\big), \qquad \text{Sim}(g, g_{\text{ref}}) = 1 - \text{Drift}(g, g_{\text{ref}})$$
   If `statesCompared === 0`, drift, similarity, and argmax agreement return `null` rather than averaging uniform fallback rows; unobserved states receive modal symbol sentinel `-1`.
   Also reports **Argmax Convention Agreement** (fraction of comparable states sharing the same modal symbol).
   *Limitation*: Because discrete symbols are arbitrary, two populations with distinct optimal bijections score high drift ($\approx 1$) and low compatibility despite both achieving optimal internal communication.

7. **Communication Ablation Results**
   Frozen evaluation repeated on identical target-state sequences with the delivered channel symbol replaced by a uniform random symbol, reporting `ablatedAccuracy` and `ablationDelta = evalAccuracy - ablatedAccuracy`.
   *Limitation*: Confirms absence of unintended leakage during evaluation; does not independently verify archive-phase bugs, which are tested via dedicated unit tests.

8. **Convergence Flag & Paired/Unpaired Condition Contrasts**
   - **Convergence (`converged`, `convergedFraction`)**: A generation/trial is flagged converged when frozen evaluation accuracy meets $\text{chance} + 0.7 \cdot (\min(1, |M|/|S|) - \text{chance})$. Suite results surface an under-trained regime banner if any condition falls below `80%` trial convergence.
   - **Condition Contrasts (`computePairedContrasts`)**: Compares each non-reference condition against the reference condition (`no_archive` by default) across `postGenEarlyAccuracy`, `postGenLearningAUC`, `finalEvalAccuracy`, and `postGenCompatibilityPrev`, reporting $n$, mean difference, SD, SE, Cohen's $d_z$ (paired) or pooled-SD Cohen's $d$ (unpaired), and deterministic 95% percentile bootstrap CIs (2,000 resamples derived from `suiteConfig.baseSeed`).
   *Limitation*: Small trial counts (e.g., $n = 2\text{--}3$) produce coarse bootstrap intervals; increase `trialsPerCondition` before drawing inferential conclusions.

---

## 5. Known Limitations

PALIMPSEST is intentionally scoped as a lightweight, transparent signaling laboratory. Researchers interpreting outputs should account for the following structural limitations:

- **Plug-in MI finite-sample bias (uncorrected):** Mutual information $I(S; M)$ and NMI use direct plug-in empirical probabilities without Miller–Madow or jackknife bias correction, which slightly overestimates true MI on small evaluation budgets.
- **Fixed exploration rate (no annealing):** During live training, agents use a constant $\varepsilon$-greedy exploration probability (`explorationRate`) with no decay schedule, which caps training-phase accuracy below 1.0 even after optimal Q-values emerge (frozen evaluation sets $\varepsilon = 0$).
- **Tabular bandit learner semantics:** Because agents are single-step tabular contextual bandits ($Q(x, a) \leftarrow Q(x, a) + \alpha (r - Q(x, a))$), archive-mediated inheritance largely operates as offline replayed Q-updates over recorded `(state, symbol, action, reward)` tuples rather than deep representation learning, compositional syntax, or grammar induction.
- **Hard regimes require larger training budgets:** Larger state/symbol spaces (e.g., $|S| \ge 7$ with $< 3{,}000$ training steps per generation), strongly optimistic initialization ($Q_0 \ge 0.95$), high learning rates ($\alpha \ge 0.8$), or tiny archives ($< 20$ records) frequently under-converge. Non-blocking advisories from `diagnoseConfig()` and the suite under-trained banner (`convergedFraction < 0.8`) flag these regimes explicitly.

---

## 6. Reproducibility Protocol

- **PRNG**: Deterministic Mulberry32 PRNG (`src/engine/prng.ts`) with FNV-1a + SplitMix32 child stream derivation (`env_train`, `agent_train`, `archive_prep`, `archive_expose`, `eval_env`, `eval_agent`, `eval_ablate_ch`, `unrelated_population`, `contrast_bootstrap`). `Math.random()` is never used in `src/engine/`.
- **Exports (Schema `2.0.0`)**:
  - **JSON Export** contains `schemaVersion`, `softwareVersion`, `exportedAtIso`, run-time `executionEnvironment`, `mode`, `seed`, `agentArchitecture`, full `config`, `interventionHistory`, `generations`, `genealogy`, `finalAgents`, `rawObservations`, `rawObservationsTruncated`, `rawObservationsDropped`, and `suiteResult` (including `contrasts`).
  - **CSV Export** is self-describing (includes full learning/archive/suite parameters, `archive_exposure_mode`, `states_compared_prev/founder`, `unique_archive_records_exposed`, `archive_replay_factor`, and `converged`) with RFC-4180 escaping. Multi-trial suites also provide a dedicated **Contrasts CSV** export.
- **Replay Verification**: Both the UI (`Verify Replay`) and `tests/deterministicReplay.test.ts` verify bit-for-bit identical replay from the same configuration and seed within the documented ECMAScript/IEEE-754 execution environment.

---

## 7. Development, Testing & Build

```bash
# Install dependencies
npm install

# Type-check strict TypeScript (noUncheckedIndexedAccess enabled)
npm run typecheck

# Run automated unit, security & integration tests (Vitest — 14 files, 75 tests)
npm test

# Run tests with V8 coverage report (src/engine: 95.99% statements)
npm run test:coverage

# Start local development server
npm run dev

# Build static production bundle (output in dist/, with build-time CSP meta tag)
npm run build

# Run full automated browser E2E regression suite (44 tests + 15 visual captures)
# Requires the production preview server running on http://127.0.0.1:4173/
npm run test:e2e
```

### Verification & Documentation Artifacts

- [`HELP.md`](HELP.md) — Plain-language user guide (mirrored inside the in-app Help workspace).
- [`CHANGELOG.md`](CHANGELOG.md) — Version history and export schema migration notes.
- [`AUDIT.md`](AUDIT.md) — Comprehensive functional audit, 42-control interaction inventory, and defect repair log.
- [`ADVERSARIAL_AUDIT.md`](ADVERSARIAL_AUDIT.md) — Adversarial security, scientific-integrity, and state-machine audit (`ADV-01..ADV-15`).
- [`USER_ACCEPTANCE_TESTS.md`](USER_ACCEPTANCE_TESTS.md) — Persona-based acceptance verification (First-Time Visitor, Researcher, Scientific Skeptic).
- [`TEST_REPORT.md`](TEST_REPORT.md) — Full automated unit, coverage, 12-check browser self-test, and 44-test E2E report.
- `verification_evidence/` — Captured browser screenshots, machine-readable `e2e_report.json`, and verified JSON/CSV downloads.

### Project Layout

```text
palimpsest/
├── index.html                  # Accessible desktop scientific studio shell
├── vite.config.ts              # Vite build config + build-time CSP plugin
├── vitest.config.ts            # Vitest & V8 coverage configuration
├── HELP.md                     # Standalone plain-language user documentation
├── CHANGELOG.md                # Release notes & schema version history
├── AUDIT.md                    # Complete functional audit & control inventory
├── ADVERSARIAL_AUDIT.md        # Adversarial security & correctness audit
├── USER_ACCEPTANCE_TESTS.md    # Persona acceptance verification report
├── TEST_REPORT.md              # Automated, coverage & browser E2E test report
├── src/
│   ├── engine/                 # Headless deterministic simulation engine (no DOM/WebGL)
│   │   ├── types.ts            # Schemas, lifecycle states, conditions, export interfaces
│   │   ├── prng.ts             # Seeded Mulberry32 PRNG & FNV-1a sub-stream derivation
│   │   ├── agents.ts           # Strictly isolated SenderAgent & ReceiverAgent
│   │   ├── archives.ts         # All 6 condition archive transformations & exposure modes
│   │   ├── metrics.ts          # Accuracy, MI/NMI, JSD drift, compatibility, AUC, contrasts
│   │   ├── observer.ts         # Separate ground-truth observational subsystem & exporters
│   │   ├── simulation.ts       # Core engine, strict validation, advisories, suite runner
│   │   └── selfTests.ts        # 11 shared engine verification routines
│   ├── worker/                 # Frame-rate-independent Web Worker, runtime & auto-fallback
│   ├── viz/                    # Read-only Three.js isometric laboratory viewport & palette
│   ├── ui/                     # Presets, charts, genealogy, contextual inspectors,
│   │                           # safeHtml templating, ResultsStore/resultsView, Help content
│   ├── styles/lab.css          # Contemporary dark studio stylesheet
│   └── main.ts                 # Lifecycle-managed studio application controller
└── tests/
    ├── *.test.ts               # Vitest unit, scientific, security & integration specs (14 files)
    └── e2e/run_e2e.py          # Automated Playwright E2E regression suite (E2E-01..E2E-44)
```

## License

Licensed under the **Apache License, Version 2.0**. See [`LICENSE`](LICENSE) for the full license text.
