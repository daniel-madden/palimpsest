"""Compare complete Culture Lab downloads with and without browser workers."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv("CHROME_PATH", "/usr/bin/chromium"),
                                  args=["--use-angle=swiftshader"])
    page = browser.new_page()
    page.set_default_timeout(10000)
    page.goto(os.getenv("PALIMPSEST_URL", "http://127.0.0.1:4173/"))
    page.click('[data-nav="view:culture"]')
    lab = page.locator("#view-culture")
    page.evaluate("window.nativeWorker = Worker; true")

    def compare():
        elapsed = lab.locator("form").evaluate("""f => {
            const start = performance.now();
            f.requestSubmit();
            return performance.now() - start;
        }""")
        assert elapsed < 200, elapsed
        with page.expect_download() as event:
            lab.locator("#cl-export").click()
        return event.value.path().read_bytes()

    for study in ("daughter", "school", "museum", "channel", "ritual", "resume"):
        lab.locator(f'[data-study="{study}"]').click()
        lab.locator('[name="trials"]').fill("100" if study == "school" else "3")
        lab.locator('[name="rounds"]').fill("4000" if study == "school" else "400")
        page.evaluate("""window.Worker = class extends nativeWorker {
            postMessage(...args) { window.sent = true; super.postMessage(...args); }
        }; window.sent = false""")
        expected = compare()
        assert page.evaluate("window.sent"), "Worker never received the study"
        page.evaluate("window.Worker = undefined")
        assert compare() == expected, study
        print("PASS", study)
    page.evaluate("window.Worker = class { terminate() {} }; true")
    assert compare() == expected, "Silent worker startup"
    print("PASS startup timeout")
    browser.close()
