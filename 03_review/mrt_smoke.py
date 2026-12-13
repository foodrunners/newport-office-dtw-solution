"""Run the packaged MRT view offline. The tiny GTFS ZIP is strictly a parser fixture."""
import io
import sys
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1]) if len(sys.argv)>1 else root / '.local' / 'mrt'
out.mkdir(exist_ok=True, parents=True)
url = (root / 'dist/index.html').as_uri()

def example():
    buf = io.BytesIO()
    with ZipFile(buf, 'w', compression=ZIP_DEFLATED) as z:
        for name, table in {
            'agency':'agency_name,agency_timezone\nParser test,Asia/Singapore',
            'calendar_dates':'service_id,date,exception_type\nX,20261213,1',
            'routes':'route_id,route_type\nF,1',
            'trips':'route_id,service_id,trip_id\nF,X,1',
            'stops':'stop_id,stop_name\nA,CC32\nB,Cantonment',
            'stop_times':'trip_id,stop_id,stop_sequence,departure_time\n1,A,1,09:06:00\n1,B,2,09:09:00'
        }.items(): z.writestr(name+'.txt', table)
    return dict(name='parser-test.zip', mimeType='application/zip', buffer=buf.getvalue())

with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome',args=['--disable-webgl'])
    p=b.new_page(viewport={'width':1440,'height':926}, timezone_id='America/Los_Angeles', offline=True, reduced_motion='reduce')
    p.set_default_timeout(4500)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    p.on('request',lambda r:errors.append(r.url) if r.url.startswith('http') else None)
    p.clock.set_fixed_time('2026-12-13T01:00:00Z')
    def link(name): return p.get_by_role('link',name=name,exact=True)
    def btn(name): return p.get_by_role('button',name=name,exact=True)
    def shot(name):
        p.wait_for_timeout(130)
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), name
        p.screenshot(path=str(out/(name+'.png')),full_page=True)
    p.goto(url+'#site',wait_until='networkidle')
    assert link('Explore MRT').count()==1,'No MRT integration in site map'
    link('Explore MRT').click()
    main=p.locator('main')
    for text in ['Prince Edward Road','CC32','Exit 1','203 m','06:25','22:40','23:55','09:00 SGT','Not live']:
        expect(main).to_contain_text(text)
    expect(p.locator('.mrt-limit')).to_contain_text('Scheduled last full loop')
    expect(p.locator('.mrt-import')).to_contain_text('No timetable loaded')
    expect(p.locator('[data-moving-train]')).to_have_count(0)
    assert p.locator('[data-track]').count()==4
    shot('prince')
    btn('Play demo').click()
    expect(p.locator('[data-moving-train]')).to_be_visible()
    btn('Pause demo').click()
    slider=p.get_by_role('slider',name='Train demo')
    slider.press('Home')
    slider.press('ArrowRight')
    assert float(slider.input_value())>0
    slider.evaluate("el=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,6);el.dispatchEvent(new Event('input',{bubbles:true}))}")
    expect(main).to_contain_text('At station')
    train=p.locator('[data-moving-train]')
    assert train.get_attribute('data-moving-train')=='4896824813'
    shot('dwell')
    slider.press('End')
    expect(main).to_contain_text('Departed')
    link('Towards Marina Bay').click()
    expect(main).to_contain_text('06:19')
    expect(main).to_contain_text('23:58')
    expect(train).to_have_count(0)
    service=p.get_by_label('Service day pattern')
    service.select_option('Saturday')
    expect(main).to_contain_text('05:54')
    p.locator('svg a[href="#site/1839626476"]').first.click()
    expect(main).to_contain_text('Exit A')
    expect(main).to_contain_text('400 m')
    link('Towards Pasir Ris').focus()
    p.keyboard.press('Enter')
    p.reload(wait_until='networkidle')
    assert p.url.endswith('#site/1839626476/EW14')
    expect(main).to_contain_text('00:05')
    expect(main).to_contain_text('06:24')
    expect(main).to_contain_text('23:21')
    shot('tanjong')
    for w in [320,390,480,600,760,768,900,1030,1120,1280]:
        p.set_viewport_size({'width':w,'height':850})
        shot('width-'+str(w))
        assert p.evaluate("[...document.querySelectorAll('.mrt-panel, .mrt-bar, .mrt-picker, .mrt-directions')].every(e=>e.scrollWidth<=e.clientWidth+1)"),w
        load = p.locator('.mrt-load')
        load.scroll_into_view_if_needed()
        expect(load).to_be_in_viewport(ratio=0.99)
        load.click(trial=True)
        p.evaluate('window.scrollTo(0,0); document.querySelector(".mrt-panel").scrollTop=0')
    p.set_viewport_size({'width':390,'height':770})
    link('Towards Tuas Link').click()
    expect(main).to_contain_text('Outram Park')
    expect(link('Towards Tuas Link')).to_be_in_viewport()
    p.set_viewport_size({'width':1024,'height':480})
    assert p.locator('.mrt-plot').bounding_box()['height']>=230,'Map collapses on a short screen'
    p.set_viewport_size({'width':1280,'height':900})
    link('All stops').click()
    p.locator('.atlas a[href="#site/13987546455"]').click()
    expect(main).to_contain_text('22:40')
    upload=p.locator('input[type=file]')
    upload.set_input_files(example())
    expect(main).to_contain_text('09:06')
    expect(main).to_contain_text('6 min')
    shot('imported')
    link('Towards Marina Bay').click()
    expect(main).to_contain_text('No matching departures')
    link('Towards HarbourFront').click()
    expect(main).to_contain_text('09:06')
    upload.set_input_files({**example(),'buffer':b'invalid'})
    expect(p.locator('[role=alert]')).to_be_visible()
    expect(main).not_to_contain_text('09:06')
    assert not p.evaluate('localStorage.length')
    p.clock.set_fixed_time('2026-12-24T14:00:00Z')
    p.reload(wait_until='networkidle')
    expect(main).to_contain_text('Holiday eve')
    expect(p.locator('.mrt-limit')).to_have_count(0)
    p.clock.set_fixed_time('2027-12-31T14:00:00Z')
    p.reload(wait_until='networkidle')
    expect(p.locator('.mrt-warn')).to_be_visible()
    expect(p.locator('.mrt-limit')).to_have_count(0)
    assert not errors,errors
    b.close()
    print('PASS: MRT map, clock, station/direction, illustrative train, mobile, offline GTFS import and rejection; no requests or console errors')
