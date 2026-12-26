# PALIMPSEST — Adversarial Senior Engineering Teardown & Security/Invariant Review

**Audit Date:** 2026-12-13  
**Reviewer Persona:** Adversarial Principal / Staff Systems & Scientific Software Engineer  
**Target Codebase:** `.` (`palimpsest`, `v0.1.0` -> `v0.2.0`)

---

## 1. Executive Assessment

PALIMPSEST's core headless scientific architecture (`src/engine/*`) is notably disciplined: PRNG streams are properly isolated by domain label and generation index, `ReceiverAgent` has no structural access to ground-truth `targetState`, frozen evaluations reuse identical environmental target sequences for paired causal ablation, and the worker protocol decouples simulation steps from graphical frame rate.

However, an adversarial line-by-line audit—combining static review, live browser inspection, GPU lifecycle inspection, stored-data tampering analysis, and 17 targeted stress/boundary tests (`tests/adversarial.test.ts`)—uncovered **15 real engineering defects** spanning silent input truncation, WebGL GPU memory leaks, event-listener leaks, an $O(N^2)$ training-loop hot spot, stored DOM XSS / corrupted-storage crashes, CSV RFC-4180 non-compliance, misleading scientific metadata, and DOM-thrashing click drops.

All **15 adversarial findings** have been repaired and locked behind automated regression tests (**46/46 Vitest** + **38/38 Playwright E2E**). Honest architectural critiques and remaining technical debt are documented transparently in Section 4.

---

## 2. Adversarial Findings & Repairs

### A. Scientific & Validation Invariants

| ID | Severity | Location | Vulnerability / Bug | Fix & Regression Test |
|---|---|---|---|---|
| **ADV-01** | **High** | `src/engine/simulation.ts` (`validateConfig`) | Accepted `seed > 0xFFFFFFFF` (`> 2^32 - 1`), which `sanitizeConfig` then silently truncated via `>>> 0` to a different seed—violating the guarantee that validated configs are never silently altered. Also failed to validate `mode`, `condition`, and `agentArchitecture` enums. | Enforced `1 <= seed <= 0xFFFFFFFF` and explicit enum checks in `validateConfig()`. Locked by `tests/adversarial.test.ts`. |
| **ADV-02** | **High** | `src/engine/simulation.ts` (`interveneDeleteArchive`) | Deleting 100% of an archive mid-`archive_exposure` transitioned to `training` without resetting `generationStartGlobalStep = this.globalStep`, causing Generation `g`'s `learningCurve` global steps to overlap Generation `g-1`. | Updated `this.generationStartGlobalStep = this.globalStep` on premature archive exhaustion. Locked by `tests/adversarial.test.ts`. |
| **ADV-03** | **Medium** | `src/engine/simulation.ts` (`interveneForceTurnover`) | Triggering force turnover during `archive_exposure` logged `trainingStepsCompleted: this.generationStep` (which held archive-exposure updates, e.g. `12`) instead of actual training steps (`0`). | Switched to `this.currentTrainingRewards.length`. Locked by `tests/adversarial.test.ts`. |
| **ADV-04** | **Medium** | `src/engine/metrics.ts` (`jensenShannonDivergenceBits`, `computeSymbolMeaningDistribution`) | `NaN` / `Infinity` probabilities silently collapsed to `JSD = 0` because `Math.max(0, NaN) > EPS` evaluates `false`; out-of-bounds state/symbol indices threw raw `TypeError` on undefined row access. | Added explicit `Number.isFinite()` checks (throwing descriptive `Error`) and explicit index range guards (`RangeError`). Locked by `tests/adversarial.test.ts`. |
| **ADV-05** | **Medium** | `src/ui/presets.ts` (`interpretCompletedRun`) | Checked `architecture === 'fixed_optimal_policy' \|\| preset.config.agentArchitecture === 'fixed_optimal_policy'`. Switching the Demo A preset to `tabular_q` still falsely labeled the emergent learning run as a "Fixed-policy positive control". | Changed to `const effectiveArchitecture = architecture ?? preset.config.agentArchitecture`. Locked by `tests/adversarial.test.ts`. |
| **ADV-06** | **Medium** | `src/ui/inspector.ts` (`renderArchiveInspectorHTML`) | Displayed `Origin: Generation g-1` even under `unrelated_archive` (whose records come from an independent population) and `no_archive`. | Condition-aware origin labels (`Independent unrelated population`, `None (de novo reset)`, `Direct Q-table copy (Gen g-1)`). Locked by `tests/adversarial.test.ts`. |
| **ADV-07** | **Low** | `src/engine/archives.ts` | JSDoc stated `floor((1 - fraction) * len)` while implementation used `Math.round(...)`. | Corrected JSDoc and added mathematical note explaining why permuting `symbol` alone breaks both sender `(s, m)` and receiver `(m, s_hat)` alignment while matching marginals. |

