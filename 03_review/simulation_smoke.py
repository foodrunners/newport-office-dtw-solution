"""Check scenario playback, evidence boundaries and CSV from the packaged file."""
import csv
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1]) if len(sys.argv) > 1 else root / '.local' / 'simulation'
out.mkdir(exist_ok=True, parents=True)
url = (root / 'dist/index.html').as_uri()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': 1440, 'height': 970}, reduced_motion='reduce')
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('request', lambda r: errors.append(r.url) if r.url.startswith('http') else None)
    def button(name): return page.get_by_role('button', name=name, exact=True)
    def link(name): return page.get_by_role('link', name=name, exact=True)
    def point(key): return page.locator(f'[data-reading="{key}"]')
    def shot(name):
        page.wait_for_timeout(100)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), name
        page.screenshot(path=str(out / (name + '.png')), full_page=True)
    page.goto(url, wait_until='networkidle')
    assert link('Simulation').count() == 1, 'Missing Simulation entry'
    link('Simulation').click()
    expect(page.locator('main')).to_contain_text('Simulated')
    scenario = page.get_by_role('combobox', name='Scenario', exact=True)
    metric = page.get_by_role('combobox', name='Trend', exact=True)
    slider = page.get_by_role('slider', name='Simulation time')
    expect(scenario).to_have_value('reference')
    expect(slider).to_have_value('660')
    shot('reference')
    scenario.select_option('fan')
    expect(point('L08-AHU.FAN_REQ')).to_have_text('On')
    expect(point('L08-AHU.FAN_RUN')).to_have_text('Off')
    expect(point('VAV-SE.FLOW')).to_have_text('0 L/s')
    expect(page.locator('[data-sim-zone="SW"]')).to_contain_text('25.6')
    shot('fan')
    page.locator('[data-sim-zone="NW"]').click()
    expect(point('L08-AHU-N.FAN_RUN')).to_have_text('On')
    page.locator('[data-sim-zone="SE"]').click()
    scenario.select_option('damper')
    metric.select_option('flow')
    expect(point('VAV-SE.FLOW')).to_have_text('180 L/s')
    expect(point('L08-AHU.FAN_RUN')).to_have_text('On')
    expect(page.locator('[data-sim-zone="SW"]')).to_contain_text('945')
    shot('damper')
    slider.press('ArrowLeft')
    expect(slider).to_have_value('655')
    page.reload(wait_until='networkidle')
    expect(slider).to_have_value('655')
    expect(scenario).to_have_value('damper')
    expect(metric).to_have_value('flow')
    button('Play').click()
    expect(slider).not_to_have_value('655')
    button('Pause').click()
    button('11:00').click()
    scenario.select_option('lights')
    expect(point('RLY-SE.FB')).to_have_text('Open')
    scenario.select_option('water')
    expect(point('CHW.CHWS')).to_have_text('12.0 °C')
    scenario.select_option('meeting')
    expect(point('L08-IAQ.CO2')).to_have_text('1059 ppm')
    metric.select_option('temp')
    scenario.select_option('outage')
    expect(point('DDC.COMMS')).to_have_text('Lost')
    expect(point('VAV-SE.FLOW')).to_have_text('Missing')
    expect(point('MTR.KW')).to_have_text('Missing')
    assert page.locator('[data-series="selected"]').get_attribute('d').count('M') == 2
    expect(page.locator('.lab-chart')).to_contain_text('No data')
    expect(page.locator('.lab-chart path')).to_have_count(1)
    metric.select_option('cooling')
    expect(page.locator('.lab-chart path')).to_have_count(2)
    metric.select_option('temp')
    shot('outage')
    with page.expect_download() as dl:
        button('Export day CSV').click()
    download = dl.value
    assert 'simulation' in download.suggested_filename and 'outage' in download.suggested_filename
    download.save_as(out / download.suggested_filename)
    with open(download.path(), encoding='utf-8-sig', newline='') as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == 193 * 45 == len({(r['utc'], r['point']) for r in rows})
    assert all(r['source'].startswith('simulation.') and r['scenario']=='outage' and r['seed'] for r in rows)
    assert all(r['unit'] and r['role'] and (bool(r['value']) == (r['quality']=='simulated')) for r in rows)
    assert len([r for r in rows if r['point']=='MTR.KWH' and r['quality']=='missing']) == 18
    slider.press('End')
    expect(slider).to_have_value('1320')
    expect(point('DDC.COMMS')).to_have_text('Available')
    expect(point('L08-AHU.SAT')).to_have_text('Inactive')
    assert not page.evaluate('localStorage.length')
    button('11:00').click()
    scenario.select_option('fan')
    for width in [320,390,768,920,1024,1120,1280]:
        page.set_viewport_size({'width':width, 'height':844})
        shot(f'width-{width}')
    link('Trace cooling').click()
    expect(page.locator('main')).to_contain_text('No live data')
    expect(page.locator('main')).to_contain_text('South air handler')
    page.goto(url+'#simulation/invalid/unknown/NaN/invalid')
    expect(scenario).to_have_value('reference')
    expect(slider).to_have_value('660')
    assert not errors, errors
    browser.close()
    print('PASS: offline scenarios, floor, chart gaps, keyboard, play/pause, reload, M&E trace, responsive views and',len(rows),'CSV rows')
