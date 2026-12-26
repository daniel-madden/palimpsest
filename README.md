# PALIMPSEST

> [!WARNING]
> **Experimental research software.** PALIMPSEST is under active development; interfaces, simulation behavior, and reported results are subject to change between releases. This software is provided as-is, without warranty of any kind. Independently verify all outputs before citing or relying upon them.

**A browser laboratory for studying how shared codes form and survive.**

One program sees a hidden shape. It sends a symbol. A second program has to guess the shape. With practice, the pair can settle on a code.

In [one trial](#one-trial-two-perfect-codes), two generations each scored **100%** with their own partners. When we switched partners across generations, they scored **0%**. Every symbol had changed meaning.

PALIMPSEST lets you replace the entire population and repeat the experiment. **Can a record of earlier exchanges bring the old code back?**

[Start here](#start-here) · [Visual tour](docs/walkthrough.md) · [Run the app](#try-it-yourself) · [Findings](#what-have-we-learned) · [Methods](docs/methodology.md) · [Verify](#verification) · [Source code](#source-code)

![Isometric board with eight colored targets on the left, seven gold senders, seven teal receivers and a rack of archived exchanges at the back](docs/images/isometric-lab.png)

*Custom Laboratory, generation 1. A sender saw S6 and sent ζ. Its partner guessed S0. The rack holds 240 exchanges from the previous generation.*

PALIMPSEST runs locally in a browser. It’s free under the [Apache License 2.0](LICENSE).

> **A note from Daniel Madden**
>
> PALIMPSEST is my independent research project in artificial life. I share my experiments here so you can run them, check the results and explore your own questions.
>
> **I’m not accepting outside contributions to this repository at this time.** Feel free to [fork PALIMPSEST](https://github.com/daniel-madden/palimpsest/fork) and develop your own version. Please keep changes in your fork. See the [project policy](.github/CONTRIBUTING.md).
>
> **PALIMPSEST is not for sale.** If my plans change, I’ll announce it here.
>
> Until then, stay tuned and enjoy the experiments.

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
| Follow the research | [Open questions](#research-roadmap) · [Release history](docs/CHANGELOG.md) |

## What is PALIMPSEST?

A *palimpsest* is a manuscript written over an earlier text. Traces of the old writing remain. Here, the writers are small programs called **agents**. Their learned preferences disappear when they are replaced, but an **archive** of their exchanges can survive.

### A simple thought experiment

Imagine two rooms playing the shape game. One group uses δ for a circle. The other uses δ for a triangle. Both win every round, yet a partner from the other room would misread the same mark.

Now replace everyone in the first room. Leave a notebook showing the shape, mark, guess and outcome of past rounds. Then try the other room’s notebook. **Does the history that helps newcomers win also help them communicate with the original players?**

That distinction connects the [essays behind PALIMPSEST](#references-and-acknowledgments) to a question about cultural transmission. How much of a convention can an observer recover from records alone?

## Try it yourself

For a no-install preview, see the [visual tour](docs/walkthrough.md). To run a local copy, follow these steps.

1. Install [Node.js 24](https://nodejs.org/en/download) with npm.
2. On the repository page, choose **Code → Download ZIP** and extract it, or clone the repository. Open a terminal in the folder containing `package.json`.
3. Run these commands in order. They install the required software and start a local web server.

```sh
npm ci
npm run dev
```

Open the **Local** address printed in the terminal. Leave the terminal open while you use the app. Press **Ctrl+C** there to stop it. [Troubleshooting](docs/guide.md#troubleshooting)

## Your first experiment

1. On **Home**, choose **Run the introductory demo**. This starts **First Contact** with one sender, one receiver and four possible targets. A uniform random guess succeeds about one time in four.
2. Select **Slow**, pause with the playback button and choose **Step one interaction**. Open **Activity Feed**. Read one exchange from the target through the symbol to the guess.
3. Select **Sender 0**. Each cell in its table estimates how rewarding a particular symbol has been for a particular target. Look for a favorite. Press **Esc** to deselect the agent.
4. Choose **Finish**, then the experiment’s **Results** tab. Compare **Final test · Frozen evaluation accuracy** with **Ablated channel accuracy (random delivery)**. The second test replaces each message with a random symbol. Neither partner learns during either test.
5. Back on **Home**, choose **Watch fixed-policy control**. This time the code is supplied in advance. Could you tell from the final score alone which pair learned?

![First Contact in progress with one sender, one receiver and a feed of recent exchanges](docs/images/first-contact.png)

*First Contact, seed 1988. Follow the symbol on the board, then check the guess in the feed. After 400 practice rounds, the pair scored [200 out of 200 with intact messages and 55 out of 200 with random delivery](docs/images/results.png).*

## How it works

Each round, the simulator picks a target at random, giving each an equal chance. A sender sees the target and chooses one symbol. A receiver sees only the delivered symbol and guesses the target. Both earn 1 for a match or 0 for a miss.

Each learner keeps a table of estimated rewards. The sender updates the chosen symbol for that target. The receiver updates the chosen guess for that symbol. Both usually pick the highest estimate and occasionally try a random choice. When their choices fit together reliably, they share a **convention**.

![Ancestral Memory in progress with signals traveling from the archive rack to both roles](docs/images/isometric-memory.png)

*Ancestral Memory. The pulses start at the rack during archive study. This generation has 200 examples to learn from, including failed exchanges.*

After practice, learning and exploration pause for testing. If another generation is due, the simulator replaces everyone. New agents can start fresh, study recent exchanges before live practice or receive copies of their predecessors’ tables.

[Learning rule](docs/guide.md#understanding-the-simulation) · [What agents can observe](docs/methodology.md) · [More isometric scenes](docs/walkthrough.md#explore-the-isometric-view)

## Explore the laboratory

Choose a [preset](src/ui/presets.ts) to start with a question, or design your own comparison.

| Experiment | Try this and watch for… |
|---|---|
| **First Contact** | Change the seed, the number that controls the sequence of random choices. Does a different symbol become the favorite for the same target? |
| **Known Working Communication** | Select **Fixed-Policy Control** in the sidebar. Compare normal and random delivery to check a known code. |
| **Radio Silence** | Vary practice length. Does high accuracy disappear when delivery is randomized? A large drop suggests reliance on the message. |
| **Ancestral Memory** | Compare fresh starts, authentic records and copied tables. Look for agreement with earlier partners even when final scores match. |
| **Shattered Archives** | Change the fraction erased and the replay rule. Does repeated exposure conceal the cost of losing examples? |
| **Custom Laboratory** | Change population size, available symbols or learning rates. Try fewer symbols than targets to expose a limit on accuracy. |

Use **Simulation** to watch, **Communication** to inspect symbol use, **Genealogy** to trace replacements and **Results** to compare scores. The sidebar’s **Results** opens the saved library. **Scientific Self-Tests** runs built-in checks. [Workspace guide](docs/guide.md#workspace-layout)

**Sandbox** allows archive deletion, scrambling and forced turnover during a run. **Locked Experiment** prevents these interventions. A **suite** compares several alternatives. Select **Paired seeds** to start corresponding trials with the same founders.

In **Custom Laboratory**, **Run 6-Condition Locked Suite** compares no records, genuine records, scrambled symbols, unrelated records, partial deletion and copied tables. Scrambling leaves rewards attached to potentially misleading examples. [Compare all six controls](docs/guide.md#understanding-experiments)

![Shattered Archives in progress with 100 records remaining on the rack](docs/images/isometric-shattered.png)

*Shattered Archives. Half the records survived. Fixed updates can replay the 100 survivors to reach 200 updates. A single pass reads each survivor at most once.*

### Follow a single convention

Finish **Ancestral Memory** and open **Communication → Historical Dictionary**. Pick one symbol. Did its senders and receivers agree? What happens if you remove just that association from their records? [Trace a worked example](docs/walkthrough.md#follow-one-association).

### Culture Lab

Under **Experimental · Transmission**, start with **Matched practice** to compare records with extra live exchanges. Then try **The Last Word** and erase one target. Use **History** and **Branch** to check who still understands whom. [Ten experimental comparisons and replay instructions](docs/transmission.md).

Choose **Compare branches** to test alternatives on the same trained history. Use **Founding history** or **Inspect trial** for the original six studies. Culture Lab keeps results in memory, separate from the main library. Choose **Export evidence · JSON** before editing, switching studies or reloading.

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

### Three ways to disrupt a working code

In these [Culture Lab comparisons](docs/interventions.md), each pair trained for 800 rounds. The scores average 20 paired trials from base seed 1988.

- **The Third Channel.** With four symbols, randomizing an extra binary mark cut accuracy from 98.75% to 54.79%. An ideal decoder that knew the sender’s strategy could still recover 76.25% from the symbol alone.
- **The Ritual.** A coin flip selected one of two learned tables. Reversing both cues preserved 99.38% accuracy. Opposite cues gave 13.75%, even though the coin revealed nothing about the target.
- **Return to Work.** After 200 rounds of a competing task, accuracy on the original fell to 1.25% and recovered to 52.50% after 40 rounds. Separate tables preserved 100%.

## Reproduce the experiment

1. Open **Ancestral Memory** with defaults. Choose **Compare Authentic vs. No Archive & Direct Transfer**.
2. In the experiment’s **Results** tab, find **Multi-trial comparison (Mean ± 1 SD)**. Compare **Final Acc** and **Compat (Prev)**. The ± value gives one sample standard deviation across trials. Expand **Comparison settings and trial seeds**.
3. In the sidebar’s **Results**, export the suite’s **JSON**. Under `suiteResult.trials`, find trial index 0 for each condition. Check `senderModalSymbols`, `evalAccuracy` and `compatibilityWithPrev` in generations 0 and 1. Symbols 0–3 correspond to α, β, γ and δ.
4. For the 20-seed comparison, [enter the matched settings in Custom Laboratory](docs/walkthrough.md#try-an-unrelated-archive) or run `node tests/studies/scenario-sweep.mjs`. Inspect `test-results/scenarios/trials.csv` and `profiles.json` in the same folder.

[Recompute the opening example with Node.js](docs/README.md#recompute-the-opening-example) · [Read the export fields](docs/exports.md)

### Check the evidence independently

- **Preserve the original.** The suite CSV covers all trials. The completed run’s CSV covers just that run. Keep the Git revision, settings, seed and original JSON together. Exports include the software version but omit the commit. A sandbox replay also needs the timing and order of edits. **Verify Replay** compares two fresh runs. Compare their measurements with the original separately.
- **Count correct guesses yourself.** In a complete single-run raw log, select one generation’s evaluation rows with `ablated` false. Divide matches between `targetState` and `receiverGuess` by the number of rows. Check the [recording limits and field names](docs/exports.md) first.
- **Check a different implementation.** The [inheritance verifier](tests/audit_culture.py) and [intervention verifier](tests/audit_interventions.py) reconstruct Culture Lab measurements in Python from exported evidence. [Verification instructions](docs/culture-lab.md#audit-the-evidence)
- **Try to overturn the result.** Specify new seeds and practice budgets before looking at outcomes. Keep failed runs. Compare trials by index only when pairing is enabled. The [contrast estimates](docs/exports.md#contrasts-csv) use 2,000 bootstrap resamples to estimate 95% intervals. A single trial gives no interval. Three give little precision.

[Back to top](#palimpsest)

## Scientific background

This **signaling game** studies how feedback shapes a shared code. The link to **iterated learning** is the chain of learners. What one generation does determines which examples the next can study.

A consistent sender can still have an unsuccessful partner. **Mutual information** measures the association between targets and symbols. **Accuracy** measures correct guesses. **Compatibility** averages accuracy across generations in both directions. **Drift** tracks changes in symbol use for targets observed in both tests. [Metric definitions](src/engine/metrics.ts)

### What this project cannot establish

The main game supplies the roles, shared reward, one-symbol channel and replacement schedule. It supports 2–8 targets, 2–8 symbols, 1–12 agents per role and up to 20 generations. There is no selection by reproductive fitness, evolving anatomy or compositional grammar.

Here *meaning* describes observable symbol use and response. A successful guess provides no test of subjective understanding, consciousness, general intelligence or human culture. The agents use simple reward tables. There is no language model.

Exploration stays constant during practice. Information estimates depend on finite samples. A run can pass the [threshold for successful coordination by chance](docs/verification/research-stress.md#when-a-score-is-misleading). Check randomized delivery, repeated trials and cross-generation performance.

## Educational applications

- **Decode a message.** Give two groups different First Contact seeds. Build dictionaries in **Communication**, trade them and predict which targets will be confused.
- **Read a trace.** In **The Museum**, the visitor treats every mark as a success. What if the original guess failed?
- **Test a limit.** With eight equally likely targets and two symbols, why is guessing worth 12.5% and the best expected score only 25%?

## Project history and current status

The [December 2026 releases](docs/CHANGELOG.md) introduced the isometric laboratory (0.1.0), then single-pass archive study and paired comparisons (0.2.0, export schema 2.0.0). Later work added Culture Lab and [fixed 11 audit findings](docs/verification/adversarial-audit.md). Check older exports against the original seeds and condition labels before reuse.

## Research roadmap

The [experimental protocols](docs/transmission.md) now cover matched practice, targeted deletion and repeated replacement. The [population sweep](docs/implementation.md#practice-gap) samples the gap between 800 and 10,000 rounds. Open questions include whether equal feedback changes the comparison, where compatibility first breaks down and whether results survive a new seed schedule.

## Source code

The [documentation index](docs/README.md) maps the [engine](src/engine/), [workers](src/worker/), [interface](src/ui/) and [3D scene](src/viz/). The application starts in [src/main.ts](src/main.ts). The [study scripts](docs/README.md#reproduce-a-study) run independently of the display.

### Verification

For this checkout use `npm run verify` after installation. See [full browser checks, separate sweeps and local evidence](docs/README.md#verify-a-change).

At [revision 7dc5c7e](https://github.com/daniel-madden/palimpsest/tree/7dc5c7e), **220 checks passed** across the five suites below. Browser checks used Chromium on Linux. These tests cover implementation behavior. Scientific claims still require independent trials.

Run `npm run lint`, `npm run typecheck` and `npm run build` from the repository root. For browser tests, follow the [Python Playwright and Chromium setup](docs/README.md#browser-tests) and keep `npm run preview` running on port 4173.

**Engine and interface**

- 131 baseline tests — `npm test`
- 13 integrity probes — `npx vitest run --config tests/audit/vitest.config.ts`

**Browser**

- 64 end-to-end checks — `npm run test:e2e`
- 8 custom scenarios — `python3 -B tests/e2e/custom_scenarios.py`
- 4 audit probes — `python3 -B tests/audit/browser.py`

For wider searches, `node tests/studies/culture-sweep.mjs` covers 189 designs. With Python 3.10+, `node tests/studies/interventions-sweep.mjs --audit` checks 84 designs independently. Some histories are shared across designs.

[Back to top](#palimpsest)

## Practical questions

**Requirements.** After installation the app runs locally. WebGL draws the 3D scene. Culture Lab runs locally and automatically switches to small batches if background processing is unavailable.

**Storage.** The library synchronizes up to 25 summaries across tabs. Wait for saving to finish. Export the original JSON for raw observations. Recording keeps up to 50,000 rows. Check `rawObservationsTruncated` and `rawObservationsDropped`. Reopened summaries omit raw rows.

## About the author

Daniel Madden created PALIMPSEST as an independent project. His [field note, *Learning from strangers*](docs/learning-from-strangers.md), explains why he tested whether the source of a record matters as much as its contents. See the [project history](https://github.com/daniel-madden/palimpsest/commits/main/) for a record of changes.

## References and acknowledgments

The papers below provide context. Their authors have no documented affiliation with this project.

- **Project origins.** The [background account](docs/methodology.md#background--origin) identifies *What If Neuralese Has Ancestors?* and *Neuralese, Meet Wakese*. These essays motivated the questions tested here.
- **Communication games.** Eugene Kharitonov, Rahma Chaabouni, Diane Bouchacourt and Marco Baroni, [EGG: a toolkit for research on Emergence of lanGuage in Games](https://aclanthology.org/D19-3010/) (2019). The [toolkit](https://github.com/facebookresearch/EGG) supports experiments with neural agents.
- **Contact between communities.** Laura Harding Graesser, Kyunghyun Cho and Douwe Kiela, [Emergent Linguistic Phenomena in Multi-Agent Communication Games](https://aclanthology.org/D19-1384/) (2019). Their study varies contact between groups. PALIMPSEST varies what reaches a replacement population.
- **Software.** [Three.js](https://threejs.org/) provides the 3D graphics. The [package manifest](package.json) lists development and testing dependencies.

## License

The [Apache License 2.0](LICENSE) allows use, modification and redistribution, including commercial use. When redistributing, include the license, preserve applicable notices and mark modified files. The software comes without warranty.

[Back to top](#palimpsest)
