# Adversarial research review

## Regression results

All five defects found at `ef7d0db` now have fixes and repeatable checks. These results apply to new runs. The fixes cannot recover lost data or correct old exports.

1. **Storage.** The Chromium probe compares the complete 150-trial suite before and after a reload. All fields matched for 27,678,709 JSON characters. Oversized libraries move to IndexedDB. Keep the tab open while saving and export a separate copy for long-term use.
2. **Deletion.** Single-pass exposure preserves the order of unread survivors. Deleting a record after exposure leaves its earlier learning update intact. The original browser case now gives 78 updates from 78 distinct records. Across 500 runs, no records repeated and every deletion logged the phase in which it occurred.
3. **Validation.** All 434 malformed inputs were rejected, including strings passed as boolean flags.
4. **Snapshot isolation.** Mutating nested snapshot data, raw observations or archive records returned to a caller leaves subsequent snapshots and exports intact.
5. **Unavailable measurements.** Sample SD requires two observations. Training mean, early accuracy and normalized AUC require practice. Missing values appear as JSON null and empty CSV fields. Measured zeros remain numeric.

## Original findings at ef7d0db

The original 127 automated tests passed despite these failures. The following observations describe that revision.

1. **Silent loss on reload.** In a fresh Chromium profile, Custom Laboratory with 8 targets, 8 symbols, 20 generations, 800 practice and 20 evaluation rounds, 25 trials per condition and six conditions completed all 150 trials. The library exported them in memory. The compact suite alone occupied 27,678,709 JSON characters. An equal-sized storage probe raised QuotaExceededError. Zero entries remained after reload. ResultsStore.persist retries eight entries then silently ignores failure. A single oversized entry cannot fit by trimming the history. Export before reloading. Mark unsaved results visibly and verify storage success before claiming persistence.
2. **Single-pass duplicates after deletion.** Start Custom Laboratory with seed 1988, two generations, 100 practice rounds, 50 test rounds, capacity 100 and 100 single-pass updates. Advance to the next generation, step ten times, delete 25% and finish. The browser JSON reports 75 exposures to 68 unique records. The engine regenerates the order including previously read records while retaining the old cursor. In a separate 100-seed engine test with 20 evaluation rounds the 25% deletion repeated records in 100 runs, 50% deletion in 99, and even a 0% deletion in 100. Untouched single passes had zero repeats. Full deletion logged training as the action phase in all 100 cases because it changed phases before logging. Preserve the unread queue and log the pre-action phase. Avoid manual edits during exposure pending correction.
3. **Runtime types change the study.** Of 434 malformed settings, 416 were rejected. The 18 accepted inputs concerned recordRawObservations and pairedSeeds. The string `"false"` enabled recording and produced paired trials with the same seed. This concerns programmatic callers supplying malformed data. All 13 invalid inputs tried through the Custom Laboratory form displayed errors. Require actual booleans before conversion.
4. **Snapshot ownership.** A direct JavaScript consumer could set a completed generation's accuracy on a returned snapshot to 42 and get that value in a subsequent export. Observer getters copy the container but share nested objects. This was a deliberate client-side mutation, not agent behavior. Copy or freeze nested data at public boundaries.
5. **Missing evidence can look like zero.** A single trial exported aggregate accuracy SD 0 while the contrast SD was null. The interface correctly warns that variation is unavailable. Forced turnover before any practice also reported mean, early accuracy and area under the learning curve as zero. Treat these cases as unavailable in analysis. Use explicit missing values or eligibility flags.

## A counterexample to faithful inheritance

Seed 383 produced a complete replacement of the founders’ code in a locked run without manual edits. Use Custom Laboratory with one sender and receiver, four targets and symbols, six generations, 800 practice rounds, capacity 200, genuine records, 20 single-pass updates, both learning rates 0.2, exploration 0.12 and initial value 0.5. Use 3,000 test rounds for an untruncated browser recording. For targets 0 through 3 the founder sent 2,3,1,0 and all five successors sent 1,0,2,3. Adjacent successors understood one another perfectly. Each got every target wrong with the founders.

The browser probe independently recovered both mappings from 18,000 ordinary test exchanges within 40,800 raw observations. The same pattern appeared with 20 and 4,000 test rounds in the engine. The case was selected after searching seeds. It demonstrates possibility, not frequency.

Across seeds 1–500 for each exposure count, all four conditions had identical founders within seed. Classification used the unique highest-valued actions on all four inputs in both roles, requiring perfect round trips in every generation. With 20 updates, 97 of 497 fully classified histories ended with a changed mapping. Three differed on every target. One of those three matched the immediately preceding generation exactly. Three additional histories were unresolved. With 200 updates none of 500 changed. With four updates 481 of 499 changed. With no updates 480 of 500 changed. Separate seed groups are needed before generalizing these results.

## Competing conventions

A test harness supplied 80 successful examples to one new pair before 800 live rounds. Each target had 20 examples divided between the identity mapping and a cyclic shift by one. Both alternatives were valid and rewarded equally. The order was shuffled. Seeds 1–500 were reused for each mixture and a blank control.

With equal shares, 118 pairs selected the original mapping, 122 the rival and 260 a different perfect code. Each alternative perfect mapping necessarily uses at least one target–symbol association absent from both supplied codes. With 25% rival examples, 15 pairs adopted the rival completely. Each pure control recovered its supplied mapping 500 times. Without examples, all 24 possible bijections appeared across 500 runs.

Agents can establish different conventions within their action space. Their only live decisions are a symbol and a guess. The engine controls rewards, scheduling, permissions and replacement. All three attempted interventions on locked simulations were rejected without snapshot changes. These tests do not demonstrate intent, independent goals or the ability to rewrite rules.

## When a score is misleading

For eight uniform targets and two symbols the convergence threshold is 0.125 + 0.7 × (0.25 − 0.125) = 0.2125. A constant-zero receiver passes with at least five correct guesses in 20. The exact binomial tail is 9.5011%. The shipped threshold flagged 933 of 10,000 independent seeded target streams in this synthetic negative control. With 100 rounds it flagged 61, with 400 it flagged zero. The exact risk at 400 remains about 0.0000673%. This is a property of the descriptive threshold. It cannot establish signaling or statistical significance. Use longer frozen evaluations, randomized-delivery controls, independent trials and cross-play.

In 240 additional extreme configurations, all 65,145 sampled training and test observations agreed with reward and accuracy calculations. Full runs and chunked locked replays agreed on generation metrics. These trials included asymmetric populations, minimal training, abundant and missing records, extreme exploration and learning rates, and both exposure schedules. They exclude manual interventions.

## Reproduction

Run from the repository root with Node 24. For the browser probe follow the [Chromium setup](../README.md#browser-tests) and serve the production build on port 4173.

```sh
npm test
node tests/engine/review-stress.mjs
node tests/studies/convention-pressure.mjs
python3 -B tests/e2e/review_stress.py
```

Run each command separately. The engine and browser probes exit nonzero if a regression check fails. Evidence goes under test-results/review. The pressure script writes one CSV of training outcomes and one CSV of six-generation histories. Empty code cells indicate unresolved mappings. The browser test uses fresh isolated contexts. Storage quotas vary across browsers.

---

[Project policy](../../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
