"""Offline L8 M&E walkthrough in a disposable profile; no external feeds."""
import csv
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
url = (root / 'dist/index.html').as_uri()
folder = Path(sys.argv[1]) if len(sys.argv)>1 else root / '.local' / 'services'
folder.mkdir(exist_ok=True, parents=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width':1440,'height':940}, reduced_motion='reduce')
    page.set_default_timeout(5500)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.on('request',lambda r:errors.append(r.url) if r.url.startswith('http') else None)
    def link(s):page.get_by_role('link',name=s,exact=True).first.click()
    def shows(s):expect(page.locator('body')).to_contain_text(s)
    def snap(name):
        page.wait_for_timeout(230)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),name
        page.screenshot(path=str(folder / (name+'.png')),full_page=True)
    page.goto(url,wait_until='networkidle')
    assert page.get_by_role('link',name='M&E',exact=True).count()==1,'Missing M&E navigation'
    link('M&E')
    shows('District cooling')
    shows('Keppel east')
    shows('No live data')
    snap('cooling')
    page.locator('svg a[data-zone="NW"]').first.click()
    shows('North air handler')
    assert '#systems/cooling/NW' in page.url
    link('Electrical')
    shows('Tenant submeter')
    shows('Mechanical board')
    snap('electrical')
    link('BMS')
    shows('Room temperature')
    page.locator('[data-device="L08-AHU-N"]').first.click()
    shows('Fan run proof')
    shows('Command echo')
    page.reload(wait_until='networkidle')
    shows('Fan run proof')
    snap('bms')
    with page.expect_download() as dl:
        page.get_by_role('button',name='Export point list').click()
    rows=list(csv.DictReader(open(dl.value.path(),encoding='utf-8-sig')))
    assert len(rows)>0 and len(rows)==len({r['id'] for r in rows})
    assert all(r['state']=='Proposed' and 'value' not in r for r in rows)
    assert {r['id'] for r in rows if r['label']=='Fan run proof'}=={'L08-AHU.FAN_RUN','L08-AHU-N.FAN_RUN'}
    link('Cooling')
    link('3D cutaway')
    expect(page.locator('canvas')).to_have_count(1)
    snap('cutaway')
    old=page.locator('canvas').screenshot()
    link('SE · Keppel east')
    shows('South air handler')
    assert old!=page.locator('canvas').screenshot()
    link('Electrical')
    snap('cutaway-power')
    link('BMS')
    snap('cutaway-bms')
    link('Floor plan')
    expect(page.locator('canvas')).to_have_count(0)
    link('Plan a cost')
    expect(page.get_by_role('combobox',name='Asset',exact=True)).to_have_value('L08-IAQ')
    page.goto(url+'#systems/bad/QQ/unknown')
    shows('District cooling')
    for width in [320,390,768,995,1280]:
        page.set_viewport_size({'width':width,'height':844})
        for layer in ['Electrical','BMS','Cooling']:
            link(layer)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,layer)
        snap(f'width-{width}')
    page.set_viewport_size({'width':390,'height':844})
    link('3D cutaway')
    snap('mobile-3d')
    link('Level 8 model')
    expect(page.locator('nav a[aria-current]')).to_have_text('Building')
    expect(page.locator('.service-pin')).to_have_text('AHU-S')
    expect(page.locator('.b-zones [aria-current]')).to_have_text('SE')
    link('Floor plan & point details')
    expect(page.locator('.plan-device[aria-current]')).to_have_attribute('href','#systems/cooling/SE/L08-AHU')
    expect(page.locator('.service-tree a[aria-current]')).to_have_attribute('data-device','L08-AHU')
    shows('South air handler')
    plan=page.locator('.service-plan')
    view=plan.get_attribute('viewBox')
    page.get_by_role('button',name='Fit route').click()
    assert plan.get_attribute('viewBox')!=view
    snap('mobile-route')
    badge=page.locator('.zone-stamp').bounding_box()
    assert badge['x']+badge['width']<=page.viewport_size['width'], 'Fitted route crops zone stamp'
    page.get_by_role('button',name='Full floor').click()
    assert plan.get_attribute('viewBox')==view
    for zone in ('NE','SW','SE','NW'):
        page.locator(f'.zone-links a[aria-label^="{zone}"]').click()
        for layer in ('Electrical','BMS','Cooling'):
            link(layer)
            expect(page.locator('.trace-heading .kicker')).to_contain_text(zone)
            assert page.locator('.plan-device[aria-current]').count()==1
            assert page.locator('.service-tree a[aria-current]').count()==1
            assert page.locator('.service-tree a[aria-current]').get_attribute('href')==page.locator('.plan-device[aria-current]').get_attribute('href')
    vav=page.locator('.service-tree [data-device="VAV-NW"]')
    vav.focus()
    vav.press('Enter')
    expect(page.locator('.device-detail h3')).to_have_text('Variable air volume box')
    expect(page.locator('.device-detail h3')).to_be_in_viewport()
    page.set_viewport_size({'width':1366,'height':720})
    link('3D cutaway')
    page.locator('[data-device="DCS"]').click()
    expect(page.locator('.service-pin')).to_be_hidden()
    shows('No floor position assigned')
    page.locator('[data-device="L08-AHU-N"]').click()
    expect(page.locator('.service-pin')).to_be_visible()
    expect(page.locator('.service-pin')).to_have_text('AHU-N')
    link('Plan a cost')
    expect(page.get_by_role('combobox',name='Asset',exact=True)).to_have_value('L08-AHU-N')
    assert not errors,errors
    browser.close()
    b=pw.chromium.launch(channel='chrome',args=['--disable-webgl'])
    p=b.new_page()
    p.goto(url+'#systems/cooling/NW/L08-AHU-N/3d',wait_until='networkidle')
    expect(p.locator('body')).to_contain_text('WebGL')
    p.get_by_role('link',name='Floor plan',exact=True).click()
    expect(p.locator('svg a[data-zone="NW"]')).to_have_count(1)
    b.close()
    print('PASS: L8 M&E, 4-zone selector, all systems, plan/3D, deep link, cost, responsive, fallback, offline;',len(rows),'proposed points')
