# PALIMPSEST — User Guide & Experimental Reference

## Getting Started

**PALIMPSEST** is an interactive browser-based scientific laboratory where artificial agents learn to communicate, develop shared meanings, and encounter interaction records left behind by earlier populations.

No programming, AI, or reinforcement-learning background is required to run experiments or inspect outcomes.

### Quick Start
1. Open **Home** and click **Run the introductory demo**.
2. Watch senders and receivers interact in the central 3D laboratory while coordination accuracy is plotted against the theoretical chance baseline.
3. Click any **Agent** or the **Archive Rack** in the 3D view to inspect its live state in the right **Inspector** panel.
4. Use the bottom **Transport Bar** to play/pause (`Space`), restart, single-step, advance a generation, or adjust playback speed.

### Workspace Layout
- **Top Application Bar:** Identity, current workspace title, Help shortcut, and Settings (visual toggles and workspace layout reset).
- **Left Panel (Library):** Navigate between *Home*, *Experiments*, *Results*, *Help*, five guided experiments, and *Scientific Self-Tests*. Independently collapsible to an icon rail and resizable by dragging its divider.
- **Central Workspace:** Displays one focused view at a time. Inside an experiment, switch among *Simulation*, *Results*, *Communication*, and *Genealogy* without losing state.
- **Right Panel (Contextual Inspector):** Adapts to your current selection (Home overview, pre-run experiment configuration, live run status, clicked agent Q-table, archive rack summary, or completed results & exports). Collapsible and resizable.
- **Bottom Transport Bar:** Persistent playback controls and read-only progress indicator (shown whenever an experiment is active).

---

## Understanding the Simulation

- **Agents (Senders & Receivers):** On each interaction, the environment samples a target state. A **Sender** observes only the state and transmits an arbitrary discrete symbol (`α, β, γ, δ…`). A **Receiver** observes *only* the transmitted symbol—never the target state—and guesses the state.
- **Reinforcement Learning:** Both agents maintain lightweight numerical lookup tables (Q-tables) initialized neutrally at `0.5`. Matching the target state awards `+1`; mismatches award `0`. Updates follow:
  $$Q(x, a) \leftarrow Q(x, a) + \alpha \big(r - Q(x, a)\big)$$
- **Generations & Archives:** At the end of a generation, agents are evaluated with learning frozen (`ε = 0`), a window of recent interactions is recorded as an **Archive**, and the population is replaced by brand-new agents whose tables are reset (except under the Direct Transfer positive control).

---

## Understanding Experiments

| Condition | Role | Description |
|---|---|---|
| **No Inherited Archive** | De novo baseline | Complete memory reset; zero archive exposure. |
| **Authentic Ancestral Archive** | Primary test | Complete reset followed by learning from verbatim parent interaction records. |
| **Randomized Archive** | Matched-exposure control | Ancestral symbols shuffled across records; preserves exposure count and reward marginals while destroying signal-meaning structure. |
| **Unrelated Population Archive** | Specificity control | Verbatim records from an independent population trained under a separate seed. |
| **Partial Archive Deletion** | Degradation test | Deterministically erases a configured fraction of ancestral records before exposure. |
| **Direct Learned-State Transfer** | Positive control | Deep-copies parent Q-tables directly without resetting. |

- **Random Seeds & Paired Trials:** All stochastic draws use a deterministic seedable PRNG (Mulberry32). Paired seeds ensure compared conditions share identical Generation-0 founders and environmental sequences.
- **Communication Ablation:** Every generation is re-tested with delivered symbols replaced by uniform random symbols to verify empirically that no state information leaks outside the channel.
- **Sandbox vs. Locked Experiments:** Sandbox sessions allow live exploratory perturbations (logged in intervention history). Locked experiments freeze parameters and support multi-trial comparisons.

---

## Understanding Results

- **Coordination Accuracy:** Fraction of frozen test interactions where the receiver guesses the true target state.
- **Chance Baseline:** Expected accuracy by random guessing ($1 / |S|$, e.g. 25% for 4 states).
- **Mutual Information $I(S;M)$ & NMI:** How strongly transmitted symbols predict states, normalized to $[0, 1]$.
- **Ancestral Convention Similarity & Semantic Drift:** Mean base-2 Jensen-Shannon divergence between a generation's symbol-production distribution and its ancestor's without relabeling symbols ($\text{Sim} = 1 - \text{Drift}$).
- **Cross-Population Compatibility:** Bidirectional frozen coordination accuracy between adjacent (or founding) generations.
- **Learning Efficiency:** Training AUC (mean accuracy across training steps), Early 20% accuracy, and steps to criterion.

> **Proportionate Interpretation:** Single-trial runs ($N = 1$) cannot establish statistical significance. Use locked multi-trial suites for Mean ± SD summaries.

---

## Scientific Limitations

- PALIMPSEST models simplified tabular agents in small discrete worlds.
- It does **not** demonstrate consciousness, human-like understanding, undocumented machine languages, or informational inheritance in contemporary large language models.
- Passing the built-in **Scientific Self-Tests** verifies software implementation correctness (determinism, resets, isolation, metrics, exports); it does **not** prove scientific hypotheses.

---

## Troubleshooting

- **Simulation not starting:** Open an experiment from the Library or Home and press **Play** (or `Space`). If already complete, press **Restart**.
- **WebGL unavailable:** The 3D viewport shows a fallback notice while the Web Worker simulation, charts, matrices, genealogy, and exports remain fully operational.
- **Slow rendering:** Disable **Signals** in the viewport toolbar or increase speed to **50×** / **MAX**.
- **Experiment not converging:** Non-convergence is a valid outcome under some seeds or short budgets; try more training steps or multi-trial suites.
- **Resetting the workspace:** Use **Settings** in the top bar to restore default panel widths or clear stored local results.

---

## Glossary

- **Referential Signaling Game:** Protocol where a sender signals a hidden state to a receiver using discrete arbitrary symbols.
- **Q-Table:** Lookup table storing learned expected rewards for state-symbol or symbol-state pairs.
- **Frozen Evaluation:** Testing with zero exploration (`ε = 0`) and zero learning updates.
- **Communication Ablation:** Control test replacing transmitted symbols with random symbols.
- **Deterministic Replay:** Bit-for-bit reproduction of results from identical configuration and seed.
