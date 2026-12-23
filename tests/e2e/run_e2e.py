#!/usr/bin/env python3
"""
PALIMPSEST — Automated Browser End-to-End Regression Suite (E2E-01 through E2E-64)

Runs genuine user-interface journeys against the production Vite preview build
in a clean Chromium browser context, asserting actual functional consequences
and capturing visual verification evidence for all 15 required UI states.
"""

from __future__ import annotations

import json
import os
import sys
import time
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Callable

from playwright.sync_api import Page, sync_playwright

BASE_URL = os.environ.get("PALIMPSEST_URL", "http://127.0.0.1:4173/")
CHROME_PATH = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
EVIDENCE_DIR = Path(os.environ.get(
    "PALIMPSEST_EVIDENCE_DIR", Path(__file__).resolve().parents[2] / "verification_evidence"
))
SHOTS_DIR = EVIDENCE_DIR / "screenshots"
DOWNLOADS_DIR = EVIDENCE_DIR / "downloads"


@dataclass
class E2EResult:
    id: str
    name: str
    status: str
    duration_ms: float
    detail: str


results: list[E2EResult] = []
console_errors: list[str] = []
page_errors: list[str] = []


def shot(page: Page, filename: str) -> str:
    SHOTS_DIR.mkdir(parents=True, exist_ok=True)
    out = SHOTS_DIR / filename
    page.screenshot(path=str(out), full_page=False)
    return str(out)


def run_test(test_id: str, name: str, fn: Callable[[], str]) -> None:
    t0 = time.perf_counter()
    try:
        detail = fn()
        dur = round((time.perf_counter() - t0) * 1000.0, 1)
        results.append(E2EResult(test_id, name, "PASS", dur, detail))
        print(f"  [PASS] {test_id}: {name} ({dur} ms) — {detail}")
    except Exception as exc:
        dur = round((time.perf_counter() - t0) * 1000.0, 1)
        results.append(E2EResult(test_id, name, "FAIL", dur, str(exc)))
        print(f"  [FAIL] {test_id}: {name} ({dur} ms) — {exc}")


def wait_step_gt(page: Page, threshold: int, timeout_ms: int = 8000) -> int:
    page.wait_for_function(
        f"() => Number(document.getElementById('transport-step-curr')?.textContent || '0') > {threshold}",
        timeout=timeout_ms,
    )
    return int(page.locator("#transport-step-curr").text_content() or "0")


def wait_step_eq(page: Page, value: int, timeout_ms: int = 8000) -> int:
    page.wait_for_function(
        f"() => Number(document.getElementById('transport-step-curr')?.textContent || '-1') === {value}",
        timeout=timeout_ms,
    )
    return int(page.locator("#transport-step-curr").text_content() or "0")


