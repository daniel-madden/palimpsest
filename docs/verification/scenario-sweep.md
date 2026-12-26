# Does PALIMPSEST reproduce its claims?

At revision ebe0ce6 the Chromium export reproduced all nine means in the README's three-trial comparison to the displayed precision. In the opening no-record example, both generations scored 100% internally and 0% together. Three custom workflows exposed problems.

**Follow-up** · All eight [custom scenarios](../../tests/e2e/custom_scenarios.py) now pass. Autosave resets its duplicate guard on an incomplete snapshot, the fixed-policy description explains collisions and completed runs display the observed step count. The findings below describe the original revision.

## Original findings

1. **Export each run before restarting.** In Custom Lab use two generations, 80 practice rounds, 40 evaluation rounds and three targets. Complete, restart, change only targets to five and complete again. The second JSON correctly contains five targets. After reload only the three-target run survives. The autosave key in src/main.ts uses preset, seed, condition and step count, so it misses this change.
2. **Fixed policy can lose information.** With eight targets and two symbols, step once. The inspector calls the mapping a bijection, which is impossible. The observed 24.45% across 4,000 evaluations is consistent with the 25% expected ceiling under uniform targets.
3. **Forced turnover leaves the original step budget on screen.** With two generations, 80 practice rounds each and zero exposure, step once, force turnover and complete. The export records the intervention. The counter ends at 81/160. This is consistent with skipping 79 rounds but ambiguous as a progress indicator.

The other five checks passed. They covered README reproduction, unpaired seeds and JSON/CSV agreement across 24 generation rows after reload, omitted confidence intervals for one trial, deletion leaving zero exposure, and a 72-trial suite with 12 generations that exported and left a saved entry after reload.

## Expanded experiment

Each row averages 20 paired seeds derived from base 1988. The default has four targets, four symbols, two senders, two receivers and three generations with 800 practice rounds each. Early accuracy covers the first fifth of practice. Early accuracy and previous-generation compatibility average over successors. Final accuracy uses the last generation with learning frozen. Shuffled delivery randomizes symbols at evaluation.

| Setting | Early | Final | Previous generation | Shuffled delivery |
| --- | ---: | ---: | ---: | ---: |
| No records | 41.0% | 99.4% | 24.5% | 25.4% |
| Genuine | 82.6% | 100.0% | 100.0% | 24.0% |
| Scrambled | 33.0% | 100.0% | 23.1% | 25.6% |
| Unrelated | 82.3% | 100.0% | 21.7% | 24.2% |
| Half deleted | 82.3% | 100.0% | 100.0% | 24.0% |
| Copied tables | 83.1% | 100.0% | 100.0% | 24.0% |
| Genuine, 12 senders and 12 receivers | 27.1% | 38.8% | 29.9% | 24.3% |
| Genuine, Same population, 10,000 rounds | 81.5% | 100.0% | 100.0% | 24.4% |
| Genuine, 8 targets and 8 symbols | 34.4% | 62.5% | 22.2% | 12.0% |
| Genuine, 8 targets and 2 symbols | 14.9% | 23.7% | 11.7% | 13.2% |
| Genuine, 10 records, one pass | 52.7% | 100.0% | 60.1% | 24.7% |
| Genuine, 10 records, 200 updates | 74.3% | 100.0% | 93.8% | 23.4% |

Unrelated records supported fast learning but left compatibility near the 25% guessing baseline for four targets. This makes cross-generation play particularly informative. Larger populations needed more practice in these runs. The results describe these settings and seeds. They do not establish a general learning threshold.

## Scope and reproduction

The production build, 90 automated tests and 64 existing browser checks passed. Statement coverage was 90.06% and branch coverage 78.79% for the configured files. Browser observations here cover Chromium only.

The engine sweep checked 19 profiles × six conditions × 20 paired seeds. It also replayed 1,176 configurations covering every combination of 2–8 targets, 2–8 symbols, two architectures, six conditions and two exposure modes. It compared stepwise and continuous outcomes and recalculated accuracies from observed guesses. Other settings varied across cases. A separate 20-generation stress run completed 276,000 steps and correctly flagged 310,000 omitted observations after retaining 50,000.

From the project root with dependencies installed, use Node 24 and Python with Playwright and Chromium.

```sh
npm run test:coverage
CHROME_PATH=/usr/bin/chromium npm run test:e2e
node tests/studies/scenario-sweep.mjs
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

In a second terminal run `python3 tests/e2e/custom_scenarios.py`. It exits nonzero while any of the three issues reproduce. Both scripts write evidence under `test-results/scenarios/`. The CSV contains trial fractions. The profile JSON includes configuration overrides and aggregate column names.

---

[Project policy](../../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
