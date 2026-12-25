"""Exercise the production UI and independently recompute its actual downloads."""
import json
from copy import deepcopy
import os
import subprocess
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

out = Path("test-results/culture")
out.mkdir(parents=True, exist_ok=True)
errors = []
with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv("CHROME_PATH", "/usr/bin/chromium"),
                                  args=["--use-angle=swiftshader", "--enable-webgl"])
    page = browser.new_page(viewport={"width": 1440, "height": 960})
    page.set_default_timeout(10000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(os.getenv("PALIMPSEST_URL", "http://127.0.0.1:4173/"))
    page.click('[data-nav="view:culture"]')
    lab = page.locator("#view-culture")
    for study in ("daughter", "school", "museum"):
        lab.locator(f'[data-study="{study}"]').click()
        lab.locator('[name="trials"]').fill("20")
        lab.locator('button[type="submit"]').click()
        lab.locator("#cl-trial").select_option("19")
        with page.expect_download() as event:
            lab.locator("#cl-export").click()
        file = out / f"{study}.json"
        event.value.save_as(file)
        data = json.loads(file.read_text())
        assert data["design"]["study"] == study
        rows = lab.locator("#cl-output table").first.locator("tbody tr")
        assert rows.count() == len(data["summary"])
        for row, values in zip(rows.all(), data["summary"]):
            cells = row.locator("td").all_inner_texts()
            assert cells[0] == values["label"]
            for value, key in zip(cells[2:6], ("before", "after", "internal", "descendant")):
                assert abs(float(value.rstrip("%")) - 100 * values[key]) <= 0.050001
        assert lab.locator("#cl-detail td").first.inner_text() == data["trials"][19]["branches"][0]["label"]
        page.screenshot(path=out / f"{study}.png")
        lab.locator('[name="trials"]').fill("0")
        assert lab.locator("#cl-export").count() == 0
        assert not lab.locator("form").evaluate("f => f.checkValidity()")
        subprocess.run([sys.executable, "tests/audit_culture.py", file], check=True)
        subprocess.run(["node", "tests/engine/replay-culture.mjs", file], check=True)
        # Tests for the tests. Each modified file must fail arithmetic verification.
        for key in ("mean", "policy", "sd", "next", "practice"):
            changed = deepcopy(data)
            item = changed["trials"][0]["branches"][1]
            if key == "mean":
                changed["summary"][1]["before"] += 0.01
            elif key == "policy":
                item["before"]["student"]["send"][0][0][0] += 0.01
            elif key == "sd":
                changed["summary"][1]["sd"] += 0.01
            elif key == "next":
                item["descendant"]["internal"] += 0.01
            else:
                first = item["practice"][0]
                first["target"] = (first["target"] + 1) % 4
            corrupt = out / "modified.json"
            corrupt.write_text(json.dumps(changed))
            failed = subprocess.run([sys.executable, "tests/audit_culture.py", corrupt], capture_output=True)
            assert failed.returncode and b"ValueError" in failed.stderr, key
        changed = deepcopy(data)
        changed["design"]["seed"] += 1
        corrupt.write_text(json.dumps(changed))
        failed = subprocess.run(["node", "tests/engine/replay-culture.mjs", corrupt], capture_output=True)
        assert failed.returncode and b"Replay mismatch" in failed.stderr
        corrupt.unlink()
        print(study, "rejected six altered exports")
    browser.close()
assert not errors, errors