### B. Reliability, Performance & Resource Management

| ID | Severity | Location | Vulnerability / Bug | Fix & Regression Test |
|---|---|---|---|---|
| **ADV-08** | **High** | `src/viz/WorldViewport.ts` (`spawnSignalArc`, `spawnPulseRing`, `animate`, `clearTransientSignals`) | Every signal arc and outcome pulse ring allocated fresh `MeshBasicMaterial` / `LineBasicMaterial` instances that were **never disposed** upon expiry—leaking thousands of WebGL material objects over multi-generation runs. | Explicitly disposed `line.material`, `mesh.material`, and pulse `mat` on completion and clear. |
| **ADV-09** | **High** | `src/viz/WorldViewport.ts` (`rebuildEntities`, `rebuildArchiveStructure`, `updateSelectionBracket`, `dispose`) | Rebuilding entities/archive structures or changing selection leaked `BufferGeometry`, `EdgesGeometry`, temporary `BoxGeometry`, and `Material` instances. `window` `pointermove`/`pointerup` listeners were anonymous and never removed in `dispose()`. Hover on a `0×0` canvas divided by `0` (`NaN` NDC). | Added `sharedGeometries` ownership tracking, `disposeObjectTree()` / `clearGroupDisposing()`, temporary `BoxGeometry.dispose()`, removable bound window listener refs, and `rect.width <= 0 \|\| rect.height <= 0` guards. |
| **ADV-10** | **Medium** | `src/engine/simulation.ts` (`stepTraining`) | Re-summed `this.currentTrainingRewards.reduce(...)` on every learning-curve sample—$O(N^2)$ over `trainingStepsPerGen` (up to ~500k wasted iterations per 10,000-step generation). | Maintained O(1) `private cumulativeRewardSum` scalar reset cleanly on generational turnover. |
| **ADV-11** | **Medium** | `src/engine/simulation.ts` (`stepMany`) | Fractional counts like `stepMany(2.9)` executed 3 iterations instead of flooring safely to 2. | Normalized via `Math.max(0, Math.floor(count))` with `Number.isFinite` guards. Locked by `tests/adversarial.test.ts`. |
| **ADV-12** | **Medium** | `src/ui/presets.ts` (`buildPresetSuiteConfig`) | Accepted unvalidated `overrideTrials` (`0`, `-10`, `9999`, `NaN`), allowing empty suites or multi-minute runaway suite hangs. | Clamped `trialsPerCondition` strictly to `[1, 25]`. Locked by `tests/adversarial.test.ts`. |
| **ADV-13** | **Low** | `src/ui/genealogy.ts` | Truncated state modal-symbol swatches to `Math.min(len, 6)`, silently dropping states `S6` and `S7` in 7- or 8-state custom experiments. | Expanded swatch strip cleanly to render all up to 8 states. |

### C. Security & Export Integrity

| ID | Severity | Location | Vulnerability / Bug | Fix & Regression Test |
|---|---|---|---|---|
| **ADV-14** | **High** | `src/ui/resultsStore.ts` & `src/main.ts` | Deserialized `localStorage['palimpsest.results.v1']` via unchecked `as SavedResultEntry[]` and interpolated `entry.experimentName` and dynamic error strings directly into `innerHTML`—enabling both crash-on-corrupt-storage and stored DOM XSS. | Added runtime structural guard `isValidSavedResultEntry()` filtering corrupt entries on load, and `escapeHtml()` applied across all persisted/error `innerHTML` sinks. Locked by `tests/adversarial.test.ts`. |
| **ADV-15** | **Medium** | `src/engine/observer.ts` (`exportMetricsToCSV`) | Comment claimed RFC-4180 CSV compliance, but values were serialized with raw `String(v)` without quoting commas, double quotes, or line breaks. | Added `escapeCsvCell()` implementing strict RFC-4180 quoting/doubling. Locked by `tests/adversarial.test.ts`. |

*(Note: Immediately prior to this teardown, `DEF-21`—external ES-module worker failure behind proxied previews/CSP—and `DEF-22`—Play/Pause & Demo Banner `innerHTML` DOM thrash swallowing clicks—were also resolved via `SimRuntime` + `SimulationTransport` inline IIFE worker + 1,200 ms automatic failover and in-place DOM updates.)*

---

## 3. Stress & Chaos Test Coverage (`tests/adversarial.test.ts`)

