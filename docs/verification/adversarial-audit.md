# PALIMPSEST release audit at eb270d1

**Remediation status.** All 11 findings below were addressed after this audit. The unchanged probes now pass 13/13 integrity checks and 4/4 browser checks. See the [verification summary](../../README.md#verification). The findings, line numbers, exit codes and captured output below describe the original revision.

**Original recommendation.** Hold research exports and multi-tab use. Four data integrity failures warrant blocking release. Tests and documentation only. No production changes.

## Baseline

Node 24.22.3, Chromium on Linux, production preview on port 4173. The browser app uses Three.js, TypeScript, Vite, a simulation worker and an in-page fallback. Tests use Vitest, jsdom and Python Playwright. See package.json:8–28 and docs/README.md:27–47.

- npm run build and npm run typecheck passed. Vite reported an 833.09 kB JavaScript chunk, 219.75 kB gzip. This is a size advisory.
- npm run lint exited 1 with `Missing script: "lint"`.
- npm test passed 131/131 in 18 files. The Chromium runner passed 64/64 with zero console or page errors. All eight custom scenarios and the culture, interventions and review_stress browser scripts passed.
- review-stress, scenario-sweep, culture-sweep, interventions-sweep and convention-pressure all exited 0 with default arguments.
- Defensive scope covered persisted data integrity, existing rendering tests, escaping (src/ui/safeHtml.ts:11–37) and production CSP (vite.config.ts:3–12). No backend, SQL store or account service was present in this checkout. No exploit testing, secret scanning or dependency advisory scan was performed. This is not security clearance. A single Chromium viewport check cannot establish browser or keyboard coverage.

## Reproduce

Run from the repository root. Use fresh browser contexts and the production preview described in docs/README.md. Both new commands exit 1 at this revision. They are explicitly opt-in so the existing baseline remains separately measurable.

```sh
npx vitest run --config tests/audit/vitest.config.ts --reporter=verbose
python3 -B tests/audit/browser.py
```

## P0 — release blockers

1. **The completed-run CSV silently substitutes suite trials.** In Custom Laboratory apply locked seed 17, two generations, 100 training and 50 test rounds. Compare two trials per condition, complete the live run, then download its CSV. The filename says seed 17. All 24 rows belong to two other seeds. Chromium and runtime reproduced this. See src/main.ts:2419–2421, src/worker/simRuntime.ts:370,423–440 and src/engine/observer.ts:289–308. Require an explicit run or suite export target. Build rows and filename from the same selected result and verify the seed set.
2. **Stale tabs erase or resurrect history.** Open two custom runs before finishing either. Complete seed 17 then 19 and reload. Chromium kept one entry. In the store test, opening B after A saves, clearing A and saving B also restores deleted history. See src/ui/resultsStore.ts:260–272,307–315,322–339. Serialize saves and clears across tabs with one IndexedDB transaction per operation, applying changes to current records by ID. Refresh peer views after commit. An in-memory queue per tab cannot enforce this.
3. **The 501st legal intervention loses the saved run on reload.** After one training step apply 501 zero-fraction deletions, finish, save and reopen. The store silently filters out the entire entry. A Unicode-labelled control with 500 edits survives. See src/engine/simulation.ts:606–608,661–670 and src/ui/resultsStore.ts:33,201–203,260–266,315. Align save and restore limits, persist extended histories separately if necessary and report any unpersisted entry before navigation.
4. **Comparison metrics change when only the order of aggregates changes.** Compare a three-generation suite with another run. Reverse the aggregate array while retaining every observation. The row still says “2 conditions” but final accuracy flips between 52.5% and 30.0%. See src/ui/resultsView.ts:97–105,109–125. Render a labelled row per condition keyed by condition ID, or require explicit condition selection. Display suite base seed for suites.

## P1 — high

5. **A pending completion can run a fresh experiment.** In fallback mode queue completion for seed 17, initialize seed 99 before timers drain, then flush. Seed 99 has advanced 20 steps without a run command. Runtime test, UI timing unmeasured. See src/worker/simTransport.ts:194 and src/worker/simRuntime.ts:145–160,170–187,238–253. Cancel stale jobs on reset and check a captured simulation revision before executing or publishing results.
6. **A locked study can change after validation.** In the JavaScript progress callback change trials per condition from two to one. Two of four trials run. Changing nested practice settings after return also rewrites the recorded design. Direct API test. See src/engine/simulation.ts:1320–1331,1379–1394,1408,1420–1424. Deep-copy the input once before validation and use that private copy throughout execution and reporting.
7. **Corrupt records pass the library guard.** Substitute any of six malformed suite bodies including null and an empty object, or set saved evaluation accuracy to 42. All six bodies and five impossible finite scores pass. Missing trial arrays can also break CSV serialization. See src/ui/resultsStore.ts:65–80,155–213,315 and src/engine/observer.ts:289–300. Validate by entry kind, nested array shape, finite ranges and counts before use. Quarantine invalid entries with a warning and preserve the original for recovery.

## P2 — medium

8. **Completed runs accept retroactive edits.** Complete a sandbox run, then scramble and delete. Two more actions appear in the exported history despite no subsequent learning. See src/engine/simulation.ts:607,661–670,677,704–714,723. Reject or ignore all interventions after completion consistently with forced turnover.
9. **Culture Lab blocks the main thread.** Submit School with 100 trials and 4,000 rounds. Synchronous submission took 299 ms on this machine. The 200 ms threshold is an audit budget, not an existing project guarantee. See src/ui/culture.ts:245–264 and src/engine/culture.ts:249–251. Move study computation into a worker and show busy status. Verify on slower devices before setting a release budget.
10. **Lint checks are absent.** npm run lint fails before examining code. See package.json:8–17. Add a TypeScript lint configuration and script, then include it alongside type-checking in routine verification.

## P3 — low

11. **Library copy overstates persistence.** Open an empty library or revisit after saving a large suite. The text describes localStorage even though oversized libraries switch to IndexedDB and writes can fail. See src/ui/resultsView.ts:68,195 and src/ui/resultsStore.ts:322–345. Say “browser storage” and distinguish pending, persisted and memory-only results.

## Captured output

Verbose Vitest result lines and Chromium stdout follow. Timing varies by machine.

```text
 × tests/audit/integrity.probe.ts > retains both completed runs when two tabs save sequentially 16ms
   → expected [ 'b' ] to deeply equal [ 'a', 'b' ]
 × tests/audit/integrity.probe.ts > keeps cleared history deleted after another tab saves 3ms
   → expected [ 'new', 'old' ] to deeply equal [ 'new' ]
 ✓ tests/audit/integrity.probe.ts > round trips 500 legal interventions and Unicode metadata 266ms
 × tests/audit/integrity.probe.ts > round trips 501 legal interventions and Unicode metadata 199ms
   → expected undefined to be '測試 🧪 é' // Object.is equality
 × tests/audit/integrity.probe.ts > rejects incomplete suite records before rendering or exporting 2ms
   → expected [ null, {}, [], '🌐', …(2) ] to have a length of +0 but got 6
 × tests/audit/integrity.probe.ts > rejects impossible saved accuracies 1ms
   → expected [ -1, -0.01, 1.001, 42, …(1) ] to deeply equal []
 ✓ tests/audit/integrity.probe.ts > warns on truncated JSON and preserves the original bytes 2ms
 × tests/audit/integrity.probe.ts > locks the requested trial count even if progress updates edit the source form 2ms
   → expected [ { trialIndex: +0, …(4) }, …(1) ] to have a length of 4 but got 2
 × tests/audit/integrity.probe.ts > preserves the recorded design after callers reuse their configuration 3ms
   → expected { …(5) } to deeply equal { …(5) }
 × tests/audit/integrity.probe.ts > does not attach edits to a finished experiment 1ms
   → expected [ { index: +0, …(5) }, …(1) ] to have a length of +0 but got 2
 × tests/audit/integrity.probe.ts > fallback reset supersedes a queued completion 3ms
   → expected 20 to be +0 // Object.is equality
 × tests/audit/integrity.probe.ts > CSV named for seed 17 contains its run after comparing other trials 3ms
   → expected [ 1009274602, 1009274602, …(2) ] to deeply equal [ 17 ]
 × tests/audit/integrity.probe.ts > reordering the same suite cannot change metrics under identical comparison labels 45ms
   → expected [ Array(9) ] to deeply equal [ Array(9) ]
 Test Files  1 failed (1)
      Tests  11 failed | 2 passed (13)
FAIL tabs 1 of 2 library entries survived
FAIL csv_identity ('palimpsest_locked_experiment_s17_authentic_archive.csv', 24, ['2814648498', '3977024534'])
FAIL responsiveness submit blocked for 299 ms (audit budget 200 ms)
PASS narrow
```

---

[Project policy](../../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
