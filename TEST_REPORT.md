# PALIMPSEST — Automated & Browser Verification Test Report

**Date:** 2026-12-12  
**Project Root:** `/home/antigravity/palimpsest`  
**Execution Environment:** Linux (Ubuntu 24.04), Node.js `v22.23.5`, TypeScript `5.7.3`, Vite `6.4.6`, Vitest `3.2.7`, Python Playwright + Google Chrome (SwiftShader WebGL).

---

## 1. Summary Matrix

| Verification Layer | Command | Total | Passed | Failed | Status |
|---|---|---:|---:|---:|---|
| Strict TypeScript Check | `npm run typecheck` | — | — | 0 errors | **PASS** |
| Development Unit & Integration Tests (Vitest) | `npm test` | 29 (8 files) | 29 | 0 | **PASS** |
| Built-In Browser Scientific Self-Tests | UI: *Scientific Self-Tests → Run all self-tests* | 12 | 12 | 0 | **PASS** |
| Production Static Build | `npm run build` | — | — | 0 errors | **PASS** |
| Automated Browser E2E Regression Suite | `npm run test:e2e` | 38 | 38 | 0 | **PASS** |
| Browser Console & Uncaught Page Errors | Captured during E2E suite | — | 0 errors | 0 | **PASS** |

---

## 2. Vitest Unit & Integration Test Results (8 Files, 28 Tests)

1. `tests/deterministicReplay.test.ts` — **5/5 passed** (bit-for-bit replay across all 6 conditions, single-step vs. batched vs. full-run equivalence, seed sensitivity, paired-seed Gen-0 identity, locked-mode intervention blocking).
2. `tests/populationReset.test.ts` — **3/3 passed** (complete learned-state reset to `0.5`, pre-archive reset check, non-aliased deep copy under `direct_state_transfer`).
3. `tests/informationIsolation.test.ts` — **3/3 passed** (ablation collapse to chance, constant-symbol sender bound, frozen evaluation immutability).
4. `tests/metrics.test.ts` — **5/5 passed** (Shannon entropy, JSD, bijective vs. independent MI/NMI, convention similarity & semantic drift, accuracy/AUC/steps-to-criterion, JSON & CSV export schemas).
5. `tests/archiveTransformations.test.ts` — **4/4 passed** (matched-exposure symbol permutation destroying MI, exact deterministic partial deletion, matched budgets, unrelated population archive).
6. `tests/positiveControlAndChance.test.ts` — **3/3 passed** (untrained chance baseline across $|S| \in \{2,4,6\}$, fixed optimal policy positive control, direct-transfer positive control).
7. `tests/selfTests.test.ts` — **1/1 passed** (executes all 11 shared engine verification checks in `src/engine/selfTests.ts`).
8. `tests/integration.test.ts` — **4/4 passed** (`validateConfig` error reporting, preset schema validation, `recentInteractions` & per-agent last-observation telemetry, fixed-policy interpretation disclaimer).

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

## 4. Automated Browser End-to-End Regression Results (36/36 Passed)

Full machine-readable JSON log saved at `verification_evidence/e2e_report.json`.

- **E2E-01..E2E-04 (Load, Home, Init, WebGL):** HTTP 200, zero console/page errors, zero horizontal scroll, `740×584` active WebGL canvas rendering `2` initialized agents (`1S / 1R`) and `4` target states before Play.
- **E2E-05..E2E-12 (Playback, Speed Determinism, Agent Inspection):** Play, Pause (held steady over 550 ms), Resume, single Step (`19 → 20`), Restart (`→ 0`), identical `100.0%` frozen outcome across `Max` vs. `Slow + Finish`, and Sender/Receiver selection showing live observed/received telemetry & Q-tables.
- **E2E-13..E2E-24 (Configuration, Validation, Controls & Guided Experiments):** Inline rejection of `states = 99`, application of custom 5-state `unrelated_archive` seed `2026` config, Demo A Fixed-Policy Control (`100.0%`), Demo B First Contact learning, Radio Silence ablation callout, Ancestral Memory & Shattered Archives paired suites, all 6 conditions accessible, Locked Experiment blocking sandbox interventions.
- **E2E-25..E2E-29 (Self-Tests, Help, Exports):** All 12 browser self-tests passed; all 7 Help sections verified; downloaded JSON (`264,940` bytes, `seed=2026`, 2 gens, 640 raw obs) and CSV (3 lines: header + 2 gens) validated cleanly.
- **E2E-30..E2E-36 (Panels, Navigation, Loop Safety, Error Recovery, Clean First-Time Journey):** Left collapse (`55 px`), right collapse (`0 px`), WebGL canvas auto-expansion (`1040 px`), drag resize + `localStorage` persistence, Help navigation preserving step 3, rapid Play/Pause leaving single loop token, simulated worker error displaying recovery banner and recovering via Restart, and fresh clean-storage journey persisting and reopening saved results across reload.

---

## 5. Captured Visual Verification Evidence

Stored in `verification_evidence/screenshots/`:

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

Verified export downloads are retained in `verification_evidence/downloads/`.

---

## 6. Outstanding Failures

**None.** All 28 Vitest tests, 12 browser self-tests, and 36 E2E regression tests passed with 0 console errors and 0 uncaught page errors.
