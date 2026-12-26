"""Production UI to export, headless replay and independent directional audit."""

import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

out = Path("test-results/transmission")
out.mkdir(exist_ok=True, parents=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv("CHROME_PATH", "/usr/bin/chromium"),
        args=["--use-angle=swiftshader"],
    )
    page = browser.new_page(viewport=dict(width=1600, height=2100))
    page.set_default_timeout(15000)
    page.goto(os.getenv("PALIMPSEST_URL", "http://127.0.0.1:4173"))
    page.click('[data-nav="view:culture"]')
    lab = page.locator("#view-culture")
    studies = lab.locator("[data-protocol]").evaluate_all("xs=>xs.map(x=>x.dataset.protocol)")
    assert set(studies) == set(
        "practice lastWord falseDictionary interpreter confluence rosetta bargain ratchet repair analog".split()
    )
    for study in studies:
        lab.locator(f'[data-protocol="{study}"]').press("Enter")
        lab.locator("button[type=submit]").press("Enter")
        lab.locator("#cl-trial").select_option("1")
        lab.locator("#tx-branch").select_option("1")
        if study == "lastWord":
            lab.locator("#cl-output").screenshot(path=str(out / "lastWord.png"))
        with page.expect_download() as event:
            lab.locator("#cl-export").click()
        path = out / (study + ".json")
        event.value.save_as(path)
        for cmd in [
            ["node", "tests/engine/replay-transmission.mjs"],
            ["python3", "tests/audit/transmission.py"],
        ]:
            subprocess.run([*cmd, path], check=True)
        print(study, path.stat().st_size, flush=True)
    browser.close()
