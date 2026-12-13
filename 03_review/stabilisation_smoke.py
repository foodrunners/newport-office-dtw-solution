import os
import pathlib
import subprocess
import time
import urllib.request
from playwright.sync_api import expect, sync_playwright

uri = pathlib.Path("dist/index.html").resolve().as_uri()
shots = pathlib.Path(".local/stabilisation")
shots.mkdir(parents=True, exist_ok=True)

ROUTES = [
    "",
    "#building/8",
    "#building/9",
    "#building/8/cooling/SE/L08-AHU",
    "#building/mrt/EW15/EW14",
    "#systems/cooling/SE/L08-AHU",
    "#simulation/reference/SE/660/co2",
    "#site",
    "#site/device/L08-AHU",
    "#site/1839626476/EW14",
    "#green",
    "#green/iaq/unconnected",
    "#cost",
    "#review/assets/L08-AHU",
    "#review/investigation/fan/SE/660",
    "#review/historian/recovery/L08-IAQ.CO2",
    "#review/data",
    "#review/green",
    "#review/travel",
    "#review/travel/road/road-missing-segment/T4",
]

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader"])
    ctx = browser.new_context(
        viewport={"width": 1280, "height": 900},
        offline=True,
        reduced_motion="reduce",
    )
    page = ctx.new_page()
    errors = []
    external = []
    page.on("pageerror", lambda err: errors.append(f"pageerror: {err}"))
    page.on(
        "console",
        lambda msg: errors.append(f"console.{msg.type}: {msg.text}") if msg.type == "error" else None,
    )
    page.on("request", lambda req: external.append(req.url) if not req.url.startswith(("file:", "blob:", "data:")) else None)

    # 1. Hash-safe Skip to main content button works via keyboard without mutating hash
    page.goto(uri + "#building/8/cooling/SE/L08-AHU", wait_until="load")
    page.keyboard.press("Tab")
    skip = page.locator("button.skip-link")
    expect(skip).to_be_visible()
    expect(skip).to_be_focused()
    page.keyboard.press("Enter")
    assert page.evaluate("() => document.activeElement?.tagName") == "MAIN", "Skip link must move focus to <main>"
    assert page.evaluate("() => location.hash") == "#building/8/cooling/SE/L08-AHU", "Skip link must not alter hash route"

    # 2. Operator guide on Building home is collapsed by default, expands with 5-stop demo route
    page.goto(uri, wait_until="load")
    guide = page.locator("details.b-guide")
    expect(guide).to_have_count(1)
    assert guide.get_attribute("open") is None, "Operator guide must stay collapsed by default on Building home"
    guide.locator("summary").click()
    expect(guide).to_contain_text("No live BMS")
    expect(guide.get_by_role("link", name="L8 cooling cutaway")).to_be_visible()
    expect(guide.get_by_role("link", name="Operational investigation")).to_have_attribute(
        "href", "#review/investigation/fan/SE/660"
    )
    expect(guide.get_by_role("link", name="Changi travel gate")).to_be_visible()

    # 3. Hash transitions while mounted on #review/travel and #green must resync controls
    page.goto(uri + "#review/travel/rail/rail-cancellation/T4", wait_until="load")
    expect(page.locator('[aria-label="Changi corridor mode"]')).to_have_value("rail")
    expect(page.locator('[aria-label="Changi gate test scenario"]')).to_have_value("rail-cancellation")
    expect(page.locator('[aria-label="Selected Changi terminal"]')).to_have_value("T4")
    page.goto(uri + "#review/travel/road/road-missing-segment/T1", wait_until="load")
    expect(page.locator('[aria-label="Changi corridor mode"]')).to_have_value("road")
    expect(page.locator('[aria-label="Changi gate test scenario"]')).to_have_value("road-missing-segment")
    expect(page.locator('[aria-label="Selected Changi terminal"]')).to_have_value("T1")
    expect(page.locator("[data-trv-status]")).to_have_attribute("data-trv-status", "suppressed-missing-leg")

    page.goto(uri + "#green/eui/partial-coverage", wait_until="load")
    expect(page.locator('select[aria-label="Selected indicator"]')).to_have_value("eui")
    expect(page.locator('select[aria-label="Evidence gate test case"]')).to_have_value("partial-coverage")
    page.goto(uri + "#green/iaq", wait_until="load")
    expect(page.locator('select[aria-label="Selected indicator"]')).to_have_value("iaq")
    expect(page.locator('select[aria-label="Evidence gate test case"]')).to_have_value("unconnected")
    page.goto(uri + "#green/eui/partial-coverage", wait_until="load")
    page.goto(uri + "#green", wait_until="load")
    expect(page.locator('select[aria-label="Selected indicator"]')).to_have_value("iaq")
    expect(page.locator('select[aria-label="Evidence gate test case"]')).to_have_value("unconnected")

    # 4. TrainPlayer slider has descriptive aria-valuetext
    page.goto(uri + "#building/mrt/EW15/EW14", wait_until="load")
    train_slider = page.locator('input[aria-label="Train playback"]')
    expect(train_slider).to_be_visible()
    vtext = train_slider.get_attribute("aria-valuetext") or ""
    assert "EW15" in vtext and "s" in vtext, f"Expected descriptive train aria-valuetext, got {vtext!r}"

    # 4b. Secondary <nav> links must never inherit header hover-white contrast defect
    page.goto(uri + "#review/assets/L08-AHU", wait_until="load")
    jump_link = page.locator("nav.bim-jump-bar a").first
    expect(jump_link).to_be_visible()
    jump_link.hover()
    hover_color = jump_link.evaluate("el => getComputedStyle(el).color")
    assert hover_color != "rgb(255, 255, 255)", f"Secondary nav link turned white on hover: {hover_color}"

    # 5. Full accessibility + landmarks + icon-button labels sweep across all 18 routes (1280px & 320px)
    for width, height in [(1280, 900), (390, 844), (320, 740)]:
        page.set_viewport_size({"width": width, "height": height})
        for route in ROUTES:
            page.goto(uri + route, wait_until="load")
            page.wait_for_timeout(80)
            audit = page.evaluate("""() => {
                const probs = [];
                const overflow = document.documentElement.scrollWidth - window.innerWidth;
                if (overflow > 2) probs.push(`overflow=${overflow}px`);
                if (document.querySelectorAll('main').length !== 1) probs.push('main!=1');
                if (document.querySelectorAll('h1').length < 1) probs.push('no-h1');
                const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).filter(h => {
                    if (getComputedStyle(h).display === 'none') return false;
                    const det = h.closest('details');
                    return !det || det.open;
                }).map(h => Number(h.tagName[1]));
                for (let i = 1; i < headings.length; i++) {
                    if (headings[i] > headings[i - 1] + 1) {
                        probs.push(`heading-skip(h${headings[i - 1]}->h${headings[i]})`);
                    }
                }
                for (const nav of document.querySelectorAll('nav')) {
                    if (!nav.getAttribute('aria-label') && !nav.getAttribute('aria-labelledby')) {
                        probs.push(`unlabeled-nav(${nav.className})`);
                    }
                    if (nav.closest('main')) {
                        const nst = getComputedStyle(nav);
                        if (nst.display === 'grid') probs.push(`main-nav-grid(${nav.className})`);
                        for (const a of nav.querySelectorAll('a')) {
                            const ast = getComputedStyle(a);
                            if (ast.color === 'rgb(193, 205, 211)') {
                                probs.push(`main-nav-header-color(${nav.className})`);
                                break;
                            }
                            if (ast.flexDirection === 'column') {
                                probs.push(`main-nav-col(${nav.className})`);
                                break;
                            }
                        }
                    }
                }
                for (const b of document.querySelectorAll('button')) {
                    const st = getComputedStyle(b);
                    if (st.display === 'none' || st.visibility === 'hidden') continue;
                    const txt = (b.textContent || '').trim();
                    const aria = (b.getAttribute('aria-label') || '').trim();
                    if (!txt && !aria) probs.push(`unlabeled-btn(${b.title || b.className})`);
                }
                return probs;
            }""")
            assert not audit, f"A11y/layout issues on {route or '#building'} at {width}x{height}: {audit}"

    # Verify zero unrequested localStorage writes
    assert page.evaluate("() => localStorage.length") == 0, "Unexpected localStorage write during read-only sweep"
    assert not external, f"Unexpected external requests: {external}"
    assert not errors, f"Console/page errors in offline sweep: {errors}"
    ctx.close()

    # 6. No-WebGL fallback guidance across Building, L8 cutaway, MRT and Systems 3D
    nw_ctx = browser.new_context(viewport={"width": 1280, "height": 900}, offline=True, reduced_motion="reduce")
    nw_page = nw_ctx.new_page()
    nw_page.add_init_script("HTMLCanvasElement.prototype.getContext = () => null;")
    nw_errors = []
    nw_page.on("pageerror", lambda err: nw_errors.append(str(err)))
    for route, expected_link in [
        ("", "Open Site map"),
        ("#building/8/cooling/SE/L08-AHU", "Open 2D Floor plan"),
        ("#building/mrt/EW15/EW14", "Open EW15 service hours"),
        ("#systems/cooling/SE/L08-AHU/3d", "Open 2D Floor plan"),
    ]:
        nw_page.goto(uri + route, wait_until="load")
        fb = nw_page.locator('.fallback[role="status"]')
        expect(fb).to_contain_text("WebGL")
        expect(fb.get_by_role("link", name=expected_link)).to_be_visible()
    nw_page.screenshot(path=str(shots / "no_webgl_cutaway.png"))
    assert not nw_errors, f"No-WebGL errors: {nw_errors}"
    nw_ctx.close()

    # 7. Loopback server: verify all read-only API endpoints + Service Register outage/recovery UI
    env = dict(os.environ, PORT="0")
    proc = subprocess.Popen(
        ["node", "02_build/output/local.ts"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        env=env,
    )
    try:
        base_url = ""
        deadline = time.time() + 15
        while time.time() < deadline:
            line = proc.stdout.readline() if proc.stdout else ""
            if "http://127.0.0.1:" in line:
                base_url = line.strip().split()[-1]
                if not base_url.endswith("/"):
                    base_url += "/"
                break
        assert base_url.startswith("http://127.0.0.1:"), f"Server failed to start: {base_url!r}"

        for ep in [
            "api/v1/services.geojson",
            "api/v1/bim-gis/summary",
            "api/v1/historian/scenarios",
            "api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2",
            "api/v1/investigation/maintenance",
            "api/v1/green-mark/summary",
            "api/v1/transport/changi",
        ]:
            with urllib.request.urlopen(base_url + ep, timeout=5) as resp:
                assert resp.status == 200, f"{ep} returned {resp.status}"
                assert "no-store" in resp.headers.get("Cache-Control", ""), f"{ep} missing no-store"

        lctx = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
        lpage = lctx.new_page()
        lpage.route("**/api/v1/services.geojson", lambda r: r.abort())
        lpage.goto(base_url + "#review/assets/L08-AHU", wait_until="load")
        alert = lpage.locator('.reg-outage[role="alert"]')
        expect(alert).to_be_visible()
        expect(alert).to_contain_text("Register unavailable")
        lpage.unroute("**/api/v1/services.geojson")
        alert.get_by_role("button", name="Retry").click()
        expect(lpage.locator(".register-head")).to_contain_text("Local API · study model")
        expect(lpage.locator(".device-record h1")).to_contain_text("AHU-S")
        lctx.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)

    browser.close()

print("PASS: Stabilisation sweep - keyboard skip-link, ARIA landmarks/labels/headings, secondary nav contrast, travel & green hash sync, 20-route 1280/390/320px reduced-motion, no-WebGL guidance, operator guide & loopback recovery")
