"""Check visible motion, not just the play button or a running timer."""
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
folder = root / '.local' / 'airflow'
folder.mkdir(parents=True, exist_ok=True)
url = (root / 'dist/index.html').as_uri()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(offline=True, viewport={'width': 1400, 'height': 900}, reduced_motion='reduce')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('request', lambda r: errors.append(r.url) if r.url.startswith('http') else None)
    page.goto(url+'#systems/cooling/SE', wait_until='networkidle')
    start = page.get_by_role('button', name='Play airflow', exact=True)
    pause = page.get_by_role('button', name='Pause airflow', exact=True)
    assert start.count() == 1, 'No airflow demonstration'

    def motion(selector, name):
        view = page.locator(selector)
        expect(start).to_be_visible()
        start.focus()
        start.press('Enter')
        expect(pause).to_be_visible()
        view.scroll_into_view_if_needed()
        first = view.screenshot()
        page.wait_for_timeout(390)
        assert view.screenshot() != first, name+' did not move'
        pause.click()
        expect(start).to_be_visible()
        page.wait_for_timeout(180)
        still = view.screenshot()
        page.wait_for_timeout(300)
        assert view.screenshot() == still, name+' did not pause'
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=str(folder / (name+'.png')))

    for zone in ('NW','NE','SW','SE'):
        page.locator(f'.zone-links a[href="#systems/cooling/{zone}"]').click()
        label = page.locator('.air-guide')
        expect(label).to_contain_text(f'AHU-{zone[0]}')
        expect(label).to_contain_text(f'VAV-{zone}')
        expect(label).to_contain_text(f'DIF-{zone}')
        expect(page.locator('svg.service-plan [data-air-zone]')).to_have_attribute('data-air-zone',zone)
    motion('svg.service-plan', 'plan')
    page.get_by_role('link', name='3D cutaway').click()
    motion('canvas', 'cutaway')
    page.get_by_role('link', name='Level 8 model').click()
    motion('canvas', 'building')
    start.click()
    page.locator('.b-zones a').first.click()
    expect(page.locator('.air-guide')).to_contain_text('VAV-NW')
    page.get_by_role('link', name='Electrical', exact=True).click()
    expect(page.locator('.air-guide')).to_have_count(0)
    page.get_by_role('link', name='BMS', exact=True).click()
    expect(page.locator('.air-guide')).to_have_count(0)
    page.set_viewport_size({'width': 320, 'height': 844})
    page.goto(url+'#systems/cooling/NW')
    page.get_by_role('button', name='Fit route').click()
    motion('svg.service-plan', 'phone')
    assert not errors, errors
    browser.close()
    fallback = pw.chromium.launch(channel='chrome', args=['--disable-webgl'])
    page = fallback.new_page(offline=True)
    page.goto(url+'#systems/cooling/NE', wait_until='networkidle')
    page.get_by_role('button', name='Play airflow').click()
    expect(page.locator('[data-air-zone="NE"]')).to_be_visible()
    fallback.close()
    print('PASS: selected ducts, play/pause in plan and both 3D views, no power/BMS flow, phone and WebGL-free plan')
