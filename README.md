# PALIMPSEST

**A browser laboratory for studying how shared codes form and survive.**

One program sees a hidden shape. It sends a symbol. A second program has to guess the shape. With practice, the pair can settle on a code.

In [one trial](#one-trial-two-perfect-codes), two generations each scored **100%** with their own partners. When we switched partners across generations, they scored **0%**. Every symbol had changed meaning.

PALIMPSEST lets you replace the entire population and repeat the experiment. **Can a record of earlier exchanges bring the old code back?**

[Start here](#start-here) · [Visual tour](docs/walkthrough.md) · [Run the app](#try-it-yourself) · [Findings](#what-have-we-learned) · [Methods](docs/methodology.md) · [Verify](#verification) · [Develop](#development-and-contribution)

![Isometric board with eight colored targets on the left, seven gold senders, seven teal receivers and a rack of archived exchanges at the back](docs/images/isometric-lab.png)

*Custom Laboratory, generation 1. A sender saw S6 and sent ζ. Its partner guessed S0. The rack holds 240 exchanges from the previous generation.*

## At a glance

| Project guide | Details |
|---|---|
| Purpose | Test whether examples can preserve a particular shared code when every participant is replaced. |
| Field | Artificial life, learning through feedback and the transmission of conventions. |
| For | Curious readers, students, teachers, researchers and developers. |
| Project | Independent open-source work by Daniel Madden. [Version 0.2.0 and later work](#project-history-and-current-status). |
| Platform | Modern browser, Node.js 24 and npm for setup. WebGL for 3D, Web Workers for Culture Lab. |
| Cost | Free under the [Apache License 2.0](LICENSE). No account, paid service or model download required. |

## Start here

| I want to… | Start here |
|---|---|
| Understand the basic idea | [Two groups and a notebook](#a-simple-thought-experiment) |
| See it in action | [Illustrated walkthrough](docs/walkthrough.md) |
| Try it myself | [Local setup](#try-it-yourself) → [First Contact](#your-first-experiment) |
| Teach with it | [Classroom activities](#educational-applications) |
| Understand the science | [How it works](#how-it-works) · [Scientific background](#scientific-background) |
| Explore the experiments | [Guided experiments](#explore-the-laboratory) · [Culture Lab](#culture-lab) |
| Review the findings | [Results](#what-have-we-learned) · [Limits](#what-this-project-cannot-establish) |
| Reproduce a result | [Repeat the comparison](#reproduce-the-experiment) · [Check the arithmetic](#check-the-evidence-independently) |
| Examine the source | [Architecture map](docs/README.md#find-the-code) · [Engine](src/engine/) · [Tests](#verification) |
| Contribute | [Development and contribution](#development-and-contribution) · [Open questions](#research-roadmap) |

## What is PALIMPSEST?

A *palimpsest* is a manuscript whose surface was erased and written on again. Traces of the older writing can remain visible underneath.

Here, small programs called **agents** learn to send and interpret symbols. Most replacements begin with no learned preferences. An **archive** of past exchanges can preserve traces of what worked before.

### A simple thought experiment

Imagine playing the shape game in two separate rooms. Each group has the same four marks to choose from. Both partners get a point for a correct guess.

One room settles on δ for the circle. The other uses δ for the triangle. Both groups win every round. When they exchange partners, the very same mark leads to a mistake.

Now replace everyone in the first room. Leave a notebook showing the shape, mark, guess and outcome of earlier rounds. Try again with the other room’s notebook. **Which notebook helps people win, and which helps them communicate with the original players?**

PALIMPSEST tests both outcomes. The analogy stops at the rules. Agents cannot discuss a choice or decide what deserves a place in the notebook.

### Why this project exists

The [two essays behind the project](#references-and-acknowledgments) asked how artificial systems might develop shared symbols, what could survive their disappearance and how an observer could check an interpretation.

The archive gives us a way to change the surviving evidence while keeping the task fixed. For anyone interested in records, education or cultural history, the distinction is familiar. A document may help someone perform a task while leaving the original convention behind.

## Try it yourself

The [visual tour](docs/walkthrough.md) needs no installation. The repository lists no hosted demo. To run the app locally, follow these steps.

1. Install [Node.js 24](https://nodejs.org/en/download) with npm.
2. On the repository page, choose **Code → Download ZIP** and extract it, or clone the repository. Open a terminal in the folder containing `package.json`.
3. Run these commands in order. They install the required software and start a local web server.

```sh
npm ci
npm run dev
```

Open the **Local** address printed in the terminal. Leave the terminal open while you use the app. Press **Ctrl+C** there to stop it. [Troubleshooting](docs/guide.md#troubleshooting)

## See it in action

Start with [a message in flight](docs/walkthrough.md#follow-a-message), or try the same steps in your browser.

### Your first experiment

1. On **Home**, choose **Run the introductory demo**. This starts **First Contact** with one sender, one receiver and four possible targets. A uniform random guess succeeds about one time in four.
2. Select **Slow**, pause with the playback button and choose **Step one interaction**. Open **Activity Feed**. Read one exchange from the target through the symbol to the guess.
3. Select **Sender 0**. Each cell in its table estimates how rewarding a particular symbol has been for a particular target. Look for a favorite. Press **Esc** to deselect the agent.
4. Choose **Finish**, then the experiment’s **Results** tab. Compare **Final test · Frozen evaluation accuracy** with **Ablated channel accuracy (random delivery)**. The second test replaces each message with a random symbol. Neither partner learns during either test.
5. Back on **Home**, choose **Watch fixed-policy control**. This time the code is supplied in advance. Could you tell from the final score alone which pair learned?

![First Contact results showing 100% correct with intact signals, 27.5% with random delivery and a 25% guessing baseline](docs/images/results.png)

*First Contact, seed 1988. After 400 practice rounds, the pair got 200 of 200 test guesses right. With randomized delivery it got 55 of 200 right. Random replacement can still deliver the original symbol.*

<details>
<summary>Follow four experiments on the isometric board</summary>

![One fixed-policy sender transmits δ and its receiver chooses S3 correctly](docs/images/isometric-control.png)

*Known Working Communication. A supplied mapping checks whether the channel can carry a working code.*

![Two gold senders and two teal receivers exchanging signals during practice](docs/images/isometric-radio.png)

*Radio Silence. The channel works during practice. The disruption comes during evaluation.*

![Archive rack sending examples to both roles while the displayed exchange ends in a miss](docs/images/isometric-memory.png)

*Ancestral Memory. During archive study, the pulses start at the rack. The 200 records include failures.*

![Shattered Archives with a half-full rack and 100 surviving records](docs/images/isometric-shattered.png)

*Shattered Archives. Replaying survivors can give learners 200 updates from just 100 records. These two screenshots use different seeds. Use a paired comparison to measure deletion’s effect.*

[Camera controls and scene settings](docs/walkthrough.md#explore-the-isometric-view) · [Full workspace](docs/images/first-contact.png) · [Sender inspection](docs/images/sender.png)

</details>

[Back to top](#palimpsest)

## How it works

In the main game, the environment draws a target uniformly and selects a sender and receiver. The sender sees the target and chooses one symbol. The receiver sees only the delivered symbol and guesses the target. Both receive 1 for a match or 0 for a miss.

```mermaid
flowchart TD
    A[Hidden target] --> B[Sender chooses a symbol]
    B --> C[Receiver sees the symbol and guesses]
    C --> D[Compare guess with target]
    D --> E[Update both reward tables]
    D --> F[Keep a record of the exchange]
    E --> G[Next practice round]
    F --> H[Selected history for the next generation]
```

*One practice round in the archive condition. The environment scores the guess. The receiver never sees the hidden target when choosing.*

During practice, each learner usually picks a choice with the highest estimated reward and occasionally tries a random one. The sender updates the target–symbol entry. The receiver updates the symbol–guess entry. A **convention** emerges when those choices fit together reliably. A **seed** lets you repeat the random choices for a given setup.

At the end of practice, the engine pauses learning and random exploration to test the pairings. It then replaces the population if another generation is due. The archive keeps the most recent practice exchanges up to the record limit. Successors can study those records before live practice, start fresh or receive copied tables, depending on the experiment.

<details>
<summary>Learning rule, information boundaries and measurements</summary>

This is a one-step form of **tabular Q-learning**. The chosen entry moves partway toward the observed reward.

```text
gap = reward − estimate
change = rate × gap
estimate = estimate + change
```

With an estimate of 0.5, a learning rate of 0.2 and a reward of 1, the new estimate is 0.6. Archive updates have their own learning rate. Each role studies its own inputs and recorded action with the shared reward. The [observer](src/engine/observer.ts) records ground truth separately.

- **Accuracy** counts correct guesses. **Ablation** tests dependence on the channel by randomizing delivery on the same target sequence.
- **Compatibility** averages frozen tests in both directions across populations. A new sender works with an old receiver, then the roles of the populations reverse.
- **Normalized mutual information (NMI)** measures association between targets and emitted symbols. A consistent sender can score highly while a receiver guesses poorly.
- **Drift** measures how symbol choices for a target change across generations. The comparison uses only targets observed in both tests. An unobserved target has modal symbol `-1`.

[Agent updates](src/engine/agents.ts) · [Generation transitions](src/engine/simulation.ts) · [Metric definitions](src/engine/metrics.ts) · [Experimental methodology](docs/methodology.md)

</details>

## Explore the laboratory

Start with **First Contact**. For a question about inheritance, go straight to **Ancestral Memory**. The [preset definitions](src/ui/presets.ts) give the exact starting values.

| Experiment | Try this and watch for… |
|---|---|
| **First Contact** | Change the seed. Does a different symbol become the favorite for the same target? |
| **Known Working Communication** | Select **Fixed-Policy Control** in the sidebar. Compare normal and random delivery to check a known code. |
| **Radio Silence** | Vary practice length. Does high accuracy disappear when delivery is randomized? A large drop suggests reliance on the message. |
| **Ancestral Memory** | Compare fresh starts, authentic records and copied tables. Look for agreement with earlier partners even when final scores match. |
| **Shattered Archives** | Change the fraction erased and the replay rule. Does repeated exposure conceal the cost of losing examples? |
| **Custom Laboratory** | Change population size, available symbols or learning rates. Try fewer symbols than targets to expose a limit on accuracy. |

Use **Simulation** to watch, **Communication** to inspect symbol use, **Genealogy** to trace replacements and **Results** to compare scores. The sidebar’s **Results** opens the saved library. **Scientific Self-Tests** runs built-in checks. [Workspace guide](docs/guide.md#workspace-layout)

**Sandbox** allows archive deletion, scrambling and forced turnover during a run. **Locked Experiment** prevents these interventions. A **suite** compares several alternatives. Select **Paired seeds** to start corresponding trials with the same founders.

<details>
<summary>Six inheritance conditions and two ways to read records</summary>

In **Custom Laboratory**, choose **What agents inherit** for a single run or **Run 6-Condition Locked Suite** for the comparison.

| Condition | What it tests |
|---|---|
| No Archive | Can fresh learners coordinate without inherited examples? |
| Authentic | Can the previous generation’s actual exchanges carry its code? |
| Randomized | Shuffling the symbol column leaves rewards attached to potentially misleading examples. This is an active disruption. |
| Unrelated | Do valid examples from an independently trained population help with this specific lineage? |
| Partial Del. | How much survives random erasure before study? |
| Direct Xfer | Copying learned tables bypasses the archive and gives a reference for direct inheritance. |

Under **Record use**, **Fixed updates (replay)** can recycle examples to reach a budget. **Single pass (no replay)** reads each survivor at most once. Check the unique records exposed as well as total updates. [Archive transformations](src/engine/archives.ts) · [Configuration guide](docs/guide.md#set-up-and-run-an-experiment)

</details>

### Culture Lab

Choose **Compare branches** to test alternatives on the same trained history. Select **Founding history** in the first three studies or **Inspect trial** in the others. Culture Lab keeps results in memory, separate from the main library. Choose **Export evidence · JSON** before editing, switching studies or reloading.

| Study | Change and observation |
|---|---|
| [The Daughter](docs/culture-lab.md) | Limit the examples available to one successor pair. Compare pooled and curated records before and after practice to see whether an initial advantage lasts. |
| [The School](docs/culture-lab.md#what-the-three-inheritance-studies-change) | Raise the cost per example. Does a teacher trained to choose among three supplied strategies stop giving lessons? |
| [The Museum](docs/culture-lab.md#what-the-three-inheritance-studies-change) | Move marks or clear individual sites. A loss of compatibility suggests that location carries information under the supplied reading rule. |
| [The Third Channel](docs/interventions.md#the-third-channel) | Choose two or four symbols. Randomize the extra binary mark and compare the trained receiver with the best possible decoder for that sender. |
| [The Ritual](docs/interventions.md#the-ritual) | Compare shared and opposite cues. Can a coin flip coordinate which code to use without revealing the target? |
| [Return to Work](docs/interventions.md#return-to-work) | Vary the break length. Compare competing work in shared or separate memory, then measure recovery on the original task. |

[Back to top](#palimpsest)

## What have we learned?

### One trial, two perfect codes

The opening example comes from **Ancestral Memory**, trial index 0, seed `3874557823`. Read each sequence left to right for targets 0, 1, 2 and 3. Each letter is the symbol sent most often for that target.

| Population | Code | Cross-play |
|---|---|---:|
| Founders | δ α γ β | — |
| Fresh successors | γ β δ α | 0% |
| With records | δ α γ β | 100% |

All three groups scored **100% internally**. Cross-play tested each successor group with the founders. For the founders, δ meant target 0. For the fresh group, it meant target 2. Copying reward tables also preserved the founders’ code, so compatibility alone cannot identify the route of transmission.

### What changes across trials?

The [default comparison](src/ui/presets.ts) uses base seed 1988 to generate three matched sets of trials. Each has three generations, two senders, two receivers, four targets and four symbols. Each generation gets 800 practice rounds and 300 rounds per frozen test. The authentic archive supplies 200 records and 200 updates per successor population.

| Inheritance | Early → final | Cross-play |
|---|---:|---:|
| None | 40.4% → 96.0% | 16.4% |
| Records | 83.1% → 100% | 100% |
| Copied tables | 83.1% → 100% | 100% |

**Early** covers the first fifth of live practice. **Cross-play** measures compatibility with the previous generation. Both average over the two successor generations within a trial, then across trials. **Final** tests only the last generation with its own partners.

These [original results at 5c27e1c](https://github.com/daniel-madden/palimpsest/tree/5c27e1c) are a worked example. Hundreds of rounds within a trial share a learning history.

### What if the records came from strangers?

The [expanded study](docs/verification/scenario-sweep.md#expanded-experiment) used **20 paired seeds, including the original three**, with the same default settings. Here are three of its six conditions.

| Records | Early → final | Cross-play |
|---|---:|---:|
| None | 41.0% → 99.4% | 24.5% |
| Own group | 82.6% → 100% | 100% |
| Strangers | 82.3% → 100% | 21.7% |

Both archives helped newcomers coordinate quickly. Only their own lineage’s records reliably preserved compatibility here. With strangers’ examples, cross-generation performance stayed near the 25% guessing baseline. Both archive groups got extra updates, which could explain some of their early advantage over the fresh group.

With 12 senders and 12 receivers sharing 800 rounds, even genuine records yielded just 38.8% final accuracy and 29.9% compatibility. At 10,000 rounds both reached 100%. The larger group splits practice across more partners. These two budgets leave the transition open.

[Read the field note](docs/learning-from-strangers.md) · [Inspect all six conditions](docs/images/paired-study.png) · [Examine a case where genuine records failed](docs/verification/research-stress.md#a-counterexample-to-faithful-inheritance)

<details>
<summary>Three ways to disrupt a working code in Culture Lab</summary>

These [controlled comparisons](docs/interventions.md) use base seed 1988, 20 paired trials and 800 training rounds per pair. Frozen scores average over possible targets, choices and relevant noise outcomes. **Paired SD** measures variation in the change across trials.

![Third Channel results with intact signals, random marks, random symbols and both randomized](docs/images/channel-results.png)

*The Third Channel.* With four symbols available, randomizing a binary mark cut accuracy from 98.75% to 54.79%. A decoder with perfect knowledge of the sender’s choices could recover 76.25% from the symbol alone. Unfamiliar combinations may account for part of the trained receiver’s loss.

![The Ritual showing accuracy for shared, opposite, independent and reversed cues](docs/images/ritual-results.png)

*The Ritual.* A coin flip selected one of two learned tables. Reversing both cues preserved 99.38% accuracy. Independent cues gave 56.56% and opposite cues 13.75%. The cue carried no target information. The experiment supplied the two-table structure.

![Return to Work comparing the immediate and recovered scores for rest, continued practice, competing work and separate memory](docs/images/resume-results.png)

*Return to Work.* For 200 rounds the rewarded answer shifted to the next target. With shared tables, original-task accuracy fell to 1.25% and recovered to 52.50% after 40 rounds. With separate tables it stayed at 100%. The design explicitly protects the original tables in that branch.

</details>

## Reproduce the experiment

1. Open **Ancestral Memory** with defaults. Choose **Compare Authentic vs. No Archive & Direct Transfer**.
2. In the experiment’s **Results** tab, find **Multi-trial comparison (Mean ± 1 SD)**. Compare **Final Acc** and **Compat (Prev)**. The ± value gives one sample standard deviation across trials. Expand **Comparison settings and trial seeds**.
3. In the sidebar’s **Results**, export the suite’s **JSON**. Under `suiteResult.trials`, find trial index 0 for each condition. Check `senderModalSymbols`, `evalAccuracy` and `compatibilityWithPrev` in generations 0 and 1. Symbols 0–3 correspond to α, β, γ and δ.
4. For the 20-seed comparison, [enter the matched settings in Custom Laboratory](docs/walkthrough.md#try-an-unrelated-archive) or run `node tests/engine/scenario-sweep.mjs`. Inspect `test-results/scenarios/trials.csv` and `profiles.json` in the same folder.

<details>
<summary>Recompute the opening example and three-trial means with Node.js 24</summary>

Run in a Bash-compatible terminal from the repository root. This uses the same engine as the browser.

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

### Check the evidence independently

- **Preserve the original.** The suite CSV covers all trials. The completed run’s CSV covers just that run. Keep the Git revision, settings, seed and original JSON together. Exports include the software version but omit the commit. A sandbox replay also needs the timing and order of edits. **Verify Replay** compares two fresh runs. Compare their measurements with the original separately.
- **Count correct guesses yourself.** In a complete single-run raw log, select one generation’s evaluation rows with `ablated` false. Divide matches between `targetState` and `receiverGuess` by the number of rows. Check the [recording limits and field names](docs/exports.md) first.
- **Check a different implementation.** The [inheritance verifier](tests/audit_culture.py) and [intervention verifier](tests/audit_interventions.py) reconstruct Culture Lab measurements in Python from exported evidence. [Verification instructions](docs/culture-lab.md#audit-the-evidence)
- **Try to overturn the result.** Specify new seeds and practice budgets before looking at outcomes. Keep failed runs. Compare trials by index only when pairing is enabled. The [contrast estimates](docs/exports.md#contrasts-csv) use 2,000 bootstrap resamples to estimate 95% intervals. A single trial gives no interval. Three give little precision.

[Back to top](#palimpsest)

## Scientific background

**Artificial life** uses constructed systems to investigate how patterns arise from interactions. This project uses a **signaling game**. A sender has information that a receiver lacks, and both benefit from a correct answer. **Reinforcement learning** describes how feedback changes their choices. The code that becomes useful is an example of emergent communication.

The link to **cultural evolution** and **iterated learning** is the chain of learners. What one population does shapes the examples available to the next. PALIMPSEST makes it possible to change the source of those examples and test new participants with earlier partners. This separates success at the task from continuity of a convention.

### What this project cannot establish

The main game supplies the roles, shared reward, one-symbol channel and replacement schedule. It supports 2–8 targets, 2–8 symbols, 1–12 agents per role and up to 20 generations. There is no selection by reproductive fitness, evolving anatomy or compositional grammar.

Here *meaning* describes observable symbol use and response. A successful guess provides no test of subjective understanding, consciousness, general intelligence or human culture. Results from these tables cannot establish how a language model represents concepts.

Exploration stays constant during practice. Information estimates depend on finite samples. A run can pass the [threshold for successful coordination by chance](docs/verification/research-stress.md#when-a-score-is-misleading). Check randomized delivery, repeated trials and cross-generation performance.

## Educational applications

- **Students:** Before revealing the receiver’s guess, predict it from the last five exchanges. Which evidence would change your prediction?
- **Educators:** Give two groups different First Contact seeds. Ask each to write a dictionary using **Communication**. Trade dictionaries and predict which targets would be confused.
- **History and social science:** In **The Museum**, move or erase marks. What does a reader have to assume about a surviving mark? The visitor treats it as a success even if the original guess failed.
- **Computing and statistics:** Give eight equally likely targets just two symbols in Custom Laboratory. Why is guessing worth 12.5% and the best expected score with that channel only 25%? Compare a short test with a long one.

## Project history and current status

The [changelog](CHANGELOG.md) records the first two milestones in December 2026. The package still identifies itself as **0.2.0**, with export schema **2.0.0**.

- **December 13 · 0.1.0.** The initial laboratory included seeded runs, guided experiments, an isometric view and self-tests.
- **December 14 · 0.2.0.** Added single-pass archive study, paired and unpaired comparisons, uncertainty intervals and explicit handling of unobserved targets.
- **Subsequent work on main.** Culture Lab added six experimental studies. The [audit and remediation](docs/verification/adversarial-audit.md) addressed 11 findings, including CSV exports that substituted suite rows for a single run, lost saves across tabs and comparison scores that depended on row order. Check older exports against their original seeds and condition labels before reuse.

## Research roadmap

These proposed studies have no scheduled release dates.

1. **Match the practice budget.** Give fresh learners as many extra live updates as archive readers receive from records. Does the early advantage survive?
2. **Locate the breakdown in transmission.** Sample intermediate budgets between 800 and 10,000 rounds at multiple population sizes. Track populations that coordinate internally while losing compatibility.
3. **Test which records matter.** Compare random deletion with removing rare targets at the same retained count. Does losing the last example of a target have a disproportionate effect?

## Documentation

| Area | Where to go |
|---|---|
| Using the app | The [walkthrough](docs/walkthrough.md) follows a message across the board. The [user guide](docs/guide.md) covers controls, shortcuts and troubleshooting. |
| Methods | The [methodology](docs/methodology.md) explains the controls. The [export dictionary](docs/exports.md) defines measurements and missing values. |
| Culture Lab | [Inheritance](docs/culture-lab.md) explains the example, teacher and mark studies. [Interventions](docs/interventions.md) derives the channel, cue and memory scores. |
| Evidence | The [scenario sweep](docs/verification/scenario-sweep.md) reports 20-seed comparisons. The [stress review](docs/verification/research-stress.md) investigates counterexamples. |
| Software history | The [earlier verification report](docs/verification/README.md) and [archived evidence](docs/verification/archive/) document previous builds. The [documentation index](docs/README.md) maps the repository. |

## Development and contribution

After [installation](#try-it-yourself), begin at [src/main.ts](src/main.ts). The [engine](src/engine/) runs independently of graphics. [Workers](src/worker/) handle execution, the [interface](src/ui/) presents settings and evidence, and [Three.js views](src/viz/) render snapshots. The main simulation can fall back to the browser’s main thread.

### Verification

At [revision 7dc5c7e](https://github.com/daniel-madden/palimpsest/tree/7dc5c7e), **220 checks passed** across the five suites below. Browser checks used Chromium on Linux. These tests cover implementation behavior. Scientific claims still require independent trials.

Run `npm run lint`, `npm run typecheck` and `npm run build` from the repository root. For browser tests, follow the [Python Playwright and Chromium setup](docs/README.md#browser-tests) and keep `npm run preview` running on port 4173.

**Engine and interface**

- 131 baseline tests — `npm test`
- 13 integrity probes — `npx vitest run --config tests/audit/vitest.config.ts`

**Browser**

- 64 end-to-end checks — `npm run test:e2e`
- 8 custom scenarios — `python3 -B tests/e2e/custom_scenarios.py`
- 4 audit probes — `python3 -B tests/audit/browser.py`

For wider searches, `node tests/engine/culture-sweep.mjs` covers 189 designs. With Python 3.10+, `node tests/engine/interventions-sweep.mjs --audit` checks 84 designs independently. Some histories are shared across designs.

<details>
<summary>What changed after the audit?</summary>

The [original probes](docs/verification/adversarial-audit.md) caught a seed-17 CSV containing 24 rows from other seeds. Reordering conditions also changed a displayed score from 52.5% to 30%. Exports now separate runs from suites, and comparisons label each condition. Locked studies copy their settings before execution. Resetting cancels queued work from the old run.

All six Culture Lab studies run in a background worker. Three Chromium measurements recorded 0.9–2.1 ms to submit a 100-trial, 4,000-round School study. Computation continued after submission.

</details>

### How to contribute

Students, educators, researchers and developers can all contribute. [Report an issue](https://github.com/daniel-madden/palimpsest/issues) with the revision, seed, settings, expected result and observation. Include an export when appropriate. A counterexample, a clearer classroom exercise or a test that independently reconstructs a score is useful. For code changes, open a focused pull request with reproduction steps and test results.

[Back to top](#palimpsest)

## Frequently asked questions

<details>
<summary>Is this AI? Is it a language model? Do the agents understand?</summary>

This is a simple form of AI. The agents use tables of reward estimates. There is no language model. When disrupting delivery impairs coordination, the symbols serve a measurable communication function. Human communication also involves intentions, flexible expression and shared experience beyond the scope of this game.

</details>

<details>
<summary>Do I need internet access or a powerful computer?</summary>

Downloading the project and installing dependencies normally require internet access. Once installed, the simulation runs locally without an external AI service. Start with the small presets. Without WebGL the engine and 2D displays remain available. Large comparisons take more time and memory. No minimum hardware specification has been established.

</details>

<details>
<summary>Can I change conditions or reproduce someone else’s results?</summary>

Yes. Use [Custom Laboratory](docs/guide.md#set-up-and-run-an-experiment) with the same revision and applied settings, including the seed. A seed fixes the random sequence for a given design. Reusing it adds no independent evidence. [Reproduction checklist](#check-the-evidence-independently)

</details>

<details>
<summary>Where do results go? What should I save?</summary>

The main library keeps up to 25 summaries in this browser’s local storage or IndexedDB and synchronizes across tabs. Wait for saving to finish. If it fails, export before leaving. For raw data, save the original run’s JSON. Recording retains up to 50,000 observations. Check `rawObservationsTruncated` and `rawObservationsDropped`. Reopened summaries omit raw rows. Culture Lab has its own export.

</details>

<details>
<summary>Can I use it in class, publish research or help improve it?</summary>

Yes. See the [classroom activities](#educational-applications), [license](#license) and [contribution guide](#how-to-contribute). For a paper, cite the exact revision and report the protocol, seeds, outcome definitions, controls and unsuccessful trials.

</details>

## Glossary

- **Agent** — a program that chooses an action using the information it receives.
- **Convention** — a repeatable association between a signal and a response shared by participants.
- **Founder** — a member of generation 0, the first population in a run.
- **Frozen evaluation** — a test with learning and random exploration switched off.
- **Seed** — a number that lets the simulator repeat a sequence of random choices.
- **Trial** — one run of a condition, including its generations. A **suite** groups trials for comparison.
- **Paired seeds** — using corresponding random starting conditions across alternatives so their outcomes can be compared within each trial index.

## About the author

Daniel Madden created PALIMPSEST as an independent project. His [field note, *Learning from strangers*](docs/learning-from-strangers.md), explains why he tested whether the source of a record matters as much as its contents. See the [project history](https://github.com/daniel-madden/palimpsest/commits/main/) for individual contributions.

## References and acknowledgments

The two papers below provide scientific context. The repository documents no collaboration or endorsement by their authors.

- **Project origins.** The [background account](docs/methodology.md#background--origin) identifies *What If Neuralese Has Ancestors?* and *Neuralese, Meet Wakese*. These essays motivated the questions tested here.
- **Communication games.** Eugene Kharitonov, Rahma Chaabouni, Diane Bouchacourt and Marco Baroni, [EGG: a toolkit for research on Emergence of lanGuage in Games](https://aclanthology.org/D19-3010/) (2019). The [toolkit](https://github.com/facebookresearch/EGG) supports experiments with neural agents.
- **Contact between communities.** Laura Harding Graesser, Kyunghyun Cho and Douwe Kiela, [Emergent Linguistic Phenomena in Multi-Agent Communication Games](https://aclanthology.org/D19-1384/) (2019). Their study varies contact between groups. PALIMPSEST varies what reaches a replacement population.
- **Software.** [Three.js](https://threejs.org/) provides the 3D graphics. The [package manifest](package.json) lists development and testing dependencies.

## License

The [Apache License 2.0](LICENSE) allows use, modification and redistribution, including commercial use. When redistributing, include the license, preserve applicable notices and mark modified files. The software comes without warranty.

[Back to top](#palimpsest)
