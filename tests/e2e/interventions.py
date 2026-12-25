"""Check production intervention downloads, visible scores and corrupt evidence."""
import json
import os
import subprocess
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from audit_interventions import audit

out = Path('test-results/interventions')
out.mkdir(parents=True, exist_ok=True)
errors = []


def verify_cells(row, values):
    cells = row.locator('td').all_inner_texts()
    assert cells[0] == values['label']
    fields = ['score', 'delta', 'sd'] + [k for k in ['optimal', 'after'] if values[k] is not None]
    assert len(cells) == 1 + len(fields)
    for actual, key in zip(cells[1:], fields):
        if values[key] is None:
            assert actual == '—'
        else:
            assert abs(float(actual.split()[0].rstrip('%')) - 100*values[key]) <= .005001


def reject_changes(data):
    trial = data['trials'][0]
    for obj, key in [(trial, 'baseline'), (trial['policies'][0]['send'][0], 0),
                     (trial['branches'][1], 'score'), (data['summary'][1], 'sd'),
                     (data['summary'][0], 'delta')]:
        old = obj[key]
        obj[key] = old + .01
        try:
            audit(data)
        except ValueError:
            pass
        else:
            raise AssertionError(f'Missed altered {key}')
        obj[key] = old


with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=os.getenv('CHROME_PATH', '/usr/bin/chromium'),
                                  args=['--use-angle=swiftshader', '--enable-webgl'])
    page = browser.new_page(viewport={'width': 1500, 'height': 1080})
    page.set_default_timeout(10000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(os.getenv('PALIMPSEST_URL', 'http://127.0.0.1:4173/'))
    page.click('[data-nav="view:culture"]')
    lab = page.locator('#view-culture')
    for study, symbols in [('channel', 4), ('channel', 2), ('ritual', 4), ('resume', 4)]:
        lab.locator(f'[data-study="{study}"]').click()
        if study == 'channel':
            lab.locator('[name=symbols]').select_option(str(symbols))
        assert lab.locator('[name=interval]').is_visible() == (study == 'resume')
        lab.locator('button[type=submit]').click()
        lab.locator('#cl-trial').select_option('19')
        with page.expect_download() as event:
            lab.locator('#cl-export').click()
        path = out / f'{study}-{symbols}.json'
        event.value.save_as(path)
        data = json.loads(path.read_text())
        assert data['design']['study'] == study and data['design']['symbols'] == symbols
        audit(data)
        rows = lab.locator('#cl-output table').first.locator('tbody tr').all()
        assert len(rows) == len(data['summary'])
        for row, values in zip(rows, data['summary']):
            verify_cells(row, values)
        detail = lab.locator('#cl-detail tr').nth(1).locator('td').nth(1)
        assert abs(float(detail.inner_text()[:-1])-100*data['trials'][19]['branches'][1]['score']) <= .005001
        subprocess.run(['node', 'tests/engine/replay-culture.mjs', path], check=True)
        reject_changes(data)
        page.screenshot(path=path.with_suffix('.png'))
        lab.locator('[name=trials]').fill('1')
        assert lab.locator('#cl-export').count() == 0
        lab.locator('button[type=submit]').click()
        assert lab.locator('#cl-output tbody tr').first.locator('td').nth(3).inner_text() == '—'
        lab.locator('[name=trials]').fill('20')
    browser.close()
assert not errors, errors
