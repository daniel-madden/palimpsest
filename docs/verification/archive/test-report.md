# PALIMPSEST — Automated & Browser Verification Test Report

**Date:** 2026-12-14  
**Repository:** `.` (`palimpsest`, `v0.2.0`, export schema `2.0.0`)  
**Execution Environment:** Linux (Ubuntu 24.04), Node.js `v22.23.5`, TypeScript `5.7.3`, Vite `6.4.6`, Vitest `5.1.2` (`@vitest/coverage-v8`), Python Playwright + Google Chrome (SwiftShader WebGL).

---

## 1. Summary Matrix

| Verification Layer | Command | Total | Passed | Failed | Status |
|---|---|---:|---:|---:|---|
| Strict TypeScript Check | `npm run typecheck` | — | — | 0 errors | **PASS** |
| Development Unit, Security & Integration Tests (Vitest) | `npm test` | 75 (14 files) | 75 | 0 | **PASS** |
| V8 Code Coverage (`src/engine`, UI helpers, transport) | `npm run test:coverage` | — | `90.12%` stmts (`src/engine`: `95.99%`) | 0 | **PASS** |
| Production Static Build + Build-Time CSP | `npm run build` | — | — | 0 errors | **PASS** |
| Dependency Security Audit | `npm audit` | 83 packages | 0 vulnerabilities | 0 | **PASS** |
| Built-In Browser Scientific Self-Tests | UI: *Scientific Self-Tests → Run all self-tests* | 12 | 12 | 0 | **PASS** |
| Automated Browser E2E Regression Suite | `npm run test:e2e` | 44 | 44 | 0 | **PASS** |
| Browser Console & Uncaught Page Errors | Captured during E2E suite | — | 0 errors | 0 | **PASS** |

---

## 2. Vitest Unit, Security & Integration Test Results (14 Files, 75 Tests)

1. `tests/deterministicReplay.test.ts` — **5/5 passed** (bit-for-bit replay across all 6 conditions, single-step vs. batched vs. full-run equivalence, seed sensitivity, paired-seed Gen-0 identity, locked-mode intervention blocking).
2. `tests/populationReset.test.ts` — **3/3 passed** (complete learned-state reset to `0.5`, pre-archive reset check, non-aliased deep copy under `direct_state_transfer`).
3. `tests/informationIsolation.test.ts` — **3/3 passed** (ablation collapse to chance, constant-symbol sender bound, frozen evaluation immutability).
4. `tests/metrics.test.ts` — **5/5 passed** (Shannon entropy, JSD, bijective vs. independent MI/NMI, convention similarity & semantic drift, accuracy/AUC/steps-to-criterion, JSON & CSV export schemas).
5. `tests/archiveTransformations.test.ts` — **4/4 passed** (matched-exposure symbol permutation destroying MI, exact deterministic partial deletion, matched budgets, unrelated population archive).
6. `tests/positiveControlAndChance.test.ts` — **3/3 passed** (untrained chance baseline across $|S| \in \{2,4,6\}$, fixed optimal policy positive control, direct-transfer positive control).
7. `tests/selfTests.test.ts` — **1/1 passed** (executes all 11 shared engine verification checks in `src/engine/selfTests.ts`).
8. `tests/integration.test.ts` — **5/5 passed** (`validateConfig` error reporting, preset schema validation, `recentInteractions` & per-agent last-observation telemetry, fixed-policy interpretation disclaimer).
9. `tests/adversarial.test.ts` — **22/22 passed** (unseen-state drift/agreement exclusion + 8-state 2-observed example, `>50,000` raw-observation truncation tracking, strict `ConfigValidationError` throws at constructor and suite boundaries, zero-trial & 1-gen `null` aggregates, PRNG edge cases, RFC-4180 CSV escaping, `SimRuntime` state-machine chaos).
10. `tests/phase2ExperimentDesign.test.ts` — **8/8 passed** (`single_pass` vs. `fixed_updates` exposure semantics and replay factor, hand-computed paired & unpaired `computePairedContrasts` with deterministic 2,000-resample bootstrap CIs, Contrasts CSV export, convergence threshold & `convergedFraction`, all 4 non-blocking `diagnoseConfig()` advisories).
11. `tests/phase3ExportFidelity.test.ts` — **3/3 passed** (self-describing single-run & suite CSV headers/rows with strict column-count parity, Contrasts CSV parity, run-time `executionEnvironment` preservation on `SavedResultEntry` export).
12. `tests/securityHardening.test.ts` (jsdom) — **3/3 passed** (`safeHtml` default escaping & prototype-safe `safeLabel`, rendering malicious `SavedResultEntry` in Results Library with 0 `on*` attributes / 0 `<img>` / no `"undefined"`, `ResultsStore` rejecting and dropping malicious & malformed entries on load).
13. `tests/simTransportFallback.test.ts` — **5/5 passed** (`SimulationTransport` failover to `SimRuntime` when `Worker` is undefined, constructor throws, startup `onerror` fires, or handshake times out; healthy worker stays in `dedicated_worker` mode and flushes queued messages).
14. `tests/uiHelpersAndCoverage.test.ts` (jsdom) — **5/5 passed** (PRNG & contrast edge cases, `ResultsStore` persistence & exports, `presets.ts` interpretation branches, `inspector.ts` pure helpers).

