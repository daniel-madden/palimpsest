# Culture Lab · communication and memory

For record edits use [The Last Word](transmission.md#the-last-word), [The False Dictionary](transmission.md#the-false-dictionary) or [The Rosetta Stone](transmission.md#the-rosetta-stone). For changed actions and rewards see [The Unequal Bargain](transmission.md#the-unequal-bargain) and [Come Again?](transmission.md#come-again). The three protocols below retain their original implementation and verifier.

Open **Culture Lab**, select a study and choose **Compare branches**. Use **Inspect trial** to check a single history. Changing settings clears the results. Export the JSON first.

These are controlled signaling experiments with one sender and one receiver. The apparatus supplies a second signal, a shared context or a task interruption. Claims about agents spontaneously inventing channels, rituals or goals would require different experiments.

![Third Channel results with four symbols and a binary mark](images/third-channel.png)

## The Third Channel

Can a pair depend on an extra mark when it already has enough symbols for all four targets?

A sender picks a combined action `2 × symbol + mark`. The mark is 0 or 1. The receiver learns one table row per combination. During testing we independently replace the specified components with uniform random draws, including the possibility of drawing the original value. Neither partner learns from these probes.

| Four symbols | Trained receiver | Best decoder |
| --- | ---: | ---: |
| Intact | 98.75% | 100.00% |
| Random mark | 54.79% | 76.25% |
| Random symbol | 36.51% | 50.00% |
| Both random | 25.00% | 25.00% |

Randomizing the mark hurt the receiver. Some symbol–mark combinations may be unfamiliar. To separate the recoverable information from the trained response, the final column gives each trial's ideal decoder knowledge of that sender’s policy and the intervention. For each surviving observation, choose the target most likely to have produced it.

For uniform targets, group joint messages by surviving observation u. The best accuracy is

```text
(1/4) × sum over u of max over targets t of sum over messages m in group u of P(m | t).
```

A randomized component carries no extra information. With both components randomized there is one group, so the result is exactly 25%. Switch to two symbols. Each surviving component can distinguish at most two of four targets, giving a 50% ceiling. These are bounds for a fixed trained sender and a specified noise process.

## The Ritual

A fair coin chooses a shared context independently of the target. The pair trains separate tables for the two contexts. In the default trials, frozen accuracy was 99.38% with shared cues and 13.75% with opposite cues. The cue alone reveals nothing about the target. It can still determine which convention is active.

Let Aij denote accuracy with sender table i and receiver table j. A shared cue yields (A00 + A11)/2. Opposite cues yield (A01 + A10)/2. Independent fair cues average all four terms, giving 56.56% here. Reversing both cues must preserve the shared mean. Always first and Always second expose A00 and A11 separately. This tests context dependence under a supplied memory structure.

## Return to Work

At the checkpoint, copy the primary pair's tables. Rest makes no updates. Keep working continues the original game. Competing task changes the rewarded guess to (target + 1) modulo four using the same tables. Separate memory gives that competing game fresh tables and retains the primary tables untouched. Test the original game immediately and again after 40 primary rounds with matched targets.

| Intervening rounds | Competing task on return | After 40 primary rounds |
| ---: | ---: | ---: |
| 1 | 100.00% | 100.00% |
| 20 | 80.00% | 100.00% |
| 200 | 1.25% | 52.50% |
| 1,000 | 0.00% | 45.00% |

Rest and Separate memory both stayed at 100% here. This demonstrates interference under a deliberately conflicting reward rule. The experimenter schedules resumption. Try 100 initial rounds to see how extra practice affects an unfinished task. Compare competing work against Rest at equal primary practice, and against Keep working at equal total live rounds. Rest has no simulated decay or active steps.

## What the numbers mean

All examples above use base seed 1988, 20 paired trials and 800 initial rounds. Return to Work defaults to 200 intervening rounds. Results describe these settings. Trials use derived seeds and share histories across interventions. Comparing different symbol counts changes the learning problem.

Each selected entry starts at 0.5 and moves 20% toward the binary reward. Live exploration probability is 0.12. Frozen tests enumerate all four equally likely targets, all possible messages and all relevant noise outcomes. Greedy policies divide probability across tied actions within 1e−12 of the maximum. For a given target and emitted message, multiply its emission probability by the probability of correct decoding averaged over the delivered variants. Sum across emitted messages and average over targets and applicable contexts.

Change averages the within-trial difference from original frozen accuracy. Paired SD is the sample standard deviation of these differences with denominator n−1. A single trial leaves it unavailable. Displayed changes use percentage points. Exports retain fractions. Each event array stores context, target, joint message index and guess, in that order. The second signal is specific to The Third Channel.

## Reproduce and challenge the results

From the repository root use Node 24 and Python 3.10 or later. Substitute a downloaded file for FILE.json.

```sh
npm test
python3 -B tests/audit_interventions.py FILE.json
node tests/engine/replay-culture.mjs FILE.json
node tests/studies/interventions-sweep.mjs --audit
```

The [Python audit](../tests/audit_interventions.py) rebuilds tables from recorded actions, integrates receiver probabilities and checks the best decoder by enumerating delivered messages. It also verifies matched targets, recovery and summary arithmetic. The [Node replay](../tests/engine/replay-culture.mjs) checks the entire file against a fresh simulation with the exported settings. A consistent replay cannot by itself validate the model.

The [sweep](../tests/studies/interventions-sweep.mjs) uses three base seeds, four initial budgets, two channel widths, the cue study and four interruption lengths. Its 84 designs include 1,680 trial runs with reused seeds. The audit flag checks each design independently. Results go to test-results/interventions/sweep.json.

With the [production preview](README.md#browser-tests) running, execute `python3 -B tests/e2e/interventions.py`. Four real downloads are checked against displayed cells and replayed. The browser test changes five fields one at a time in each file and requires the arithmetic checker to reject them.

---

[Project policy](../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
