"""Run against a production preview. Each case gets a fresh browser context."""
import csv
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = os.getenv('PALIMPSEST_URL', 'http://127.0.0.1:4173/')
NAV = '[data-nav="preset:custom_lab"]'


def start(ctx, seed, mode="sandbox"):
    p = ctx.new_page()
    p.goto(URL)
    p.click(NAV)
    for key, value in dict(seed=seed, gens=2, train=100, eval=50).items():
        p.fill('#insp-' + key, str(value))
    p.select_option('#insp-mode', mode)
    p.click('#btn-insp-apply')
    p.wait_for_selector('#btn-transport-complete:enabled')
    return p


def finish(p):
    p.click('#btn-transport-complete')
    p.wait_for_selector('#btn-done-json')


def tabs(ctx):
    a, b = start(ctx, 17), start(ctx, 19)
    finish(a)
    finish(b)
    a.reload()
    a.click('[data-nav="view:results"]')
    a.wait_for_selector('[data-export-json]')
    count = a.locator('[data-export-json]').count()
    assert count == 2, f'{count} of 2 library entries survived'


def csv_identity(ctx):
    p = start(ctx, 17, 'locked_experiment')
    p.fill('#insp-suite-trials', '2')
    p.click('#btn-insp-run-suite')
    p.wait_for_selector('#exp-contrasts-table')
    finish(p)
    with p.expect_download() as event:
        p.click('#btn-done-csv')
    with Path(event.value.path()).open() as stream:
        rows = list(csv.DictReader(stream))
    seeds = sorted(set(row['seed'] for row in rows))
    assert seeds == ['17'], (event.value.suggested_filename, len(rows), seeds)


def responsiveness(ctx):
    p = ctx.new_page()
    p.goto(URL)
    p.click('[data-nav="view:culture"]')
    lab = p.locator('#view-culture')
    lab.locator('[data-study="school"]').click()
    lab.locator('[name="trials"]').fill('100')
    lab.locator('[name="rounds"]').fill('4000')
    # Only synchronous handler time. A worker implementation may return immediately.
    ms = lab.locator('form').evaluate("""f=>{
        if(!f.checkValidity()) throw Error('invalid fixture');
        const t=performance.now(); f.requestSubmit(); return performance.now()-t;
    }""")
    lab.locator('#cl-export').wait_for()
    assert ms < 200, f'submit blocked for {ms:.0f} ms (audit budget 200 ms)'


def narrow(ctx):
    p = ctx.new_page()
    p.set_viewport_size(dict(width=375, height=812))
    p.goto(URL)
    button = p.locator('#btn-home-demo')
    button.focus()
    assert button.evaluate("""b=>{const r=b.getBoundingClientRect();
      return document.activeElement===b && r.left>=0 && r.right<=innerWidth &&
      r.top>=0 && r.bottom<=innerHeight}"""), button.bounding_box()
    button.press('Enter')
    p.wait_for_selector('#view-experiment:not([hidden])')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROME_PATH','/usr/bin/chromium'),
                                 args=['--use-angle=swiftshader','--enable-webgl'])
    failures = 0
    for case in [tabs, csv_identity, responsiveness, narrow]:
        ctx = browser.new_context(viewport=dict(width=1440, height=960))
        ctx.set_default_timeout(10000)
        try:
            case(ctx)
            print('PASS', case.__name__, flush=True)
        except Exception as error:
            failures += 1
            print('FAIL', case.__name__, str(error), flush=True)
        finally:
            ctx.close()
    browser.close()
    raise SystemExit(int(bool(failures)))
