# Can the next generation read the same symbols?

## Follow one association

1. Open **Custom Laboratory**, leave its defaults and set generations to four. Finish and choose **Genealogy → Historical Dictionary**.
2. Change Columns to Targets. Activate column 1 in G1 and set the probability threshold to 0.8. Compare the production and interpretation columns. The first gives the probability of producing that symbol. The second gives the probability of guessing that target.
3. Compare removal with random retention. Both show the same number of examples. Use **Export dictionary** to check the trace.

![Target 1 and symbol 0 across four generations, with intact, removed, random and empty evidence probes](images/dictionary.png)

*One run without WebGL. The selected pair accounts for 18 of the 80 outgoing examples used by this probe. Both deletion controls retain 62.*

4. Open **Culture Lab → The Last Word**. Choose **Compare branches**, then history 2 and branch None. Compare the no-evidence checkpoint with its score after practice. These are new founders.

![The Last Word results with paired deletion differences and a single no-evidence history selected](images/last-word.png)

*Three default histories. The paired comparison estimates the cost of removing a target relative to equal-count random deletion. The lower table describes only the selected trial. [Replay both examples](transmission.md).*


Start with one exchange in **First Contact**, then [compare generations](#compare-generations) in **Ancestral Memory**. Both experiments use base seed 1988.

## Explore the isometric view

Open a preset and select **Simulation → Play**. Drag the scene to rotate it, use the mouse wheel to zoom and choose **Reset camera** to return to the isometric angle. **Fullscreen** gives the board more room. Slow playback makes it easier to follow one symbol at a time.

| Fixed-policy control | Radio Silence |
| --- | --- |
| ![One sender transmits δ to one receiver, which correctly chooses S3](images/isometric-control.png) | ![Two senders and two receivers in practice with multiple signals in flight](images/isometric-radio.png) |
| A single pair uses a predefined code. The receiver correctly identifies S3. | Two pairs practice with a working channel. The later evaluation tests what happens when delivery is randomized. |

| Ancestral Memory | Shattered Archives |
| --- | --- |
| ![Signals travel from the full 200-record archive to both roles](images/isometric-memory.png) | ![The second generation reads from an archive with 100 records left](images/isometric-shattered.png) |
| Both roles learn from the archive. This example records a failed guess. | Half the records survive. The remaining examples can be replayed to fill the same update budget. |

To capture the archive views, open **Ancestral Memory** or **Shattered Archives**, advance to the next generation and press **Play** at normal speed. During **Archive read**, the pulses start at the rack. Once practice resumes, they start at the targets. The two presets use different seeds, so the individual outcomes pictured here cannot measure the effect of deletion.

### Scale up to fourteen agents

![Seven senders and seven receivers in the second generation of a custom run](images/isometric-lab.png)

In **Custom Laboratory**, set eight targets, eight symbols, seven senders, seven receivers and ten record updates. Keep the default seed 1988 and capacity of 240. Apply the configuration, advance one generation and play through the ten updates. In the pictured exchange, sender 1 saw S6 and sent ζ. Receiver 0 chose S0.

## Follow a message

Open **First Contact** from the experiment library and press **Play**. Choose **Slow** or **Step** to follow individual rounds.

![First Contact running with four possible states, one sender, one receiver, and the activity feed](images/first-contact.png)

**Follow one exchange.** The activity feed shows what the sender saw, which symbol it sent, and whether the receiver guessed the right state.

![Paused simulation with the sender’s learned state-to-symbol associations and Q-table in the right panel](images/sender.png)

**Inspect the sender.** Pause and select **Sender 0** to see which symbol it favors for each state. The Q-table shows the estimated reward for each possible choice.

![Results comparing 100% accuracy with the normal channel and 27.5% with randomized symbols](images/results.png)

**Test whether the symbols matter.** In this run, the receiver guessed correctly 100% of the time. With both agents’ policies held fixed, randomizing the symbols dropped accuracy to 27.5%, close to the 25% chance baseline.

## Compare generations

Open **Ancestral Memory** and choose **Compare Authentic vs. No Archive & Direct Transfer**. In **Results**, scroll to **Multi-trial comparison**. Expand **Comparison settings and trial seeds** to check the base seed and the three paired trials per condition.

![Ancestral Memory results. Final accuracy is at least 96% in all three groups. Compatibility with the previous generation is 16.4% without records and 100% for both forms of inheritance.](images/ancestral-memory.png)

1. **Read the green bars.** Each population takes its final test with partners from its own generation. All three groups do well.
2. **Find Compat (Prev) in the table.** Swap partners across adjacent generations, freeze learning and test both directions. Without records, the average falls to 16.4%. The blue bars show ancestral similarity, a separate measure of how closely the mappings match.
3. **Compare Authentic and Direct Xfer.** One group learned from examples. The other received copies of the reward tables. Both reached 100% compatibility here. The ± values show one sample standard deviation across trials.

For a single example, export the comparison JSON from the Results library. Find the `no_archive` trial with seed `3874557823`. Compare `senderModalSymbols` in generations 0 and 1. Target 0 changes from symbol 3 (δ) to symbol 2 (γ). In the matching `authentic_archive` trial it stays δ.

## Configure and reproduce an experiment

![Custom Laboratory showing four applied generations and a pending edit to six](images/settings.png)

**Review changes before applying them.** In Custom Laboratory, the inspector shows a proposed change from four generations to six. The current run still shows four. Choose **Apply Configuration** to use six. During a run, **Apply & Restart** asks before discarding progress.

**Check the result.** Open **Results → Reproduce this run** to review the seed, applied settings and intervention history. **Verify Replay** compares two fresh runs. Save the original JSON if you need raw observations. The [data dictionary](exports.md) explains the recording limit and how to interpret missing values.

### Try an unrelated archive

In **Custom Laboratory**, use four targets and four symbols, two senders and two receivers, three generations, 800 practice rounds and 300 evaluation rounds per generation. Set archive capacity and fixed updates to 200 each. Set **Practice learning rate** and **Record learning rate** to 0.20 each. Use base seed 1988 and 20 paired trials per condition. Apply the changes and choose **Run 6-Condition Locked Suite**.

![Six conditions with 20 trials each. Authentic and unrelated records yield similar early accuracy but sharply different compatibility.](images/paired-study.png)

Compare the genuine and unrelated rows. In the [expanded study](verification/scenario-sweep.md), early accuracy was about 82% for both. Compatibility was 100% with genuine records and 21.7% with unrelated records.

## Change one part of a history

Choose **Culture Lab → The Museum** and select **Compare branches**. Inspect a checkpoint below the results to see the four site marks. Change the sites selected for removal, keeping the seed fixed, and run again. The Edited row changes while Intact and Restored stay matched. With all four sites cleared, Edited should match Cleared.

![Culture Lab showing the Museum controls and compatibility scores for each branch](images/culture-lab.png)

Choose **Export evidence** before changing studies or reloading. Follow the [audit guide](culture-lab.md) to replay each recorded action and independently check the math.

---

[Project policy](../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
