"""Production browser stress probes. Uses isolated profiles and no existing user data."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

out = Path('test-results/review')
out.mkdir(parents=True, exist_ok=True)
report = {}
errors = []


def start(browser):
    page = browser.new_page(viewport={'width': 1440, 'height': 960})
    page.set_default_timeout(15000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(os.getenv('PALIMPSEST_URL', 'http://127.0.0.1:4173/'))
    page.click('[data-nav="preset:custom_lab"]')
    page.wait_for_selector('#insp-states')
    return page


def edit(page, **fields):
    for k, value in fields.items():
        page.fill('#insp-'+k.replace('_', '-'), str(value))


def export(page, selector):
    with page.expect_download() as event:
        page.locator(selector).first.click()
    return json.loads(Path(event.value.path()).read_text())


def storage(browser):
    p = start(browser)
    edit(p, suite_trials=25, states=8, symbols=8, gens=20, train=800, eval=20)
    p.click('#btn-insp-run-suite')
    p.wait_for_selector('#exp-contrasts-table', timeout=120000)
    p.click('[data-nav="view:results"]')
    data = export(p, '[data-export-json]')['suiteResult']
    assert len(data['trials']) == 150
    p.wait_for_selector('#storage-notice', state='hidden')
    report['large'] = dict(trials=len(data['trials']),
                           chars=len(json.dumps(data, separators=(',', ':'))))
    p.screenshot(path=out/'library.png')
    p.reload()
    p.wait_for_selector('#btn-home-demo')
    p.click('[data-nav="view:results"]')
    restored = export(p, '[data-export-json]')['suiteResult']
    report['large']['reloaded'] = restored == data
    assert restored == data, 'Restored suite differs from original export'
    p.click('#btn-top-settings')
    p.click('#btn-clear-results')
    p.wait_for_selector('#storage-notice', state='hidden')
    p.reload()
    p.wait_for_selector('#btn-home-demo')
    p.click('[data-nav="view:results"]')
    assert p.locator('[data-export-json]').count() == 0
    print(report['large'], flush=True)
    p.close()


def denied_storage(browser):
    p = start(browser)
    p.evaluate("""() => {
        const write = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
            if (key === 'palimpsest.results.v1') throw new DOMException('Full','QuotaExceededError');
            return write.call(this, key, value);
        };
        indexedDB.open = () => { throw new DOMException('Denied', 'SecurityError'); };
    }""")
    edit(p, gens=2, train=100, eval=50)
    p.click('#btn-insp-apply')
    p.click('#btn-transport-complete')
    p.wait_for_selector('#storage-notice:has-text("could not be saved")')
    p.click('[data-nav="view:results"]')
    assert len(export(p, '[data-export-json]')['generations']) == 2
    report['denied_storage'] = 'warning and export verified'
    p.close()


def single_pass(browser):
    p = start(browser)
    edit(p, gens=2, train=100, eval=50, arch_cap=100, arch_exp=100)
    p.select_option('#insp-arch-mode', 'single_pass')
    p.click('#btn-insp-apply')
    p.click('#btn-transport-nextgen')
    p.wait_for_function("() => document.querySelector('#transport-step-curr').textContent==='100'")
    for i in range(10):
        p.click('#btn-transport-step')
        p.wait_for_function(f"() => document.querySelector('#transport-step-curr').textContent==='{101+i}'")
    p.get_by_text('Sandbox interventions', exact=True).click()
    p.click('#btn-sb-del')
    p.click('#btn-transport-complete')
    result = export(p, '#btn-done-json')
    assert result['interventionHistory'][0]['action']=='delete_archive_fraction'
    g=result['generations'][1]
    report['single_pass']={k:g[k] for k in ['archiveExposureApplied','uniqueArchiveRecordsExposed','archiveReplayFactor']}
    print(report['single_pass'],flush=True)
    p.close()


def invalid(browser):
    p=start(browser)
    failures=[]
    for key,value in [('seed',0),('seed',4294967296),('states',2.5),('senders',0),
                      ('symbols',9),('train',-5),('arch-exp',4001),('eval',''),('gens',21),
                      ('lr',0),('arch-lr',1.1),('suite-trials',0),('suite-trials',26)]:
        field=p.locator('#insp-'+key)
        old=field.input_value()
        field.fill(str(value))
        p.click('#btn-insp-run-suite' if key=='suite-trials' else '#btn-insp-apply')
        if not p.locator('.field-error:not([hidden])').count():
            failures.append([key,value])
        field.fill(old)
    report['invalid']={'tested':13,'missing_errors':failures}
    print(report['invalid'],flush=True)
    p.close()


def turnover(browser):
    p = start(browser)
    edit(p, seed=383, gens=6, senders=1, receivers=1, train=800, eval=3000,
         arch_cap=200, arch_exp=20, lr=.2, arch_lr=.2)
    p.select_option('#insp-arch-mode', 'single_pass')
    p.select_option('#insp-mode', 'locked_experiment')
    p.click('#btn-insp-apply')
    p.click('#btn-transport-complete')
    data = export(p, '#btn-done-json')
    assert data['mode'] == 'locked_experiment' and not data['interventionHistory']
    assert not data['rawObservationsTruncated']
    assert len(data['rawObservations']) == 40800
    codes = []
    for i, g in enumerate(data['generations']):
        rows = [e for e in data['rawObservations'] if e['generation'] == i
                and e['phase'] == 'evaluation' and not e['ablated']]
        assert len(rows) == 3000
        assert all(e['targetState'] == e['receiverGuess'] for e in rows)
        messages = {t: {e['transmittedSymbol'] for e in rows if e['targetState']==t} for t in range(4)}
        assert all(len(ms)==1 for ms in messages.values())
        code = [next(iter(ms)) for ms in messages.values()]
        assert sorted(code) == list(range(4)) and code == g['senderModalSymbols']
        if i:
            for field, peer in [('compatibilityWithPrev',codes[-1]), ('compatibilityWithFounder',codes[0])]:
                assert sum(x==y for x,y in zip(code,peer))/4 == g[field]
        codes.append(code)
    assert codes == [[2,3,1,0]] + [[1,0,2,3]]*5
    report['turnover'] = codes
    (out/'seed383.json').write_text(json.dumps(data,separators=(',',':')))
    print('seed 383 verified', codes, flush=True)
    p.close()


with sync_playwright() as api:
    browser=api.chromium.launch(executable_path=os.getenv('CHROME_PATH','/usr/bin/chromium'),
                                args=['--use-angle=swiftshader','--enable-webgl'])
    for case in [denied_storage, turnover, storage, invalid, single_pass]:
        try:
            case(browser)
        except Exception as e:
            errors.append(f'{case.__name__}: {e}')
            print(errors[-1],flush=True)
    browser.close()
report['errors']=errors
(out/'browser.json').write_text(json.dumps(report,indent=2))
raise SystemExit(int(bool(errors or report['invalid']['missing_errors'] or not report['large']['reloaded']
                          or report['single_pass']['archiveReplayFactor'] != 1)))
