"""Independent production checks. Run alongside the Vite preview on port 4173."""
import csv
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = os.getenv("PALIMPSEST_URL", "http://127.0.0.1:4173/")
report = {}
output = Path("test-results/scenarios")
output.mkdir(parents=True, exist_ok=True)


def configure(page, **edits):
    for key, value in edits.items():
        field = page.locator("#insp-" + key.replace("_", "-"))
        if isinstance(value, str):
            field.select_option(value)
        else:
            field.fill(str(value))
    page.click("#btn-insp-apply")
    page.wait_for_function("() => document.querySelector('#transport-step-curr').textContent === '0'")


def finish(page):
    page.click("#btn-transport-complete")
    page.wait_for_selector("#btn-done-json")


def download(page, selector):
    with page.expect_download() as event:
        page.locator(selector).first.click()
    return Path(event.value.path()).read_text()


def storage(page):
    return page.evaluate("JSON.parse(localStorage.getItem('palimpsest.results.v1') || '[]')")


def same_seed(page):
    configure(page, train=80, gens=2, eval=40, states=3)
    finish(page)
    page.click("#btn-transport-restart")
    page.wait_for_selector("#btn-insp-apply:visible")
    configure(page, states=5)
    finish(page)
    assert json.loads(download(page, "#btn-done-json"))["config"]["numStates"] == 5
    page.reload()
    page.wait_for_selector("#btn-home-demo")
    saved = [e["config"]["numStates"] for e in storage(page)]
    assert saved == [5, 3], f"Expected both target counts [5, 3] after reload, found {saved}"


def fixed(page):
    configure(page, states=8, symbols=2, arch="fixed_optimal_policy", gens=1, train=40, eval=4000)
    page.click("#btn-transport-step")
    page.wait_for_selector("#btn-quick-sender")
    explanation = page.inner_text("#inspector-body")
    finish(page)
    g = json.loads(download(page, "#btn-done-json"))["generations"][0]
    assert 0.21 < g["evalAccuracy"] < 0.29
    assert "bijection" not in explanation, f"8 targets, 2 symbols labeled bijection, accuracy {g['evalAccuracy']}"


def intervention(page):
    configure(page, train=80, gens=2, eval=40, arch_exp=0)
    page.click("#btn-transport-step")
    page.get_by_text("Sandbox interventions", exact=True).click()
    page.click("#btn-sb-turn")
    page.wait_for_function("() => document.querySelector('#insp-live-gen')?.textContent.includes('2 / 2')")
    finish(page)
    data = json.loads(download(page, "#btn-done-json"))
    assert data["interventionHistory"][0]["action"] == "force_population_turnover"
    actual = page.inner_text("#transport-step-curr")
    total = page.inner_text("#transport-step-total")
    assert actual == "81"
    assert actual == total, f"Completed with progress {actual}/{total} after forced turnover"


def unpaired(page):
    page.uncheck("#insp-suite-paired")
    configure(page, suite_trials=2, seed=2468, gens=2, train=100, eval=120, arch_mode="single_pass")
    page.click("#btn-insp-run-suite")
    page.wait_for_selector("#exp-contrasts-table")
    page.reload()
    page.click('[data-nav="view:results"]')
    data = json.loads(download(page, "[data-export-json]"))["suiteResult"]
    assert len(data["trials"]) == 12 and len({t["seed"] for t in data["trials"]}) == 12
    assert not data["suiteConfig"]["pairedSeeds"] and data["suiteConfig"]["baseSeed"] == 2468
    rows = list(csv.DictReader(download(page, "[data-export-csv]").splitlines()))
    assert len(rows) == 24 and all(r["paired_seeds"] == "false" for r in rows)
    by_id = {(t['condition'],t['seed'],g['generation']):g for t in data['trials'] for g in t['generations']}
    for row in rows:
        g = by_id[row['condition'],int(row['seed']),int(row['generation'])]
        assert float(row['eval_accuracy']) == g['evalAccuracy']


