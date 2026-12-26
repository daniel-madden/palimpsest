# PALIMPSEST — User Acceptance Testing Report

**Application:** PALIMPSEST (`palimpsest`, repository root `.`)  
**Execution Mode:** Production static build (`dist/`) served via `vite preview` and tested in a clean Chromium browser profile with zero developer-console shortcuts.

---

## Persona A: The Curious First-Time Visitor

**Profile:** No prior knowledge of PALIMPSEST, reinforcement learning, or AI research.

| Step | Journey Goal | Expected Behavior | Baseline Observation | Final Verified Outcome |
|---|---|---|---|---|
| 1–3 | Open app, understand purpose, identify first action | Plain-language welcome ("Can information outlive its creators?"), clear primary demo button, transport bar hidden on Home | Passed welcome copy, but lacked fixed-policy reference demo; `Worker status` lagged at `connecting` | **PASS** — Welcome clearly explains purpose; both **Run the introductory demo** (learning from scratch) and **Watch fixed-policy control** are one click away; worker status updates immediately to `connected`. |
| 4–9 | Launch demo, see agents, observe messages & match/miss outcomes | Agents visible before/on start; messages visibly cross channel; outcomes understandable | **FAIL at baseline** — Demo ran at `speed = 50` and hit step `875/900` in 350 ms; canvas started `1×1`; no interaction readout or activity feed | **PASS** — 1 Sender, 1 Receiver, and 4 Target States render visibly before Play; calibrated `Normal` speed shows Target State → Sender arcs, discrete symbol packets crossing the channel, `#viewport-interaction-pill` (`Interaction #11 · G0-S0 sees S2 → sends β → G0-R0 chooses S3 · Miss (0)`), and collapsible Activity Feed. |
| 10–11 | Pause and resume demonstration | Pause halts advancement cleanly; Resume continues without duplicate loops | Worked partially, lacked monotonic loop token | **PASS** — Pause froze cleanly at step `16` over 550 ms; Resume advanced smoothly from `16 → 18`; rapid toggles produced zero duplicate loops. |
| 12–13 | Inspect an agent & observe learned behavior | Clicking Sender/Receiver shows role, ID, last observed/received values, learned associations, and Q-table | Missing last observed state / last received symbol | **PASS** — Selecting `G0-S0 (Sender)` displays `Last observed state`, `Last sent symbol`, recent accuracy, preferred associations (`S2 → γ · 0.88 · strong`), and full Q-table; switching to `G0-R0 (Receiver)` shows `Last received symbol` and `Last response state`. |
| 14–16 | Complete demo, inspect results & plain-language interpretation | Genuine frozen accuracy vs. 25% chance baseline, learning curve, proportionate interpretation | Empty frame flash on Results tab switch | **PASS** — Completed at 400/400 with `100.0%` frozen evaluation accuracy vs. `25.0%` chance (`27.5%` ablated), non-blank learning chart, ablation comparison bars, and explicit single-trial limitation note. |
| 17–18 | Launch next experiment & open Help | Next experiment button advances to Radio Silence; Help loads in-app | Worked | **PASS** — Demo completion banner offers **Next: Radio Silence**; Help workspace loads all 7 sections cleanly without leaving the app. |

---

## Persona B: The Experimental Researcher

**Profile:** Wants to configure custom variables, run controlled/locked protocols, verify determinism, compare conditions, and export data exclusively through the UI.

| Step | Journey Goal | Expected Behavior | Baseline Observation | Final Verified Outcome |
|---|---|---|---|---|
| 1–12 | Open Custom Laboratory and configure states, symbols, seed, durations, condition, generations, learning params | All engine parameters visible, validated, and persisted to engine & exports | **FAIL at baseline** — Config disappeared after step 1; invalid `states = 99` produced zero validation feedback and silently diverged from engine | **PASS** — All 6 conditions and all 14 numeric/select parameters accessible before, during, and after runs (`Configure & restart`); invalid `states = 99` rejected inline (`Must be between 2 and 8.`); valid custom config (`5 states, 5 symbols, 2S/2R, 2 gens, 160 train, 80 eval, Unrelated Archive, Seed 2026`) applied directly to viewport & worker. |
| 13–17 | Run Locked Experiment, observe execution, inspect final metrics | Locked mode blocks sandbox interventions and completes cleanly | Worked once configured | **PASS** — Locked Experiment disabled/omitted sandbox intervention controls and completed 2 generations with frozen evaluation and ablation metrics. |
| 18–19 | Repeat with identical seed and verify deterministic reproducibility | Identical seed produces bit-for-bit identical outcomes regardless of playback speed | Verified | **PASS** — Confirmed identical frozen accuracy (`100.0%`) across `Max` playback vs. `Slow + Finish`, plus `Verify Replay` button checks bit-for-bit equality across independent replays. |
| 20–23 | Change variable / run paired comparisons and export JSON & CSV | Paired suites compare conditions cleanly; JSON & CSV match exact applied configuration | **FAIL at baseline** — Stale suite leaked 19 CSV rows into single locked run; switching suite presets showed stale table | **PASS** — Ancestral Memory & Shattered Archives paired suites rendered cleanly without cross-talk; JSON (`264,940` bytes, `seed=2026`, `numStates=5`, `640` raw obs) and CSV (3 lines: header + 2 generations) verified valid and accurate. |

---

## Persona C: The Scientific Skeptic

**Profile:** Distrusts unverified claims; audits self-tests, positive/negative controls, ablation causality, exports, and limitations.

| Step | Journey Goal | Expected Behavior | Baseline Observation | Final Verified Outcome |
|---|---|---|---|---|
| 1–6 | Open Scientific Self-Tests, execute genuine checks, inspect expected vs. observed | Real execution of initialization, replay, reset, isolation, chance, fixed control, ablation, archive transforms, metrics, exports, UI integration, and worker round-trip | Partial (only 9 checks; no live worker test or initialization check) | **PASS** — All **12/12** checks executed genuinely with millisecond timings and detailed observed readouts, including live isolated Web Worker round-trip (`READY → PONG → INIT → STEP → PLAY → PAUSE → COMPLETE → ERROR_RECOVERABLE`). Disclaimer clearly distinguishes software verification from research hypothesis truth. |
| 7–9 | Run fixed-policy positive control & compare against 25% chance baseline | Fixed-policy control achieves 100% normal accuracy and explicitly labels itself as predefined control (not learning) | Missing as dedicated demonstration | **PASS** — **Known Working Communication** achieved `100.0%` normal accuracy vs. `25.0%` chance and clearly warned that it does not demonstrate emergent learning. |
| 10–11 | Run communication ablation (Radio Silence) without retraining | Frozen evaluation with randomized symbols drops accuracy near chance baseline | Present in numbers only | **PASS** — Radio Silence displayed side-by-side **Normal channel vs. Ablated (random symbol) vs. Theoretical chance** bars and causal ablation delta using frozen evaluation policies. |
| 12–13 | Export evidence & inspect documented scientific limitations | Valid JSON/CSV downloads; honest limitations in Inspector, Help, and `HELP.md` | Verified | **PASS** — Exported files validated programmatically; limitations explicitly state PALIMPSEST models simplified tabular agents and does not demonstrate consciousness or LLM informational inheritance. |

---

[Project policy](../../../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
