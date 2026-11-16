"""Zero-dependency app-shell and markup reference check."""
from html.parser import HTMLParser
from pathlib import Path
import json,re
root=Path(__file__).resolve().parent
class IDs(HTMLParser):
    def __init__(self):super().__init__();self.ids=set()
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if 'id' in attrs:
            if attrs['id'] in self.ids:raise AssertionError(f'duplicate ID: {attrs["id"]}')
            self.ids.add(attrs['id'])
html=(root/'index.html').read_text();js=(root/'app.js').read_text()
parsed=IDs();parsed.feed(html)
refs=set(re.findall(r"\$\(['\"]([\w-]+)['\"]\)",js))
assert not (refs-parsed.ids),f'Missing HTML IDs: {refs-parsed.ids}'
for tab in ('live','library','compare'):
    for ending in ('analytics-axis','speed-chart','accel-chart','telemetry-inspect'):
        assert f'{tab}-{ending}' in parsed.ids, f'Missing telemetry element: {tab}-{ending}'
assert 'selected-csv' in parsed.ids

manifest=json.loads((root/'manifest.webmanifest').read_text())
assets=['index.html','style.css','app.js','geo.js','storage.js','map.js','charts.js','analytics.js','telemetry-chart.js','sw.js','manifest.webmanifest']
assets.extend(icon['src'].removeprefix('./') for icon in manifest['icons'])
assets.append('icon-180.png')
for asset in assets:assert (root/asset).is_file(),f'Missing asset {asset}'
assert 'serviceWorker' in js
print(f'STATIC CHECK PASS: {len(parsed.ids)} DOM IDs, {len(refs)} used by app.js and {len(assets)} app-shell files.')

# Confirm the PWA cache and markup reference only root-level, present assets.
from urllib.parse import urlparse
sw=(root/'sw.js').read_text()
shell=re.search(r'const SHELL=(\[[^;]*\]);',sw)
assert shell, 'Service worker shell array not found'
for asset in re.findall(r"'([^']+)'",shell.group(1)):
    assert '/' not in asset.removeprefix('./'), f'Shell is not flat: {asset}'
    if asset != './': assert (root/asset.removeprefix('./')).is_file(), f'Missing SW asset {asset}'
for match in re.findall(r'''(?:src|href)=["'](\./[^"']+)["']''',html):
    target=match.removeprefix('./').split('?')[0].split('#')[0]
    assert '/' not in target, f'Nested asset reference: {target}'
    assert (root/target).is_file(),f'Missing HTML asset {target}'
assert all(p.is_file() for p in root.iterdir()),'Nested subdirectories found'
print('FLAT PACKAGE CHECK PASS: all application assets and test files are at folder root.')
