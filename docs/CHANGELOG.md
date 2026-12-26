# Changelog

## Unreleased · experimental

- Added completed-generation dictionaries, one-association deletion probes and exact directional cross-play. Legacy generation metrics and export schema remain unchanged.
- Added [ten opt-in comparisons](transmission.md), independent replay checks, practice sweeps and [local verification](README.md#verify-a-change). No change to the installation defaults, licensing or contribution policy.

All notable changes to PALIMPSEST are documented in this file.

## [0.2.0] — 2026-12-14

**Export Schema Version:** `2.0.0` (bumped from `1.0.0`)

### Scientific & Metric Integrity
- **Unseen-state handling (`src/engine/metrics.ts`, `src/engine/simulation.ts`):** `SymbolMeaningDistribution` now exposes per-state observation counts (`stateCounts`). `computeConventionSimilarityAndDrift()` compares strictly over states observed in *both* distributions and returns `statesCompared` (returning `null` for similarity, drift, and argmax agreement when `statesCompared === 0`). `computeModalSymbols()` returns `UNOBSERVED_MODAL_SYMBOL` (`-1`) instead of defaulting unobserved states to symbol `0`.
- **Raw observation truncation tracking (`src/engine/observer.ts`):** Retains the 50,000-observation memory cap (`MAX_RAW_OBSERVATIONS`) while tracking `rawObservationsTruncated` and `rawObservationsDropped` in snapshots, `ReproducibleExportBundle`, the export UI (`#export-truncation-warning`), and Developer Diagnostics.
- **Strict engine-boundary validation (`src/engine/simulation.ts`):** `PalimpsestSimulation` and `runLockedExperimentSuite` now validate inputs via `validateConfig()` and throw `ConfigValidationError` (carrying per-field errors) instead of silently clamping out-of-range parameters; `sanitizeConfig()` remains exported for UI-only use. `aggregateSuiteResults()` returns `null` statistics for zero-trial conditions and returns `null` for post-generation metrics when `generations === 1`.

### Experimental Design & Statistics
- **Archive exposure modes (`archiveExposureMode`):** Added `'fixed_updates' | 'single_pass'` (default `'fixed_updates'` preserves existing numeric results). Under `'single_pass'`, archive updates are capped at `min(archiveExposureSteps, retainedRecordCount)` with zero replay. Added `uniqueArchiveRecordsExposed` and `archiveReplayFactor` to `GenerationMetrics`.
- **Paired & unpaired contrasts (`computePairedContrasts`):** Multi-trial locked suites now compute per-condition contrasts vs. the reference condition (`no_archive` by default) across `postGenEarlyAccuracy`, `postGenLearningAUC`, `finalEvalAccuracy`, and `postGenCompatibilityPrev`, reporting `n`, `meanDiff`, `sdDiff`, `seDiff`, Cohen's `dz`, and deterministic 95% percentile bootstrap CIs (2,000 resamples via `SeededPRNG` derived from `baseSeed`). Added the UI contrasts table and dedicated **Contrasts CSV** export.
- **Convergence & regime advisories:** Added per-generation/per-trial `converged` flag (`evalAccuracy >= chance + 0.7 * (min(1, |M|/|S|) - chance)`), `convergedFraction` per condition, non-blocking `diagnoseConfig()` warnings in the configuration panel, and an under-trained regime banner on suite results when `convergedFraction < 0.8`.
- **Control semantics documentation:** Clarified `randomized_archive` as a misleading-information control (not neutral), `partial_deletion` masking under `fixed_updates`, `unrelated_archive` specificity, and recommended a future compute-matched extra-practice control in `README.md`, `HELP.md`, and in-app Help.

### Export Fidelity
- **Self-describing CSV exports (`exportMetricsToCSV`):** Added configuration, suite, and metric columns (`learning_rate`, `archive_learning_rate`, `exploration_rate`, `initial_q_value`, `num_senders`, `num_receivers`, `training_steps_per_gen`, `evaluation_steps_per_gen`, `archive_capacity`, `archive_exposure_steps`, `archive_exposure_mode`, `archive_deletion_fraction`, `paired_seeds`, `suite_base_seed`, `states_compared_prev`, `states_compared_founder`, `unique_archive_records_exposed`, `archive_replay_factor`, `converged`) with RFC-4180 escaping.
- **Run-time environment metadata:** Persists `executionEnvironment` on `SavedResultEntry` at run time and exports that recorded environment rather than the exporting browser's user agent.

### Security, Dependencies & Tooling
- **XSS-safe HTML templating (`src/ui/safeHtml.ts`, `src/ui/resultsView.ts`):** Added `html` auto-escaping tagged template, explicit `raw()`, `setSafeHtml()`, and prototype-safe `safeLabel()`. Audited and converted all dynamic `innerHTML` sinks across `src/main.ts`, `src/ui/inspector.ts`, and `src/ui/genealogy.ts`.
- **Strict persisted-entry validation (`src/ui/resultsStore.ts`):** Hardened `isValidSavedResultEntry()` to enforce `/^[A-Za-z0-9_-]{1,64}$/` IDs, full `validateConfig()` pass, enum-checked conditions, and bounded-length typed array checks; malformed entries are dropped on load.
- **Build-time Content-Security-Policy (`vite.config.ts`):** Added a build-only `transformIndexHtml` CSP meta tag (`default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; connect-src 'self'`).
- **Dependency upgrade & coverage:** Upgraded `vitest` to `5.x` (`npm audit`: 0 vulnerabilities), added `jsdom` and `@vitest/coverage-v8`, added `npm run test:coverage`, and expanded unit (75 tests) and Playwright E2E (44 tests) verification suites.

## [0.1.0] — 2026-12-13

- Initial release of PALIMPSEST deterministic signaling laboratory, Three.js isometric viewport, inline Web Worker with automatic main-thread fallback, guided experiments, 12-check browser self-tests, and adversarial audit fixes (`ADV-01..ADV-15`).

---

[Project policy](../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
