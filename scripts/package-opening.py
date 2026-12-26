"""Bundle styles in cascade order and refresh the offline workbench inventory.

After changing the model, run node scripts/build-first-day.mjs first.
Run python3 scripts/package-opening.py after changing styles or regenerating the day.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import runpy
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
STYLES = """
style.css work-feedback.css startup-illustrations.css mission.css lifecycle.css
subsystem-diagrams.css matrix.css launch-fleet.css ai-purpose.css reference-centers-ui.css
reference-illustrations.css purpose-studies.css domain-analysis.css architecture.css
mission-baseline.css pdr-assessment.css equipment-list.css parts-ui.css
test-facilities.css thermal-engineering.css electrical-engineering.css
part-verification.css scene-part-menu.css material-library.css deployment-view.css
flight-attitude.css attitude-engineering.css launch-director.css bay-view.css
bay-annotations.css ground-processing.css pad-systems-ui.css choice-cues.css
field-guide.css flight-software.css timeline-view.css terminal-console.css
comm-test-console.css comm-rehearsal.css workspace-layout.css capture-ui.css
routing-inspector.css maturity.css physical.css resource.css redwire-benchmark.css starcatcher-benchmark.css starmind.css starcloud.css orbital.css
""".split()
BUNDLE = re.compile(r'workbench-[0-9a-f]{16}\.css')
RECORD = re.compile(r'redwire-day-[0-9a-f]{16}\.bin')


# These modules must agree between a returning browser tab and its workers.
# Capture files have unchanged geometry and are still loaded on demand.
CONFIGURATION_MODULES = """
app.js craft-family.js design-contract.js design-inputs.js electrical-architecture.js
exports.js first-day-record.js installed-harness-mass.js redwire-harness-takeoff.js
reference-centers-ui.js scene.js spacecraft-architecture.js starcatcher-harness-takeoff.js
starcatcher-power-routing.js starmind-construction-cache.js
matrix-ui.js workspaces.js field-guide.js maturity-model.js maturity-ui.js equipment-list.js
physical-closure.js physical-ui.js physical-worker.js physical-assembly.js
model.js resource-flows.js resource-closure.js resource-ui.js
orbital-study.js orbital-plants.js orbital-ui.js
starcloud-study.js starcloud-plant.js starcloud-ui.js starcloud-installation.js
starmind-study.js starmind-plant.js starmind-ui.js starmind-installation.js
starcatcher-audit.js starcatcher-benchmark.js starcatcher-benchmark-ui.js starcatcher-installation.js
passive-panel.js redwire-benchmark.js redwire-benchmark-ui.js redwire-benchmark-worker.js
""".split()


def package(check):
    parts = [(DIST / name).read_bytes() for name in STYLES]
    bundle = b'\n'.join(parts)
    if re.search(rb'@(?:import|charset|namespace)\b', bundle, re.I):
        raise ValueError('File-level CSS directives need separate stylesheets')
    name = 'workbench-' + hashlib.sha256(bundle).hexdigest()[:16] + '.css'
    html = (DIST / 'index.html').read_text()
    link = '<link rel="stylesheet" href="./' + name + '">'
    tag = r'<link rel="stylesheet" href="\./workbench-[0-9a-f]{16}\.css">'
    if len(re.findall(tag, html)) != 1:
        raise ValueError('Expected one workbench stylesheet link')
    index = re.sub(tag, link, html)
    fingerprint = hashlib.sha256()
    for module in ['bootstrap.js', *CONFIGURATION_MODULES]:
        fingerprint.update(module.encode() + b'\0' + (DIST / module).read_bytes() + b'\0')
    url = './bootstrap.js?v=' + fingerprint.hexdigest()[:16]
    preload = r'<link rel="modulepreload" href="\./bootstrap\.js\?v=[a-f0-9]+">'
    entry = r'<script id="workbench-entry" type="module" src="\./bootstrap\.js\?v=[a-f0-9]+" data-refresh="[^"]*"></script>'
    if len(re.findall(preload, index)) != 1 or len(re.findall(entry, index)) != 1:
        raise ValueError('Expected one workbench bootstrap and its matching preload')
    index = re.sub(preload, f'<link rel="modulepreload" href="{url}">', index)
    modules = ' '.join(CONFIGURATION_MODULES)
    index = re.sub(entry, f'<script id="workbench-entry" type="module" src="{url}" '
                   f'data-refresh="{modules}"></script>', index)
    records = [p.name for p in DIST.iterdir() if RECORD.fullmatch(p.name)]
    if len(records) != 1:
        raise ValueError('Generate a single Redwire first day before packaging')
    studies = list(DIST.glob('maturity-studies-*.json'))
    if len(studies) != 1:
        raise ValueError('Run node scripts/build-maturity.mjs before packaging')
    data = studies[0].name
    meta = '<meta name="maturity-studies" content="' + data + '">'
    index = re.sub(r'<meta name="maturity-studies" content="[^"]+">', meta, index)
    if index.count(meta) != 1:
        raise ValueError('Expected one maturity evidence location')
    with ZipFile(DIST / 'assets.json.zip') as archive:
        original = json.loads(archive.read('assets.json'))
    assets = {p for p in original if not BUNDLE.fullmatch(p) and not RECORD.fullmatch(p)}
    assets = {p for p in assets if not p.startswith('maturity-studies-')}
    assets.update(['orbital-study.js', 'orbital-plants.js', 'orbital-ui.js'])
    assets.update(['starcloud-study.js', 'starcloud-plant.js', 'starcloud-ui.js', 'starcloud-installation.js'])
    assets.update(['starmind-study.js', 'starmind-plant.js', 'starmind-ui.js', 'starmind-installation.js'])
    assets.update(['starcatcher-audit.js', 'starcatcher-benchmark.js', 'starcatcher-benchmark-ui.js', 'starcatcher-installation.js'])
    assets.update(['passive-panel.js', 'redwire-benchmark.js', 'redwire-benchmark-ui.js', 'redwire-benchmark-worker.js'])
    assets.update(['resource-flows.js', 'resource-closure.js', 'resource-ui.js'])
    assets.update(['physical-closure.js', 'physical-ui.js', 'physical-worker.js', 'physical-assembly.js'])
    assets.update([data, 'maturity-model.js', 'maturity-ui.js', name, *records, *STYLES, 'first-day-reader.js', 'first-day-record.js', 'design-inputs.js'])
    packed_index = runpy.run_path(str(ROOT / 'scripts/package-part-preview-modules.py'))['packed_index']
    output = {name: bundle, 'index.html': index.encode(), 'assets.json.zip': packed_index(sorted(assets))}
    stale = [p for p in DIST.iterdir() if BUNDLE.fullmatch(p.name) and p.name != name]
    for filename, data in output.items():
        target = DIST / filename
        if not target.is_file() or target.read_bytes() != data:
            if check:
                raise ValueError('Run python3 scripts/package-opening.py to refresh ' + filename)
            target.write_bytes(data)
    for path in stale:
        if check:
            raise ValueError('Obsolete workbench stylesheet ' + path.name)
        path.unlink()
    print(f'Verified {len(STYLES)} stylesheets in {name} and {len(assets)} offline assets.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    package(parser.parse_args().check)
