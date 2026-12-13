"""Exercise the packaged evidence pages and the synthetic replay, offline."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
folder = root / '.local' / 'evidence'
folder.mkdir(parents=True, exist_ok=True)
url = (root / 'dist/index.html').as_uri()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    page = browser.new_page(offline=True, reduced_motion='reduce')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('request', lambda r: errors.append(r.url) if r.url.startswith('http') else None)
    page.goto(url+'#green', wait_until='networkidle')
    entry = page.locator('a[href="#review/green"]')
    assert entry.count(), 'Missing Green Mark evidence link'
    entry.first.click()
    expect(page.locator('article tbody tr')).to_have_count(10)
    expect(page.locator('article')).to_contain_text('Broader verification')
    page.locator('a[href="#review/travel"]').first.click()
    expect(page.locator('article')).to_contain_text('connection, not a through train')
    expect(page.locator('article')).to_contain_text('suppress unsupported totals')
    page.locator('a[href="#review/data"]').first.click()
    result = page.locator('output')
    expect(result).to_contain_text('700 ppm')
    page.get_by_label('Sample age').press('ArrowRight')
    expect(result).to_contain_text('stale')
    assert '700' not in result.inner_text()
    page.get_by_label('Sample age').press('Home')
    for case, expected in [('conflict','conflict'), ('late','700 ppm'), ('duplicate','700 ppm'),
                           ('range','invalid'), ('missing','missing'), ('units','invalid'),
                           ('mapping','restricted'), ('simulation','invalid'), ('zero','0 ppm')]:
        page.get_by_label('Replay case').select_option(case)
        expect(result).to_contain_text(expected)
    for width in (1280, 965, 740, 390, 320):
        page.set_viewport_size({'width': width, 'height': 850})
        for tab in ('data','travel','green'):
            page.goto(url+'#review/'+tab)
            expect(page.locator(f'a[aria-current][href="#review/{tab}"]')).to_be_visible()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (tab,width)
            if width in (1280, 390):
                page.screenshot(path=str(folder / f'{tab}-{width}.png'))
    page.reload(wait_until='networkidle')
    expect(page.locator('article tbody tr')).to_have_count(10)
    assert not page.evaluate('localStorage.length') and not errors, errors
    browser.close()
    print('PASS: three offline evidence pages, all ten indicators, synthetic replay, expiry and five widths')