### V8 Coverage Summary (`npm run test:coverage`)

| Scope | % Stmts | % Branch | % Funcs | % Lines | Target |
|---|---:|---:|---:|---:|---|
| **All measured files** | **90.12%** | 78.17% | 92.22% | 91.65% | — |
| `src/engine` | **95.99%** | 85.21% | 97.19% | 96.76% | `>= 95%` stmts (**MET**) |
| `src/ui/resultsStore.ts` | **83.09%** | 91.42% | 94.44% | 91.80% | `>= 70%` stmts (**MET**) |
| `src/ui/presets.ts` | **89.47%** | 71.79% | 100.00% | 89.18% | `>= 70%` stmts (**MET**) |
| `src/ui/inspector.ts` | **97.87%** | 76.41% | 100.00% | 97.70% | `>= 70%` stmts (**MET**) |
| `src/ui/safeHtml.ts` | **92.30%** | 89.28% | 100.00% | 100.00% | — |
| `src/worker/simTransport.ts` | **87.85%** | 73.52% | 94.73% | 95.83% | Fallback verified (**MET**) |

---

## 3. Built-In Browser Scientific Self-Tests (12/12 Passed)

Executed genuinely inside the browser Web Worker (`src/engine/selfTests.ts`) plus isolated live worker round-trip (`src/ui/workerSelfTest.ts`):

1. **Initialization & Agent Population** — Passed
2. **Deterministic Replay** — Passed
3. **Population Reset** — Passed
4. **Information Isolation** — Passed
5. **Random Baseline (Chance Level)** — Passed
6. **Fixed Optimal Policy (+Control)** — Passed
7. **Communication Ablation** — Passed
8. **Archive Transformation** — Passed
9. **Metric Correctness** — Passed
10. **Export Integrity** — Passed
11. **Simulation-to-Interface Integration** — Passed
12. **Worker Communication & Lifecycle** — Passed (`READY → PONG → INIT(step=0) → STEP(step=1) → PLAY → PAUSE → COMPLETE → ERROR_RECOVERABLE`)

---

## 4. Automated Browser End-to-End Regression Results (44/44 Passed)

Full machine-readable JSON log saved at `e2e_report.json` (served from production `dist/` with build-time CSP `default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; connect-src 'self'`).

