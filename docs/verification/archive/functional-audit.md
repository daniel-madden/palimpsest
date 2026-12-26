# PALIMPSEST — Comprehensive Functional Audit & Integration Repair Log

**Repository:** `.` (`palimpsest`)  
**Baseline Checkpoint:** Git commit `05a3a2b` (`baseline: pre-audit checkpoint before functional audit and integration repair`)  
**Software Version:** `0.1.0`  
**Audit Date:** 2026-12-12

---

## 1. Initial Baseline Findings

Before modifying code, a clean Chromium Playwright audit was executed against the pre-audit production build (`http://127.0.0.1:4173/`). Key empirical observations from the baseline trace:

1. **Hidden zero-size WebGL initialization:** On Home load, `#viewport-host canvas` initialized at `1×1` (`clientWidth: 0, clientHeight: 0`) because `#view-experiment` was hidden (`display: none`).
2. **Introductory demo finished in ~350 ms:** Clicking **Run the introductory demo** started `PLAY` at `speed = 50` (25 steps/45 ms), advancing to step `875 / 900` within `350 ms` and completing before a visitor could observe individual agent interactions.
3. **Configuration controls vanished after 1 step or completion:** In Custom Laboratory, advancing even one step switched the inspector key from `exp_pre` to `exp_run` (`hasSeedAfterStep: 0, hasStatesAfterStep: 0`), hiding all configuration controls unless the user discovered the icon-only Restart button.
4. **Silent invalid-input clamping / UI-engine state disagreement:** Entering `99` for Target States and clicking Apply left `99` displayed in `#insp-states` with zero validation error while `sanitizeConfig` silently clamped the engine to `8`.
5. **Stale suite export leakage (caught during E2E-29):** `simWorker.ts` retained `lastSuiteResult` across `INIT` calls, causing a subsequent single locked run's CSV export to emit 19 rows from an earlier multi-trial suite instead of 3 rows.
6. **Stale suite DOM & async empty subtab frame (caught during E2E-15 & E2E-21):** Switching presets left `#exp-suite-container` visible with the previous experiment's table until `renderExperimentResultsSubtab()` ran inside `requestAnimationFrame`.
7. **Reopening saved results wiped metrics:** Clicking **Reopen in workspace** in the Results Library sent `INIT`, resetting step count to `0` instead of opening the saved run's metrics and charts.
8. **Missing observability, lifecycle & recovery infrastructure:** No explicit lifecycle state machine, no `worker.onerror` handler or error recovery banner, no `WORKER_READY` handshake, no Slow observation mode, no live interaction readout or Activity Feed, no Developer Diagnostics view, no Demo A (Fixed-Policy Positive Control), and only 9 of 12 required browser self-tests.
9. **Hidden icon-button CSS specificity leak (caught via visual inspection):** `.icon-btn { display: inline-flex }` overrode the browser UA `[hidden]` rule, leaving `#btn-clear-selection` (`×`) visible when no object was selected.

---

## 2. Feature Inventory

