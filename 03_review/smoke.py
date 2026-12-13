"""Run against a built file, no external services and no persistent browser profile."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = (root / 'dist/index.html').as_uri()
folder = Path(sys.argv[1]) if len(sys.argv)>1 else root / '.local'
folder.mkdir(exist_ok=True, parents=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width':1440,'height':940}, reduced_motion='reduce')
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.set_default_timeout(4500)
    def snap(name):
        page.wait_for_timeout(300)
        page.screenshot(path=str(folder / (name+'.png')),full_page=True)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),name
    def go(s):
        page.get_by_text(s,exact=True).first.click()
    def shows(s):
        assert s in page.locator('body').inner_text(), (s, page.locator('body').inner_text()[:900],errors)
    page.goto(url,wait_until='networkidle')
    shows('Newport Tower')
    assert page.locator('canvas').count()>=1, 'Missing 3D viewer'
    assert not page.locator('.fallback').count(), 'Expected WebGL 2 rendering'
    snap('tower')
    # With camera east of south the north bearing is clockwise on screen.
    assert page.locator('.compass i').evaluate('e => new DOMMatrix(getComputedStyle(e).transform).b > 0'), 'Reversed compass'
    original=page.locator('canvas').screenshot()
    page.get_by_role('button',name='Rotate right').click()
    assert original!=page.locator('canvas').screenshot()
    page.get_by_role('button',name='Reset view').click()
    def viewpoint(name,prefix=''):
        button=page.get_by_role('button',name=name,exact=True)
        button.click(timeout=3500)
        assert button.get_attribute('aria-pressed')=='true'
        assert page.locator('canvas').count()==1
        snap(prefix+name.lower().replace(' ','-'))
    for label in ('Podium','Sky gardens','Roof'):
        viewpoint(label)
        assert original!=page.locator('canvas').screenshot()
    page.get_by_role('button',name='Reset view').click()
    assert page.get_by_role('button',name='Whole',exact=True).get_attribute('aria-pressed')=='true'
    go('Level 8')
    shows('Air handling unit')
    snap('plate')
    viewpoint('Plan')
    assert not page.locator('.pin:visible').count()
    viewpoint('3D')
    assert page.locator('.pin:visible').count()==4
    assert page.locator('canvas').count()==1, 'Stale whole-building canvas after floor selection'
    go('Air handling unit')
    shows('Plan a cost')
    viewpoint('Plan')
    go('Distribution board')
    assert page.locator('.pin.active:visible').inner_text()=='DB'
    go('Air handling unit')
    go('Plan a cost')
    shows('OPEX')
    assert page.get_by_role('combobox', name='Asset',exact=True).input_value()=='L08-AHU'
    page.get_by_label('Description').fill('Check filters')
    page.get_by_label('Amount (SGD)').fill('-2')
    go('Save cost')
    assert page.locator('[role=alert]').count()>0
    page.get_by_label('Amount (SGD)').fill('187.09')
    go('Save cost')
    shows('Check filters')
    page.reload(wait_until='networkidle')
    shows('187.09')
    snap('cost-plan')
    page.get_by_role('combobox',name='Cost type').select_option('CAPEX')
    page.get_by_label('Description').fill('Replacement estimate')
    page.get_by_label('Amount (SGD)').fill('400')
    go('Save cost')
    shows('S$400.00')
    with page.expect_download() as d:
        go('Export all years')
    import json
    export=json.loads(d.value.path().read_text(encoding='utf8'))
    assert [(r['kind'],r['cents']) for r in export['rows']]==[('CAPEX',40000),('OPEX',18709)]
    page.get_by_role('button',name='Remove Replacement estimate').click()
    go('Remove')
    assert 'Replacement estimate' not in page.locator('.ledger').inner_text()
    page.evaluate("localStorage.setItem('newport.draft.v1','not-json')")
    page.reload(wait_until='networkidle')
    shows('The saved plan could not be read')
    assert page.evaluate("localStorage.getItem('newport.draft.v1')")=='not-json'
    page.evaluate("localStorage.removeItem('newport.draft.v1')")
    go('Green Mark')
    shows('Zonal occupancy')
    assert page.locator('[data-indicator]').count()==10
    snap('green')
    go('Site map')
    shows('05651')
    snap('site')
    page.locator('.atlas a').first.click()
    assert page.url.endswith('#site/410478304'), 'Stop selection must survive reload'
    page.reload(wait_until='networkidle')
    assert '05651' in page.locator('.pick.selected').inner_text()
    page.get_by_title('Zoom in').click()
    page.get_by_title('Reset map').click()
    assert page.url.endswith('#site')
    go('Building')
    page.set_viewport_size({'width':390,'height':844})
    snap('phone')
    viewpoint('Roof','phone-')
    viewpoint('Whole','phone-')
    go('Level 9')
    page.reload(wait_until='networkidle')
    shows('Air handling unit')
    snap('phone-floor')
    viewpoint('Plan','phone-')
    assert not errors, errors
    print('PASS: offline tower, L8 asset, invalid + saved expense, reload, 10 readiness rows, map, mobile L9 deep link; no console errors')
    browser.close()
