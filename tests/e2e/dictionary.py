"""Exercise a real turnover and audit each exported transition."""

import os
import subprocess
import json
import math
from pathlib import Path
from playwright.sync_api import sync_playwright

out = Path("test-results/transmission")
out.mkdir(exist_ok=True, parents=True)


def score(a, b):
    return math.fsum(
        v * b["read"][m][t] / len(a["send"])
        for t, row in enumerate(a["send"])
        for m, v in enumerate(row)
    )


with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv("CHROME_PATH", "/usr/bin/chromium"), args=["--disable-webgl"]
    )
    p = browser.new_page(viewport=dict(width=1560, height=1680))
    p.set_default_timeout(8000)
    p.goto(os.getenv("PALIMPSEST_URL", "http://127.0.0.1:4173"))
    p.click('[data-nav="preset:custom_lab"]')
    p.fill("#insp-gens", "4")
    p.click("#btn-insp-apply")
    p.click("#btn-transport-complete")
    p.wait_for_selector("#btn-done-json")
    for panel in ["results", "genealogy"]:
        p.click("#tab-" + panel)
        p.click("#subpanel-" + panel + " [data-dictionary]")
        p.wait_for_selector("#dictionary table")
    box = p.locator("#dictionary")
    box.locator("select").first.select_option(index=1)
    box.locator("table button").nth(5).press("Enter")
    box.locator("input").first.fill("0.8")
    box.locator("input").first.press("Tab")
    box.screenshot(path=str(out / "dictionary.png"))
    with p.expect_download() as event:
        box.get_by_text("Export dictionary").click()
    event.value.save_as(out / "dictionary.json")
    subprocess.run(
        ["node", "tests/engine/replay-transmission.mjs", out / "dictionary.json"], check=True
    )
    report = json.loads((out / "dictionary.json").read_text())
    assert report["settings"]["threshold"] == 0.8
    pages = report["pages"]
    assert len(pages) == 4 and report["cross"][0]["parentOut"] is None
    for i, x in enumerate(pages):
        assert sum(map(sum, x["counts"])) == report["config"]["trainingStepsPerGen"]
        s = report["cross"][i]
        assert abs(s["internal"] - score(x, x)) < 1e-10
        assert abs(s["founderIn"] - score(pages[0], x)) < 1e-10
        assert abs(s["founderOut"] - score(x, pages[0])) < 1e-10
        if i:
            assert abs(s["parentIn"] - score(pages[i - 1], x)) < 1e-10
            assert abs(s["parentOut"] - score(x, pages[i - 1])) < 1e-10
    print("PASS dictionary, four generations without WebGL")
    browser.close()