| Feature Area | Baseline Status | Post-Repair Status | Verification |
|---|---|---|---|
| Headless deterministic engine (`src/engine/*`) | Implemented | Preserved & extended with `validateConfig` & read-only telemetry | Vitest (28/28) |
| Explicit lifecycle state machine (`uninitialized..disposed`) | Missing | Implemented in `src/main.ts` | E2E-04, E2E-35 |
| Web Worker handshake, loop token & error recovery | Partial (no handshake/onerror/loop guard) | Repaired in `protocol.ts`, `simWorker.ts`, `main.ts` | E2E-34, E2E-35, Self-Test #12 |
| Three.js isometric viewport & lazy visibility resize | Partial (`1×1` hidden init, sparse cues) | Repaired (`IntersectionObserver`, state→sender arc, overlays, diagnostics) | E2E-03, E2E-04, E2E-32 |
| Demo A: Known Working Communication (`fixed_optimal_policy`) | Missing | Implemented & clearly badged as Positive Control | E2E-02, E2E-17 |
| Demo B: First Contact (Learning From Scratch) | Broken UX (finished in 350 ms) | Pilot-calibrated (1S×1R, 400 steps, Normal speed) | E2E-03..E2E-12, E2E-15..E2E-18 |
| Guided experiments (Radio Silence, Ancestral Memory, Shattered Archives) | Partial (stale suite DOM, no ablation card) | Repaired with Ablation Comparison card & clean suite resets | E2E-19, E2E-20, E2E-21 |
| Experiment configuration & validation | Broken after step 1; silent clamping | Always accessible (`Configure & restart`), inline errors, Reset Defaults, Duplicate to Custom Lab | E2E-13, E2E-14, E2E-22..E2E-24 |
| Live Activity Feed & Recent Interaction Inspector | Missing | Implemented (aggregated at Fast/Max speed, clickable interactions) | E2E-05, E2E-06 |
| Agent & Archive Contextual Inspector | Partial (no last observed/received values) | Repaired with live Sender/Receiver observation telemetry | E2E-12 |
| Results Library persistence, reopen & comparison | Broken reopen (wiped metrics) | Repaired (`reopenedSavedEntry` preserves saved metrics/charts) | E2E-36 |
| JSON & CSV reproducible exports | Broken CSV on post-suite locked run | Repaired (`lastSuiteResult = null` on `INIT`) | E2E-28, E2E-29 |
| Built-in Scientific Self-Tests | Partial (9/12 checks) | Expanded to 12 genuine checks (11 shared engine + 1 live worker) | E2E-25, E2E-26, Vitest |
| Developer Diagnostics view | Missing | Implemented under Settings → Developer Diagnostics | E2E-04, E2E-35 |
| In-app Help & `HELP.md` / `README.md` | Implemented | Audited & updated to match verified behavior | E2E-27 |
| Resizable / collapsible side panels & responsive drawers | Implemented | Verified & `[hidden]` CSS specificity fixed | E2E-30, E2E-31, E2E-32 |

---

## 3. Defect Register

