# PALIMPSEST — User Guide & Experimental Reference

## Follow an association

Finish a run and select **Historical Dictionary** in Results or Genealogy. In Communication choose a cell with Tab and Enter. Change Target and Symbol to inspect any pair, including ties. Read the hypothetical deletion rows below. They do not alter the experiment. Export before leaving. A saved library summary cannot restore per-generation policies.

For a new controlled experiment open **Culture Lab**, select a [transmission study](transmission.md), set **Advanced controls** if needed and choose **Compare branches**. This starts independent histories, separate from your current run. Use **Cancel**, then change settings and restart. No WebGL is needed for the data tables.

### Troubleshooting

If an old tab still asks you to enable workers, export anything important first. Rebuild with `npm run build`, restart the preview in the same checkout and reload its address. Current builds fall back automatically. A blank result after a setting change prevents stale comparisons. A dash means unavailable, and a question mark means a tied mode. When a run feels slow, try fewer paired histories. Keep the seed and all other settings unchanged.

## Getting Started

**PALIMPSEST** is an interactive browser-based scientific laboratory where artificial agents learn to communicate, develop shared meanings, and encounter interaction records left behind by earlier populations.

No programming, AI, or reinforcement-learning background is required to run experiments or inspect outcomes.

### Quick Start
1. Open **Home** and choose between two clearly differentiated demonstrations:
   - **Run the introductory demo** (*Experiment 01: First Contact*): Genuine untrained learning agents attempting to coordinate from scratch against a 25% random chance baseline.
   - **Watch fixed-policy control** (*Known Working Communication*): A predefined fixed-policy positive control demonstrating what working sender–receiver communication looks like before investigating whether it can emerge through learning.
2. Observe interactions in the central 3D laboratory: Target States sit on the left, Senders face the isolated channel, Receivers decode symbols on the right, and the Archive Rack sits at the rear.
3. Expand the **Activity Feed** below the 3D viewport to read human-readable interaction events, or click any **Agent**, the **Archive Rack**, or a **Recent Interaction** to inspect live details in the right **Inspector** panel.
4. Use the bottom **Transport Bar** to Play/Pause (`Space`), Restart, Single-Step (1 interaction), advance a generation, Finish immediately, or switch playback speed (`Slow`, `Normal`, `Fast`, `Max`).

### Workspace Layout
- **Top Application Bar:** Identity, active workspace title, Help shortcut (`?`), Settings (signal animation toggle, live inspector updates, **Developer Diagnostics**, layout reset, clear results), and panel toggles.
- **Left Panel (Library):** Switch between *Home*, *Experiments*, *Results*, *Help*, guided experiments, and *Scientific Self-Tests*. Independently collapsible to an icon rail (`56 px`) and resizable by dragging its border.
- **Central Workspace:** Displays one focused view at a time. Inside an experiment, switch among *Simulation*, *Results*, *Communication*, and *Genealogy* without losing simulation progress.
- **Right Panel (Contextual Inspector):** Adapts to your current selection (Home overview, pre-run framing & configuration, live execution telemetry, clicked Sender/Receiver with last observed/received state and Q-table, Archive Rack summary, selected recent interaction, or completed findings & exports). Configuration remains accessible while paused or completed via **Configure & restart**.
- **Bottom Transport Bar:** Persistent playback controls and read-only progress indicator (shown whenever a live experiment is active).

---

## Set up and run an experiment

Start with **Experiments**. Expand **What to expect and compare** to see the question, a reference condition and a limitation for each study.

- **World** defines the participants, available targets and messages. A target is the situation the sender sees. Each sender can send one message per round.
- **History** determines what a new population receives. During archive study the sender uses the recorded target, message and reward. The receiver uses the message, recorded guess and reward. Only direct transfer copies the previous population’s reward estimates.
- **Experiment** sets the seed, generations and practice and test budgets. Open **Advanced configuration** for learning rates and comparison settings. The changed count tracks edits. **Applied settings** shows the run currently in memory.
- **Step** advances one round. **Finish** runs the remaining rounds. **Speed** changes pacing. **Restart** clears progress with the same applied configuration. **Apply & Restart** uses the proposed settings. Cancel the confirmation to keep an unfinished run.

Use Tab to reach controls and Enter or Space to expand a section. Left and right arrows switch experiment tabs or resize a focused panel divider. Open the activity feed to inspect a round. The highest estimated reward in a row can be shared by several choices. A tied row gives no unique recommendation.

## Understanding the Simulation

- **Agents (Senders & Receivers):** On each interaction, the environment samples a target state (`S0..S3` by default). A **Sender** observes only the state and transmits an arbitrary discrete symbol (`α, β, γ, δ…`). A **Receiver** observes *only* the transmitted symbol—never the target state—and guesses the state.
- **Reinforcement Learning:** Both agents maintain lightweight numerical lookup tables (Q-tables) initialized neutrally at `0.5`. Matching the target state awards `+1`; mismatches award `0`. Updates follow:
  $$Q(x, a) \leftarrow Q(x, a) + \alpha \big(r - Q(x, a)\big)$$
- **Generations & Archives:** At the end of a generation, agents undergo frozen evaluation (`ε = 0`, no updates), a window of recent interactions is archived, and the population is replaced by brand-new agents whose tables are reset (except under Direct Learned-State Transfer).

