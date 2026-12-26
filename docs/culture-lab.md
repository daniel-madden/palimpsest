# Culture Lab · protocol culture-1

For the new **Experimental · Transmission** buttons see [protocols and study identifiers](transmission.md). They share Compare branches, cancellation, local fallback and export with the original laboratory. Their evidence uses a separate schema. The remainder of this page describes the original inheritance studies.

Can a successor learn a convention quickly and still lose it during practice? Open **Culture Lab** in the sidebar. Pick **The Daughter**, keep the defaults and choose **Compare branches**. Compare Curated and Collective, then inspect one history below the table. A trial includes every branch, even if its founders struggled.

**Export evidence** saves a JSON file for the current study. Settings changes clear results. These studies run locally and stay in memory when navigating between views. Reloading clears them. The main Results Library handles the original simulations.

For The Third Channel, The Ritual and Return to Work, use the [intervention guide and verifier](interventions.md).

## What the three inheritance studies change

**The Daughter** pools experience into one new sender and one new receiver. Blank starts fresh. One sender draws only exchanges involving founding sender 0, including its partners’ responses. Collective samples from both senders. Unrelated samples from a separately trained population. Each draws without replacement up to the example limit. Curated prioritizes one randomly selected success for each available target in target index order, filling remaining slots from the shuffled pool. Budgets below four can therefore favor low indices. Copied pair transfers the full tables of sender 0 and receiver 0 as a reference with a different information budget.

**The School** trains one teacher per design on 72 separate founding populations. A three-action bandit can skip teaching, draw random examples or use the curated rule (Balanced). Each action is tried once. Thereafter a quarter of choices are uniform exploration and the rest maximize estimated mean payoff. Payoff is initial compatibility minus cost times examples shown. At test time the teacher uses the highest training mean, breaking exact ties by list order. Matched random independently samples the same number of examples. Compare costs 0, 0.02 and 1. A sufficiently expensive lesson has negative net value even if students communicate perfectly.

The teacher selects among supplied strategies. The cost is a score penalty. Founders do not give up live rounds. The test trials measure one trained teacher across new histories. To measure uncertainty in training itself, repeat with new base seeds.

**The Museum** represents each target as a site. An exchange overwrites its mark with the emitted symbol, even on failure. The visitor sees only the final marks and their sites. It interprets each occupied site as a successful target–symbol pairing. These synthetic examples in the export use placeholder partner IDs of zero. They contain no observed guess or reward. This interpretation rule is supplied by the experimenter.

- Intact preserves the marks. Cleared removes them all.
- Moved shuffles locations, possibly leaving some unchanged. Foreign substitutes a separate history.
- Restored reinstates the original layout before learning. Agreement with Intact is a software check.
- Edited clears the selected sites. Keep the seed fixed and try removing one site at a time. Removing everything should match Cleared.

The checkpoint is the end of founder training. Branches run from the same history with fresh successors except for the explicit copy control. The lab currently supports these specified interventions at this boundary. It has no arbitrary mid-run rewind. These small signaling models do not establish spontaneous teaching, language, social intent or a replication of EIM-1.

## Reconstruct a number

Two senders and two receivers train for 800 rounds by default. Partners and targets are uniform. Each role chooses a random action with probability 0.12, otherwise a greedy action with uniform tie breaking (tolerance 1e−12). All values begin at 0.5. On each live or replayed exchange the selected entries change by

```text
reward = 1 if guess equals target, otherwise 0
Q_new = Q_old + 0.2 × (reward − Q_old)
```

The sender updates the target–symbol entry. The receiver updates the symbol–guess entry. With learning paused and exploration off, let S(t,m) be the probability of sending m for target t averaged over the chosen sender population. Let R(m,t) be the probability of guessing t given m averaged over receivers. Independent uniform partner selection gives

```text
accuracy = sum over all t,m of S(t,m) × R(m,t) / 4
compatibility = (founders sending to successors + successors sending to founders) / 2
```

For a blank pair both policies are uniform. Sixteen terms of 1/16 divided by four give 25%. Two identical one-to-one codes give 100%. Shift every symbol by one position in just one code and cross-play gives 0%, even with perfect internal scores.

Initial measures compatibility after exposure. After 40 uses the same target sequence for every branch, with learning enabled during practice only. Within pair tests the successor partners together after practice. Next pair resets both roles again, replays only the last eight live exchanges in order and tests against the original founders. This fixed bottleneck applies to every branch.

Each history contributes equally. Initial Δ averages the within-history differences from the first branch. Paired SD is the square root of the sum of squared deviations of these differences from their mean divided by n−1. It is unavailable for one history. This is descriptive spread, not a confidence interval. JSON stores fractions and the interface displays percentages or percentage points.

## Check the interpretation against other seeds

Here are results with eight examples and 20 histories per base seed. Each cell shows initial compatibility followed by compatibility after practice.

| Base seed | Collective | Curated | Museum intact | Museum moved |
| --- | ---: | ---: | ---: | ---: |
| 1988 | 75.8 → 72.8% | 80.0 → 58.4% | 89.8 → 71.4% | 24.5 → 22.5% |
| 3491 | 79.9 → 68.6% | 84.1 → 67.9% | 87.0 → 65.9% | 19.8 → 14.9% |
| 4294967295 | 75.7 → 71.6% | 82.9 → 82.5% | 86.2 → 67.7% | 25.6 → 26.0% |

Curated started ahead in all three groups. Its ranking after practice changed with the seed group. The teacher optimizes the initial score, so its choice need not preserve compatibility during later practice. At the default cost it selected Balanced in all three groups. The School and Daughter reuse the same histories. Their corresponding rows are shared controls, not independent replications.

## Audit the evidence

Run from the repository root with Node 24 and Python 3.10 or newer.

```sh
npm test
node tests/studies/culture-sweep.mjs
python3 tests/audit_culture.py FILE.json
node tests/engine/replay-culture.mjs FILE.json
```

Replace FILE.json with the downloaded file. The [Python verifier](../tests/audit_culture.py) rebuilds policies from exchanges and recomputes the metrics using partner averages, including teacher payoffs from exported training policies. It trusts the supplied history for these calculations. The [Node replay](../tests/engine/replay-culture.mjs) regenerates the entire export from its design and compares every field using the production engine. Neither check proves that the assumptions describe real societies.

The [sweep](../tests/studies/culture-sweep.mjs) writes summaries under test-results/culture. It covers three seed groups, 100/800/4000 training rounds, four example limits and four teaching costs where applicable. The 189 designs reuse paired seeds.

With the [production preview and Playwright](README.md#browser-tests) running, execute `python3 tests/e2e/culture.py`. It checks displayed values against downloads, runs both verifiers and requires rejection of six altered files per study. The alterations affect a mean, policy, sample spread, descendant result, practice target and base seed.

---

[Project policy](../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
