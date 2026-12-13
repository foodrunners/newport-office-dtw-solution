"""Use the actual server, packaged file and downloaded GIS features in fresh profiles."""
import json
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
folder = root / '.local' / 'register'
folder.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--enable-unsafe-swiftshader'])
    errors = []
    page = browser.new_page(offline=True, reduced_motion='reduce')
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url) if r.url.startswith('http') else None)
    file = (root / 'dist/index.html').as_uri()
    page.goto(file+'#systems/cooling/SE/L08-AHU', wait_until='networkidle')
    entry = page.get_by_role('link', name='Service register', exact=True)
    assert entry.count(), 'No service register linked to M&E'
    entry.click()
    expect(page.locator('h1')).to_contain_text('AHU-S')
    expect(page.get_by_text('Offline model', exact=True)).to_be_visible()
    expect(page.locator('a[href="#building/8/cooling/SE/L08-AHU"]')).to_be_visible()
    expect(page.locator('a[href="#building/8/cooling/SW/L08-AHU"]')).to_be_visible()
    page.get_by_label('Find equipment or point').fill('L08-IAQ.CO2')
    page.locator('.device-index a').first.click()
    expect(page.locator('h1')).to_contain_text('IAQ')
    expect(page.locator('article')).to_contain_text('L08-IAQ.CO2')
    with page.expect_download() as download:
        page.get_by_role('button', name='Export GeoJSON').click()
    geo = json.loads(download.value.path().read_text(encoding='utf-8'))
    assert geo['type'] == 'FeatureCollection'
    assert sum(len(f['properties']['points']) for f in geo['features']) == 45
    for width in (1280, 390, 320):
        page.set_viewport_size({'width': width, 'height': 850})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=str(folder / f'index-{width}.png'))
    page.goto(file+'#review/assets/BMS')
    expect(page.locator('article')).to_contain_text('No floor position')
    page.goto(file+'#review/assets/UNKNOWN')
    expect(page.locator('article')).to_contain_text('Unknown device')
    assert not errors, errors
    page.close()
    proc = subprocess.Popen(['node', '02_build/output/local.ts'], cwd=root, stdout=subprocess.PIPE, text=True)
    try:
        assert proc.stdout is not None
        url = proc.stdout.readline().strip()
        assert url.startswith('http://127.0.0.1:'), url
        page = browser.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: errors.append(r.url) if not r.url.startswith(url) else None)
        page.goto(url+'#review/assets/L08-IAQ', wait_until='networkidle')
        expect(page.get_by_text('Local API · study model', exact=True)).to_be_visible()
        assert page.request.get(url+'api/v1/services.geojson').json() == geo
        page.route('**/api/v1/services.geojson', lambda r: r.abort())
        page.reload(wait_until='networkidle')
        expect(page.locator('article')).to_contain_text('Register unavailable')
        expect(page.locator('.device-index')).to_have_count(0)
        page.unroute('**/api/v1/services.geojson')
        page.get_by_role('button', name='Retry').click()
        expect(page.locator('h1')).to_contain_text('IAQ')
        assert not errors, errors
    finally:
        proc.terminate()
        proc.wait(timeout=10)
        browser.close()
    print('PASS: model to register, shared routes, search, GeoJSON, mobile, loopback, loss and retry')
