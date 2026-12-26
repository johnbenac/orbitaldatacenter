"""Exercise the assembled Orbital study and its exports at both workbench widths."""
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
    page.goto(base + '/?reference=orbital', wait_until='domcontentloaded', timeout=90000)
    root = page.locator('#orbital-host')
    root.get_by_text('How much compute can 100 kW of solar support?', exact=True).wait_for(timeout=180000)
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

    def choose(key, value):
        root.locator(f'select[name="{key}"]').select_option(value)

    def export(vehicle, other):
        with page.expect_download() as capture:
            click('Export JSON')
        body = capture.value.path().read_text()
        result = json.loads(body)
        assert result['plant']['vehicle'] == vehicle and other not in body
        return result

    check('5,125 kg')
    check('35.0 kW')
    inspect('opening')
    if width > 950:
        assert root.locator('picture img').evaluate('async image => { await image.decode(); return image.naturalWidth>0 }')
    click('Year 5 eclipse')
    check('Outside limits')
    click('250 kW IT trial')
    check('Tray feed')
    click('Rack & bus')
    check('199 mm')
    click('Bay 2')
    click('Tray 19')
    check('P-PAY-19')
    inspect('rack')
    click('Physical routes')
    check('44 controlled')
    check('9 section findings')
    inspect('routes')
    click('Deployment')
    slider = root.locator('[data-motion]')
    slider.press('Home')
    check('Hold full load')
    inspect('folded')
    slider.press('End')
    check('All locked')
    inspect('deployed')
    click('Evidence')
    check('April render')
    original = export('VEH-88B39F8F', 'VEH-BFE78069')
    assert original['trialResult']['settings']['target'] == 250
    assert original['baseline']['settings']['target'] == 35
    click('Power & cooling')
    start = monotonic()
    click('September · Reflex')
    check('78.2 kW')
    print(width, 'switch seconds', round(monotonic()-start, 3), flush=True)
    check('13.3%')
    inspect('reflex')
    choose('mode', 'bus')
    check('231.0 kW')
    choose('mode', 'array')
    check('Solar input · Pump flow')
    choose('target', '100')
    check('100.0 kW')
    choose('age', '3')
    choose('beta', '60')
    choose('faces', '1')
    choose('duty', '0.5')
    click('June 2026')
    check('Tray feed')
    click('Reset revision')
    check('Power and cooling support')
    click('September · Reflex')
    check('year 3')
    other = export('VEH-BFE78069', 'VEH-88B39F8F')
    assert other['trialResult']['settings'] == dict(mode='custom', target=100, age=3, duty=.5, beta=60, faces=1)
    click('Reset revision')
    click('Continuous IT')
    check('Pump flow · Radiators')
    click('Rack & bus')
    click('Bay 6')
    check('Empty bay')
    click('Bay 4')
    click('Tray 128')
    check('P-PAY-128')
    inspect('rack128')
    click('Physical routes')
    check('12 section findings')
    assert root.get_by_text('Loop 2 return aft supported internal pipe').count() == 1
    click('Deployment')
    root.locator('[data-motion]').press('Home')
    check('Hold full load')
    root.locator('[data-motion]').press('End')
    check('All locked')
    inspect('reflex-deployed')
    click('Evolution')
    check('Same continuous IT request')
    inspect('evolution')
    click('Evidence')
    check('Reflex leads')
    inspect('sources')
    if width > 950:
        page.locator('button.navitem[data-page=starcloud]').click()
        page.get_by_text('Can 235 kW fit in two tonnes?', exact=True).wait_for()
        start = monotonic()
        page.locator('button.navitem[data-page=orbital]').click()
        root.get_by_text('How much compute can 100 kW of solar support?', exact=True).wait_for()
        print('Return seconds', round(monotonic()-start, 3), flush=True)
    page.goto(base + '/?reference=orbital&revision=orbital-1-202609', wait_until='domcontentloaded')
    root.get_by_text('What can a 250 kW peak support?', exact=True).wait_for(timeout=40000)
    check('78.2 kW')
    assert not errors, errors
    context.close()
    print(width, 'PASS revision isolation, controls, rack, routing, deployment and export', flush=True)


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
