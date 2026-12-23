# First Contact in screenshots

Open **First Contact** from the experiment library and press **Play**. Choose **Slow** or **Step** to follow individual rounds. These captures use seed 1988.

![First Contact running with four possible states, one sender, one receiver, and the activity feed](images/first-contact.png)

**Follow one exchange.** The activity feed shows what the sender saw, which symbol it sent, and whether the receiver guessed the right state.

![Paused simulation with the sender’s learned state-to-symbol associations and Q-table in the right panel](images/sender.png)

**Inspect the sender.** Pause and select **Sender 0** to see which symbol it favors for each state. The Q-table shows the estimated reward for each possible choice.

![Results comparing 100% accuracy with the normal channel and 27.5% with randomized symbols](images/results.png)

**Test whether the symbols matter.** In this run, the receiver guessed correctly 100% of the time. With both agents’ policies held fixed, randomizing the symbols dropped accuracy to 27.5%, close to the 25% chance baseline.

---

## Configure and reproduce an experiment

![Custom Laboratory showing four applied generations and a pending edit to six](images/settings.png)

**Review changes before applying them.** In Custom Laboratory, the inspector shows a proposed change from four generations to six. The current run still shows four. Choose **Apply Configuration** to use six. During a run, **Apply & Restart** asks before discarding progress.

**Check the result.** Open **Results → Reproduce this run** to review the seed, applied settings and intervention history. **Verify Replay** compares two fresh runs. Save the original JSON if you need raw observations. The [data dictionary](exports.md) explains the recording limit and how to interpret missing values.
