"""Compare browser pathways, cancellation and attainable workload sizes."""

import os
from pathlib import Path
import time
from playwright.sync_api import sync_playwright

out = Path("test-results/transmission")
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv("CHROME_PATH", "/usr/bin/chromium"), args=["--disable-webgl"]
    )
    p = browser.new_page(
        viewport={"width": 375, "height": 812}, reduced_motion="reduce", forced_colors="active"
    )
    p.set_default_timeout(30000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.add_init_script("window.Worker=undefined")
    p.goto(os.getenv("PALIMPSEST_URL", "http://127.0.0.1:4173"))
    p.locator('[data-nav="view:culture"]').evaluate("x=>x.click()")
    lab = p.locator("#view-culture")
    form = lab.locator("form")
    for study in lab.locator("[data-protocol]").evaluate_all("xs=>xs.map(x=>x.dataset.protocol)"):
        lab.locator('[data-protocol="' + study + '"]').press("Enter")
        ms = form.evaluate(
            "f=>{const t=performance.now();f.requestSubmit();return performance.now()-t}"
        )
        assert ms < 200
        with p.expect_download() as event:
            lab.locator("#cl-export").click()
        assert event.value.path().read_bytes() == (out / (study + ".json")).read_bytes(), study
        assert lab.evaluate("x=>x.scrollWidth<=x.clientWidth+1"), study
        print("PASS fallback", study, flush=True)
    lab.locator('[data-protocol="analog"]').click()
    assert form.evaluate("""f=>{f.requestSubmit();f.querySelector('#cl-stop').click();
        return !f.querySelector('[type=submit]').disabled}""")
    p.evaluate("""window.Worker=class {
        constructor(){setTimeout(()=>this.onerror?.(new Event('error')),30)}
        terminate(){}
    };true""")
    lab.locator('[data-protocol="practice"]').click()
    form.evaluate("f=>{f.requestSubmit();f.requestSubmit()}")
    lab.locator("#cl-export").wait_for()
    assert "Matched practice" in lab.locator("#cl-output").inner_text()
    p.evaluate("window.Worker=undefined")
    for n, rounds in [(3, 800), (20, 10000)]:
        lab.locator("#protocol [name=trials]").fill(str(n))
        lab.locator("#protocol [name=rounds]").fill(str(rounds))
        assert not lab.locator("#cl-export").count()
        start = time.monotonic()
        elapsed = form.evaluate(
            "f=>{const t=performance.now();f.requestSubmit();return performance.now()-t}"
        )
        with p.expect_download() as event:
            lab.locator("#cl-export").click()
        print(
            "practice fallback",
            n,
            rounds,
            "submit ms",
            elapsed,
            "wall seconds",
            round(time.monotonic() - start, 3),
            "heap bytes",
            p.evaluate("performance.memory.usedJSHeapSize"),
            "export bytes",
            event.value.path().stat().st_size,
        )
    assert not errors, errors
    browser.close()