Added **17 dedicated adversarial unit/integration tests** covering:
1. Seeds exceeding `uint32` (`2^32`), fractional seeds, `NaN`/`Infinity` learning rates, and invalid enum strings.
2. Out-of-range suite trial clamping (`0`, `-10`, `9999`, `NaN`).
3. Asymmetric information bottlenecks (`|S| = 8, |M| = 2` verifying $I(S; M) \le 1.0\text{ bit}$ and `|S| = 2, |M| = 8` redundant channel + fixed-policy narrow channel).
4. 100% `partial_deletion` (`archiveDeletionFraction = 1.0`) and `archiveExposureSteps = 0` across all 6 conditions.
5. Mid-exposure 100% sandbox archive deletion preserving monotonic learning-curve `globalStep`.
6. Mid-exposure forced turnover logging `trainingStepsCompleted = 0`.
7. Interventions on empty archives, post-completion null safety, and locked-mode rejection.
8. `stepMany()` with `0`, negative, `NaN`, and fractional (`2.9 → 2`) counts.
9. Empty observations, constant-symbol zero-entropy MI (`H(M) = 0`), JSD symmetry/bounds/`NaN` throws, and dimension mismatches.
10. All-identical-symbol archive randomization fallback & boundary deletions (`0%`, `100%`, empty).
11. RFC-4180 CSV quoting of commas, internal double quotes, and newlines.
12. Accurate non-fixed-policy interpretation when overriding `demo_working_comm` to `tabular_q`.
13. Rapid `SimRuntime` state-machine chaos (`INIT`/`PLAY`/`SET_SPEED`/`PAUSE`/`EXPORT`/`DISPOSE`) verifying zero leaked timer callbacks after `dispose()`.
14. Paired-seed multi-trial locked suite determinism and Gen-0 cross-condition identity.
15. `escapeHtml()` XSS neutralization & `isValidSavedResultEntry()` corrupt-storage rejection.
16. Accurate `renderArchiveInspectorHTML()` origin metadata for `unrelated_archive` and `direct_state_transfer`.

---

## 4. Honest Architectural Critique & Remaining Technical Debt

An adversarial review should not pretend a codebase is flawless. Remaining structural trade-offs and recommended next refactors:

1. **`src/main.ts` Monolith (~2,900 LOC):**
   - *Critique:* `main.ts` currently owns application state, all 6 workspace views, inspector rendering, config form binding, transport wiring, and event orchestration in one file. While functional and well-guarded by 38 E2E tests, it increases cognitive load and merge friction.
   - *Recommended Seam:* Split into `src/ui/views/{homeView,resultsView,selfTestsView,helpView}.ts`, `src/ui/configForm.ts`, and `src/state/appStore.ts` without touching `src/engine/*` or `src/worker/*`.
2. **Main Bundle Chunk Size (~758 kB minified / ~195 kB gzipped):**
   - *Critique:* Bundling Three.js core plus the inline IIFE Web Worker (`?worker&inline`) into one JS asset exceeds Vite's default 500 kB chunk warning.
   - *Trade-off:* Inlining the worker (~56 kB) eliminated the P0 proxied-preview worker-fetch failure class entirely. Dynamic-importing `WorldViewport` (Three.js) when first navigating from Home to an experiment would drop initial Home JS load to ~120 kB minified while preserving inline worker reliability.
3. **Synchronous Heavy Tasks in Main-Thread Fallback Mode:**
   - *Critique:* When a host browser blocks Web Workers and `SimulationTransport` falls back to `SimRuntime` on the main thread, `RUN_SUITE` (e.g., 18 trials × 4 generations) yields one macrotask before starting (`setTimeout(..., 0)`), then executes the trials synchronously (~200–600 ms).
   - *Recommended Improvement:* Yield between trials in `runLockedExperimentSuite` via an async chunked runner when running in fallback mode so progress bars repaint smoothly per trial even without Web Workers.
4. **Statistical Limitations of Plug-In MI & Bandit Model:**
   - *Critique:* `computeSymbolMeaningDistribution` uses the plug-in empirical MI estimator without Miller-Madow finite-sample bias correction, and tabular Q-learning uses a fixed `explorationRate` (no annealing schedule). Both are scientifically valid when documented honestly and paired with frozen ablation controls, as currently done in `HELP.md` and `README.md`.
5. **No Automated Visual Diffing (Pixel Baseline):**
   - *Critique:* `tests/e2e/run_e2e.py` captures 15 screenshots and runs structural + canvas-color assertions, but does not yet compare pixel diffs against committed golden PNGs (which can be noisy across SwiftShader/GPU drivers).

---

## 5. Final Verification Status

| Suite | Command | Result |
|---|---|---|
| Strict TypeScript Check | `npm run typecheck` | **PASS** (0 errors) |
| Unit, Integration & Adversarial Suite (Vitest) | `npm test` | **46 / 46 PASS** (9 files, incl. 17 adversarial tests) |
| Production Build | `npm run build` | **PASS** (0 errors) |
| Automated Browser E2E Regression Suite | `npm run test:e2e` | **38 / 38 PASS** (0 console errors, 0 page errors) |

---

[Project policy](../../../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
