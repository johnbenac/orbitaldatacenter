"""Exercise the assembled Starcloud study and its exports at both workbench widths."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
from time import monotonic

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def verify(browser, base, width, height, evidence):
    context = browser.new_context(viewport=dict(width=width, height=height), is_mobile=width < 500)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)[:160]))
    page.on('response', lambda r: errors.append(f'{r.status} {r.url}') if r.status >= 400 else None)
    page.on('console', lambda m: errors.append(m.text[:180]) if m.type == 'error' else None)
    start = monotonic()
    page.goto(base + '/?reference=starcloud', wait_until='domcontentloaded', timeout=90000)
    root = page.locator('#starcloud-host')
    root.get_by_text('Can 235 kW fit in two tonnes?', exact=True).wait_for(timeout=180000)
    print(width, 'seconds to study', round(monotonic() - start, 2), flush=True)

    def click(name):
        root.get_by_role('button', name=name, exact=True).click(timeout=12000)

    def inspect(name):
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), name
        assert root.evaluate('e => e.scrollWidth <= e.clientWidth + 1'), name
        assert not root.get_by_text('NaN', exact=False).count(), name
        if evidence:
            page.screenshot(path=evidence / f'{width}-{name}.png')

    def check(text):
        assert text in root.inner_text(), (text, errors, root.inner_text()[:1390])

    check('147.0 kW')
    check('22,845 kg')
    check('269.1 kW')
    if width > 950:
        assert root.locator('picture img').evaluate('async image => { await image.decode(); return image.naturalWidth>0 }')
    inspect('opening')
    click('235 kW array')
    check('203.5 kW')
    click('235 kW bus')
    check('213.1 kW')
    click('50% peak duty')
    check('138.8 kW')
    click('Year 5 eclipse')
    check('Power electronics')
    start = monotonic()
    click('Lightweight trial')
    check('14 of 42')
    print(width, 'trial seconds', round(monotonic() - start, 3), flush=True)
    assert root.locator('.cl-grid button.cl-ok').count() == 14
    assert root.locator('.cl-grid').evaluate('e => e.scrollWidth <= e.clientWidth + 1')
    root.locator('.cl-grid').scroll_into_view_if_needed()
    inspect('Densities')
    check('Conditional budget fit')
    root.locator('[data-cloud-cell="2.6,3.6"]').click()
    check('excess')
    click('Restore baseline')
    for name, text in [('Mass trade', '0 of 42'), ('Wing angle', 'Direct / reflected'),
                       ('Deployment', '14 of 14 folds'), ('Flexibility', '81.9'),
                       ('Laser relay', '178.3'), ('Basis & sources', 'October manufacturing'),
                       ('Power balance', '269.1 kW')]:
        click(name)
        check(text)
        if name == 'Mass trade':
            root.get_by_text('All 23 reference mass entries').click()
            check('Dry / launch')
        if name == 'Wing angle':
            root.locator('[data-cloud-angle="90"]').click()
            check('Cannot sustain idle')
            root.locator('[data-cloud-angle="0"]').click()
        if name == 'Deployment':
            slider = root.locator('[data-cloud-time]')
            slider.press('Home')
            check('Hold full load')
            assert root.locator('svg.cl-arms polygon').count() == 19
            inspect('Folded')
            slider.press('End')
            assert root.locator('svg.cl-arms polygon').count() > 40
            check('23.32 m')
            check('All locked')
        if name == 'Flexibility':
            click('At first mode')
            check('25.00×')
            click('20 mHz forcing')
        if name == 'Power balance':
            click('Continuous bus')
            check('213.1 kW')
        inspect(name.split()[0])
    root.get_by_text('Change assumptions', exact=True).click()
    for key, value in [('beta', '0'), ('age', '5'), ('range', '4500'), ('frequency', 'resonance'),
                       ('accel', '0.001'), ('terminals', '1'), ('overlap', '35'), ('technology', 'retained')]:
        root.locator(f'select[name={key}]').select_option(value)
    click('Laser relay')
    check('Range')
    check('0.0 / 0.0 Mbit/s')
    with page.expect_download() as capture:
        click('Export JSON')
    result = json.loads(capture.value.path().read_text())
    assert result['trial']['settings']['range'] == 4500
    assert result['trial']['settings']['boundary'] == 'bus'
    assert result['trial']['optical']['overlapS'] == 0
    assert result['baseline']['settings']['range'] == 2000
    assert result['plant']['vehicle'] == 'VEH-00F09834'
    assert len(result['plant']['arms']['joints']) == 14
    click('Restore baseline')
    check('147.0 kW')
    if width > 950:
        page.locator('button.navitem[data-page=starmind]').click()
        page.get_by_text('Can AI1 sustain 175 kW?', exact=True).wait_for()
        start = monotonic()
        page.locator('button.navitem[data-page=starcloud]').click()
        root.get_by_text('Can 235 kW fit in two tonnes?', exact=True).wait_for()
        check('147.0 kW')
        print('Return seconds', round(monotonic() - start, 3), flush=True)
    assert not errors, errors
    context.close()
    print(width, 'PASS controls, details, mass map, deployment, JSON and baseline', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium')
    parser.add_argument('--evidence', type=Path)
    args = parser.parse_args()
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(ROOT / '.build/public'))) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as manager:
            browser = manager.chromium.launch(executable_path=args.chromium, args=[
                '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
            for width, height in [(1440, 900), (390, 844)]:
                verify(browser, f'http://127.0.0.1:{server.server_port}', width, height, args.evidence)
            browser.close()
        server.shutdown()


if __name__ == '__main__':
    main()