---

## Understanding Experiments

| Condition | Role | Description |
|---|---|---|
| `no_archive` **1. No Inherited Archive** | De novo baseline | Complete memory reset; zero archive exposure. |
| `authentic_archive` **2. Authentic Ancestral Archive** | Primary test | Complete reset followed by learning from verbatim parent interaction records. |
| `randomized_archive` **3. Randomized Archive** | Misleading-information control | Ancestral symbols are shuffled across records; preserves exposure count and reward marginals while disrupting associations that may partly survive by chance. Because scrambled symbols remain paired with positive rewards, this is a **misleading-information control** (it can reduce early accuracy below *No Archive*), not a neutral baseline. |
| `unrelated_archive` **4. Unrelated Population Archive** | Specificity control | Verbatim records from an independent population trained under a separate seed. Separates generic **learning speedup** from lineage-specific **convention inheritance** (parent compatibility and low drift). |
| `partial_deletion` **5. Partial Archive Deletion** | Degradation test | Deterministically erases a configured fraction of ancestral records before exposure. Under `fixed_updates` (default), surviving records are replayed to fill the step budget, masking deletion until very high erasure; use `single_pass` exposure mode to eliminate replay and test record-count loss directly. |
| `direct_state_transfer` **6. Direct Learned-State Transfer** | Positive control | Deep-copies parent Q-tables directly without resetting. |

- **Recommended Future Control (Not Implemented):** A *compute-matched extra-practice control* (granting `no_archive` agents extra live training steps equal to the archive exposure budget) would isolate offline archive reading from total update count without misleading tuples.
- **Configuring Parameters:** Every supported parameter (seed, states, symbols, senders, receivers, generations, training/eval steps, archive capacity/exposure/exposure mode/deletion, learning rates `α` & `α_arch`, exploration `ε`, initial Q-value, policy architecture, Sandbox vs. Locked mode) can be configured in **Custom Laboratory** (or duplicated there from any guided preset via **Open in Custom Lab**). Invalid values display inline validation messages; risky regimes display non-blocking advisory warnings.
- **Communication Ablation:** Every generation is automatically re-tested under frozen policies with delivered symbols replaced by uniform random symbols to verify empirically whether the channel causally drives accuracy.

---

## Understanding Results & Persistence

- **Coordination Accuracy:** Fraction of frozen test interactions where the receiver guesses the true target state.
- **Chance Baseline:** Expected accuracy by random guessing ($1 / |S|$, e.g. 25% for 4 states).
- **Mutual Information $I(S;M)$ & NMI:** How strongly transmitted symbols predict states, normalized to $[0, 1]$.
- **Ancestral Convention Similarity & Semantic Drift:** Mean base-2 Jensen-Shannon divergence between a generation's symbol-production distribution and its ancestor's without relabeling symbols ($\text{Sim} = 1 - \text{Drift}$).
- **Cross-Population Compatibility:** Bidirectional frozen coordination accuracy between adjacent (or founding) generations.
- **Learning Efficiency:** Training AUC, Early 20% accuracy, and steps to criterion.
- **Persistence and exports.** The **Results** library keeps up to 25 summaries in this browser. It uses local storage and switches to IndexedDB for large libraries. Wait for the saving notice to disappear before closing the tab. If storage fails, export your results immediately. Export the original JSON before leaving the run if you need raw records. At most 50,000 observations are retained. Reopened summaries omit the raw log.

Open **Results → Reproduce this run** to see the applied configuration, execution details and intervention history. **Verify Replay** compares two fresh executions. Use the [data dictionary](exports.md) to reconstruct comparisons, interpret missing values and distinguish percentage points from percentages.

> **Proportionate Interpretation:** Single-trial runs ($N = 1$) cannot establish statistical significance. Use locked multi-trial suites for Mean ± 1 SD summaries.

---

## Scientific Limitations

- PALIMPSEST models simplified tabular agents in small discrete worlds.
- It does **not** demonstrate consciousness, human-like understanding, undocumented machine languages, or informational inheritance in contemporary large language models.
- Passing the 12 built-in **Scientific Self-Tests** verifies software implementation correctness (initialization, determinism, resets, isolation, metrics, exports, and live worker communication); it does **not** prove scientific hypotheses.

---

## Troubleshooting

- **Simulation not starting:** Open an experiment from the Library or Home and press **Play** (or `Space`). Use `Slow` speed to watch individual interactions clearly, or `Finish` to jump to evaluation.
- **Error banner appears:** Read the diagnostic error message and click **Restart experiment** in the banner to recover cleanly. Open **Settings → Developer Diagnostics** to inspect lifecycle state, worker connection, renderer status, and last worker message.
- **WebGL unavailable:** The 3D viewport displays a fallback notice while the Web Worker simulation, Activity Feed, charts, matrices, genealogy, and exports remain fully operational.
- **Experiment not converging:** Non-convergence is a valid scientific outcome under some seeds or short budgets; try increasing training steps or running a multi-trial suite.
- **Resetting the workspace:** Use **Settings → Reset panel widths & layout** or **Clear saved results library**.

---

[Project policy](../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