| ID | Severity | Symptom | Root Cause | Files Affected | Repair | Status |
|---|---|---|---|---|---|---|
| DEF-01 | **P0** | Introductory demo finishes in ~350 ms; users see frozen canvas with no observable interactions | `openExperiment` forced `speed = 50` (25 steps / 45 ms) for 900 steps | `src/worker/protocol.ts`, `src/worker/simWorker.ts`, `src/ui/presets.ts`, `src/main.ts` | Calibrated `slow` (1/s), `normal` (4.5/s), `fast`, `max` modes; pilot-calibrated 1S×1R 400-step First Contact starting at `normal` speed | **Resolved & Verified (E2E-05..08)** |
| DEF-02 | **P0** | Experiment parameters disappear after 1 step or upon completion | `computeInspectorKey` switched to `exp_run` / `exp_done` templates that omitted configuration controls | `src/main.ts` | Added reusable `buildConfigurationFormHTML` inside collapsible `Configure & restart` / `Modify configuration` sections in running, paused, and completed states | **Resolved & Verified (E2E-13)** |
| DEF-03 | **P0** | Invalid parameters silently clamped with UI/engine state mismatch | `readInspectorConfig` passed invalid values straight to `sanitizeConfig` without validation | `src/engine/simulation.ts`, `src/worker/simWorker.ts`, `src/main.ts` | Added `validateConfig()`, per-field `.field-error` messages, `.invalid` input state, and worker-side validation rejection | **Resolved & Verified (E2E-14)** |
| DEF-04 | **P0** | Stale multi-trial suite leaked into subsequent locked single-run CSV export | `lastSuiteResult` in `simWorker.ts` was not reset inside `initSimulation()` | `src/worker/simWorker.ts` | Cleared `lastSuiteResult = null` on every `INIT` | **Resolved & Verified (E2E-28, E2E-29)** |
| DEF-05 | **P1** | WebGL canvas initialized at `1×1` while hidden on Home; lacked resize guarantee on reveal | `WorldViewport` constructed inside hidden `#view-experiment` with only `ResizeObserver` | `src/viz/WorldViewport.ts`, `src/main.ts` | Added `IntersectionObserver`, `applySnapshot()` dimension sync, immediate `renderer.render()`, and `getDiagnostics()` | **Resolved & Verified (E2E-03, E2E-04)** |
| DEF-06 | **P1** | Switching presets displayed stale comparison suite table from prior experiment | `#exp-suite-container` DOM was not cleared on `initializeExperimentConfig()` | `src/main.ts` | Explicitly hid & cleared `#exp-suite-container`, `#exp-suite-table`, and `#exp-ablation-callout` on `INIT` | **Resolved & Verified (E2E-20, E2E-21)** |
| DEF-07 | **P1** | Switching to Results subtab showed an empty frame before `requestAnimationFrame` | `setExperimentSubtab` deferred DOM rendering inside `rAF` | `src/main.ts` | Rendered subtab DOM synchronously before scheduling `rAF` canvas DPR redraw | **Resolved & Verified (E2E-15, E2E-36)** |
| DEF-08 | **P1** | Reopening a saved result from Results Library wiped its metrics | `#btn-saved-reopen` dispatched `INIT` instead of loading saved entry | `src/main.ts` | Added `reopenedSavedEntry` inspection mode with `#saved-banner` and explicit Re-run button | **Resolved & Verified (E2E-36)** |
| DEF-09 | **P1** | Missing Demo A (Known Working Communication fixed-policy positive control) | Only `First Contact` existed as a demo preset | `src/ui/presets.ts`, `src/main.ts` | Added `demo_working_comm` preset explicitly badged as Fixed-Policy Positive Control | **Resolved & Verified (E2E-02, E2E-17)** |
| DEF-10 | **P1** | Rapid Play/Pause clicks could overlap `setTimeout` scheduling | `scheduleTick()` lacked a monotonic loop cancellation token | `src/worker/simWorker.ts`, `src/worker/protocol.ts` | Added monotonic `activeLoopId` token and mandatory `stopLoop()` before every `PLAY`/`SET_SPEED` | **Resolved & Verified (E2E-34)** |
| DEF-11 | **P1** | Worker failures had no `worker.onerror` handler or UI recovery flow | Unhandled worker exceptions were not surfaced to user | `src/main.ts`, `index.html`, `src/worker/simWorker.ts` | Added `worker.onerror`, `worker.onmessageerror`, `#error-banner` with Restart recovery, and `SIMULATE_ERROR` diagnostic test | **Resolved & Verified (E2E-35)** |
| DEF-12 | **P1** | No observable live interaction trace, Activity Feed, or Sender/Receiver last-state telemetry | Visual events omitted sender/receiver IDs, delivered symbols, and recent interaction buffer | `src/engine/types.ts`, `src/engine/agents.ts`, `src/engine/simulation.ts`, `src/ui/inspector.ts`, `src/main.ts` | Enriched `SignalVisualEvent` & `AgentSnapshot`, added `#viewport-interaction-pill`, collapsible Activity Feed, and Interaction Inspector | **Resolved & Verified (E2E-06, E2E-12)** |
| DEF-13 | **P1** | Self-tests missed Initialization, UI Integration, and live Worker Communication checks | Only 9 engine checks existed | `src/engine/selfTests.ts`, `src/ui/workerSelfTest.ts`, `src/main.ts` | Expanded to 12 genuine checks including live temporary Web Worker round-trip | **Resolved & Verified (E2E-25, E2E-26)** |
| DEF-14 | **P2** | No Developer Diagnostics view for lifecycle/worker/renderer troubleshooting | Not implemented | `index.html`, `src/main.ts`, `src/viz/WorldViewport.ts` | Added Settings → Developer Diagnostics modal exposing full runtime telemetry | **Resolved & Verified (E2E-04, E2E-35)** |
| DEF-15 | **P2** | Inspector `×` clear-selection icon remained visible when nothing was selected | `.icon-btn { display: inline-flex }` overrode UA `[hidden]` attribute | `src/styles/lab.css` | Added global `[hidden] { display: none !important; }` rule | **Resolved & Verified (visual check)** |
| DEF-16 | **P3** | Home inspector displayed `Worker status: connecting` even after `WORKER_READY` arrived | `WORKER_READY` handler updated diagnostics modal but not Home inspector | `src/main.ts` | Refreshed Home inspector on `WORKER_READY` | **Resolved & Verified** |
| DEF-17 | **P2** | On error state, right inspector header displayed `PAUSED` instead of `ERROR` | `renderRunningExperimentInspector` & `computeInspectorKey` omitted `lifecycleState === 'error'` branch | `src/main.ts` | Added `lifecycleState === 'error'` branch and included `lifecycleState` in inspector key | **Resolved & Verified (E2E-35 + visual)** |
| DEF-18 | **P2** | `archiveLearningRate` (`α_arch`) was silently overwritten with `learningRate` instead of being independently configurable | `buildConfigurationFormHTML` omitted `#insp-arch-lr` and `readForm` set `archiveLearningRate: lr` | `src/main.ts` | Exposed validated `Archive LR α_arch` (`#insp-arch-lr`) input in Advanced configuration | **Resolved & Verified (typecheck + build)** |
| DEF-19 | **P2** | Editing configuration inputs did not visibly display the unsaved-changes banner or update archive condition descriptions until Apply | `input` listener only flipped `configHasPendingEdits` in memory without updating DOM | `src/main.ts` | Rendered live `#insp-dirty-notice` toggled on input/change and live `#insp-condition-desc` updates | **Resolved & Verified** |
| DEF-20 | **P3** | Opening mobile left drawer after collapsing desktop rail hid navigation labels; responsive E2E captured mid-transition | `.app-shell.left-collapsed` rules persisted inside `@media (max-width: 1024px)` | `src/styles/lab.css`, `tests/e2e/run_e2e.py` | Restored full nav labels inside mobile drawer breakpoint and added explicit mobile drawer retraction/toggle assertions | **Resolved & Verified (768×900 visual + E2E)** |
| DEF-21 | **P0** | Play button and all experiments failed completely when external ES-module worker fetch was blocked (proxied preview / CORS / CSP / opaque iframe) | `new Worker(new URL('./worker/simWorker.ts', import.meta.url), { type: 'module' })` fetched a separate file with no queue or failover; startup errors fired on hidden banner | `vite.config.ts`, `src/worker/simRuntime.ts`, `src/worker/simWorker.ts`, `src/worker/simTransport.ts`, `src/ui/workerSelfTest.ts`, `src/main.ts` | Bundled IIFE inline Blob worker (`?worker&inline`, zero external HTTP fetch), queued pre-ready messages, and added automatic 1,200 ms failover to non-blocking `SimRuntime` | **Resolved & Verified (E2E-37, E2E-38, Live Browser)** |
| DEF-22 | **P1** | Clicking Play/Pause or Exit Demo during active playback could be swallowed by the browser | `updateTransportBar()` and `renderDemoBanner()` replaced `innerHTML` on every tick, detaching clicked child `<svg>` / `<button>` mid-click | `src/main.ts`, `src/styles/lab.css` | Guarded Play/Pause icon updates with `lastRenderedPlayIcon`, updated demo banner text in-place, and added `pointer-events: none` to `.ui-icon` | **Resolved & Verified (E2E + Live Browser)** |

