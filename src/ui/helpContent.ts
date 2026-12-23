/**
 * PALIMPSEST — In-App Help & Documentation Content
 *
 * Plain-language explanations first, with expandable technical/mathematical
 * reference blocks derived from docs/methodology.md.
 */

export interface HelpSection {
  readonly id: string;
  readonly title: string;
  readonly html: string;
}

export const HELP_SECTIONS: readonly HelpSection[] = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    html: `
      <p><strong>PALIMPSEST</strong> is a browser-based scientific laboratory for studying how artificial agents learn to communicate, form shared meanings, and respond to interaction records left behind by earlier populations.</p>
      <p>Each simulated participant is an agent. A sender sees a situation (target state) and chooses a message (symbol). The receiver interprets that message and guesses the situation. Reward estimates in a lookup table (Q-table) guide learned decisions.</p>
      <h4>What it investigates</h4>
      <p>Can newly initialized agents—whose internal memories have been completely wiped—develop different communication conventions, learning speeds, or cross-generational compatibility after observing records left by ancestors? PALIMPSEST does not assume the answer is yes; experiments can produce positive, negative, or inconclusive results.</p>
      <h4>Running the introductory demo</h4>
      <p>From <strong>Home</strong>, click <strong>Run the introductory demo</strong>. It opens <em>Experiment 01: First Contact</em> with a ready-to-run configuration, explains what senders and receivers do, starts the live simulation, and summarizes the measured accuracy against the chance baseline once finished.</p>
      <p>Step advances one round. Finish completes the remaining work. Speed changes the timing only. Restart discards progress and uses the applied settings. Open Configure &amp; restart to review pending changes before replacing a run.</p>
      <h4>Navigating the workspace</h4>
      <ul>
        <li><strong>Left panel (Library):</strong> Switch between Home, Experiments, Results, Help, Guided Experiments, and Scientific Self-Tests. Collapse it to an icon rail or drag its edge to resize.</li>
        <li><strong>Center workspace:</strong> Displays one focused activity at a time. Inside an experiment, use the secondary tabs (<em>Simulation</em>, <em>Results</em>, <em>Communication</em>, <em>Genealogy</em>) without losing simulation progress.</li>
        <li><strong>Right panel (Inspector):</strong> Shows properties and configuration relevant to whatever you currently have selected—the active experiment, a clicked agent, the archive rack, or completed results.</li>
        <li><strong>Bottom transport bar:</strong> Start/pause (<kbd>Space</kbd>), restart, single-step, advance a generation, change speed, and track read-only interaction progress.</li>
      </ul>
    `,
  },
  {
    id: 'understanding-simulation',
    title: 'Understanding the Simulation',
    html: `
      <h4>Agents, Senders, and Receivers</h4>
      <p>Each population consists of simple <strong>Sender</strong> agents and <strong>Receiver</strong> agents. On every interaction, the environment picks a target state (represented by geometric shapes on the left side of the 3D stage). A sender observes only that state and transmits a discrete symbol across the channel. A receiver observes <em>only</em> the delivered symbol—never the target state—and guesses which state the sender saw.</p>
      <h4>What symbols represent</h4>
      <p>Symbols (<code>α, β, γ, δ…</code>) have no built-in meaning. Any association between a state and a symbol must emerge purely through repeated interaction and feedback.</p>
      <h4>How learning works here</h4>
      <p>Each agent stores a small lookup table (a Q-table) estimating how successful each choice has been. If the receiver guesses the right state, both sender and receiver receive a positive reward (+1) and strengthen that association; if they miss, they receive 0 and weaken it. Occasionally (controlled by exploration rate <code>ε</code>), agents try another choice to discover better conventions.</p>
      <h4>Generations and Archives</h4>
      <p>When a generation finishes training, it is tested with learning frozen, and a sample of its recent interactions—<code>(state, symbol, receiver guess, outcome)</code>—can be stored in an <strong>Archive</strong>. The old population is then replaced by brand-new agents whose lookup tables are reset to neutral values. Depending on the experimental condition, the new generation may observe those archived records before interacting live.</p>
      <details class="tech-details">
        <summary>Technical details: Tabular update equations &amp; isolation</summary>
        <p>Each sender maintains <code>Q_S(s, m)</code> and each receiver maintains <code>Q_R(m, ŝ)</code>, initialized to <code>Q₀ = 0.5</code>. On outcome <code>r ∈ {0, 1}</code>:</p>
        <pre><code>Q_S(s, m) ← Q_S(s, m) + α · (r − Q_S(s, m))
Q_R(m, ŝ) ← Q_R(m, ŝ) + α · (r − Q_R(m, ŝ))</code></pre>
        <p>Strict information isolation ensures <code>ReceiverAgent.selectState</code> accepts only the delivered symbol index and has zero access to target state, sender memory, or the observational subsystem.</p>
      </details>
    `,
  },
  {
    id: 'understanding-experiments',
    title: 'Understanding Experiments',
    html: `
      <h4>Experimental conditions &amp; controls</h4>
      <ul>
        <li><strong>1. No Inherited Archive (Negative Baseline):</strong> Complete memory reset; descendants learn from scratch.</li>
        <li><strong>2. Authentic Ancestral Archive:</strong> Complete memory reset followed by learning from verbatim interaction records produced by the preceding generation.</li>
        <li><strong>3. Randomized Archive (Misleading-Information Control):</strong> Ancestral symbols are shuffled across records so exposure count and reward marginals stay matched while associations are disrupted (some may remain by chance). Because positive rewards remain paired with scrambled symbols, this is a <em>misleading-information control</em> (it can reduce early accuracy below de novo), not a neutral baseline.</li>
        <li><strong>4. Unrelated Population Archive (Specificity Control):</strong> Verbatim records from an independent population trained on a separate random seed. Separates generic learning speedup from true convention inheritance (compatibility with the parent population).</li>
        <li><strong>5. Partial Archive Deletion:</strong> Deterministically removes a configured fraction of ancestral records prior to exposure. Under <code>fixed_updates</code> (default), surviving records are replayed to fill the exposure budget, masking deletion until extreme erasure; switch to <code>single_pass</code> mode to cap updates at retained record count with no replay.</li>
        <li><strong>6. Direct Learned-State Transfer (Positive Control):</strong> Copies ancestral Q-tables directly without resetting, contrasting direct weight inheritance with archive-mediated learning.</li>
      </ul>
      <p class="muted-note"><strong>Recommended future control (not implemented):</strong> A <em>compute-matched extra-practice control</em> giving de novo agents extra live training steps equal to the archive exposure budget.</p>
      <h4>Random seeds &amp; paired trials</h4>
      <p>Every random choice uses a deterministic seedable generator. Re-running the same seed and settings reproduces identical numbers. In multi-trial suites with <strong>Paired Seeds</strong> enabled, all compared conditions share the exact same Generation 0 founder and environmental sequence so differences arise strictly from the inheritance condition, and PALIMPSEST reports paired contrasts with deterministic 95% percentile bootstrap confidence intervals.</p>
      <h4>Reproduction and downloads</h4>
      <p>Open Results → Reproduce this run to review the applied settings. Verify Replay compares two fresh executions. It cannot reconstruct manual interventions. Keep the original JSON for the seed, protocol, intervention history and recorded observations. Recording stops at 50,000 entries. Reopened local summaries omit raw observations. Metrics CSV contains generation rows, and Contrasts CSV reports differences from the named reference. Empty numeric cells indicate missing estimates.</p>
      <p>Comparison intervals use 2,000 bootstrap samples of trials or matched pairs. One trial cannot establish uncertainty. An interval containing zero leaves the direction unresolved. Consider the size of the difference as well as the interval.</p>
      <h4>Communication ablation</h4>
      <p>At the end of every generation, PALIMPSEST automatically re-evaluates the frozen agents while replacing transmitted symbols with uniform random symbols. If accuracy collapses to the chance baseline, that supports reliance on the channel when intact accuracy was higher.</p>
      <h4>Sandbox vs. Locked Experiments</h4>
      <p><strong>Sandbox</strong> mode lets you explore interactively, pause, and inject logged perturbations (deleting or scrambling archives, forcing early turnover). <strong>Locked Experiment</strong> mode freezes configuration, disables mid-run interventions, and runs repeatable multi-trial comparisons.</p>
    `,
  },
  {
    id: 'understanding-results',
    title: 'Understanding Results',
    html: `
      <p>Test accuracy uses frozen decisions with learning disabled and exploration <code>ε = 0</code>. Practice scores include exploration.</p>
      <ul>
        <li><strong>Coordination Accuracy:</strong> Percentage of test interactions where the receiver correctly identifies the target state. High accuracy shows successful internal coordination, not whether an ancestral language was preserved.</li>
        <li><strong>Chance Baseline:</strong> Expected accuracy by pure guessing (<code>1 / number of states</code>, e.g. 25% for 4 states).</li>
        <li><strong>Mutual Information &amp; NMI:</strong> How strongly a sender's transmitted symbol predicts the target state, normalized from <code>0</code> (no information) to <code>1</code> (noiseless one-to-one code).</li>
        <li><strong>Ancestral Convention Similarity:</strong> How closely a generation uses the <em>exact same symbols</em> for the same states as its predecessor (<code>0</code> to <code>1</code>).</li>
        <li><strong>Semantic Drift:</strong> How much the symbol-to-state mapping changed between generations (<code>1 − Similarity</code>). Note that two populations can both reach 100% accuracy while showing high drift if they settle on different symbol assignments.</li>
        <li><strong>Cross-Population Compatibility:</strong> How accurately senders from one generation can communicate with receivers from the previous (or founding) generation without retraining.</li>
        <li><strong>Learning Efficiency (AUC &amp; Early 20%):</strong> Average accuracy across training (and during the first 20% of steps), indicating how quickly coordination emerged.</li>
      </ul>
      <details class="tech-details">
        <summary>Formal mathematical definitions &amp; metric limitations</summary>
        <pre><code>Acc = (1/N) Σ I(ŝ_t = s_t)          Chance = 1 / |S|
I(S; M) = Σ_{s,m} P(s,m) log₂ [ P(s,m) / (P(s)P(m)) ]
NMI = I(S; M) / log₂ min(|S|, |M|)
Drift(g, ref) = (1/|S|) Σ_s JSD₂( P_g(·|s) ‖ P_ref(·|s) ) ∈ [0, 1]
Similarity = 1 − Drift
Compat(g, g') = 0.5 · [ Acc(S_g → R_g') + Acc(S_g' → R_g) ]</code></pre>
        <p><strong>Limitations:</strong> Plug-in mutual information has slight positive finite-sample bias. Single-seed trials cannot establish statistical significance; use multi-trial suites for Mean ± SD estimates. Distinct optimal bijections score high semantic drift despite high internal accuracy.</p>
      </details>
    `,
  },
  {
    id: 'limitations',
    title: 'Scientific Limitations',
    html: `
      <p>PALIMPSEST uses deliberately simplified tabular reinforcement-learning agents operating in small discrete state spaces.</p>
      <ul>
        <li>It does <strong>not</strong> demonstrate consciousness, human-like understanding, or genuine semantic comprehension.</li>
        <li>It does <strong>not</strong> claim or prove the existence of hidden machine languages or informational inheritance in contemporary large language models (LLMs).</li>
        <li>Experimental outcomes apply initially to the implemented signaling game, tabular update rules, and chosen hyperparameter regimes.</li>
        <li>Passing the built-in <strong>Scientific Self-Tests</strong> verifies software correctness (e.g., determinism, memory resets, channel isolation); it does <em>not</em> prove any scientific hypothesis about inheritance.</li>
      </ul>
    `,
  },
  {
    id: 'troubleshooting',
    title: 'Troubleshooting',
    html: `
      <ul>
        <li><strong>Simulation not starting:</strong> Ensure you have selected an experiment from the left Library or Home, then press <strong>Play</strong> (or <kbd>Space</kbd>) in the bottom transport bar. If an experiment already finished, press <strong>Restart</strong>.</li>
        <li><strong>WebGL unavailable:</strong> If hardware/WebGL rendering is unavailable, the viewport displays a fallback notice while the Web Worker simulation engine, charts, matrices, genealogy, and exports continue working normally.</li>
        <li><strong>Slow rendering:</strong> Toggle off <em>Signals</em> in the viewport toolbar or switch playback speed to <strong>50×</strong> or <strong>MAX</strong>. Simulation logic runs inside a Web Worker independently of frame rate.</li>
        <li><strong>Experiment not converging:</strong> Emergent signaling can plateau or fail to converge under some seeds, large state spaces, or short training budgets. Try increasing training steps per generation or running a multi-trial suite.</li>
        <li><strong>Failed verification checks:</strong> Open <strong>Scientific Self-Tests</strong> and inspect the Expected vs. Observed diagnostic text for any failing routine.</li>
        <li><strong>Resetting the workspace:</strong> Click the <strong>Settings</strong> icon in the top bar to reset saved panel widths, collapsed states, or clear stored results.</li>
      </ul>
    `,
  },
  {
    id: 'glossary',
    title: 'Glossary',
    html: `
      <dl class="help-glossary">
        <dt>Referential Signaling Game</dt>
        <dd>An interaction protocol where a sender observes a hidden state and transmits a discrete signal so a receiver can identify that state.</dd>
        <dt>Q-Table</dt>
        <dd>A small numerical lookup table storing an agent's learned estimate of expected reward for each input-choice pair.</dd>
        <dt>Frozen Evaluation</dt>
        <dd>A test phase where agents act strictly greedily (<code>ε = 0</code>) and no learning updates occur, ensuring clean measurement.</dd>
        <dt>Communication Ablation</dt>
        <dd>An isolation control that replaces transmitted symbols with uniform random symbols to test whether communication drives accuracy.</dd>
        <dt>Matched-Exposure Control</dt>
        <dd>A control condition (Randomized Archive) that delivers the exact same number of archive updates and reward distribution without authentic state-symbol pairings.</dd>
        <dt>Deterministic Replay</dt>
        <dd>Bit-for-bit reproduction of simulation outcomes when executed again with the identical configuration and random seed.</dd>
      </dl>
    `,
  },
];