- **E2E-01..E2E-04 (Load, Home, Init, WebGL):** HTTP 200, zero console/page errors, zero horizontal scroll, active WebGL canvas rendering `2` initialized agents (`1S / 1R`) and `4` target states before Play.
- **E2E-05..E2E-12 (Playback, Speed Determinism, Agent Inspection):** Play, Pause (held steady over 550 ms), Resume, single Step, Restart (`→ 0`), identical `100.0%` frozen outcome across `Max` vs. `Slow + Finish`, and Sender/Receiver selection showing live observed/received telemetry & Q-tables.
- **E2E-13..E2E-24 (Configuration, Validation, Controls & Guided Experiments):** Inline rejection of `states = 99`, application of custom 5-state `unrelated_archive` seed `2026` config, Demo A Fixed-Policy Control (`100.0%`), Demo B First Contact learning, Radio Silence ablation callout, Ancestral Memory & Shattered Archives paired suites, all 6 conditions accessible, Locked Experiment blocking sandbox interventions.
- **E2E-25..E2E-29 (Self-Tests, Help, Exports):** All 12 browser self-tests passed; all 7 Help sections verified; downloaded JSON and self-describing CSV validated cleanly.
- **E2E-30..E2E-38 (Panels, Navigation, Loop Safety, Error Recovery, Clean Journey, Worker Failover):** Left/right panel collapse, WebGL auto-resize, drag resize, Help navigation preserving step state, rapid Play/Pause single loop token, simulated worker error recovery, clean-storage persistence across reload, and blocked/broken Web Worker automatic failover to `main_thread_fallback`.
- **E2E-39..E2E-44 (Phase 1–5 Feature & Security Verification):**
  - `E2E-39`: All 4 non-blocking config advisories surfaced live without blocking Apply/Step.
  - `E2E-40`: `single_pass` exposure mode applied 100 updates on 50% deleted archive (500 total steps) and exported `archive_exposure_mode` & `archive_replay_factor` in CSV.
  - `E2E-41`: Paired contrasts table rendered (`#exp-contrasts-table`, 8 rows) and exported valid Contrasts CSV (`cohens_dz,ci95_low,ci95_high`).
  - `E2E-42`: Under-trained regime banner (`#suite-undertrained-banner`) surfaced when suite convergence fell below 80%.
  - `E2E-43`: Raw observation truncation warning (`#export-truncation-warning`) surfaced next to export buttons and in Developer Diagnostics on a `>50,000`-observation run.
  - `E2E-44`: Malicious `localStorage` saved-result entry dropped on load with 0 `<img>`, 0 `on*` attributes, 0 `"undefined"`, and 0 console/page errors.

---

## 5. Captured Visual Verification Evidence

Stored in `screenshots/`:

1. `01_home_welcome.png` — Initial Home workspace
2. `02_demo_initialized_agents.png` — First Contact initialized with visible agents before Play
3. `03_active_communication.png` — Active signaling arcs, live interaction strip, and expanded Activity Feed
4. `04_paused_simulation.png` — Paused simulation state
5. `05_selected_sender_inspector.png` — Selected Sender (`G0-S0`) with 3D highlight & live telemetry
6. `06_selected_receiver_inspector.png` — Selected Receiver (`G0-R0`) with live telemetry
7. `07_custom_laboratory_config.png` — Custom Laboratory with all 6 conditions & full configuration form
8. `08_completed_results.png` — Completed experiment with metric tiles, ablation comparison bars, and learning curve
9. `09_selftests_running.png` — Scientific Self-Tests during execution
10. `10_selftests_completed.png` — Completed 12/12 Scientific Self-Tests report
11. `11_help_workspace.png` — Integrated Help workspace
12. `12_collapsed_left_panel.png` — Collapsed left Library icon rail
13. `13_collapsed_right_panel.png` — Collapsed right Contextual Inspector with expanded 3D stage
14. `14_smaller_screen_layout.png` — Responsive 768×900 layout
15. `15_handled_error_state.png` — Handled worker error banner with visible recovery action

Verified export downloads are retained in `downloads/`.

---

## 6. Outstanding Failures

**None.** All 75 Vitest tests, 12 browser self-tests, and 44 Playwright E2E tests passed with 0 console errors, 0 uncaught page errors, and 0 `npm audit` vulnerabilities.

---

[Project policy](../../../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