---

## 4. Exhaustive Interactive Control Inventory (42 Controls Audited)

| # | Control / Element | Location | Intended Behavior | Handler / Mechanism | Verified Status |
|---|---|---|---|---|---|
| 1 | `#btn-toggle-left` | Top bar | Collapse/expand left Library (56 px rail / mobile drawer) | `layout.toggleLeft()` | **Verified (E2E-30)** |
| 2 | `#brand-home-link` | Top bar | Return to Home without destroying worker | `navigateToView('home')` | **Verified** |
| 3 | `#btn-top-help` | Top bar | Open Help & Documentation workspace | `navigateToView('help')` | **Verified (E2E-27)** |
| 4 | `#btn-top-settings` | Top bar | Toggle Settings popover | Toggles `#settings-popover` + `aria-expanded` | **Verified (E2E-04, E2E-35)** |
| 5 | `#btn-toggle-right` | Top bar | Collapse/expand right Contextual Inspector | `layout.toggleRight()` | **Verified (E2E-31)** |
| 6 | `#setting-signals` | Settings popover | Enable/disable 3D animated signal arcs | `viewport.setAnimationsEnabled()` | **Verified** |
| 7 | `#setting-live-inspector` | Settings popover | Enable/disable live inspector tick updates | Updates `showLiveInspectorUpdates` | **Verified** |
| 8 | `#btn-open-diagnostics` | Settings popover | Open Developer Diagnostics modal | Opens `#diagnostics-modal` + `renderDiagnosticsIfOpen()` | **Verified (E2E-04, E2E-35)** |
| 9 | `#btn-reset-layout` | Settings popover | Restore 240 px / 300 px default panel widths | `layout.reset()` | **Verified** |
| 10 | `#btn-clear-results` | Settings popover | Clear localStorage Results Library | `resultsStore.clear()` | **Verified** |
| 11 | `#btn-close-settings` | Settings popover | Close Settings popover | Hides `#settings-popover` | **Verified** |
| 12 | `#btn-close-diagnostics` | Diagnostics modal | Close Developer Diagnostics modal | Hides `#diagnostics-modal` | **Verified (E2E-04)** |
| 13 | `#btn-diag-sim-error` | Diagnostics modal | Trigger controlled worker error to test recovery | `SIMULATE_ERROR` -> `#error-banner` | **Verified (E2E-35)** |
| 14 | `#btn-diag-refresh` | Diagnostics modal | Refresh live diagnostic snapshot | `renderDiagnosticsIfOpen()` | **Verified** |
| 15 | `#btn-error-recover` | Error banner | Clear error and reinitialize active experiment | `clearErrorBanner()` + `initializeExperimentConfig()` | **Verified (E2E-35)** |
| 16 | `#btn-error-dismiss` | Error banner | Dismiss error banner | `clearErrorBanner()` | **Verified** |
| 17 | `button[data-nav="view:*"]` (4 items) | Left Library | Switch Home / Experiments / Results / Help | `navigateToView()` | **Verified (E2E-25, E2E-27, E2E-33, E2E-36)** |
| 18 | `button[data-nav="preset:*"]` (6 items) | Left Library | Open each guided preset / Custom Lab (preserving active run if same) | `openExperiment()` | **Verified (E2E-03, E2E-17..22, E2E-33)** |
| 19 | `#resize-left` & `#resize-right` | Side panels | Pointer drag & Arrow-key resize persisted in `localStorage` | `LayoutController` | **Verified (E2E-30, E2E-31)** |
| 20 | `#btn-home-demo` | Home view | Launch Demo B (`First Contact`) at observable Normal speed | `openExperiment('first_contact', { autoStartDemo: true })` | **Verified (E2E-02, E2E-36)** |
| 21 | `#btn-home-control-demo` | Home view | Launch Demo A (`Known Working Communication` +Control) | `openExperiment('demo_working_comm', { autoStartDemo: true })` | **Verified (E2E-02, E2E-17)** |
| 22 | `#btn-home-experiments` | Home view | Open Experiments catalog | `navigateToView('experiments')` | **Verified** |
| 23 | `#btn-home-help` | Home view | Open Help documentation | `navigateToView('help')` | **Verified** |
| 24 | `[data-launch-preset]` cards | Home / Experiments | Open corresponding experiment preset | `openExperiment(id)` | **Verified** |
| 25 | `button[data-subtab="*"]` (4 tabs) | Experiment subbar | Switch Simulation / Results / Communication / Genealogy without state loss | `setExperimentSubtab()` | **Verified (E2E-15, E2E-19)** |
| 26 | `#btn-vp-reset` | 3D Viewport | Reset orthographic isometric camera | `viewport.resetCamera()` | **Verified** |
| 27 | `#btn-vp-fullscreen` | 3D Viewport | Toggle fullscreen stage | `requestFullscreen()` / `exitFullscreen()` | **Verified** |
| 28 | 3D Canvas click/drag/wheel | 3D Viewport | Raycast Agent or Archive Rack; drag orbit; wheel zoom | `WorldViewport.bindInteractions()` | **Verified (E2E-04, E2E-32)** |
| 29 | `#btn-toggle-activity` | Simulation subtab | Expand/collapse real-time Activity Feed | Toggles `#activity-feed-body` | **Verified (E2E-05, E2E-06)** |
| 30 | `.activity-feed-item.clickable` | Activity Feed | Inspect specific recent interaction in right Inspector | Sets `currentSelection = { kind: 'interaction' }` | **Verified** |
| 31 | `#btn-transport-restart` | Transport bar | Stop & reinitialize experiment at step 0 with active config | `initializeExperimentConfig()` | **Verified (E2E-10)** |
| 32 | `#btn-transport-play` | Transport bar | Play / Pause (also `Space` shortcut) | `PLAY` / `PAUSE` with monotonic loop token | **Verified (E2E-05, E2E-07, E2E-08, E2E-34)** |
| 33 | `#btn-transport-step` | Transport bar | Advance exactly 1 interaction | `STEP (count: 1)` | **Verified (E2E-09)** |
| 34 | `#btn-transport-nextgen` | Transport bar | Run to end of current generation + frozen eval | `RUN_GENERATION` | **Verified** |
| 35 | `#btn-transport-complete` | Transport bar | Run all remaining steps to completion | `RUN_TO_COMPLETION` | **Verified (E2E-11, E2E-17, E2E-19, E2E-23)** |
| 36 | `#transport-speed` | Transport bar | Change presentation rate (`Slow / Normal / Fast / Max`) without altering outcome | `SET_SPEED` | **Verified (E2E-11)** |
| 37 | Inspector Config Form (`#insp-*`, `#btn-insp-apply`, `#btn-insp-reset-defaults`, `#btn-insp-verify`, `#btn-insp-duplicate`, `#btn-insp-run-suite`) | Right Inspector | Validate, apply, reset, verify replay, copy to Custom Lab, or run paired suite | `validateConfig()` + worker messages | **Verified (E2E-13, E2E-14, E2E-20..24)** |
| 38 | `#btn-quick-sender`, `#btn-quick-receiver`, `#btn-quick-archive`, `#agent-inspector-select`, `#btn-clear-selection` | Right Inspector | Switch selected object context & clear back to experiment | Updates `currentSelection` + 3D highlight | **Verified (E2E-12)** |
| 39 | `#btn-sb-del`, `#btn-sb-scr`, `#btn-sb-turn` | Right Inspector (Sandbox only) | Perturb archive or force turnover (hidden in Locked mode) | `INTERVENE_*` | **Verified (E2E-24)** |
| 40 | `#btn-done-json`, `#btn-done-csv`, `[data-export-json]`, `[data-export-csv]` | Inspector & Results | Export genuine JSON / CSV experimental bundles | `REQUEST_EXPORT` / `resultsStore` | **Verified (E2E-28, E2E-29)** |
| 41 | `.compare-check`, `[data-open-result]`, `#btn-saved-reopen`, `#btn-rerun-saved` | Results Library & Saved Banner | Compare compatible runs, inspect saved metrics without wiping, re-run | `ResultsStore` + `reopenedSavedEntry` | **Verified (E2E-36)** |
| 42 | `#btn-run-selftests` & Keyboard shortcuts (`Space`, `Escape`, `Tab`) | Self-Tests & Global | Execute 12 browser checks; keyboard play/pause & escape dismiss | `RUN_SELF_TESTS` + `runBrowserWorkerSelfTest()` | **Verified (E2E-25, E2E-26)** |

---

## 5. Remaining Known Limitations (P3 / Documented Scope)

- **Browser `localStorage` quota:** The Results Library persists up to 25 completed run summaries (configuration, generation metrics, genealogy, suite aggregates) in `localStorage` while omitting full per-step raw observation arrays to prevent storage quota overflow. Users requiring permanent archival raw step traces should export the JSON bundle directly after execution.
- **Software WebGL fallback:** In environments without hardware GPU acceleration, SwiftShader or the WebGL fallback notice activates cleanly; Three.js chunk size (~647 kB minified, 169 kB gzipped) reflects standard Three.js core bundling with zero additional runtime dependencies.
- **No P0 or P1 defects remain open.**

---

[Project policy](../../../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
