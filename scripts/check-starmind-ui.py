"""Exercise the assembled capacity study and its exports at both workbench widths."""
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
    page.goto(base + '/?reference=starmind', wait_until='domcontentloaded', timeout=90000)
    root = page.locator('#starmind-host')
    root.get_by_text('Can AI1 sustain 175 kW?', exact=True).wait_for(timeout=180000)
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
        assert text in root.inner_text(), (text, root.inner_text()[:600])

    check('71.7 kW')
    if width > 950:
        assert root.locator('picture img').evaluate('async image => { await image.decode(); return image.naturalWidth>0 }')
    inspect('opening')
    click('160 m² total')
    check('48.1 kW')
    click('Isolate loop A')
    check('34.9 kW')
    check('Unavailable')
    click('Year 5 eclipse')
    check('35.6 min eclipse')
    start = monotonic()
    click('Larger passages & panels')
    check('183.2 kW')
    print(width, 'trial seconds', round(monotonic() - start, 3), flush=True)
    click('Restore baseline')
    for name, text in [('Peak duty', '13.8%'), ('Cooling', '315.0 K'),
                       ('Rack & power', 'P-PAY-1'), ('Routing', 'Loop 1 return'),
                       ('Deployment', '6.47 m'), ('Basis & sources', 'Kyber Galaxy'),
                       ('Capacity', 'Cooling redundancy')]:
        click(name)
        check(text)
        if name == 'Rack & power':
            root.locator('[data-sm-number="99"]').click()
            check('P-PAY-99')
            root.locator('[data-sm-tray]').select_option('128')
            check('D-WORKER-128')
        if name == 'Routing':
            root.locator('[data-sm-group]').select_option('payload')
            check('45 mm withdrawal')
            root.locator('[data-sm-group]').select_option('array')
            check('P-SA-')
        inspect(name.split()[0])
    root.locator('[data-sm-design="56,2"]').click()
    check('183.2 kW')
    click('Restore baseline')
    root.locator('[data-sm-area=total]').click()
    check('48.1 kW')
    root.locator('[data-sm-loop=lostB]').click()
    check('64 trays')
    root.locator('summary').first.click()
    for key, value in [('state', 'both'), ('area', 'planform'), ('spines', '4'), ('acceleration', '0.1')]:
        root.locator(f'select[name={key}]').select_option(value)
    check('Unavailable')
    with page.expect_download() as capture:
        click('Export JSON')
    result = json.loads(capture.value.path().read_text())
    assert result['trial']['settings']['spines'] == 4
    assert result['baseline']['settings']['spines'] == 0
    assert result['plant']['vehicle'] == 'VEH-ACCF3946'
    assert len(result['plant']['audit']['rows']) == 521
    click('Restore baseline')
    check('71.7 kW')
    if width > 950:
        page.locator('button.navitem[data-page=starcatcher]').click()
        page.get_by_text('What does heat lift cost?', exact=True).wait_for()
        start = monotonic()
        page.locator('button.navitem[data-page=starmind]').click()
        root.get_by_text('Can AI1 sustain 175 kW?', exact=True).wait_for()
        check('71.7 kW')
        print('Return seconds', round(monotonic() - start, 3), flush=True)
    assert not errors, errors
    context.close()
    print(width, 'PASS controls, details, circuit lookup, JSON and baseline', flush=True)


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