def single_trial(page):
    configure(page, suite_trials=1, gens=2, train=60, eval=60)
    page.click("#btn-insp-run-suite")
    page.wait_for_selector("#exp-contrasts-table")
    rows = list(csv.DictReader(download(page, "#btn-export-contrasts-csv").splitlines()))
    assert len(rows) == 20 and all(r["n"] == "1" and not r["ci95_low"] and not r["ci95_high"] for r in rows)


def zero_records(page):
    configure(page, condition="partial_deletion", gens=3, train=31, eval=23, arch_cap=10,
              arch_exp=200, arch_mode="single_pass", **{"del": 0.99})
    finish(page)
    data = json.loads(download(page, "#btn-done-json"))
    assert all(g["archiveExposureApplied"] == 0 for g in data["generations"])
    assert page.inner_text("#transport-step-curr") == page.inner_text("#transport-step-total") == "93"


def large_suite(page):
    configure(page, gens=12, train=200, eval=80, suite_trials=12)
    page.click("#btn-insp-run-suite")
    page.wait_for_selector("#exp-contrasts-table", timeout=60000)
    page.click('[data-nav="view:results"]')
    bundle = json.loads(download(page, "[data-export-json]"))
    assert len(bundle["suiteResult"]["trials"]) == 72
    page.reload()
    page.wait_for_selector("#btn-home-demo")
    assert storage(page), f"72 trials completed, export available, no saved results after reload ({len(json.dumps(bundle))} characters)"


def readme(page):
    page.click("#btn-insp-run-suite")
    page.wait_for_selector("#exp-contrasts-table")
    page.click('[data-nav="view:results"]')
    trials = json.loads(download(page, "[data-export-json]"))["suiteResult"]["trials"]
    assert len(trials) == 9
    for condition, expected in [
        ("no_archive", [40.4, 96.0, 16.4]),
        ("authentic_archive", [83.1, 100, 100]),
        ("direct_state_transfer", [83.1, 100, 100]),
    ]:
        group = [t for t in trials if t["condition"] == condition]
        assert len(group) == 3
        founder, successor, _ = next(t["generations"] for t in group if t["seed"] == 3874557823)
        assert founder["evalAccuracy"] == successor["evalAccuracy"] == 1
        assert successor["compatibilityWithPrev"] == int(condition != "no_archive")
        post = [g for t in group for g in t["generations"][1:]]
        actual = [
            sum(g["earlyTrainingAccuracy"] for g in post) / 6,
            sum(t["generations"][-1]["evalAccuracy"] for t in group) / 3,
            sum(g["compatibilityWithPrev"] for g in post) / 6,
        ]
        assert [round(x * 100, 1) for x in actual] == expected, (condition, actual)


with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv("CHROME_PATH", "/usr/bin/chromium"),
                                  args=["--use-angle=swiftshader", "--enable-webgl"])
    for test in (readme, same_seed, fixed, intervention, unpaired, single_trial, zero_records, large_suite):
        page = browser.new_page(viewport={"width": 1280, "height": 800})
        page.set_default_timeout(8000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        try:
            page.goto(URL)
            preset = "ancestral_memory" if test is readme else "custom_lab"
            page.click(f'[data-nav="preset:{preset}"]')
            page.wait_for_selector("#btn-insp-run-suite" if test is readme else "#insp-states")
            test(page)
            report[test.__name__] = "pass"
        except Exception as exc:
            report[test.__name__] = f"{type(exc).__name__}: {exc}"
            page.screenshot(path=output / f"{test.__name__}.png")
        finally:
            if errors:
                report[test.__name__] += str(errors)
            print(test.__name__, report[test.__name__], flush=True)
            page.close()
    browser.close()
(output / "browser.json").write_text(json.dumps(report, indent=2))
raise SystemExit(int(any(result != "pass" for result in report.values())))