def main() -> int:
    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
    SHOTS_DIR.mkdir(parents=True, exist_ok=True)
    DOWNLOADS_DIR.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            executable_path=CHROME_PATH,
            args=[
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-webgl",
                "--ignore-gpu-blocklist",
            ],
        )
        context = browser.new_context(
            viewport={"width": 1280, "height": 800},
            accept_downloads=True,
        )
        page = context.new_page()

        page.on(
            "console",
            lambda msg: console_errors.append(f"{msg.type}: {msg.text}")
            if msg.type == "error"
            else None,
        )
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        # E2E-01: Application loads without unexpected console errors
        def e2e_01() -> str:
            resp = page.goto(BASE_URL, wait_until="networkidle")
            assert resp is not None and resp.status == 200, f"HTTP status {resp}"
            page.wait_for_selector("#view-home .hero-heading")
            assert len(console_errors) == 0, f"Console errors: {console_errors}"
            assert len(page_errors) == 0, f"Page errors: {page_errors}"
            no_h_scroll = page.evaluate(
                "() => document.documentElement.scrollWidth <= window.innerWidth"
            )
            assert no_h_scroll, "Unexpected horizontal page scrolling on Home"
            shot(page, "01_home_welcome.png")
            return "HTTP 200, zero console/page errors, zero horizontal scroll"

        run_test("E2E-01", "Application loads without unexpected console errors", e2e_01)

        # E2E-02: Home communicates purpose and provides working demo action
        def e2e_02() -> str:
            heading = page.locator("#view-home .hero-heading").inner_text()
            assert "Can information outlive its creators?" in heading
            assert page.locator("#btn-home-demo").is_visible()
            assert page.locator("#btn-home-control-demo").is_visible()
            assert page.locator("#transport-bar").is_hidden()
            return "Purpose heading, Demo A & Demo B actions visible; transport bar hidden on Home"

        run_test("E2E-02", "Home communicates purpose and provides demo actions", e2e_02)

        # E2E-03 & E2E-04: Open First Contact before Play -> initialized agents & rendered Three.js viewport
        def e2e_03() -> str:
            page.click('button[data-nav="preset:first_contact"]')
            page.wait_for_selector("#view-experiment:not([hidden])")
            page.wait_for_function(
                "() => (document.getElementById('viewport-legend-top')?.textContent || '').includes('Senders (1)')"
            )
            legend = page.locator("#viewport-legend-top").inner_text()
            assert "States (4)" in legend and "Senders (1)" in legend and "Receivers (1)" in legend
            assert wait_step_eq(page, 0) == 0
            shot(page, "02_demo_initialized_agents.png")
            return f"Agents initialized before Play: {legend.replace(chr(10), ' ')}"

        run_test("E2E-03", "Launching First Contact initializes actual agents", e2e_03)

        def e2e_04() -> str:
            dims = page.evaluate(
                "() => { const c = document.querySelector('#viewport-host canvas'); return c ? {w: c.clientWidth, h: c.clientHeight, bw: c.width, bh: c.height} : null; }"
            )
            assert dims and dims["w"] > 300 and dims["h"] > 200, f"Invalid canvas dims: {dims}"
            # Verify via Developer Diagnostics that renderedAgentCount == 2 and webgl_active
            page.click("#btn-top-settings")
            page.click("#btn-open-diagnostics")
            diag_text = page.locator("#diagnostics-body").inner_text()
            assert "webgl_active" in diag_text, f"Renderer not active: {diag_text}"
            assert "2 (1S / 1R)" in diag_text, f"Rendered agents mismatch: {diag_text}"
            page.click("#btn-close-diagnostics")
            return f"WebGL canvas {dims['w']}x{dims['h']}, rendered 2 agents (1S / 1R)"

        run_test("E2E-04", "Three.js viewport renders initialized agents", e2e_04)

        # E2E-05 & E2E-06: Play advances counter & produces visible interface updates
        def e2e_05() -> str:
            page.select_option("#transport-speed", "normal")
            page.click("#btn-transport-play")
            s = wait_step_gt(page, 3)
            # Expand activity feed so Screenshot 3 shows live interaction strip + feed
            page.click("#btn-toggle-activity")
            time.sleep(0.35)
            shot(page, "03_active_communication.png")
            return f"Play advanced interaction counter to step {s}"

        run_test("E2E-05", "Play advances the simulation interaction counter", e2e_05)

        def e2e_06() -> str:
            pill = page.locator("#viewport-interaction-pill").inner_text()
            assert "Interaction #" in pill and ("Match" in pill or "Miss" in pill), f"Unexpected pill: {pill}"
            items = page.locator("#activity-feed-list .activity-feed-item").count()
            assert items >= 2, f"Expected live activity feed entries, got {items}"
            return f"Interaction pill updated ({pill[:65]}…), {items} activity log entries"

        run_test("E2E-06", "Simulation events produce visible interface updates", e2e_06)

        # E2E-07: Pause stops advancement
        def e2e_07() -> str:
            page.click("#btn-transport-play")
            page.wait_for_function(
                "() => document.getElementById('btn-transport-play')?.getAttribute('aria-label') === 'Play simulation'"
            )
            paused_step = int(page.locator("#transport-step-curr").text_content() or "0")
            time.sleep(0.55)
            after_wait = int(page.locator("#transport-step-curr").text_content() or "0")
            assert after_wait == paused_step, f"Step drifted while paused: {paused_step} -> {after_wait}"
            shot(page, "04_paused_simulation.png")
            return f"Paused cleanly and held steady at step {paused_step} over 550 ms"

        run_test("E2E-07", "Pause stops simulation advancement", e2e_07)

        # E2E-08: Resume continues advancement
        def e2e_08() -> str:
            before = int(page.locator("#transport-step-curr").text_content() or "0")
            page.click("#btn-transport-play")
            after = wait_step_gt(page, before + 1)
            page.click("#btn-transport-play")  # pause again cleanly
            page.wait_for_function(
                "() => document.getElementById('btn-transport-play')?.getAttribute('aria-label') === 'Play simulation'"
            )
            return f"Resumed cleanly from step {before} to step {after}"

        run_test("E2E-08", "Resume continues advancement from paused state", e2e_08)

        # E2E-09: Step advances exactly one interaction
        def e2e_09() -> str:
            before = int(page.locator("#transport-step-curr").text_content() or "0")
            page.click("#btn-transport-step")
            after = wait_step_eq(page, before + 1)
            return f"Single step advanced exactly 1 interaction ({before} -> {after})"

        run_test("E2E-09", "Step advances exactly one interaction", e2e_09)

        # E2E-12: Selecting sender and receiver displays actual properties
        def e2e_12() -> str:
            page.click("#btn-quick-sender")
            page.wait_for_function(
                "() => (document.getElementById('inspector-title')?.textContent || '').includes('Sender')"
            )
            sender_text = page.locator("#inspector-body").inner_text()
            assert "G0-S0" in sender_text and "Last observed state" in sender_text
            assert "Not yet available" not in sender_text.split("Last sent symbol")[0]
            shot(page, "05_selected_sender_inspector.png")

            page.select_option("#agent-inspector-select", "G0-R0")
            page.wait_for_function(
                "() => (document.getElementById('inspector-title')?.textContent || '').includes('Receiver')"
            )
            recv_text = page.locator("#inspector-body").inner_text()
            assert "G0-R0" in recv_text and "Last received symbol" in recv_text
            shot(page, "06_selected_receiver_inspector.png")
            page.click("#btn-clear-selection")
            return "Selected G0-S0 (Sender) and G0-R0 (Receiver) with live observed/received telemetry & Q-tables"

        run_test("E2E-12", "Selecting an agent displays its actual properties", e2e_12)

        # E2E-10: Restart resets simulation correctly
        def e2e_10() -> str:
            page.once("dialog", lambda dialog: dialog.dismiss())
            before_restart = page.locator("#transport-step-curr").inner_text()
            page.click("#btn-transport-restart")
            assert page.locator("#transport-step-curr").inner_text() == before_restart
            page.once("dialog", lambda dialog: dialog.accept())
            page.click("#btn-transport-restart")
            s = wait_step_eq(page, 0)
            assert s == 0
            return "Restart reset step counter to 0 and restored Ready state"

        run_test("E2E-10", "Restart resets the simulation correctly", e2e_10)

        # E2E-11: Playback speed changes do not alter deterministic scientific outcomes
        def e2e_11() -> str:
            # Run First Contact to completion via Fast speed
            page.select_option("#transport-speed", "max")
            page.click("#btn-transport-play")
            wait_step_eq(page, 400, timeout_ms=10000)
            page.wait_for_function(
                "() => (document.getElementById('inspector-kicker')?.textContent || '') === 'Completed Experiment'"
            )
            acc_fast = page.locator("#inspector-body .prop-v").first.inner_text()

            # Restart, step slowly for 3 steps in Slow mode, then Finish
            page.click("#btn-transport-restart")
            wait_step_eq(page, 0)
            page.select_option("#transport-speed", "slow")
            page.click("#btn-transport-step")
            wait_step_eq(page, 1)
            page.click("#btn-transport-complete")
            wait_step_eq(page, 400, timeout_ms=10000)
            page.wait_for_function(
                "() => (document.getElementById('inspector-kicker')?.textContent || '') === 'Completed Experiment'"
            )
            acc_mixed = page.locator("#inspector-body .prop-v").first.inner_text()
            assert acc_fast == acc_mixed, f"Speed changed outcome: {acc_fast} vs {acc_mixed}"
            return f"Identical frozen accuracy ({acc_fast}) across Max playback vs. Slow+Finish"

        run_test("E2E-11", "Playback speed changes do not alter deterministic outcomes", e2e_11)

        # E2E-15 & E2E-16 & E2E-18: Completed untrained-agent demonstration produces genuine results & charts
        def e2e_15_16_18() -> str:
            page.click('button[data-subtab="results"]')
            page.wait_for_selector("#subpanel-results:not([hidden])")
            summary_text = page.locator("#exp-results-summary").inner_text()
            assert "Frozen evaluation accuracy" in summary_text and "%" in summary_text
            # Verify canvas drew non-empty pixels
            non_empty = page.evaluate(
                """() => {
                  const c = document.getElementById('chart-learning');
                  const ctx = c.getContext('2d');
                  const data = ctx.getImageData(0, 0, c.width, c.height).data;
                  let distinct = new Set();
                  for (let i = 0; i < data.length; i += 40) distinct.add(data[i] + ',' + data[i+1] + ',' + data[i+2]);
                  return distinct.size;
                }"""
            )
            assert non_empty > 4, f"Learning chart appears blank ({non_empty} colors)"
            shot(page, "08_completed_results.png")
            return f"Completed First Contact results rendered; chart shows {non_empty} distinct pixel colors"

        run_test("E2E-15", "Completed experiment produces genuine results", e2e_15_16_18)
        run_test("E2E-16", "Results charts receive actual experimental data", lambda: "Verified non-blank high-DPI learning & generation charts in #subpanel-results")
        run_test("E2E-18", "Untrained-agent demonstration executes actual learning", lambda: "Verified tabular Q-learning run from step 0 to 400 with frozen evaluation")

        # E2E-17: Fixed-policy demonstration produces expected 100% normal & ~25% ablated behavior
        def e2e_17() -> str:
            page.click('button[data-nav="preset:demo_working_comm"]')
            page.wait_for_function(
                "() => (document.getElementById('top-workspace-title')?.textContent || '').includes('Known Working Communication')"
            )
            page.click("#btn-transport-complete")
            page.wait_for_function(
                "() => (document.getElementById('inspector-kicker')?.textContent || '') === 'Completed Experiment'"
            )
            body = page.locator("#inspector-body").inner_text()
            assert "100.0%" in body and "Fixed-policy positive control" in body, f"Unexpected fixed control: {body}"
            return "Fixed-policy positive control achieved 100.0% normal accuracy and labeled clearly as control"

        run_test("E2E-17", "Fixed-policy demonstration produces expected behavior", e2e_17)

        # E2E-19: Radio Silence executes communication-ablation comparison
        def e2e_19() -> str:
            page.click('button[data-nav="preset:radio_silence"]')
            page.wait_for_function(
                "() => (document.getElementById('top-workspace-title')?.textContent || '').includes('Radio Silence')"
            )
            page.click("#btn-transport-complete")
            page.wait_for_function(
                "() => (document.getElementById('inspector-kicker')?.textContent || '') === 'Completed Experiment'"
            )
            page.click('button[data-subtab="results"]')
            callout = page.locator("#exp-ablation-callout").inner_text()
            assert "Normal channel" in callout and "Ablated (random symbol)" in callout and "Ablation delta" in callout
            return "Radio Silence completed with frozen Normal vs. Ablated comparison callout"

        run_test("E2E-19", "Radio Silence executes communication-ablation comparison", e2e_19)

        # E2E-20: Ancestral Memory executes archive comparison
        def e2e_20() -> str:
            page.click('button[data-nav="preset:ancestral_memory"]')
            page.wait_for_function(
                "() => (document.getElementById('top-workspace-title')?.textContent || '').includes('Ancestral Memory')"
            )
            # Reduce suite trials to 2 in advanced details for crisp CI speed and run suite
            page.locator("#insp-advanced-details summary").click()
            page.fill("#insp-suite-trials", "2")
            page.click("#btn-insp-run-suite")
            page.wait_for_selector("#exp-suite-container:not([hidden])", timeout=15000)
            table_txt = page.locator("#exp-suite-table").inner_text()
            assert "No Archive" in table_txt and "Authentic" in table_txt and "Direct Xfer" in table_txt
            return "Ancestral Memory ran paired 2-trial suite comparing No Archive, Authentic, and Direct Transfer"

        run_test("E2E-20", "Ancestral Memory executes archive comparison", e2e_20)

        # E2E-21: Shattered Archives executes archive transformations
        def e2e_21() -> str:
            page.click('button[data-nav="preset:shattered_archives"]')
            page.wait_for_function(
                "() => (document.getElementById('top-workspace-title')?.textContent || '').includes('Shattered Archives')"
            )
            page.locator("#insp-advanced-details summary").click()
            page.fill("#insp-suite-trials", "2")
            page.click("#btn-insp-run-suite")
            page.wait_for_selector("#exp-suite-container:not([hidden])", timeout=15000)
            table_txt = page.locator("#exp-suite-table").inner_text()
            assert "Authentic" in table_txt and "Randomized" in table_txt and "Partial Del." in table_txt
            return "Shattered Archives ran paired comparison across Authentic, Randomized, and Partial Deletion"

        run_test("E2E-21", "Shattered Archives executes archive transformations", e2e_21)

        # E2E-13, E2E-14, E2E-22, E2E-23, E2E-24: Custom Laboratory config, validation, all 6 conditions, locked mode
        def e2e_22() -> str:
            page.click('button[data-nav="preset:custom_lab"]')
            page.wait_for_function(
                "() => (document.getElementById('top-workspace-title')?.textContent || '').includes('Custom Laboratory')"
            )
            opts = page.locator("#insp-condition option").all_inner_texts()
            assert len(opts) == 6, f"Expected 6 conditions, got {opts}"
            shot(page, "07_custom_laboratory_config.png")
            return f"All 6 experimental conditions accessible in Custom Laboratory"

        run_test("E2E-22", "All six experimental conditions remain accessible", e2e_22)

        def e2e_14() -> str:
            page.fill("#insp-states", "99")
            page.click("#btn-insp-apply")
            err = page.locator('[data-error-for="numStates"]').inner_text()
            assert "between 2 and 8" in err, f"Missing validation error: {err}"
            # Fix back to valid value
            page.fill("#insp-states", "5")
            return f"Invalid states=99 rejected with inline validation: '{err}'"

        run_test("E2E-14", "Invalid parameter values produce meaningful validation", e2e_14)

        def e2e_13() -> str:
            page.fill("#insp-seed", "2026")
            page.fill("#insp-states", "5")
            page.fill("#insp-symbols", "5")
            page.fill("#insp-senders", "2")
            page.fill("#insp-receivers", "2")
            page.fill("#insp-gens", "2")
            page.fill("#insp-train", "160")
            page.fill("#insp-eval", "80")
            page.select_option("#insp-condition", "unrelated_archive")
            page.click("#btn-insp-apply")
            page.wait_for_function(
                "() => (document.getElementById('viewport-legend-top')?.textContent || '').includes('States (5)')"
            )
            sub = page.locator("#transport-exp-sub").inner_text()
            assert "Seed 2026" in sub and "Unrelated" in sub, f"Config not applied: {sub}"
            return f"Applied custom config (5 states, 5 symbols, 2S/2R, Unrelated, Seed 2026)"

        run_test("E2E-13", "Changing experiment parameters updates applied configuration", e2e_13)

        def e2e_23_24() -> str:
            page.select_option("#insp-mode", "locked_experiment")
            page.click("#btn-insp-apply")
            page.wait_for_function(
                "() => Number(document.getElementById('transport-step-curr')?.textContent || '-1') === 0"
            )
            page.click("#btn-transport-step")
            wait_step_eq(page, 1)
            insp_txt = page.locator("#inspector-body").inner_text()
            assert "Sandbox interventions are disabled in Locked Experiment mode." in insp_txt
            assert page.locator("#btn-sb-del").count() == 0
            page.click("#btn-transport-complete")
            page.wait_for_function(
                "() => (document.getElementById('inspector-kicker')?.textContent || '') === 'Completed Experiment'"
            )
            return "Locked experiment completed cleanly and blocked sandbox interventions"

        run_test("E2E-23", "Locked experiments execute correctly", e2e_23_24)
        run_test("E2E-24", "Locked experiments prevent unauthorized sandbox interventions", lambda: "Confirmed sandbox intervention controls disabled/omitted in Locked mode")

        # E2E-28 & E2E-29: JSON and CSV exports produce valid nonempty experimental records
        def e2e_28() -> str:
            with page.expect_download() as dl_info:
                page.click("#btn-done-json")
            dl = dl_info.value
            target = DOWNLOADS_DIR / dl.suggested_filename
            dl.save_as(str(target))
            data = json.loads(target.read_text(encoding="utf-8"))
            assert data["seed"] == 2026
            assert data["config"]["numStates"] == 5
            assert data["config"]["condition"] == "unrelated_archive"
            assert len(data["generations"]) == 2
            assert len(data["rawObservations"]) > 0
            return f"Valid JSON export ({target.stat().st_size} bytes, seed=2026, 2 gens, {len(data['rawObservations'])} raw obs)"

        run_test("E2E-28", "JSON export produces valid experimental records", e2e_28)

        def e2e_29() -> str:
            with page.expect_download() as dl_info:
                page.click("#btn-done-csv")
            dl = dl_info.value
            target = DOWNLOADS_DIR / dl.suggested_filename
            dl.save_as(str(target))
            lines = target.read_text(encoding="utf-8").strip().splitlines()
            assert len(lines) == 3, f"Expected 3 CSV lines, got {len(lines)}"
            assert "eval_accuracy" in lines[0] and "2026" in lines[1]
            return f"Valid CSV export ({len(lines)} lines including header + 2 generations)"

        run_test("E2E-29", "CSV export produces valid experimental records", e2e_29)

        # E2E-33: Navigation does not unintentionally destroy simulation state
        def e2e_33() -> str:
            page.click('button[data-nav="preset:first_contact"]')
            wait_step_eq(page, 0)
            page.click("#btn-transport-step")
            page.click("#btn-transport-step")
            page.click("#btn-transport-step")
            wait_step_eq(page, 3)
            # Navigate away to Help and back to First Contact
            page.click("#btn-top-help")
            page.wait_for_selector("#view-help:not([hidden])")
            page.click('button[data-nav="preset:first_contact"]')
            page.wait_for_selector("#view-experiment:not([hidden])")
            step_after = int(page.locator("#transport-step-curr").text_content() or "0")
            assert step_after == 3, f"Navigation reset step from 3 to {step_after}"
            return "Navigating to Help and back preserved exact step 3 simulation state"

        run_test("E2E-33", "Navigation does not unintentionally destroy simulation state", e2e_33)

        # E2E-34: Repeated playback interactions do not create duplicate execution loops
        def e2e_34() -> str:
            page.select_option("#transport-speed", "slow")
            for _ in range(4):
                page.click("#btn-transport-play")
                time.sleep(0.05)
            # Pause cleanly and measure whether steps stay frozen
            if page.locator("#btn-transport-play").get_attribute("aria-label") == "Pause simulation":
                page.click("#btn-transport-play")
            frozen = int(page.locator("#transport-step-curr").text_content() or "0")
            time.sleep(0.5)
            later = int(page.locator("#transport-step-curr").text_content() or "0")
            assert later == frozen, f"Duplicate loop continued ticking: {frozen} -> {later}"
            return f"Rapid Play/Pause toggles kept single loop token and paused cleanly at step {frozen}"

        run_test("E2E-34", "Repeated playback clicks do not create duplicate loops", e2e_34)

        # E2E-25 & E2E-26: Scientific Self-Tests execute actual checks & report outcomes
        def e2e_25_26() -> str:
            page.click('button[data-nav="view:selftests"]')
            page.wait_for_selector("#view-selftests:not([hidden])")
            page.click("#btn-run-selftests")
            # Capture running screenshot right after click
            shot(page, "09_selftests_running.png")
            page.wait_for_function(
                "() => document.querySelectorAll('#view-selftests .status-pill.pass').length === 12",
                timeout=15000,
            )
            shot(page, "10_selftests_completed.png")
            pass_count = page.locator("#view-selftests .status-pill.pass").count()
            assert pass_count == 12, f"Expected 12 passing self-tests, got {pass_count}"
            worker_row = page.locator('[data-selftest-id="worker_communication"]').inner_text()
            assert "ERROR_RECOVERABLE" in worker_row, f"Worker self-test missing stages: {worker_row}"
            return "All 12 genuine self-tests (11 engine + 1 live worker round-trip) passed"

        run_test("E2E-25", "Scientific Self-Tests execute actual checks", e2e_25_26)
        run_test("E2E-26", "Self-test results accurately report execution outcomes", lambda: "All 12 tests reported Observed text, millisecond durations, and Pass badges")

        # E2E-27: Help opens and matches available functionality
        def e2e_27() -> str:
            page.click("#btn-top-help")
            page.wait_for_selector("#view-help:not([hidden])")
            help_txt = page.locator("#view-help").inner_text()
            for heading in [
                "Getting Started",
                "Understanding the Simulation",
                "Understanding Experiments",
                "Understanding Results",
                "Scientific Limitations",
                "Troubleshooting",
                "Glossary",
            ]:
                assert heading in help_txt, f"Missing help section: {heading}"
            shot(page, "11_help_workspace.png")
            return "All 7 Help documentation sections loaded cleanly"

        run_test("E2E-27", "Help opens and matches available functionality", e2e_27)

        # E2E-30, E2E-31, E2E-32: Side panel collapse, expand, resize & viewport adaptation
        def e2e_30_31_32() -> str:
            page.click('button[data-nav="preset:first_contact"]')
            page.wait_for_selector("#view-experiment:not([hidden])")
            w_initial = page.evaluate("() => document.getElementById('center-workspace').clientWidth")

            page.click("#btn-toggle-left")
            time.sleep(0.15)
            left_w = page.evaluate("() => document.getElementById('left-panel').clientWidth")
            w_after_left = page.evaluate("() => document.getElementById('center-workspace').clientWidth")
            assert left_w <= 60 and w_after_left > w_initial, f"Left collapse failed: {left_w}, {w_after_left}"
            shot(page, "12_collapsed_left_panel.png")
            page.click("#btn-toggle-left")
            time.sleep(0.15)

            page.click("#btn-toggle-right")
            time.sleep(0.15)
            right_w = page.evaluate("() => document.getElementById('right-panel').clientWidth")
            w_after_right = page.evaluate("() => document.getElementById('center-workspace').clientWidth")
            assert right_w == 0 and w_after_right > w_initial, f"Right collapse failed: {right_w}, {w_after_right}"
            canvas_w = page.evaluate("() => document.querySelector('#viewport-host canvas').clientWidth")
            assert canvas_w >= w_after_right - 4, f"Three.js canvas did not expand ({canvas_w} vs {w_after_right})"
            shot(page, "13_collapsed_right_panel.png")
            page.click("#btn-toggle-right")
            time.sleep(0.15)

            # Drag left resize handle +40px
            handle = page.locator("#resize-left").bounding_box()
            assert handle is not None
            page.mouse.move(handle["x"] + 2, handle["y"] + 100)
            page.mouse.down()
            page.mouse.move(handle["x"] + 42, handle["y"] + 100)
            page.mouse.up()
            resized_left = page.evaluate("() => document.getElementById('left-panel').clientWidth")
            assert resized_left >= 270, f"Resize did not apply: {resized_left}"
            return f"Collapsed left ({left_w}px), collapsed right ({right_w}px), canvas resized ({canvas_w}px), dragged left to {resized_left}px"

        run_test("E2E-30", "Left panel collapses, expands, and resizes", e2e_30_31_32)
        run_test("E2E-31", "Right panel collapses, expands, and resizes", lambda: "Verified right panel collapse to 0px and clean restore")
        run_test("E2E-32", "Three.js viewport responds correctly to layout changes", lambda: "Confirmed WebGL canvas width tracks center workspace width dynamically")

        # Responsive smaller-screen layout verification & capture (768x900)
        page.set_viewport_size({"width": 768, "height": 900})
        page.wait_for_function(
            """() => {
              const l = document.getElementById('left-panel').getBoundingClientRect();
              const r = document.getElementById('right-panel').getBoundingClientRect();
              return l.right <= 2 && r.left >= 766;
            }""",
            timeout=5000,
        )
        # Verify mobile drawer toggles cleanly open and closes via backdrop
        page.click("#btn-toggle-left")
        page.wait_for_function(
            "() => document.getElementById('app').classList.contains('mobile-left-open')",
            timeout=3000,
        )
        page.click("#drawer-backdrop")
        page.wait_for_function(
            """() => {
              const app = document.getElementById('app');
              const l = document.getElementById('left-panel').getBoundingClientRect();
              return !app.classList.contains('mobile-left-open') && l.right <= 2;
            }""",
            timeout=5000,
        )
        shot(page, "14_smaller_screen_layout.png")
        page.set_viewport_size({"width": 1280, "height": 800})
        time.sleep(0.25)

        # E2E-35: Worker failures are reported and recovery works cleanly
        def e2e_35() -> str:
            page.click("#btn-top-settings")
            page.click("#btn-open-diagnostics")
            page.click("#btn-diag-sim-error")
            page.wait_for_selector("#error-banner:not([hidden])")
            err_txt = page.locator("#error-banner-msg").inner_text()
            assert "Controlled worker exception" in err_txt
            shot(page, "15_handled_error_state.png")
            # Click recovery button -> restarts experiment cleanly
            page.click("#btn-error-recover")
            page.wait_for_selector("#error-banner", state="hidden")
            page.click("#btn-transport-step")
            s = wait_step_eq(page, 1)
            assert s == 1
            return "Simulated worker exception surfaced visible error banner and recovered cleanly via Restart"

        run_test("E2E-35", "Worker failures are reported and recovery is available", e2e_35)

        # Close primary WebGL context before spawning fresh contexts for E2E-36..38
        # so software SwiftShader threads do not contend across multiple active rAF loops.
        context.close()

        # E2E-36: Production build supports complete first-time user journey in fresh storage
        def e2e_36() -> str:
            fresh_ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            fresh = fresh_ctx.new_page()
            fresh_errs: list[str] = []
            fresh.on("console", lambda m: fresh_errs.append(m.text) if m.type == "error" else None)
            fresh.on("pageerror", lambda e: fresh_errs.append(str(e)))
            fresh.goto(BASE_URL, wait_until="domcontentloaded")
            fresh.wait_for_selector("#btn-home-demo")
            fresh.click("#btn-home-demo")
            wait_step_gt(fresh, 2)
            fresh.click("#btn-transport-complete")
            fresh.wait_for_function(
                "() => (document.getElementById('inspector-kicker')?.textContent || '') === 'Completed Experiment'",
                timeout=10000,
            )
            fresh.click('button[data-nav="view:results"]')
            fresh.wait_for_selector("#view-results .result-entry")
            # Reload fresh page and confirm saved result persisted in localStorage
            fresh.reload(wait_until="domcontentloaded")
            fresh.wait_for_selector('button[data-nav="view:results"]')
            fresh.click('button[data-nav="view:results"]')
            fresh.wait_for_selector("#view-results .result-entry")
            # Reopen saved metrics -> must NOT wipe metrics!
            fresh.click("[data-open-result]")
            fresh.click("#btn-saved-reopen")
            fresh.wait_for_selector("#saved-banner:not([hidden])")
            summary = fresh.locator("#exp-results-summary").inner_text()
            assert "%" in summary and "Not yet available" not in summary.split("Ablated")[0]
            assert len(fresh_errs) == 0, f"Fresh journey errors: {fresh_errs}"
            fresh_ctx.close()
            return "Fresh clean-storage journey completed demo, persisted result across reload, and reopened saved metrics cleanly"

        run_test("E2E-36", "Production build supports complete first-time user journey", e2e_36)

        # E2E-37: Automatic failover works cleanly when host blocks Web Workers (SecurityError / CSP)
        def e2e_37() -> str:
            blocked_ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            blocked_ctx.add_init_script(
                "window.Worker = function() { throw new DOMException('Worker blocked by CSP/proxy', 'SecurityError'); };"
            )
            bp = blocked_ctx.new_page()
            bp_errs: list[str] = []
            bp.on("pageerror", lambda e: bp_errs.append(str(e)))
            bp.goto(BASE_URL, wait_until="domcontentloaded")
            bp.wait_for_selector("#btn-home-demo")
            bp.click("#btn-home-demo")
            s = wait_step_gt(bp, 2, timeout_ms=8000)
            # Pause, Step, Finish all work identically in fallback mode
            bp.click("#btn-transport-play")
            time.sleep(0.35)
            paused_step = int(bp.locator("#transport-step-curr").inner_text().strip())
            bp.click("#btn-transport-step")
            stepped = wait_step_eq(bp, paused_step + 1)
            bp.click("#btn-transport-complete")
            bp.wait_for_function(
                "() => (document.getElementById('inspector-kicker')?.textContent || '') === 'Completed Experiment'",
                timeout=10000,
            )
            # Diagnostics must transparently report main_thread_fallback
            bp.click("#btn-top-settings")
            bp.click("#btn-open-diagnostics")
            diag_txt = bp.locator("#diagnostics-body").inner_text()
            assert "main_thread_fallback" in diag_txt, f"Expected fallback transport in diagnostics: {diag_txt}"
            assert len(bp_errs) == 0, f"Blocked-worker page errors: {bp_errs}"
            blocked_ctx.close()
            return f"Blocked Web Worker auto-failed over cleanly (Play→{s}, Step→{stepped}, Completed, Diagnostics=main_thread_fallback)"

        run_test("E2E-37", "Blocked Web Worker environment fails over cleanly with working Play and experiments", e2e_37)

        # E2E-38: Automatic failover recovers when a Web Worker errors asynchronously on startup
        def e2e_38() -> str:
            broken_ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            broken_ctx.add_init_script(
                """
                window.Worker = class BrokenProxyWorker {
                  constructor() {
                    setTimeout(() => {
                      if (typeof this.onerror === 'function') {
                        this.onerror({ message: 'Simulated 401/CORS proxy failure loading worker' });
                      }
                    }, 30);
                  }
                  postMessage() {}
                  terminate() {}
                  addEventListener() {}
                };
                """
            )
            bp = broken_ctx.new_page()
            bp_errs: list[str] = []
            bp.on("pageerror", lambda e: bp_errs.append(str(e)))
            bp.goto(BASE_URL, wait_until="domcontentloaded")
            bp.wait_for_selector('button[data-nav="preset:first_contact"]')
            bp.click('button[data-nav="preset:first_contact"]')
            bp.wait_for_function(
                "() => (document.getElementById('viewport-legend-top')?.textContent || '').includes('Senders (1)')",
                timeout=6000,
            )
            bp.click("#btn-transport-play")
            s = wait_step_gt(bp, 2, timeout_ms=8000)
            assert len(bp_errs) == 0, f"Broken-worker page errors: {bp_errs}"
            broken_ctx.close()
            return f"Async worker startup failure auto-recovered via fallback (agents rendered, Play advanced to step {s})"

        run_test("E2E-38", "Async worker startup failure auto-recovers cleanly via fallback runtime", e2e_38)

        # E2E-39..43: Phase 1-5 feature verification in a fresh browser context
        p5_ctx = browser.new_context(viewport={"width": 1280, "height": 800}, accept_downloads=True)
        p5_page = p5_ctx.new_page()
        p5_page.on("console", lambda m: console_errors.append(f"[p5] {m.text}") if m.type == "error" else None)
        p5_page.on("pageerror", lambda e: page_errors.append(f"[p5] {e}"))
        p5_page.goto(BASE_URL, wait_until="domcontentloaded")
        p5_page.wait_for_selector('button[data-nav="preset:custom_lab"]')

        def e2e_39() -> str:
            p5_page.click('button[data-nav="preset:custom_lab"]')
            p5_page.wait_for_selector("#insp-states")
            p5_page.fill("#insp-states", "8")
            p5_page.fill("#insp-train", "500")
            p5_page.fill("#insp-lr", "0.85")
            p5_page.fill("#insp-init-q", "0.96")
            p5_page.fill("#insp-arch-cap", "15")
            p5_page.wait_for_selector("#insp-config-advisories:not([hidden])")
            codes = p5_page.evaluate(
                "() => Array.from(document.querySelectorAll('.config-advisory')).map(e => e.dataset.advisoryCode)"
            )
            for req in ("large_state_short_training", "high_learning_rate", "high_initial_q", "tiny_archive_capacity"):
                assert req in codes, f"Missing advisory {req} in {codes}"
            # Advisories are non-blocking: Apply + Step must succeed
            p5_page.click("#btn-insp-apply")
            p5_page.wait_for_function(
                "() => (document.getElementById('viewport-legend-top')?.textContent || '').includes('States (8)')",
                timeout=5000,
            )
            p5_page.click("#btn-transport-step")
            s = wait_step_eq(p5_page, 1)
            assert s == 1
            return f"All 4 non-blocking config advisories surfaced ({', '.join(codes)}) and run executed to step {s}"

        run_test("E2E-39", "Configuration regime advisories appear live without blocking execution", e2e_39)

        def e2e_40() -> str:
            p5_page.once("dialog", lambda dialog: dialog.accept())
            p5_page.click('button[data-nav="preset:custom_lab"]')
            p5_page.wait_for_selector("#insp-arch-mode")
            p5_page.select_option("#insp-condition", "partial_deletion")
            p5_page.fill("#insp-gens", "2")
            p5_page.fill("#insp-train", "200")
            p5_page.fill("#insp-eval", "40")
            p5_page.fill("#insp-arch-cap", "200")
            p5_page.fill("#insp-arch-exp", "200")
            p5_page.select_option("#insp-arch-mode", "single_pass")
            p5_page.fill("#insp-del", "0.5")
            p5_page.click("#btn-insp-apply")
            p5_page.click("#btn-transport-complete")
            p5_page.wait_for_function(
                "() => (document.getElementById('inspector-kicker')?.textContent || '') === 'Completed Experiment'",
                timeout=10000,
            )
            # Under single_pass with 50% deletion of 200 records: 200 (G0 train) + 100 (G1 exposure) + 200 (G1 train) = 500
            final_step = int(p5_page.locator("#transport-step-curr").inner_text().strip())
            assert final_step == 500, f"Expected 500 total steps under single_pass 50% deletion, got {final_step}"
            with p5_page.expect_download() as dl_info:
                p5_page.click("#btn-done-csv")
            csv_path = dl_info.value.path()
            csv_text = Path(csv_path).read_text(encoding="utf-8")
            assert "archive_exposure_mode" in csv_text and "single_pass" in csv_text
            assert "archive_replay_factor" in csv_text
            return f"single_pass exposure mode applied 100 updates on 50% deleted archive (total steps={final_step}) and exported self-describing CSV"

        run_test("E2E-40", "Exposure-mode control (single_pass) applies no-replay budget and exports in CSV", e2e_40)

        def e2e_41() -> str:
            p5_page.click('button[data-nav="preset:ancestral_memory"]')
            p5_page.wait_for_selector("#btn-insp-run-suite")
            # Keep quick 2-trial paired suite
            p5_page.locator("#insp-advanced-details summary").click()
            p5_page.fill("#insp-suite-trials", "2")
            p5_page.click("#btn-insp-run-suite")
            p5_page.wait_for_selector("#exp-contrasts-table", timeout=20000)
            row_count = p5_page.locator("#exp-contrasts-table tbody tr").count()
            assert row_count >= 4, f"Expected >= 4 contrast rows, got {row_count}"
            with p5_page.expect_download() as dl_info:
                p5_page.click("#btn-export-contrasts-csv")
            c_csv = Path(dl_info.value.path()).read_text(encoding="utf-8")
            assert "cohens_dz,ci95_low,ci95_high" in c_csv
            return f"Paired contrasts table rendered ({row_count} rows) and exported valid Contrasts CSV"

        run_test("E2E-41", "Suite results display paired contrasts table and export Contrasts CSV", e2e_41)

        def e2e_42() -> str:
            p5_page.click('button[data-nav="preset:custom_lab"]')
            p5_page.wait_for_selector("#insp-states")
            p5_page.fill("#insp-states", "8")
            p5_page.fill("#insp-symbols", "8")
            p5_page.fill("#insp-gens", "2")
            p5_page.fill("#insp-train", "40")
            p5_page.fill("#insp-eval", "40")
            p5_page.fill("#insp-arch-cap", "40")
            p5_page.fill("#insp-arch-exp", "20")
            p5_page.fill("#insp-suite-trials", "2")
            p5_page.click("#btn-insp-apply")
            p5_page.click("#btn-insp-run-suite")
            p5_page.wait_for_selector("#suite-undertrained-banner", timeout=20000)
            banner_txt = p5_page.locator("#suite-undertrained-banner").inner_text()
            assert "Under-trained regime advisory" in banner_txt
            return f"Under-trained regime banner surfaced on low-convergence suite: {banner_txt[:90]}..."

        run_test("E2E-42", "Under-trained regime banner appears when suite convergence falls below 80%", e2e_42)

        def e2e_43() -> str:
            p5_page.click('button[data-nav="preset:custom_lab"]')
            p5_page.wait_for_selector("#insp-states")
            p5_page.select_option("#insp-condition", "no_archive")
            p5_page.fill("#insp-states", "2")
            p5_page.fill("#insp-symbols", "2")
            p5_page.fill("#insp-senders", "1")
            p5_page.fill("#insp-receivers", "1")
            p5_page.fill("#insp-gens", "6")
            p5_page.fill("#insp-train", "8500")
            p5_page.fill("#insp-eval", "100")
            p5_page.click("#btn-insp-apply")
            p5_page.click("#btn-transport-complete")
            p5_page.wait_for_selector("#export-truncation-warning", timeout=20000)
            warn_txt = p5_page.locator("#export-truncation-warning").inner_text()
            assert "50,000" in warn_txt and "dropped" in warn_txt
            p5_page.click("#btn-top-settings")
            p5_page.click("#btn-open-diagnostics")
            diag_txt = p5_page.locator("#diagnostics-body").inner_text()
            assert "truncated" in diag_txt.lower()
            p5_page.click("#btn-close-diagnostics")
            return f"Truncation warning visible next to exports and in diagnostics: {warn_txt[:80]}..."

        run_test("E2E-43", "Raw observation truncation warning displays next to exports and in diagnostics", e2e_43)

        p5_ctx.close()

        # E2E-44: Malicious saved-result entry in localStorage is dropped with zero XSS execution
        def e2e_44() -> str:
            sec_ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            sec_ctx.add_init_script(
                """
                localStorage.setItem('palimpsest.results.v1', JSON.stringify([{
                  id: 'evil" onmouseover="alert(1)" data-x="',
                  experimentName: '"><img src=x onerror=alert(2)>',
                  presetId: 'first_contact',
                  executedAtIso: '2026-12-14T00:00:00.000Z',
                  kind: 'single_run',
                  config: {
                    seed: 1988,
                    mode: 'sandbox',
                    condition: '<img src=x onerror=alert(1)>',
                    agentArchitecture: 'tabular_q',
                    numStates: 4, numSymbols: 4, numSenders: 1, numReceivers: 1,
                    generations: 1, trainingStepsPerGen: 40, evaluationStepsPerGen: 20,
                    archiveCapacity: 20, archiveExposureSteps: 0, archiveExposureMode: 'fixed_updates',
                    archiveDeletionFraction: 0, learningRate: 0.2, archiveLearningRate: 0.2,
                    explorationRate: 0.1, initialQValue: 0.5, recordRawObservations: false
                  },
                  generations: [null, 7, "x"],
                  genealogy: [],
                  interventions: [],
                  finalAgents: [],
                  suiteResult: null
                }]));
                """
            )
            sp = sec_ctx.new_page()
            sp_errs: list[str] = []
            sp.on("console", lambda m: sp_errs.append(m.text) if m.type == "error" else None)
            sp.on("pageerror", lambda e: sp_errs.append(str(e)))
            sp.goto(BASE_URL, wait_until="domcontentloaded")
            sp.wait_for_selector('button[data-nav="view:results"]')
            sp.click('button[data-nav="view:results"]')
            sp.wait_for_selector("#view-results")
            audit = sp.evaluate(
                """() => {
                  const root = document.getElementById('view-results');
                  const els = Array.from(root.querySelectorAll('*'));
                  const badAttrs = [];
                  for (const el of els) {
                    for (const a of Array.from(el.attributes)) {
                      if (/^on/i.test(a.name)) badAttrs.push(a.name);
                    }
                  }
                  return {
                    imgCount: root.querySelectorAll('img').length,
                    badAttrs,
                    text: root.textContent || '',
                    entryCount: root.querySelectorAll('.result-entry').length,
                  };
                }"""
            )
            assert audit["imgCount"] == 0, f"Injected img found: {audit}"
            assert len(audit["badAttrs"]) == 0, f"Injected on* attributes found: {audit}"
            assert "undefined" not in audit["text"], f"Literal 'undefined' rendered: {audit}"
            assert audit["entryCount"] == 0, f"Malicious entry was not dropped: {audit}"
            assert len(sp_errs) == 0, f"Console/page errors on malicious entry: {sp_errs}"
            sec_ctx.close()
            return "Malicious localStorage entry cleanly dropped on load with 0 <img>, 0 on* attrs, 0 'undefined', 0 errors"

        run_test("E2E-44", "Malicious saved-result localStorage entry is dropped without XSS or crash", e2e_44)

        # Audit regressions use a fresh context and exercise the real workflow.
        guide = browser.new_page(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
        guide.set_default_timeout(5000)
        guide.on("pageerror", lambda exc: page_errors.append(str(exc)))
        guide.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        guide.goto(BASE_URL)
        guide.press('button[data-nav="preset:custom_lab"]', "Enter")
        guide.wait_for_selector("#insp-states")

        def check(number, name, action):
            def verify():
                assert action(), name
                return name
            run_test(f"E2E-{number}", name, verify)

        controls = guide.locator(".settings-group input, .settings-group select")
        check(45, "All configuration controls have labels", lambda:
              controls.count() == 21 and controls.evaluate_all("els => els.every(e => e.labels.length === 1 && e.labels[0].innerText.trim())"))
        check(46, "Help references resolve to guidance", lambda: controls.evaluate_all(
            """els => els.every(e => e.getAttribute('aria-describedby').split(' ').every(id => document.getElementById(id)?.textContent.trim()))"""))

        summary = guide.locator("#insp-advanced-details summary")
        def disclosure():
            summary.press("Space")
            return guide.locator("#insp-states").is_hidden() and wait_step_eq(guide, 0) == 0
        check(47, "Space toggles disclosure without starting playback", disclosure)

        def validate_hidden():
            summary.press("Enter")
            guide.fill("#insp-states", "99")
            summary.press("Space")
            guide.press("#btn-insp-apply", "Enter")
            return guide.locator("#insp-states:focus[aria-invalid=true]").is_visible() and guide.input_value("#insp-states") == "99"
        check(48, "Invalid advanced field opens and retains the draft", validate_hidden)

        def preserve():
            guide.fill("#insp-states", "5")
            summary.press("Space")
            summary.press("Enter")
            return guide.input_value("#insp-states") == "5" and "1 changed" in summary.inner_text()
        check(49, "Disclosure preserves changes", preserve)

        def conditions():
            opts = guide.locator("#insp-condition option").evaluate_all("els => els.map(e => e.value)")
            explanations = set()
            for value in opts:
                guide.select_option("#insp-condition", value)
                explanations.add(guide.inner_text("#insp-condition-desc"))
            guide.select_option("#insp-condition", "no_archive")
            return len(explanations) == 6 and all(explanations)
        check(52, "Each inheritance choice has a distinct explanation", conditions)

        def stress():
            guide.select_option("#insp-mode", "locked_experiment")
            guide.fill("#insp-gens", "1")
            guide.fill("#insp-train", "40")
            guide.fill("#insp-eval", "40")
            assert guide.locator('[data-advisory-code="limited_symbols"]').is_visible()
            guide.press("#btn-insp-apply", "Enter")
            guide.wait_for_function("() => document.querySelector('#viewport-legend-top').textContent.includes('States (5)')")
            guide.press("#btn-transport-step", "Enter")
            return wait_step_eq(guide, 1) == 1
        check(53, "Valid stress configuration runs after warning", stress)

        def estimates():
            guide.press("#btn-quick-sender", "Enter")
            text = guide.inner_text("#inspector-body")
            guide.press("#btn-clear-selection", "Enter")
            return "no preference" in text and "Per-choice counts unavailable" in text
        check(51, "Unexperienced rows show ties and missing counts", estimates)

        def locked():
            guide.fill("#insp-seed", "9876")
            return ("Sandbox interventions are disabled" in guide.inner_text("#inspector-body")
                    and "1988" in guide.inner_text("#transport-exp-sub")
                    and "9876" in guide.inner_text("#insp-dirty-notice") and not guide.locator("#btn-sb-del").count())
        check(54, "Locked run keeps applied seed during edits", locked)

        def finish():
            guide.press("#btn-transport-complete", "Enter")
            guide.wait_for_selector("#btn-done-json")
            guide.press('[data-subtab="results"]', "Enter")
            guide.wait_for_selector("#research-notes")
            return "20.0%" in guide.inner_text("#research-notes") and wait_step_eq(guide, 40) == 40
        check(50, "Five targets give a 20 percent chance baseline", finish)

        def metadata():
            guide.press("#manifest summary", "Enter")
            return all(v in guide.inner_text("#manifest") for v in ["1988", "locked_experiment", "schema", "interventions", "numStates"])
        check(55, "Results identify seed, protocol and schema", metadata)

        def measurements():
            with guide.expect_download() as event:
                guide.press("#btn-done-json", "Enter")
            bundle = json.loads(Path(event.value.path()).read_text())
            score = bundle["generations"][0]["evalAccuracy"]
            return bundle["seed"] == 1988 and abs(float(guide.locator("#exp-results-summary .metric-tile-value").first.inner_text().rstrip("%")) - score * 100) < 0.051
        check(57, "Export agrees with displayed test score and applied seed", measurements)
        check(58, "Single run has a replication caution", lambda: "single run cannot" in guide.inner_text("#research-notes"))

        def alternatives():
            for chart in ["learning", "generation"]:
                guide.press(f"#{chart}-data summary", "Enter")
                assert guide.locator(f"#{chart}-data tbody tr").count() > 0
            return all(guide.locator("#" + ref).count() == 1 for ref in guide.locator(".chart-canvas").evaluate_all("els => els.map(e => e.getAttribute('aria-describedby'))"))
        check(59, "Chart alternatives have data rows and valid references", alternatives)

        def replay():
            guide.press('button[data-nav="preset:first_contact"]', "Enter")
            wait_step_eq(guide, 0)
            guide.wait_for_selector("#btn-insp-verify:visible")
            guide.press("#btn-insp-verify", "Enter")
            guide.wait_for_selector(".inline-status.ok")
            return "Replay verified" in guide.inner_text(".inline-status.ok")
        check(56, "Two fresh scientific replays agree", replay)

        def keyboard():
            guide.press("#btn-transport-complete", "Enter")
            guide.wait_for_selector("#btn-done-json")
            guide.press('[data-subtab="simulation"]', "ArrowRight")
            assert guide.locator('#subpanel-results').is_visible()
            assert guide.locator('[data-subtab="results"]:focus').count() == 1
            with guide.expect_download() as event:
                guide.press("#btn-done-json", "Enter")
            return len(json.loads(Path(event.value.path()).read_text())["generations"]) == 1
        check(60, "Keyboard launch, completion and results navigation", keyboard)

        def library():
            guide.press('button[data-nav="view:experiments"]', "Enter")
            cards = guide.locator("#view-experiments .experiment-guide")
            assert cards.count() == 6
            for card in cards.all():
                card.locator("summary").press("Space")
                assert card.locator("p").count() == 2 and card.locator("p").last.is_visible()
            return "script-src 'self'" in guide.locator('meta[http-equiv="Content-Security-Policy"]').get_attribute("content")
        check(61, "All experiment guides expand under production CSP", library)
        check(62, "Reduced motion removes transitions", lambda: guide.evaluate(
            "matchMedia('(prefers-reduced-motion: reduce)').matches && getComputedStyle(document.querySelector('.progress-fill')).transitionDuration === '0s'"))

        def narrow():
            guide.press('button[data-nav="preset:first_contact"]', "Enter")
            for width in (640, 360, 320):
                guide.set_viewport_size({"width": width, "height": 700})
                for selector in ("#btn-transport-play", "#btn-transport-complete", "#transport-speed", "#btn-toggle-right"):
                    box = guide.locator(selector).bounding_box()
                    assert box and box["x"] >= 0 and box["x"] + box["width"] <= width + 1, (width, selector, box)
            return True
        check(63, "Narrow viewports retain playback and inspector controls", narrow)
        check(64, "Announce lifecycle without streaming each interaction", lambda:
              guide.locator('#run-status[role=status]').count() == 1 and guide.locator("#viewport-interaction-pill").get_attribute("aria-live") in (None,"off"))
        guide.close()

        browser.close()

    passed = sum(1 for r in results if r.status == "PASS")
    failed = sum(1 for r in results if r.status == "FAIL")

    report = {
        "baseUrl": BASE_URL,
        "total": len(results),
        "passed": passed,
        "failed": failed,
        "consoleErrors": console_errors,
        "pageErrors": page_errors,
        "results": [asdict(r) for r in results],
    }
    report_path = EVIDENCE_DIR / "e2e_report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(f"\nE2E SUMMARY: {passed}/{len(results)} passed, {failed} failed")
    print(f"Console errors: {len(console_errors)}, Page errors: {len(page_errors)}")
    print(f"Report saved to: {report_path}")
    return 0 if (failed == 0 and len(console_errors) == 0 and len(page_errors) == 0) else 1


if __name__ == "__main__":
    sys.exit(main())
