# PALIMPSEST

**Two populations learned to communicate perfectly. When we paired the senders of one with the receivers of the other, they got every answer wrong.**

That happened in the first trial of a small experiment you can reproduce here. The two populations faced the same four targets and had the same four symbols available. They settled on different conventions.

PALIMPSEST is a browser-based artificial life laboratory built around one question. **If every participant is replaced, can a record of past interactions carry a convention into the next generation?**

[Try it](#try-it) · [Culture Lab](#culture-lab) · [Reproduce the experiment](#reproduce-the-experiment) · [Methods](docs/methodology.md) · [Roadmap](#research-roadmap)

![Isometric view of eight targets, seven senders and seven receivers exchanging symbols beside a 240-record archive](docs/images/isometric-lab.png)

*Custom Laboratory, second generation. Follow the colored shapes on the left to the gold senders, then watch the symbols travel to the teal receivers. The rack at the back holds 240 records from the founders.*

## What survived the reset?

In each round, a sender sees a target and sends one symbol. A receiver sees only the delivered symbol and guesses the target. Both earn a reward of one for a correct guess and zero otherwise. Over repeated rounds, each learns which choices tend to pay off.

Here is the most frequent symbol sent for each target in that first trial. Read down any column to follow one convention through population replacement.

| Population | Target 0 | Target 1 | Target 2 | Target 3 | Accuracy with own generation | Accuracy across generations |
| --- | :---: | :---: | :---: | :---: | ---: | ---: |
| Founders | δ | α | γ | β | 100% | — |
| Successors starting from scratch | γ | β | δ | α | 100% | 0% |
| Successors given the founders’ records | δ | α | γ | β | 100% | 100% |

For the founders, **δ meant target 0**. The successors who started from scratch used it for **target 2**. Every other symbol changed roles too. Testing each population in isolation would have missed the entire difference.

The successors who studied records began with fresh reward tables. They learned from examples left by their predecessors. A separate control copies the learned tables directly. Both routes preserved the code in this trial, so even perfect compatibility alone cannot tell us *how* the convention persisted.

## Experiments in motion

These frames come from live simulations. Select a scene to see the full-size image and the exchange recorded along its lower edge.

| Fixed-policy control | Radio Silence |
| --- | --- |
| ![One sender transmits δ to one receiver, which correctly chooses S3](docs/images/isometric-control.png) | ![Two senders and two receivers in practice with multiple signals in flight](docs/images/isometric-radio.png) |
| A single pair uses a predefined code. The receiver correctly identifies S3. | Two pairs practice with a working channel. The later evaluation tests what happens when delivery is randomized. |

| Ancestral Memory | Shattered Archives |
| --- | --- |
| ![Signals travel from the full 200-record archive to both roles](docs/images/isometric-memory.png) | ![The second generation reads from an archive with 100 records left](docs/images/isometric-shattered.png) |
| Both roles learn from the archive. This example records a failed guess. | Half the records survive. The remaining examples can be replayed to fill the same update budget. |

[Explore the isometric view](docs/walkthrough.md#explore-the-isometric-view) · [See the full First Contact workspace](docs/images/first-contact.png)

## Try it

Use Node.js 24 and npm from the repository root. All experiments run locally in the browser. No server account, API key or model download is required.

```sh
npm ci
npm run dev
```

Open the address Vite prints. For a first look, choose **Run the introductory demo**, pause **First Contact**, and select **Sender 0**. Inspect the estimated rewards for each symbol. Then choose **Finish** to compare accuracy with intact and randomized messages.

[Follow the illustrated walkthrough](docs/walkthrough.md) · [Open the user guide](docs/guide.md)

## Reproduce the experiment

1. Open **Ancestral Memory** with its default settings. Choose **Compare Authentic vs. No Archive & Direct Transfer**.
2. In **Results**, compare **Final Acc** with **Compat (Prev)**. The first measures coordination within the final population. The second tests partners from adjacent generations in both directions, with learning paused.
3. To inspect the opening example, use trial index `0` (derived seed `3874557823`) and generations `0` and `1`. The [JSON fields](docs/exports.md) to inspect in each trial’s generations are `senderModalSymbols`, `evalAccuracy` and `compatibilityWithPrev`. Symbol indices 0–3 correspond to α, β, γ and δ.

The [preset](src/ui/presets.ts) uses base seed `1988`, three paired trials per condition, three generations, two senders and two receivers. Each generation gets 800 live practice rounds and 300 test rounds per evaluation. The archive holds 200 records and provides 200 updates to each successor population in the records condition. Uniform guessing averages 25%.

### What changes across trials?

These are the means from the default comparison at [revision 5c27e1c](https://github.com/daniel-madden/palimpsest/tree/5c27e1c). Early accuracy covers the first fifth of live practice. Early accuracy and compatibility average over both successor generations within a trial, then over the three trials.

| What successors receive | Early accuracy | Final accuracy | Compatibility with previous generation |
| --- | ---: | ---: | ---: |
| No records | 40.4% | 96.0% | 16.4% |
| Genuine records | 83.1% | 100.0% | 100.0% |
| Copied reward tables | 83.1% | 100.0% | 100.0% |

The largest difference here is **who can communicate with whom**. By the final test, even the populations without records were usually accurate with their own partners.

Three paired seeds make this a worked example. They give little information about how often the result holds across other populations or learning settings. Hundreds of rounds within one run share a learning history and cannot substitute for independent trials.

<details>
<summary>Recompute both tables directly from the TypeScript engine</summary>

Run this from the repository root with Node.js 24. The script uses the same preset and simulation code as the browser.

```sh
node --experimental-strip-types --input-type=module <<'JS'
import { getPresetById, buildPresetSuiteConfig } from './src/ui/presets.ts'
import { runLockedExperimentSuite } from './src/engine/simulation.ts'

const preset = getPresetById('ancestral_memory')
const suite = runLockedExperimentSuite(buildPresetSuiteConfig(preset, preset.config))
const pct = x => x == null ? '—' : (100 * x).toFixed(1) + '%'

for (const trial of suite.trials.filter(t => t.trialIndex === 0)) {
  console.log(trial.condition, trial.seed)
  console.table(trial.generations.slice(0, 2).map(g => ({
    generation: g.generation,
    symbols: g.senderModalSymbols.map(i => 'αβγδ'[i] ?? '—').join(' '),
    accuracy: pct(g.evalAccuracy),
    compatibility: pct(g.compatibilityWithPrev)
  })))
}
console.table(suite.aggregates.map(a => ({
  condition: a.condition,
  early: pct(a.postGenEarlyAccuracyMean),
  final: pct(a.finalEvalAccuracyMean),
  compatibility: pct(a.postGenCompatibilityPrevMean)
})))
JS
```

</details>

## What if the records came from strangers?

We extended the example to **20 paired seeds**, including the original three. Each new population studied either its predecessors’ records or examples from an independently trained population. A third group started from scratch.

| Records | Early accuracy | Final accuracy | Compatibility with previous generation |
| --- | ---: | ---: | ---: |
| None | 41.0% | 99.4% | 24.5% |
| Own lineage | 82.6% | 100.0% | 100.0% |
| Unrelated population | 82.3% | 100.0% | 21.7% |

Both archives gave learners a similar head start. Only the learners studying their own lineage reliably understood their predecessors. With unrelated examples, compatibility stayed close to the 25% guessing baseline.

The result depends on the setting. With 12 senders and 12 receivers studying genuine records, compatibility fell to 29.9% at 800 practice rounds per generation. At 10,000 rounds it reached 100%. We have yet to locate the transition between those budgets.

[Read the field note](docs/learning-from-strangers.md) · [Inspect the six conditions and reproduce the sweep](docs/verification/scenario-sweep.md)

## Culture Lab

Open **Culture Lab** in the sidebar and choose **Compare branches**. The first three studies vary what a successor inherits. The next three test a trained pair by changing its signals, shared cues or work between evaluations.

| Study | Question |
| --- | --- |
| The Daughter | Does pooling several agents’ records help a successor pair recover the code? |
| The School | Which teaching strategy does a teacher select when each example costs something? |
| The Museum | Can four persistent marks preserve the code? What happens when you move or erase them? |
| The Third Channel | Does a pair rely on a binary mark when four symbols already suffice? |
| The Ritual | Does a shared cue coordinate two conventions even when it reveals nothing about the target? |
| Return to Work | How much does a conflicting task disrupt a learned code? |

### Three ways to disrupt a working code

These screenshots show the default comparisons with base seed 1988, 20 paired trials and 800 training rounds. Each row tests a change to the same trained pairs. **Paired SD** shows how much the change varied across trials.

**The Third Channel — How much information survives?** With four symbols and a binary mark, randomizing the mark dropped accuracy from 98.75% to 54.79%. An ideal receiver that knew the sender’s policy could still recover 76.25% from the symbol alone.

![The Third Channel results comparing trained and optimal receivers. Both fall to 25% when both signals are randomized.](docs/images/channel-results.png)

**The Ritual — Does a shared cue matter?** A fair coin selects which of two learned tables each partner uses. Reversing both partners’ cues preserved 99.38% accuracy. Giving them opposite cues dropped it to 13.75%. The coin carries no information about the target.

![The Ritual results showing 56.56% accuracy with independent cues, between shared and opposite cues.](docs/images/ritual-results.png)

**Return to Work — What does a competing task overwrite?** For 200 rounds the rewarded answer shifts to the next target. When the pair reuses its learned tables, accuracy on the original task falls to 1.25% and recovers to 52.50% after 40 rounds. With separate tables, the original code survives intact.

![Return to Work results comparing rest, continued practice, a competing task and separate memory.](docs/images/resume-results.png)

These studies supply the signals, cues and task changes. They measure how a trained pair responds. **Export evidence** before switching studies or reloading. The [inheritance guide](docs/culture-lab.md) and [intervention guide](docs/interventions.md) explain the equations and how to check the JSON independently.

## What the model lets you ask

| Question | Experiment and interpretation |
| --- | --- |
| Did the agents learn a useful code? | Compare **First Contact** with **Known Working Communication**, where a working strategy is supplied in advance. |
| Does the receiver use the message? | **Radio Silence** randomizes delivery while holding the learned strategies and target sequence fixed. A loss of accuracy measures reliance on the channel. |
| Does ancestry matter? | In **Custom Laboratory**, compare genuine records with records from an independently trained population. Faster learning and fidelity to a particular lineage are separate outcomes. |
| How much history is enough? | In **Shattered Archives**, vary deletion and compare a single pass with repeated study. Replaying a handful of survivors can conceal the effect of losing records. |

The model fixes the roles, shared reward, target set and one-symbol channel. Agents learn a mapping through tabular Q-learning. The decision to communicate, the vocabulary size and the population replacement schedule are supplied by the experimenter. There is no reproduction by fitness, evolving anatomy or compositional grammar. Here, a symbol’s *meaning* is operationally defined by how senders use it and how receivers respond.

[Experimental design and limits](docs/methodology.md) · [Archive transformations](src/engine/archives.ts) · [Metric definitions](src/engine/metrics.ts)

## Project stages

| Stage | What became possible |
| --- | --- |
| **0.1.0 · Observe a convention** | Follow individual exchanges in the 3D view, inspect reward tables, replay seeded runs and check the implementation with built-in self-tests. |
| **0.2.0 · Compare transmission mechanisms** | Separate record loss from replay frequency, pair seeds across conditions, report bootstrap intervals and export trial data. Metrics track which targets were actually observed. |
| **Current work on main · Inspect the evidence** | Compare applied settings with pending edits, inspect chart values in tables, review trial seeds and distinguish missing estimates from measured zeros. Single-trial contrasts now leave uncertainty intervals unavailable. |

## Can you trace a result back to its run?

An [adversarial audit](docs/verification/adversarial-audit.md) found that a CSV named for seed 17 could contain 24 rows from two other seeds after a comparison. It also found that changing the order of the same suite’s conditions could change the displayed accuracy from 52.5% to 30%. Both failures now have regression tests.

- **Export the right evidence.** Use the completed run’s CSV for its own generations. For a comparison, export the suite from **Results**. Each condition has a labelled row with its trial count and the suite’s base seed.
- **Preserve the study design.** Locked suites take a private copy of their settings before validation. Resetting discards pending work from the previous simulation. Completed runs reject further edits.
- **Keep a research copy.** The browser retains up to 25 summaries and synchronizes changes across tabs. Wait for saving to finish. Export the original run’s JSON before leaving if you need raw observations. Saved summaries omit them. For older exports, check the seed column and condition labels against the original study design before analysis.

All six Culture Lab studies run in a Web Worker. In three Chromium measurements, submitting a 100-trial, 4,000-round School study occupied the main thread for 0.9–2.1 ms. That measures submission time. The simulation continues in the background.

### Verification

**220 checks passed** in the remediation run, including 131 baseline unit and integration tests, 64 Chromium cases, eight [custom scenarios](docs/verification/scenario-sweep.md), 13 integrity probes and four browser audit checks. The [research stress review](docs/verification/research-stress.md) also covers recovery of a 150-trial suite, archive deletion and missing measurements. Browser verification used Chromium on Linux. Replicating a scientific result still requires independent seeds and appropriate controls.

For broader parameter searches, the [inheritance sweep](tests/engine/culture-sweep.mjs) covers 189 designs and the [intervention sweep](tests/engine/interventions-sweep.mjs) covers 84 more with optional independent verification.

## Research roadmap

The first control below is already identified in the [methodology](docs/methodology.md#known-boundaries). The remaining items are proposed studies, with no release dates attached.

1. **Match the amount of practice.** Archive readers get extra updates before live training. Give a fresh population the same number of additional live rounds. If early accuracy catches up but compatibility stays low, extra practice and lineage information explain different parts of the result.
2. **Find where transmission breaks down.** Test intermediate practice budgets between 800 and 10,000 rounds with 12 senders and 12 receivers, then repeat across population sizes. Report failed coordination alongside successful runs. Look for populations that coordinate internally while drifting away from their founders.
3. **Test the value of particular records.** Compare random deletion with removing examples of rare targets, holding the retained count fixed. Measure which target–symbol associations disappear first and whether later generations recover them.

A useful contribution is a reproducible counterexample. If genuine records speed learning but preserve a different convention, include the source revision, exported configuration, seeds, comparison condition and per-generation results.

## Development

| Command | Purpose |
| --- | --- |
| `node tests/engine/scenario-sweep.mjs` | Recreate the 20-seed study and replay checks with Node.js 24 |
| `node tests/engine/interventions-sweep.mjs --audit` | Run 84 intervention designs and verify each with Python 3.10+ |
| `npm run lint` | Check TypeScript and JavaScript with ESLint |
| `npm run typecheck` | Check types without building |
| `npm test` | Run the 131 baseline engine and application tests |
| `npx vitest run --config tests/audit/vitest.config.ts` | Run the 13 integrity probes |
| `npm run build` | Type-check and build the production bundle |
| `npm run preview` | Serve the production build locally |
| `npm run test:e2e` | Run the [Chromium workflow](docs/README.md#browser-tests) against the preview |

With the [production preview and Chromium](docs/README.md#browser-tests) running, use `python3 -B tests/e2e/custom_scenarios.py` and `python3 -B tests/audit/browser.py` for the additional browser checks.

[Documentation and source map](docs/README.md) · [Changelog](CHANGELOG.md) · [Apache License 2.0](LICENSE)
