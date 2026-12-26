# Implementation ledger

Baseline de2b84a, clean main, no AGENTS.md or CI. Local experimental work only. Node 24.22.3, Python 3.12.14, Playwright 1.62, Chromium 156. npm ci needed npm_config_cache=/tmp/npm-cache (home unavailable). npm run lint, typecheck, build, test (131), test:coverage (131, 79.54% branches), audit config (13) passed. Set CHROME_PATH=/usr/bin/chromium because default Chrome is absent. tests/engine/de2b84a.json captures six preset bundles, three two-history suites and two Culture outputs before edits, omitting only exportedAtIso. Run node tests/engine/history.mjs.

## Map and decisions

Simulation.step training updates both tables on live feedback. The rolling tail becomes the outgoing archive. Next generation replays shuffled records round-robin before practice. Evaluation snapshots the trained state before turnover. Independent eval streams feed frozen greedy choices, paired randomization and symmetric sampled compatibility. Founder and previous references survive because turnover replaces the population. Observer exports full metrics and optional bounded raw events. ResultsStore validates and synchronizes summaries, not full histories. Culture teacher trains separately, matched branches evaluate frozen founders and pupils before and after practice. Preserve these paths and all stream names. New comparisons use a separate opt-in engine and export, never automatically saved.

The following checkpoints are chronological. Pending checks at each stage are superseded by the [local verification record](#local-verification-record).

## M1 checkpoint

Baseline with CHROME_PATH passed 64 browser, 8 custom, 4 browser probes and 189/84 study designs. Matched UI export passed replay and independent directions, 3 focused tests. node tests/studies/gap.mjs > /tmp/base/gap produced 15 cells × 20 histories. This is a separate balanced-exposure model with independently sampled partners thereafter. No change to the original unmatched study. Pending broader integration, stress and uncertainty checks. The next step was the dictionary on completed generation snapshots.

## M2 checkpoint

Completed pages now include all live counts, incoming prepared archive and frozen policies, separate from legacy exports. Six focused tests and history comparison passed. Last Word and False Dictionary browser exports replayed and passed independent directions. Pending dictionary browser audit, explicit contrast reports and sensitivity review. Role gates, founder mixtures and field redaction followed.

## M3 checkpoint

Nine focused tests, build and six Culture protocol exports through replay + audit passed. Screening retains last candidate with explicit failure. Per-role retention uses copied Q tables without identity. Inspection caught slice(-0) returning the entire tail. Zero capacity now yields an empty archive. Pending unselected comparisons and deeper diagnostics. Unequal rewards and repeated turnover followed.

## M4 checkpoint

Build, 11 focused tests and eight browser exports passed. Ratchet reports clean test scores under a channel altered during practice. Unequal Bargain uses a separate phase-one population, not the shared external reference. The next milestone isolated the single-pair models with their own frozen references.

## M5 checkpoint

Both isolated models reached UI export. Build and 13 focused tests passed. All ten protocol exports passed replay plus independent integration at default settings. Continuous estimates use numerical integration, not exact decoding. Remaining integration work includes fallback, active configuration and detailed metrics, dictionary UI tests, stress, CI and documentation. The next check was npm run verify -- --full.

## Integration review

The early gap pilot used the new comparison model. The final [sweep](../tests/studies/gap.mjs) uses the original Ancestral Memory preset and its suite seed schedule so the published endpoints are comparable. An integration run failed exact replay when the headless code gained new fields after the preview build. A fresh build resolved that mismatch. Long fallback histories in the incentive, turnover, mixing and scalar models now yield between groups, generations or branches. All eleven browser exports from before that scheduling change still replayed.

An exploratory absent-target rehearsal exposed a confound. The random control retained the full archive but changed the input order, so subsequent shuffling assigned different examples to partners. That rehearsal is excluded. The [shared sampler](../src/engine/transmission/subset.ts) now selects positions and preserves source order. Tests require equal post-replay and final policies when deletion has no effect. No released protocol changed.

### Practice gap

Exploratory estimates only. Local working tree based on de2b84a. The SHA-256 of concatenated path, NUL and file content for sorted `src/**/*.ts` plus `tests/studies/gap.mjs` is `a1e97cb03cf048baf5f5479f261575d1c2f2dec5af80b77d96cb47766843c5bc`. Use the environment above and run `npm run verify -- --sweeps`. Inspect `test-results/gap.jsonl` or the [compact summary](verification/practice-gap.json). This is the same revision and environment as the screenshots, generated with the full verification command.

The same 20 suite_trial seeds derived from 1988, indices 0–19, recur at each of 15 settings. No excluded histories. Three generations, authentic tail of 200, 200 updates per successor, four targets and messages. The sampled final and sampled two-transition averages reproduce the historical endpoints to reported precision. The following values instead integrate frozen policies. Each cross-play direction averages the two adjacent generation pairs inside each history. Numbers are percentages ± one standard error over histories.

| Rounds at 12 per role | Final internal | Parent → new | New → parent |
|---|---|---|---|
| 800 | 38.64 ± 2.87 | 29.89 ± 1.09 | 29.85 ± 1.20 |
| 1,600 | 96.42 ± 2.69 | 80.17 ± 4.40 | 79.90 ± 4.32 |
| 3,200 | 100 ± 0 | 98.70 ± 0.75 | 99.11 ± 0.70 |
| 6,400 | 100 ± 0 | 100 ± 0 | 100 ± 0 |
| 10,000 | 100 ± 0 | 100 ± 0 | 100 ± 0 |

At 1,600 rounds communication worked better within the last population than across adjacent generations. The endpoints measure different windows. Longer practice also changes which examples enter the archive. This grid cannot isolate a unique threshold or establish transmission as the cause. A zero observed SE here is a ceiling in this sample. No significance tests or selection of best seeds.

## Maintainer acceptance map

Each row links its implementation and protocol. Check names refer to the [deterministic suite](../tests/engine/transmission.test.ts), [UI tests](../tests/app/transmission.test.ts) and [production comparisons](../tests/e2e/transmission.py). Evidence filenames resolve inside `test-results/transmission/` after a full run. All Culture rows share [form and report controls](../src/ui/transmission.ts), [fallback checks](../tests/e2e/resilience.py) and [directional audit](../tests/audit/transmission.py).

**Common comparison.** Culture Lab → [Matched practice](transmission.md#matched-practice) uses [core](../src/engine/transmission/core.ts) and [weighted scoring](../src/engine/transmission/policy.ts). Check role counts and frozen policies in `practice.json` and the [one-history fixture](verification/matched-practice.json). The original unmatched preset remains available.

| UI and protocol | Engine | Acceptance check and export |
|---|---|---|
| Communication → [Historical Dictionary](transmission.md#historical-dictionary) | [Dictionary](../src/engine/transmission/dictionary.ts) | [Four generations, keyboard, no WebGL](../tests/e2e/dictionary.py) · [dictionary.json](verification/dictionary.json) |
| [The Last Word](transmission.md#the-last-word) | [Deletion](../src/engine/transmission/edits.ts) | Absent targets and matched counts · lastWord.json |
| [The False Dictionary](transmission.md#the-false-dictionary) | [Edits](../src/engine/transmission/edits.ts) | Column counts, random channel · falseDictionary.json |
| [The Interpreter](transmission.md#the-interpreter) | [Gates](../src/engine/transmission/roles.ts) | Excluded role updates · interpreter.json |
| [The Confluence](transmission.md#the-confluence) | [Mixtures](../src/engine/transmission/roles.ts) | Equal multisets, endpoints, label exchange · confluence.json |
| [The Rosetta Stone](transmission.md#the-rosetta-stone) | [Projection](../src/engine/transmission/roles.ts) | Counterfactual hidden fields · rosetta.json |
| [The Unequal Bargain](transmission.md#the-unequal-bargain) | [Payoffs](../src/engine/transmission/adaptation.ts) | Zero rate vs zero reward · bargain.json |
| [The Ratchet](transmission.md#the-ratchet) | [Turnover](../src/engine/transmission/adaptation.ts) | Fresh initialization and censoring · ratchet.json |
| [Come Again?](transmission.md#come-again) | [Two turns](../src/engine/transmission/repair.ts) | Matched query rate, repeat information · repair.json |
| [Before the Alphabet](transmission.md#before-the-alphabet) | [Scalar](../src/engine/transmission/analog.ts) | Probability mass and display resolution · analog.json |

## Local verification record

From the repository root on Linux, after the baseline runs above, the final commands were

```sh
export npm_config_cache=/tmp/npm-cache CHROME_PATH=/usr/bin/chromium
npm ci
npm run verify -- --full
npm run verify -- --sweeps
```

* Lockfile install, lint, TypeScript and Vite production build passed. npm flagged esbuild's install script and Vite flagged chunks above 500 kB. Unit tests passed 164/164 including all original 131. Coverage repeated the same tests. Branch coverage was 79.99% overall and 97.85% in the new engine. All 11 historical digests matched. All 13 integrity probes passed.
* [Runner](../tests/verify.py) started the new build on strict port 4173. Passed 64/64 E2E, 8/8 custom scenarios, 4/4 browser probes, 3 original Culture downloads with 18 rejections, 4 intervention replays, 6 legacy fallback comparisons and silent startup recovery.
* The four-page dictionary and all ten Culture reports passed browser export and replay. [Python](../tests/audit/transmission.py) independently integrated internal and both founder directions and checked paired differences. The dictionary test also recomputed both parental directions. Exact replay rejected [eight altered files](../tests/audit/reject_transmission.py), five also tested against Python. Python checks arithmetic and selected invariants. Training still relies on the implementation under review.
* All ten new Culture controls produced byte-identical downloads on fallback at 375 px in forced colors with reduced motion and WebGL unavailable. Keyboard selection, submit time under 200 ms, restart, cancellation, worker failure and stale-result clearing passed. Chromium fallback for matched practice at 3 × 800 and 20 × 10,000 founding rounds took 1.1 and 1.4 ms to submit, 61 and 329 ms through download. Sampled JS heap was 17.1 and 14.2 MB. Exports were 43,770 and 279,427 bytes. Samples depend on collection timing and prior tests in the same browser.

* The separate sweep passed 189 Culture designs (3,780 paired histories including reused seeds), 84 intervention designs (1,680 trials), [22 custom designs](../tests/studies/transmission-sweep.py) with replay and Python checks, and ten [long single histories](../tests/studies/transmission-stress.mjs). The [grid audit](../tests/audit/practice_gap.py) verified all 600 transitions from exported policies and recomputed means and SEs against the recorded grid. No requested local suite was skipped. The hosted CI job has not run.
* In `test-results/stress.jsonl`, one history per protocol at 10,000 founder rounds took 20–421 ms each on Node. The longest measured interval between yields was 110.4 ms for Interpreter. Largest export was 418,591 bytes. Maximum heap sampled at yields was 62.6 MB in the shared process. These observations are neither memory ceilings nor guarantees for browser hardware. The most expensive combinations of trial count and all settings were not tested together.

### Interpretation and remaining work

The practice grid above is exploratory. A useful null example is the first Ratchet comparison. Transmission minus frozen founder for last pre-practice accuracy was zero in all three default histories. See `test-results/transmission/ratchet.json` from the full command or run `node tests/studies/transmission.mjs ratchet`. The schedule starts at base 1988 and uses indices 0–2 as defined in the [protocol](transmission.md#common-design). No histories were dropped. A short series with ceilings cannot demonstrate equivalence.

The two-turn controls intervene at evaluation. The four-level scalar control quantizes delivery. Neither estimates the effect of training independent alternative architectures. The 64/128 grid comparison is a numerical diagnostic. The [incentive criterion](transmission.md#the-unequal-bargain) measures coordination, which can diverge from payoff. The dictionary probe is bounded to 80 records. Reopening a saved summary cannot recover a dictionary. Keep the downloads.

The new UI modules have 64.28% (dictionary) and 87.3% (transmission) unit branch coverage. The Culture dispatcher and its worker show zero in V8 unit coverage. The production browser tests exercise both paths outside that instrumentation. Remaining engine gaps include the exhausted screening path and malformed policy shapes. Manual screen-reader use, other browsers and slow devices remain unverified.

**Next step.** Apply this local change to an independent checkout at de2b84a and run `npm ci && npm run verify -- --full && npm run verify -- --sweeps`. Then use the [walkthrough](walkthrough.md#follow-one-association) with a screen reader and another browser before a release decision.

## Release and rollback

1. Preserve the source revision and uncommitted changes separately. Review the scientific assumptions and the [schema notes](exports.md#transmission-evidence). No release or new license is implied.
2. On a clean installation follow [Verify a change](README.md#verify-a-change). Check the exported settings, matched counts and nulls. Repeat on additional browsers and hardware before considering distribution. Keep evidence separate from the deployed app.
3. For rollback, serve a fresh build of de2b84a from a separate checkout. Preserve all downloaded evidence first. The old application cannot read new transmission files. No storage migration or deletion is needed. Retain this revision's CLI alongside new evidence for later verification.

[Project policy](../.github/CONTRIBUTING.md) · Independent forks welcome. No outside contributions here.
