import http.client
import io
import json
import os
import pathlib
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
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

    # 2. Operator guide on Building home is collapsed by default, toggles cleanly via keyboard Enter/Space
    page.goto(uri, wait_until="load")
    guide = page.locator("details.b-guide")
    expect(guide).to_have_count(1)
    assert guide.get_attribute("open") is None, "Operator guide must stay collapsed by default on Building home"
    guide_summary = guide.locator("summary")
    guide_summary.focus()
    page.keyboard.press("Enter")
    assert guide.get_attribute("open") is not None, "Keyboard Enter on summary must open Operator guide"
    expect(guide).to_contain_text("No live BMS")
    expect(guide.get_by_role("link", name="L8 cooling cutaway")).to_be_visible()
    expect(guide.get_by_role("link", name="Operational investigation")).to_have_attribute(
        "href", "#review/investigation/fan/SE/660"
    )
    expect(guide.get_by_role("link", name="Changi travel gate")).to_be_visible()
    page.keyboard.press("Tab")
    assert page.evaluate("() => document.activeElement?.getAttribute('href')") == "#building/8/cooling/SE/L08-AHU", (
        "Tab from open Operator guide summary must land on first demo route link"
    )
    guide_summary.focus()
    page.keyboard.press("Space")
    assert guide.get_attribute("open") is None, "Keyboard Space on summary must collapse Operator guide"

    # 2b. Keyboard interaction across L8 cutaway controls, sliders, details drawers, and Site MRT demo
    page.goto(uri + "#building/8/cooling/SE/L08-AHU", wait_until="load")
    for sel in ["details.b-sources", "details.b-hist-panel"]:
        det = page.locator(sel).first
        if det.count() > 0:
            was_open = det.get_attribute("open") is not None
            det.locator("summary").focus()
            page.keyboard.press("Enter")
            now_open = det.get_attribute("open") is not None
            assert now_open != was_open, f"Keyboard Enter failed to toggle {sel}"
            page.keyboard.press("Enter")

    page.goto(uri + "#simulation/reference/SE/660/co2", wait_until="load")
    sim_slider = page.locator('input[aria-label="Simulation time"]')
    expect(sim_slider).to_have_attribute("aria-valuetext", "11:00 SGT")
    sim_slider.focus()
    page.keyboard.press("ArrowRight")
    expect(sim_slider).to_have_attribute("aria-valuetext", "11:05 SGT")

    page.goto(uri + "#site/1839626476/EW14", wait_until="load")
    demo_slider = page.locator('input[aria-label="Train demo"]')
    expect(demo_slider).to_be_visible()
    demo_vt0 = demo_slider.get_attribute("aria-valuetext") or ""
    assert "0.0 s" in demo_vt0, f"Train demo slider missing descriptive aria-valuetext: {demo_vt0!r}"
    demo_slider.focus()
    page.keyboard.press("ArrowRight")
    demo_vt1 = demo_slider.get_attribute("aria-valuetext") or ""
    assert demo_vt1 != demo_vt0 and "s" in demo_vt1, f"Keyboard ArrowRight did not update Train demo aria-valuetext: {demo_vt1!r}"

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

    # 3b. Interactive control changes sync URL hash, survive reload, and avoid dead links / self-comparison
    page.goto(uri + "#green/iaq/unconnected", wait_until="load")
    page.locator('select[aria-label="Selected indicator"]').select_option("eui")
    page.locator('select[aria-label="Evidence gate test case"]').select_option("partial-coverage")
    assert page.evaluate("() => location.hash") == "#green/eui/partial-coverage", (
        f"Green Mark dropdowns did not sync URL hash: {page.evaluate('() => location.hash')}"
    )
    page.reload(wait_until="load")
    expect(page.locator('select[aria-label="Selected indicator"]')).to_have_value("eui")
    expect(page.locator('select[aria-label="Evidence gate test case"]')).to_have_value("partial-coverage")
    # Clicking the bottom IAQ card after switching via dropdown must return to IAQ (no dead-link desync)
    page.locator('[data-indicator="Indoor air quality"] a').click()
    expect(page.locator('select[aria-label="Selected indicator"]')).to_have_value("iaq")
    assert page.evaluate("() => location.hash") == "#green/iaq/partial-coverage"

    page.goto(uri + "#review/travel", wait_until="load")
    page.locator('[aria-label="Changi gate test scenario"]').select_option("rail-cancellation")
    page.locator('[aria-label="Selected Changi terminal"]').select_option("T4")
    assert page.evaluate("() => location.hash") == "#review/travel/rail/rail-cancellation/T4"
    page.reload(wait_until="load")
    expect(page.locator('[aria-label="Changi gate test scenario"]')).to_have_value("rail-cancellation")
    expect(page.locator('[aria-label="Selected Changi terminal"]')).to_have_value("T4")

    page.goto(uri + "#review/investigation/fan/SE/660", wait_until="load")
    page.locator('[aria-label="Investigation zone"]').select_option("NW")
    page.locator('[aria-label="Investigation time"]').select_option("390")
    assert page.evaluate("() => location.hash") == "#review/investigation/fan/NW/390"
    page.reload(wait_until="load")
    expect(page.locator('[aria-label="Investigation zone"]')).to_have_value("NW")
    expect(page.locator('[aria-label="Investigation time"]')).to_have_value("390")

    page.goto(uri + "#review/historian/recovery/L08-IAQ.CO2/recovered", wait_until="load")
    page.locator('select[aria-label="Proposed point"]').select_option("IAQ-NW.CO2")
    expect(page.locator('select[aria-label="Compare point"]')).to_have_value("L08-IAQ.CO2")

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
                if (headings.length < 1) {
                    probs.push('no-visible-headings');
                } else {
                    if (headings[0] !== 1) probs.push(`first-heading-h${headings[0]}(${headings.join(',')})`);
                    const h1Count = headings.filter(l => l === 1).length;
                    if (h1Count !== 1) probs.push(`h1-count=${h1Count}`);
                }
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
                for (const r of document.querySelectorAll('input[type="range"]')) {
                    if (!r.getAttribute('aria-label')) probs.push('unlabeled-range');
                    if (!r.getAttribute('aria-valuetext')) probs.push(`range-no-valuetext(${r.getAttribute('aria-label') || 'unnamed'})`);
                }
                for (const t of document.querySelectorAll('table')) {
                    const st = getComputedStyle(t);
                    if (st.display === 'none' || st.visibility === 'hidden') continue;
                    const hasLabel = Boolean((t.getAttribute('aria-label') || '').trim() || t.querySelector('caption'));
                    if (!hasLabel) probs.push('unlabeled-table');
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

    # 5b. Real browser export download verification across JSON & CSV views (offline, read-only)
    dl_ctx = browser.new_context(
        viewport={"width": 1280, "height": 900},
        offline=True,
        reduced_motion="reduce",
        accept_downloads=True,
    )
    dl_page = dl_ctx.new_page()
    dl_errors = []
    dl_page.on("pageerror", lambda err: dl_errors.append(str(err)))

    # Green Mark readiness pack
    dl_page.goto(uri + "#green/iaq/unconnected", wait_until="load")
    with dl_page.expect_download() as d_gm:
        dl_page.get_by_role("button", name="Export readiness JSON").click()
    gm_json = json.loads(pathlib.Path(d_gm.value.path()).read_text(encoding="utf-8"))
    assert gm_json["schema"] == "newport.green-mark-readiness-export.v1"
    assert gm_json["certificationClaim"] is False
    assert gm_json["qualifiedForVerification"] is False
    assert gm_json["containsRealEvidence"] is False
    assert gm_json["scopedCoverage"]["wholeBuildingValid"] is False

    # Changi travel readiness pack
    dl_page.goto(uri + "#review/travel/rail/rail-cancellation/T3", wait_until="load")
    with dl_page.expect_download() as d_tr:
        dl_page.get_by_role("button", name="Export readiness JSON").click()
    tr_json = json.loads(pathlib.Path(d_tr.value.path()).read_text(encoding="utf-8"))
    assert tr_json["schema"] == "newport.changi-transport-export.v1"
    assert tr_json["liveFeedConnected"] is False
    assert tr_json["rehearsalMinutes"] is None
    assert tr_json["busExpansionDeferred"] is True

    # Historian synthetic JSON
    dl_page.goto(uri + "#review/historian/recovery/L08-IAQ.CO2", wait_until="load")
    with dl_page.expect_download() as d_hi:
        dl_page.get_by_role("button", name="Export synthetic JSON").click()
    hi_json = json.loads(pathlib.Path(d_hi.value.path()).read_text(encoding="utf-8"))
    assert hi_json["schema"] == "newport.historian-read.v1"
    assert hi_json["provenance"] == "synthetic-fixture"
    assert hi_json["current"]["value"] is None

    # Investigation JSON
    dl_page.goto(uri + "#review/investigation/fan/SE/660", wait_until="load")
    with dl_page.expect_download() as d_inv:
        dl_page.get_by_role("button", name="Export investigation JSON").click()
    inv_json = json.loads(pathlib.Path(d_inv.value.path()).read_text(encoding="utf-8"))
    assert inv_json["schema"] == "newport.investigation.v1"
    assert inv_json["liveAlarmState"] is False
    assert inv_json["autoDispatch"] is False

    # Service Register GeoJSON (41 devices)
    dl_page.goto(uri + "#review/assets/L08-AHU", wait_until="load")
    with dl_page.expect_download() as d_geo:
        dl_page.get_by_role("button", name="Export GeoJSON").click()
    geo_json = json.loads(pathlib.Path(d_geo.value.path()).read_text(encoding="utf-8"))
    assert geo_json["type"] == "FeatureCollection" and len(geo_json["features"]) == 41

    # Proposed point list CSV (45 rows + header)
    dl_page.goto(uri + "#systems/cooling/SE/L08-AHU", wait_until="load")
    with dl_page.expect_download() as d_pt:
        dl_page.get_by_role("button", name="Export point list").click()
    pt_csv = pathlib.Path(d_pt.value.path()).read_text(encoding="utf-8-sig").splitlines()
    assert len(pt_csv) == 46 and pt_csv[0] == '"id","device","scope","label","role","unit","state"'

    # Simulation outage CSV (193 x 45 rows + header; missing encoded blank)
    dl_page.goto(uri + "#simulation/outage/SE/660/co2", wait_until="load")
    with dl_page.expect_download() as d_sim:
        dl_page.get_by_role("button", name="Export day CSV").click()
    sim_csv = pathlib.Path(d_sim.value.path()).read_text(encoding="utf-8-sig").splitlines()
    assert len(sim_csv) == 193 * 45 + 1
    assert any(line.endswith(',"missing",""') for line in sim_csv[1:])

    # Keyboard-only Cost draft validation (aria-invalid/aria-describedby) + creation + JSON export
    dl_page.goto(uri + "#cost", wait_until="load")
    dl_page.locator('input[name="value"]').press("Enter")
    expect(dl_page.locator('#cost-form-error[role="alert"]')).to_be_visible()
    expect(dl_page.locator('input[name="description"]')).to_have_attribute("aria-invalid", "true")
    expect(dl_page.locator('input[name="value"]')).to_have_attribute("aria-invalid", "true")
    expect(dl_page.locator('input[name="value"]')).to_have_attribute("aria-describedby", "cost-form-error")
    dl_page.fill('input[name="description"]', "Keyboard filter test")
    dl_page.fill('input[name="value"]', "1250.50")
    dl_page.locator('input[name="value"]').press("Enter")
    expect(dl_page.locator('#cost-form-error')).to_have_count(0)
    assert dl_page.locator('input[name="description"]').get_attribute("aria-invalid") is None
    with dl_page.expect_download() as d_cost:
        dl_page.get_by_role("button", name="Export all years").click()
    cost_json = json.loads(pathlib.Path(d_cost.value.path()).read_text(encoding="utf-8"))
    assert cost_json["currency"] == "SGD" and cost_json["unit"] == "cents" and cost_json["status"] == "draft"
    assert len(cost_json["rows"]) == 1 and cost_json["rows"][0]["cents"] == 125050
    assert not dl_errors, f"Export/keyboard errors: {dl_errors}"
    dl_ctx.close()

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
                assert resp.headers.get("Referrer-Policy") == "no-referrer", f"{ep} missing Referrer-Policy"
                assert resp.headers.get("Cross-Origin-Opener-Policy") == "same-origin", f"{ep} missing COOP"
                assert "camera=()" in resp.headers.get("Permissions-Policy", ""), f"{ep} missing Permissions-Policy"
                assert resp.headers.get("Content-Security-Policy") == "default-src 'none'; frame-ancestors 'none'", (
                    f"{ep} CSP mismatch: {resp.headers.get('Content-Security-Policy')!r}"
                )

        with urllib.request.urlopen(base_url, timeout=5) as doc_resp:
            doc_csp = doc_resp.headers.get("Content-Security-Policy", "")
            assert "connect-src 'self'" in doc_csp and "frame-ancestors 'none'" in doc_csp, f"Doc CSP: {doc_csp!r}"
            assert doc_resp.headers.get("Cross-Origin-Opener-Policy") == "same-origin", "Doc missing COOP"
            assert "camera=()" in doc_resp.headers.get("Permissions-Policy", ""), "Doc missing Permissions-Policy"

        # Verify HPP / unexpected parameter / cross-mode / malformed percent-encoding rejections live on loopback
        for bad_ep, expected_status, expected_err in [
            ("api", 404, "not-found"),
            ("api/v1/services.geojson?", 400, "unexpected-parameter"),
            ("api/v1//services.geojson", 400, "invalid-request-target"),
            ("api/v1/transport/changi?mode=rail&mode=bus&scenario=unconnected&terminal=T3", 400, "duplicate-parameter"),
            ("api/v1/transport/changi?mode=road&scenario=rail-cancellation&terminal=T3", 400, "incompatible-mode-scenario"),
            ("api/v1/green-mark/summary?unexpected=1", 400, "unexpected-parameter"),
            ("api/v1/green-mark/summary?indicator=iaq&indicator=eui&probe=unconnected", 400, "duplicate-parameter"),
            ("api/v1/green-mark/summary?indicator=bogus&probe=unconnected", 400, "invalid-green-mark-parameter"),
            ("api/v1/historian/points?scenario=recovery&point=L08-IAQ.CO2&at=999999999999999", 400, "invalid-at-clock"),
            ("api/v1/historian/points?scenario=recovery&point=%ZZ", 400, "malformed-percent-encoding"),
            (f"api/v1/services.geojson?pad={'a' * 2100}", 414, "uri-too-long"),
        ]:
            try:
                urllib.request.urlopen(base_url + bad_ep, timeout=5)
                raise AssertionError(f"Expected {expected_status} on {bad_ep}")
            except urllib.error.HTTPError as exc:
                assert exc.code == expected_status, f"{bad_ep} returned {exc.code}"
                body = json.loads(exc.read().decode("utf-8"))
                assert body.get("error") == expected_err, f"{bad_ep} body: {body}"

        # Raw dot-segment traversal and Expect: 100-continue must fail closed cleanly
        parsed_base = urllib.parse.urlparse(base_url)
        conn = http.client.HTTPConnection(parsed_base.hostname or "127.0.0.1", parsed_base.port, timeout=5)
        try:
            conn.request("GET", "/api/v1/../api/v1/services.geojson", headers={"Host": parsed_base.netloc})
            raw_resp = conn.getresponse()
            raw_body = json.loads(raw_resp.read().decode("utf-8"))
            assert raw_resp.status == 400, f"Expected 400 on dot-segment traversal, got {raw_resp.status}"
            assert raw_body.get("error") == "invalid-request-target", raw_body

            conn.request(
                "GET",
                "/api/v1/services.geojson",
                headers={"Host": parsed_base.netloc, "Expect": "100-continue"},
            )
            exp_resp = conn.getresponse()
            exp_body = json.loads(exp_resp.read().decode("utf-8"))
            assert exp_resp.status == 417, f"Expected 417 on Expect: 100-continue, got {exp_resp.status}"
            assert exp_body.get("error") == "expectation-failed", exp_body
        finally:
            conn.close()

        # Raw HTTP CONNECT and malformed clientError framing must fail closed cleanly
        import socket as _sock
        with _sock.create_connection((parsed_base.hostname or "127.0.0.1", parsed_base.port or 80), timeout=5) as s:
            s.sendall(f"CONNECT example.com:443 HTTP/1.1\r\nHost: {parsed_base.netloc}\r\n\r\n".encode("ascii"))
            connect_raw = b""
            while True:
                chunk = s.recv(4096)
                if not chunk:
                    break
                connect_raw += chunk
        connect_txt = connect_raw.decode("utf-8", errors="replace")
        assert connect_txt.startswith("HTTP/1.1 405 Method Not Allowed\r\n"), f"Unexpected CONNECT reply: {connect_txt!r}"
        assert "\r\nAllow: GET, HEAD\r\n" in connect_txt, connect_txt
        with _sock.create_connection((parsed_base.hostname or "127.0.0.1", parsed_base.port or 80), timeout=5) as s:
            s.sendall(b"NOT_HTTP_AT_ALL\r\n\r\n")
            bad_raw = b""
            while True:
                chunk = s.recv(4096)
                if not chunk:
                    break
                bad_raw += chunk
        bad_txt = bad_raw.decode("utf-8", errors="replace")
        assert bad_txt.startswith("HTTP/1.1 400 Bad Request\r\n"), f"Unexpected clientError reply: {bad_txt!r}"

        lctx = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
        lpage = lctx.new_page()
        lpage.route("**/api/v1/services.geojson", lambda r: r.abort())
        lpage.goto(base_url + "#review/assets/L08-AHU", wait_until="load")
        alert = lpage.locator('.reg-outage[role="alert"]')
        expect(alert).to_be_visible()
        expect(alert).to_contain_text("Register unavailable")
        assert lpage.locator("main h1").count() == 1, "Service Register outage missing <h1> landmark"
        lpage.unroute("**/api/v1/services.geojson")
        alert.get_by_role("button", name="Retry").click()
        expect(lpage.locator(".register-head")).to_contain_text("Local API · study model")
        expect(lpage.locator(".device-record h1")).to_contain_text("AHU-S")

        # Tampered /api/v1/bim-gis/summary (approvedPlacement=true) fails closed in Service Register and recovers via Retry
        lpage.route(
            "**/api/v1/bim-gis/summary",
            lambda r: r.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "schema": "newport.bim-gis-summary.v1",
                    "provenance": "synthetic-study",
                    "geometry": {"passed": True},
                    "ifcCrosswalk": {"approvedPlacement": True},
                }),
            ),
        )
        lpage.reload(wait_until="load")
        bim_alert = lpage.locator('.reg-outage[role="alert"]')
        expect(bim_alert).to_be_visible()
        expect(bim_alert).to_contain_text("Register unavailable")
        expect(lpage.locator(".device-index")).to_have_count(0)
        lpage.unroute("**/api/v1/bim-gis/summary")
        bim_alert.get_by_role("button", name="Retry").click()
        expect(lpage.locator(".register-head")).to_contain_text("Local API · study model")
        expect(lpage.locator(".device-record h1")).to_contain_text("AHU-S")

        # Malformed 200 JSON payloads fail closed across Historian, Transport and Investigation clients
        lpage.route(
            "**/api/v1/historian/points*",
            lambda r: r.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "schema": "newport.historian-read.v1",
                    "provenance": "synthetic-fixture",
                    "datasetRevision": "synthetic-l08-2026-12-r1",
                    "evaluatedAt": 0,
                    "evaluatedAtUtc": "2026-12-13T01:02:00.000Z",
                    "current": {"pointId": "L08-IAQ.CO2", "state": "missing", "value": 0},
                    "series": [],
                }),
            ),
        )
        lpage.goto(base_url + "#review/historian/recovery/L08-IAQ.CO2", wait_until="load")
        expect(lpage.locator('[role="alert"]')).to_be_visible()
        expect(lpage.get_by_role("button", name="Export synthetic JSON")).to_be_disabled()
        lpage.unroute("**/api/v1/historian/points*")

        lpage.route(
            "**/api/v1/transport/changi*",
            lambda r: r.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "mode": "rail",
                    "scenarioId": "unconnected",
                    "terminal": "T1",
                    "liveFeedConnected": False,
                    "isRealEta": False,
                    "isObservedPosition": False,
                    "isThroughTrain": False,
                    "liveEtaMinutes": None,
                    "badgeText": "Tampered",
                    "status": "withheld-unconnected",
                    "legs": [],
                }),
            ),
        )
        lpage.goto(base_url + "#review/travel/rail/unconnected/T3", wait_until="load")
        trv_alert = lpage.locator('.trv-outage[role="alert"]')
        expect(trv_alert).to_be_visible()
        expect(lpage.locator("body")).not_to_contain_text("Tampered")
        expect(lpage.get_by_role("button", name="Export readiness JSON")).to_be_disabled()
        lpage.unroute("**/api/v1/transport/changi*")
        trv_alert.get_by_role("button", name="Retry").click()
        expect(lpage.locator(".trv-verdict")).to_be_visible()
        expect(lpage.get_by_role("button", name="Export readiness JSON")).to_be_enabled()

        lpage.route(
            "**/api/v1/investigation/maintenance",
            lambda r: r.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "schema": "newport.maintenance-log.v1",
                    "provenance": "live-cmms",
                    "readOnly": True,
                    "autoDispatch": False,
                    "acknowledgementEnabled": False,
                    "records": [],
                }),
            ),
        )
        lpage.goto(base_url + "#review/investigation/fan/SE/660", wait_until="load")
        expect(lpage.locator('[role="alert"]')).to_be_visible()
        expect(lpage.get_by_role("button", name="Export investigation JSON")).to_be_disabled()
        lpage.unroute("**/api/v1/investigation/maintenance")

        # Malformed/certification-claiming 200 JSON on Green Mark loopback fails closed and recovers via Retry
        lpage.route(
            "**/api/v1/green-mark/summary*",
            lambda r: r.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "provenance": "study-readiness-gate",
                    "certificationClaim": True,
                    "qualifiedForVerification": True,
                    "badgeText": "FAKE CERTIFIED",
                }),
            ),
        )
        lpage.goto(base_url + "#green/eui/incompatible-boundary", wait_until="load")
        gm_alert = lpage.locator('.gm-outage[role="alert"]')
        expect(gm_alert).to_be_visible()
        expect(lpage.locator("body")).not_to_contain_text("FAKE CERTIFIED")
        expect(lpage.get_by_role("button", name="Export readiness JSON")).to_be_disabled()
        lpage.unroute("**/api/v1/green-mark/summary*")
        gm_alert.get_by_role("button", name="Retry").click()
        expect(lpage.locator(".gm-drill")).to_contain_text("Energy use intensity")
        expect(lpage.locator(".gm-drill")).to_contain_text("Local loopback API")
        expect(lpage.get_by_role("button", name="Export readiness JSON")).to_be_enabled()

        # 200 OK with wrong Content-Type (text/html proxy page) MUST fail closed in fetchLocalJson
        lpage.route(
            "**/api/v1/green-mark/summary*",
            lambda r: r.fulfill(
                status=200,
                content_type="text/html; charset=utf-8",
                body="<html><body>Captive portal</body></html>",
            ),
        )
        lpage.goto(base_url + "#green/iaq/unconnected", wait_until="load")
        gm_ct_alert = lpage.locator('.gm-outage[role="alert"]')
        expect(gm_ct_alert).to_be_visible()
        expect(lpage.get_by_role("button", name="Export readiness JSON")).to_be_disabled()
        lpage.unroute("**/api/v1/green-mark/summary*")
        gm_ct_alert.get_by_role("button", name="Retry").click()
        expect(lpage.locator(".gm-drill")).to_contain_text("Indoor air quality")
        expect(lpage.get_by_role("button", name="Export readiness JSON")).to_be_enabled()

        # 7a2. Building loopback parity: Green Mark & Maintenance fail closed on tampered 200 JSON and recover via Retry
        lpage.route(
            "**/api/v1/green-mark/summary*",
            lambda r: r.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "provenance": "study-readiness-gate",
                    "certificationClaim": True,
                    "qualifiedForVerification": True,
                    "badgeText": "FAKE CERTIFIED",
                }),
            ),
        )
        lpage.route(
            "**/api/v1/investigation/maintenance",
            lambda r: r.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "schema": "newport.maintenance-log.v1",
                    "provenance": "live-cmms",
                    "readOnly": True,
                    "autoDispatch": False,
                    "acknowledgementEnabled": False,
                    "records": [],
                }),
            ),
        )
        lpage.goto(base_url + "#building", wait_until="load")
        b_gm = lpage.locator(".b-gm-selected")
        expect(b_gm.locator('[role="alert"]')).to_be_visible()
        expect(b_gm).not_to_contain_text("FAKE CERTIFIED")
        expect(b_gm.get_by_role("button", name="Export readiness JSON")).to_be_disabled()
        lpage.unroute("**/api/v1/green-mark/summary*")
        b_gm.locator('[role="alert"]').get_by_role("button", name="Retry").click()
        expect(b_gm).to_contain_text("Local API")
        expect(b_gm.get_by_role("button", name="Export readiness JSON")).to_be_enabled()

        b_inv = lpage.locator(".b-inv")
        b_inv.locator('[data-inv-preset="fan-proof"]').click()
        b_inv.locator(".b-inv-maint summary").click()
        expect(b_inv.locator('.b-inv-maint [role="alert"]')).to_contain_text("Maintenance log API unavailable")
        expect(b_inv.locator(".b-inv-maint")).not_to_contain_text("SYNTH-WO-2026-001")
        lpage.unroute("**/api/v1/investigation/maintenance")
        b_inv.locator('.b-inv-maint [role="alert"]').get_by_role("button", name="Retry").click()
        expect(b_inv.locator(".b-inv-maint")).to_contain_text("SYNTH-WO-2026-001")

        # 7b. GTFS worker resilience under loopback CSP (0-byte, corrupt ZIP, valid ZIP + Remove file)
        lerrors = []
        lpage.on("pageerror", lambda err: lerrors.append(str(err)))
        lpage.on("console", lambda m: lerrors.append(m.text) if m.type == "error" else None)
        lpage.goto(base_url + "#site/1839626476", wait_until="load")
        gtfs_input = lpage.locator('input[aria-label="Import GTFS ZIP"]')
        gtfs_input.set_input_files({"name": "empty.zip", "mimeType": "application/zip", "buffer": b""})
        expect(lpage.locator('.mrt-import [role="alert"]')).to_contain_text("non-empty GTFS ZIP")
        assert gtfs_input.is_enabled(), "GTFS input stayed disabled after 0-byte file"

        gtfs_input.set_input_files({"name": "corrupt.zip", "mimeType": "application/zip", "buffer": b"not-a-zip"})
        expect(lpage.locator('.mrt-import [role="alert"]')).to_contain_text("Could not load timetable:")
        assert gtfs_input.is_enabled(), "GTFS input stayed disabled after corrupt ZIP"

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("agency.txt", "agency_timezone,agency_name\nAsia/Singapore,Fixture\n")
            zf.writestr("routes.txt", "route_id,route_type\new,1\n")
            zf.writestr("stops.txt", "stop_id,stop_name,parent_station\nt,EW15,\nr,Raffles Place,\n")
            zf.writestr(
                "calendar.txt",
                "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n"
                "all,1,1,1,1,1,1,1,20260101,20271231\n",
            )
            zf.writestr("trips.txt", "route_id,trip_id,service_id,trip_headsign\new,t1,all,Eastbound\n")
            zf.writestr("stop_times.txt", "trip_id,stop_id,stop_sequence,departure_time,pickup_type,timepoint\nt1,t,1,09:00:00,,1\nt1,r,2,09:03:00,,1\n")
        gtfs_input.set_input_files({"name": "valid.zip", "mimeType": "application/zip", "buffer": buf.getvalue()})
        remove_btn = lpage.locator(".mrt-import").get_by_role("button", name="Remove file")
        expect(remove_btn).to_be_visible()
        expect(lpage.locator('input[aria-label="Replace ZIP"]')).to_have_count(1)
        assert lpage.locator('.mrt-import [role="alert"]').count() == 0
        remove_btn.click()
        expect(lpage.locator(".mrt-import")).to_contain_text("No timetable loaded")
        expect(lpage.locator('input[aria-label="Import GTFS ZIP"]')).to_have_count(1)
        assert not lerrors, f"Loopback GTFS/CSP errors: {lerrors}"
        lctx.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)

    # 8. Browser Back/Forward hash history, Historian self-compare disable, 3D WebGL keyboard orbit + context loss & WCAG 1.4.11 focus contrast
    qctx = browser.new_context(viewport={"width": 1280, "height": 900}, offline=True, reduced_motion="reduce")
    qpage = qctx.new_page()
    qerrors = []
    qpage.on("pageerror", lambda err: qerrors.append(str(err)))
    qpage.on("console", lambda m: qerrors.append(m.text) if m.type == "error" else None)

    # 8a. Back/Forward across interactive hash-synced views + empty oldURL HashChangeEvent resilience
    qpage.goto(uri + "#building", wait_until="load")
    qpage.goto(uri + "#green", wait_until="load")
    qpage.locator('select[aria-label="Selected indicator"]').select_option("eui")
    expect(qpage).to_have_url(uri + "#green/eui/unconnected")
    qpage.goto(uri + "#review/travel", wait_until="load")
    qpage.locator('select[aria-label="Changi corridor mode"]').select_option("road")
    expect(qpage).to_have_url(uri + "#review/travel/road/unconnected/T3")
    qpage.locator('select[aria-label="Changi gate test scenario"]').select_option("road-missing-segment")
    expect(qpage).to_have_url(uri + "#review/travel/road/road-missing-segment/T3")
    qpage.goto(uri + "#review/investigation/fan/SE/660", wait_until="load")
    qpage.locator('select[aria-label="Investigation zone"]').select_option("NW")
    expect(qpage).to_have_url(uri + "#review/investigation/fan/NW/660")

    qpage.go_back()
    expect(qpage).to_have_url(uri + "#review/investigation/fan/SE/660")
    assert qpage.locator('select[aria-label="Investigation zone"]').input_value() == "SE"
    qpage.go_back()
    expect(qpage).to_have_url(uri + "#review/travel/road/road-missing-segment/T3")
    assert qpage.locator('select[aria-label="Changi gate test scenario"]').input_value() == "road-missing-segment"
    qpage.go_back()
    expect(qpage).to_have_url(uri + "#review/travel/road/unconnected/T3")
    qpage.go_back()
    qpage.go_back()
    expect(qpage).to_have_url(uri + "#green/eui/unconnected")
    assert qpage.locator('select[aria-label="Selected indicator"]').input_value() == "eui"
    qpage.go_forward()
    qpage.go_forward()
    qpage.go_forward()
    expect(qpage).to_have_url(uri + "#review/travel/road/road-missing-segment/T3")

    # Synthetic HashChangeEvent with empty oldURL must never throw
    qpage.evaluate('window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL: "", newURL: location.href }))')

    # 8b. Historian Compare point disables active Proposed point option to prevent manual self-comparison
    qpage.goto(uri + "#review/historian/recovery/L08-IAQ.CO2", wait_until="load")
    assert qpage.locator('select[aria-label="Compare point"] option[value="L08-IAQ.CO2"]').is_disabled()
    qpage.locator('select[aria-label="Proposed point"]').select_option("L08-IAQ.TEMP")
    assert qpage.locator('select[aria-label="Compare point"] option[value="L08-IAQ.TEMP"]').is_disabled()
    assert not qpage.locator('select[aria-label="Compare point"] option[value="L08-IAQ.CO2"]').is_disabled()

    # 8c. CSS --mono token defined + WCAG 1.4.11 focus-visible contrast >= 3.0:1 on light and dark surfaces
    css_metrics = qpage.evaluate("""() => {
      const root = getComputedStyle(document.documentElement);
      const mono = root.getPropertyValue("--mono").trim();
      const focusLight = root.getPropertyValue("--focus").trim();
      const focusDark = root.getPropertyValue("--focus-dark").trim();
      return { mono, focusLight, focusDark };
    }""")
    assert css_metrics["mono"], f"--mono CSS token undefined: {css_metrics}"
    assert css_metrics["focusLight"] and css_metrics["focusDark"], f"Focus tokens missing: {css_metrics}"

    def _hex_lum(h: str) -> float:
        h = h.lstrip("#")
        rgb = [int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
        lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]

    def _contrast(a: str, b: str) -> float:
        la, lb = _hex_lum(a), _hex_lum(b)
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)

    assert _contrast(css_metrics["focusLight"], "#ffffff") >= 3.0, f"Low light focus contrast: {css_metrics}"
    assert _contrast(css_metrics["focusLight"], "#eff4f5") >= 3.0, f"Low panel focus contrast: {css_metrics}"
    assert _contrast(css_metrics["focusDark"], "#112936") >= 3.0, f"Low dark focus contrast: {css_metrics}"

    # 8d. 3D WebGL keyboard orbit/reset + webglcontextlost clean fallback
    qpage.goto(uri + "#building", wait_until="load")
    canvas = qpage.locator(".viewer canvas")
    assert canvas.get_attribute("tabindex") == "0", "3D canvas should be keyboard focusable"
    canvas.focus()
    assert qpage.evaluate("document.activeElement?.tagName") == "CANVAS"
    compass_before = qpage.locator(".viewer .compass i").evaluate("el => el.style.transform")
    qpage.keyboard.press("ArrowRight")
    qpage.keyboard.press("ArrowRight")
    compass_after = qpage.locator(".viewer .compass i").evaluate("el => el.style.transform")
    assert compass_after != compass_before, f"Keyboard ArrowRight did not orbit 3D camera: {compass_before!r}"
    qpage.keyboard.press("Home")
    compass_reset = qpage.locator(".viewer .compass i").evaluate("el => el.style.transform")
    assert compass_reset == compass_before, f"Keyboard Home did not reset 3D camera: {compass_reset!r} vs {compass_before!r}"

    # Dispatch cancelable webglcontextlost: listener must preventDefault, dispose cleanly and render fallback
    prevented = qpage.evaluate("""() => {
      const c = document.querySelector(".viewer canvas");
      const ev = new Event("webglcontextlost", { cancelable: true });
      c.dispatchEvent(ev);
      return ev.defaultPrevented;
    }""")
    assert prevented is True, "webglcontextlost must call preventDefault()"
    expect(qpage.locator('.viewer .fallback[role="status"]')).to_be_visible()
    assert qpage.locator(".viewer canvas").get_attribute("tabindex") == "-1"

    # 8e. Simulation navbar reset after replaceState (stale-hash bailout regression)
    qpage.goto(uri + "#simulation", wait_until="load")
    qpage.get_by_role("combobox", name="Scenario", exact=True).select_option("fan")
    qpage.locator('[data-sim-zone="NW"]').click()
    assert qpage.url.endswith("#simulation/fan/NW/660/temp"), qpage.url
    qpage.locator('header nav a[href="#simulation"]').click()
    expect(qpage.get_by_role("combobox", name="Scenario", exact=True)).to_have_value("reference")
    expect(qpage.locator(".lab-trend h2")).to_contain_text("SE trend")

    # 8f. Service Register unknown device keeps <h1> landmark + VAV-SE conflict probe hint link
    qpage.goto(uri + "#review/assets/UNKNOWN", wait_until="load")
    assert qpage.locator("main h1").count() == 1, "Unknown device view missing <h1> landmark"
    expect(qpage.locator("main h1")).to_contain_text("Unknown device")
    qpage.goto(uri + "#review/assets/L08-AHU", wait_until="load")
    qpage.get_by_label("Test revision-conflict probe (VAV-SE)").check()
    expect(qpage.locator('.ifc-card a[href="#review/assets/VAV-SE/SE/cooling"]')).to_be_visible()

    # 8g. Cost Planner cross-tab storage change & corrupt storage in-place recovery
    qpage.goto(uri + "#cost", wait_until="load")
    qpage.evaluate("""() => {
      localStorage.setItem('newport.draft.v1', JSON.stringify([{
        id: 'ext-1',
        asset: 'L08-AHU',
        kind: 'OPEX',
        year: new Date().getFullYear(),
        cents: 5500,
        description: 'External tab update'
      }]));
    }""")
    qpage.get_by_label("Description").fill("Local edit")
    qpage.get_by_label("Amount (SGD)").fill("100")
    qpage.get_by_role("button", name="Save cost").click()
    expect(qpage.locator('#cost-form-error[role="alert"]')).to_contain_text("Storage changed")
    qpage.get_by_role("button", name="Reload saved drafts").click()
    expect(qpage.locator(".ledger")).to_contain_text("External tab update")
    qpage.evaluate("localStorage.removeItem('newport.draft.v1')")

    # 8h. Building asset aria-current, Historian hyphen-free compare text, Site aria-pressed, SVG device title & empty-device recovery
    qpage.goto(uri + "#building/8/L08-AHU", wait_until="load")
    expect(qpage.locator('aside a.pick.selected')).to_have_attribute("aria-current", "true")
    expect(qpage.locator(".b-hist-compare")).to_contain_text("primary missing")
    expect(qpage.locator(".b-hist-compare")).not_to_contain_text("primary-missing")

    qpage.goto(uri + "#site/410478304", wait_until="load")
    expect(qpage.locator('aside button.pick.selected')).to_have_attribute("aria-pressed", "true")
    expect(qpage.locator('aside button.pick:not(.selected)').first).to_have_attribute("aria-pressed", "false")

    qpage.goto(uri + "#site/device/VAV-SE", wait_until="load")
    assert "not surveyed" in qpage.locator('svg g[data-site-device="VAV-SE"] title').text_content().lower()

    qpage.goto(uri + "#site/device", wait_until="load")
    expect(qpage.locator("aside")).not_to_contain_text("matches “”")
    expect(qpage.locator('aside a[href="#site"]')).to_be_visible()
    qpage.goto(uri + "#site/device/UNKNOWN", wait_until="load")
    expect(qpage.locator("aside")).to_contain_text("UNKNOWN")
    expect(qpage.locator('aside a[href="#site"]')).to_be_visible()

    # 8i. Service Register live search count + Clear search recovery, Historian drill-down non-hyphenated compare, and aria-pressed playback/toggle states
    qpage.goto(uri + "#review/assets/VAV-SE", wait_until="load")
    expect(qpage.locator('.device-search p.muted[aria-live="polite"]')).to_contain_text("41 of 41 devices")
    qpage.get_by_label("Find equipment or point").fill("zz-nonexistent-query")
    expect(qpage.locator('.device-search p.muted[aria-live="polite"]')).to_contain_text("0 of 41 devices")
    qpage.get_by_role("button", name="Clear search").click()
    expect(qpage.locator('.device-search p.muted[aria-live="polite"]')).to_contain_text("41 of 41 devices")

    qpage.goto(uri + "#review/historian/recovery/L08-IAQ.CO2/late", wait_until="load")
    expect(qpage.locator('[data-historian-compare="primary-missing"]')).to_contain_text("Comparison withheld (primary missing)")
    expect(qpage.locator('[data-historian-compare="primary-missing"]')).not_to_contain_text("primary-missing")

    qpage.goto(uri + "#systems/cooling/SE", wait_until="load")
    fit_btn = qpage.locator("button.fit-route")
    expect(fit_btn).to_have_attribute("aria-pressed", "false")
    fit_btn.click()
    expect(fit_btn).to_have_attribute("aria-pressed", "true")
    air_btn = qpage.locator(".air-guide button")
    expect(air_btn).to_have_attribute("aria-pressed", "false")
    air_btn.click()
    expect(air_btn).to_have_attribute("aria-pressed", "true")
    air_btn.click()
    expect(air_btn).to_have_attribute("aria-pressed", "false")

    qpage.goto(uri + "#simulation/reference/SE/660/temp", wait_until="load")
    sim_play = qpage.locator('.lab-actions button[aria-label="Play"]')
    expect(sim_play).to_have_attribute("aria-pressed", "false")

    qpage.goto(uri + "#building/8/cooling/SE", wait_until="load")
    b_play = qpage.locator('.b-scrub button[aria-label="Play simulation"]')
    expect(b_play).to_have_attribute("aria-pressed", "false")

    qpage.goto(uri + "#building/mrt/EW15/EW14", wait_until="load")
    train_btn = qpage.locator(".b-train button")
    expect(train_btn).to_have_attribute("aria-pressed", "false")

    qpage.goto(uri + "#site/1839626476", wait_until="load")
    expect(qpage.locator(".mrt-demo button.primary")).to_have_attribute("aria-pressed", "false")
    assert "mapped mrt lines" in (qpage.locator(".mrt-plot svg title").text_content() or "").lower()
    expect(qpage.locator('.mrt-plot svg a[aria-current="page"]')).to_have_count(1)

    # 8j. Percent-encoded hash deep links, scroll preservation in Service Register, Reading quality regression cases,
    # 3D canvas modifier-key safety / compass aria-hidden / pin aria-current, and SVG plan aria-label + focus contrast
    qpage.goto(uri + "#review/assets/VAV%2DSE/SE/cooling", wait_until="load")
    expect(qpage.locator(".device-record")).to_contain_text("VAV-SE")
    expect(qpage.locator(".device-record h1")).to_contain_text("Variable air volume box")
    qpage.goto(uri + "#site/device/L08%2DAHU", wait_until="load")
    expect(qpage.locator("aside")).to_contain_text("L08-AHU")
    qpage.goto(uri + "#review/assets/%ZZ", wait_until="load")
    expect(qpage.locator("main h1")).to_contain_text("Unknown device")

    # Intra-tab Service Register switch preserves scroll position instead of jumping to top
    qpage.goto(uri + "#review/assets/L08-AHU", wait_until="load")
    qpage.evaluate("window.scrollTo(0, 220)")
    scroll_before = qpage.evaluate("window.scrollY")
    assert scroll_before > 0, f"Expected non-zero scroll before register switch, got {scroll_before}"
    qpage.locator('.device-index a[href="#review/assets/VAV-SE"]').click()
    expect(qpage.locator(".device-record")).to_contain_text("VAV-SE")
    assert qpage.evaluate("window.scrollY") == scroll_before, "Service Register intra-tab click jumped scroll to top"

    # Reading quality interactive lab covers newer invalid-quality & late-after-gap regressions with aria-live output
    qpage.goto(uri + "#review/data", wait_until="load")
    replay_out = qpage.locator(".replay output")
    expect(replay_out).to_have_attribute("aria-live", "polite")
    qpage.get_by_label("Replay case").select_option("bad-quality")
    expect(replay_out).to_contain_text("Withheld · invalid")
    qpage.get_by_label("Replay case").select_option("late-gap")
    expect(replay_out).to_contain_text("Withheld · missing")

    # 3D Viewer accessibility: aria-roledescription, aria-keyshortcuts, decorative compass hidden, active pin aria-current,
    # and modifier-key shortcuts (Ctrl/Alt/Meta) must NOT be intercepted by canvas onKeyDown
    qpage.goto(uri + "#building/8/L08-AHU", wait_until="load")
    v_canvas = qpage.locator(".viewer canvas")
    expect(v_canvas).to_have_attribute("aria-roledescription", "3D model viewer")
    assert "ArrowLeft" in (v_canvas.get_attribute("aria-keyshortcuts") or "")
    expect(qpage.locator(".viewer .compass")).to_have_attribute("aria-hidden", "true")
    expect(qpage.locator(".viewer a.pin.active")).to_have_attribute("aria-current", "true")
    v_canvas.focus()
    compass_mod_before = qpage.locator(".viewer .compass i").evaluate("el => el.style.transform")
    ctrl_prevented = qpage.evaluate("""() => {
      const c = document.querySelector(".viewer canvas");
      const ev = new KeyboardEvent("keydown", { key: "ArrowRight", ctrlKey: true, cancelable: true, bubbles: true });
      c.dispatchEvent(ev);
      return ev.defaultPrevented;
    }""")
    assert ctrl_prevented is False, "Canvas onKeyDown hijacked Ctrl+ArrowRight"
    assert qpage.locator(".viewer .compass i").evaluate("el => el.style.transform") == compass_mod_before

    # 2D SVG Floor Plan dynamic aria-label and WCAG 1.4.11 focus-visible stroke contrast >= 3.0:1
    qpage.goto(uri + "#systems/cooling/SE/L08-AHU", wait_until="load")
    plan_svg = qpage.locator("svg.service-plan")
    plan_label = (plan_svg.get_attribute("aria-label") or "").lower()
    assert "cooling" in plan_label and "keppel east" in plan_label, f"Missing dynamic SVG plan label: {plan_label!r}"
    plan_device = qpage.locator("svg.service-plan a.plan-device").first
    plan_device.focus()
    qpage.keyboard.press("Tab")
    focused_stroke = qpage.evaluate("""() => {
      const el = document.querySelector("svg.service-plan a.plan-device:focus-visible rect");
      if (!el) return null;
      return getComputedStyle(el).stroke;
    }""")
    assert focused_stroke and focused_stroke != "rgb(241, 167, 65)", (
        f"SVG plan-device focus stroke still uses low-contrast #f1a741: {focused_stroke!r}"
    )

    # Session 12 — WCAG 1.4.11 focus contrast on MRT GTFS import label, Site SVG accessibility + device Reset map,
    # Planner Remove/Cancel keyboard focus management, and uniform fail-closed export error alerts across all views
    qpage.goto(uri + "#site/1839626476", wait_until="load")
    qpage.locator(".mrt-load input[type='file']").focus()
    mrt_load_outline = qpage.locator(".mrt-load").evaluate("el => getComputedStyle(el).outlineColor")
    assert mrt_load_outline == "rgb(184, 84, 0)", (
        f"Expected WCAG 1.4.11 #b85400 outline on .mrt-load:focus-within, got {mrt_load_outline!r}"
    )

    qpage.goto(uri + "#site", wait_until="load")
    assert qpage.locator("svg.atlas > title").count() == 1, "Expected <title> inside svg.atlas"
    qpage.locator('svg.atlas a', has_text="Bus").first.click()
    expect(qpage.locator('svg.atlas a[aria-current="true"]')).to_have_count(1)
    qpage.goto(uri + "#site/device/L08-AHU", wait_until="load")
    qpage.get_by_role("button", name="Zoom in").click()
    qpage.get_by_role("button", name="Reset map").click()
    assert qpage.evaluate("location.hash") == "#site/device/L08-AHU", (
        f"Reset map navigated away from inspected device: {qpage.evaluate('location.hash')!r}"
    )

    # Planner keyboard focus moves safely to Cancel on Remove click and returns to Remove button on Cancel
    qpage.goto(uri + "#cost", wait_until="load")
    qpage.evaluate("localStorage.clear()")
    qpage.reload(wait_until="load")
    qpage.get_by_label("Description").fill("Focus check item")
    qpage.get_by_label("Amount (SGD)").fill("125.00")
    qpage.get_by_role("button", name="Save cost").click()
    qpage.get_by_role("button", name="Remove Focus check item").click()
    active_on_confirm = qpage.evaluate("document.activeElement && document.activeElement.textContent.trim()")
    assert active_on_confirm == "Cancel", f"Expected focus on Cancel button, got {active_on_confirm!r}"
    qpage.keyboard.press("Enter")
    active_after_cancel = qpage.evaluate("document.activeElement && document.activeElement.getAttribute('aria-label')")
    assert active_after_cancel == "Remove Focus check item", (
        f"Expected focus restored to Remove button after Cancel, got {active_after_cancel!r}"
    )

    # Uniform fail-closed export error alerts when blob creation fails across all export routes
    export_routes = [
        ("#cost", "Export all years"),
        ("#building/8", "Export readiness JSON"),
        ("#green/iaq/unconnected", "Export readiness JSON"),
        ("#review/travel/rail/unconnected/T1", "Export readiness JSON"),
        ("#review/historian/recovery/L08-IAQ.CO2", "Export synthetic JSON"),
        ("#review/investigation/ahu-fan/SE/660", "Export investigation JSON"),
        ("#review/assets/L08-AHU", "Export GeoJSON"),
        ("#simulation/reference/SE/co2", "Export day CSV"),
    ]
    for route_hash, btn_name in export_routes:
        qpage.goto(uri + route_hash, wait_until="load")
        qpage.evaluate("""() => {
          window.__origCreateObjUrl = URL.createObjectURL;
          URL.createObjectURL = () => { throw new Error("Simulated blob failure"); };
        }""")
        qpage.get_by_role("button", name=btn_name).first.click()
        alerts = qpage.locator('[role="alert"]')
        found_export_alert = False
        for i in range(alerts.count()):
            txt = alerts.nth(i).inner_text().lower()
            if "export" in txt or "download" in txt:
                found_export_alert = True
                break
        qpage.evaluate("""() => {
          if (window.__origCreateObjUrl) URL.createObjectURL = window.__origCreateObjUrl;
        }""")
        assert found_export_alert, f"Silent export failure on {route_hash} ({btn_name}) — expected visible role='alert'"

    # Session 13 — Clean 4-segment #systems/<layer>/<zone>/3d + legacy //3d, clearing stale Systems export alert,
    # and accessible Simulation chart role='img' + aria-label
    for sys_3d in ("#systems/cooling/NW/3d", "#systems/cooling/NW//3d"):
        qpage.goto(uri + sys_3d, wait_until="load")
        expect(qpage.locator('.mode-links a[aria-current="true"]')).to_contain_text("3D cutaway")
        expect(qpage.locator(".drawing-state")).to_contain_text("Exploded view")
    power_href = qpage.locator('.layer-links a', has_text="Electrical").get_attribute("href")
    assert power_href == "#systems/power/NW/3d", f"Expected clean 3D layer link without //3d, got {power_href!r}"

    qpage.goto(uri + "#systems/cooling/SE/L08-AHU", wait_until="load")
    qpage.evaluate("""() => {
      window.__origCreateObjUrl = URL.createObjectURL;
      URL.createObjectURL = () => { throw new Error("Simulated blob failure"); };
    }""")
    qpage.get_by_role("button", name="Export point list").click()
    expect(qpage.locator('.schedule-download [role="alert"]')).to_be_visible()
    qpage.evaluate("""() => {
      if (window.__origCreateObjUrl) URL.createObjectURL = window.__origCreateObjUrl;
    }""")
    qpage.locator(".layer-links a", has_text="Electrical").click()
    expect(qpage.locator('.schedule-download [role="alert"]')).to_have_count(0)

    qpage.goto(uri + "#simulation/reference/SE/660/co2", wait_until="load")
    sim_chart = qpage.locator("svg.lab-chart")
    expect(sim_chart).to_have_attribute("role", "img")
    sim_label = sim_chart.get_attribute("aria-label") or ""
    assert "11:00 SGT" in sim_label and "ppm" in sim_label, f"Unexpected simulation chart aria-label: {sim_label!r}"

    # Session 14 — AirGuide stays opt-in after switching away from cooling; scoped export alerts clear on selection/hash change
    qpage.goto(uri + "#building/8/cooling/SE", wait_until="load")
    b_air_btn = qpage.locator(".air-guide button")
    expect(b_air_btn).to_have_attribute("aria-pressed", "false")
    b_air_btn.click()
    expect(b_air_btn).to_have_attribute("aria-pressed", "true")
    qpage.get_by_role("link", name="Electrical", exact=True).click()
    expect(qpage.locator(".air-guide")).to_have_count(0)
    qpage.get_by_role("link", name="Cooling", exact=True).click()
    expect(qpage.locator(".air-guide button")).to_have_attribute("aria-pressed", "false")

    # Historian: changing Compare point clears stale export error alert
    qpage.goto(uri + "#review/historian/recovery/L08-IAQ.CO2", wait_until="load")
    qpage.evaluate("""() => {
      window.__origCreateObjUrl = URL.createObjectURL;
      URL.createObjectURL = () => { throw new Error("Simulated blob failure"); };
    }""")
    qpage.get_by_role("button", name="Export synthetic JSON").click()
    expect(qpage.locator('.hist-drill .alert[role="alert"]')).to_be_visible()
    qpage.evaluate("""() => {
      if (window.__origCreateObjUrl) URL.createObjectURL = window.__origCreateObjUrl;
    }""")
    qpage.locator('select[aria-label="Compare point"]').select_option("L08-IAQ.TEMP")
    expect(qpage.locator('.hist-drill .alert[role="alert"]')).to_have_count(0)

    # Travel: hash navigation while mounted clears stale export error alert
    qpage.goto(uri + "#review/travel/rail/unconnected/T3", wait_until="load")
    qpage.evaluate("""() => {
      window.__origCreateObjUrl = URL.createObjectURL;
      URL.createObjectURL = () => { throw new Error("Simulated blob failure"); };
    }""")
    qpage.get_by_role("button", name="Export readiness JSON").click()
    expect(qpage.locator('.trv-gate .alert[role="alert"]')).to_be_visible()
    qpage.evaluate("""() => {
      if (window.__origCreateObjUrl) URL.createObjectURL = window.__origCreateObjUrl;
    }""")
    qpage.goto(uri + "#review/travel/road/unconnected/T1", wait_until="load")
    expect(qpage.locator('.trv-gate .alert[role="alert"]')).to_have_count(0)

    # Service Register: selecting a different device clears stale export error alert
    qpage.goto(uri + "#review/assets/L08-AHU", wait_until="load")
    qpage.evaluate("""() => {
      window.__origCreateObjUrl = URL.createObjectURL;
      URL.createObjectURL = () => { throw new Error("Simulated blob failure"); };
    }""")
    qpage.get_by_role("button", name="Export GeoJSON").click()
    expect(qpage.locator('.alert[role="alert"]')).to_be_visible()
    qpage.evaluate("""() => {
      if (window.__origCreateObjUrl) URL.createObjectURL = window.__origCreateObjUrl;
    }""")
    qpage.locator('.device-index a[href="#review/assets/VAV-SE"]').click()
    expect(qpage.locator('.alert[role="alert"]')).to_have_count(0)

    # Session 15 — Historian legend hides unplotted peer swatch on incompatible units,
    # Building Green Mark section vs select have distinct accessible labels, and Investigation preset aria-pressed checks zone parity
    qpage.goto(uri + "#building/8/cooling/SE/VAV-SE", wait_until="load")
    expect(qpage.locator(".b-hist")).to_contain_text("VAV-SE.FLOW")
    expect(qpage.locator(".b-hist")).to_contain_text("Incompatible units")
    expect(qpage.locator(".b-hist-legend i.dashed")).to_have_count(0)

    qpage.goto(uri + "#building/8/cooling/SE/L08-AHU", wait_until="load")
    expect(qpage.locator(".b-hist-legend i.dashed")).to_have_count(1)

    qpage.goto(uri + "#building", wait_until="load")
    gm_section_label = qpage.locator("section.b-gm-selected").get_attribute("aria-label")
    gm_select_label = qpage.locator("section.b-gm-selected select").first.get_attribute("aria-label")
    assert gm_section_label and gm_select_label and gm_section_label != gm_select_label, (
        f"Duplicate Green Mark aria-label on section and select: {gm_section_label!r} vs {gm_select_label!r}"
    )
    expect(qpage.get_by_label("Selected Green Mark indicator")).to_have_count(1)

    qpage.goto(uri + "#review/investigation/fan/SE/660", wait_until="load")
    fan_preset = qpage.locator(".inv-preset-bar button", has_text="Fan proof vs command echo")
    expect(fan_preset).to_have_attribute("aria-pressed", "true")
    qpage.locator('select[aria-label="Investigation zone"]').select_option("NW")
    expect(fan_preset).to_have_attribute("aria-pressed", "false")
    fan_preset.click()
    expect(qpage.locator('select[aria-label="Investigation zone"]')).to_have_value("SE")
    expect(fan_preset).to_have_attribute("aria-pressed", "true")

    # Session 16 — Historian drill-down chart legend parity, Green Mark active card aria-current, and decorative Site north aria-hidden
    qpage.goto(uri + "#review/historian/recovery/L08-IAQ.CO2", wait_until="load")
    expect(qpage.locator(".hist-drill-legend")).to_be_visible()
    expect(qpage.locator(".hist-drill-legend i.solid")).to_have_count(1)
    expect(qpage.locator(".hist-drill-legend i.dashed")).to_have_count(1)
    expect(qpage.locator(".hist-drill-legend i.gap")).to_have_count(1)
    expect(qpage.locator(".hist-drill-legend i.late")).to_have_count(1)
    expect(qpage.locator(".hist-drill-legend i.clock")).to_have_count(1)
    qpage.locator('select[aria-label="Compare point"]').select_option("L08-IAQ.TEMP")
    expect(qpage.locator(".hist-drill-legend i.dashed")).to_have_count(0)

    qpage.goto(uri + "#green/iaq/unconnected", wait_until="load")
    expect(qpage.locator('a.metric-link[aria-current="true"]')).to_have_count(1)
    expect(qpage.locator('[data-indicator="Indoor air quality"] a.metric-link')).to_have_attribute("aria-current", "true")
    qpage.locator('select[aria-label="Selected indicator"]').select_option("eui")
    expect(qpage.locator('a.metric-link[aria-current="true"]')).to_have_count(1)
    expect(qpage.locator('[data-indicator="Energy use intensity"] a.metric-link')).to_have_attribute("aria-current", "true")

    qpage.goto(uri + "#site", wait_until="load")
    expect(qpage.locator(".view.map .north")).to_have_attribute("aria-hidden", "true")

    # Session 16 — Cost Planner export-error retry lifecycle & keyboard focus preservation on row removal
    qpage.goto(uri + "#cost", wait_until="load")
    qpage.evaluate("() => localStorage.removeItem('newport.draft.v1')")
    qpage.reload(wait_until="load")
    qpage.locator('input[name="description"]').fill("Alpha chiller valve")
    qpage.locator('input[name="value"]').fill("1200.00")
    qpage.get_by_role("button", name="Save cost").click()
    qpage.locator('input[name="description"]').fill("Beta sensor kit")
    qpage.locator('input[name="value"]').fill("450.00")
    qpage.get_by_role("button", name="Save cost").click()
    expect(qpage.locator(".ledger .line")).to_have_count(2)

    # Trigger export failure, verify alert appears, then recover URL.createObjectURL and retry -> alert clears
    qpage.evaluate(
        """() => {
          window.__origCreateObjectURL = URL.createObjectURL;
          URL.createObjectURL = () => { throw new Error('simulated blob failure'); };
        }"""
    )
    qpage.get_by_role("button", name="Export all years").click()
    expect(qpage.locator('[role="alert"]')).to_contain_text("Export failed validation")
    qpage.evaluate("() => { URL.createObjectURL = window.__origCreateObjectURL; }")
    with qpage.expect_download() as cost_dl:
        qpage.get_by_role("button", name="Export all years").click()
    assert cost_dl.value.suggested_filename == "newport-draft.json"
    expect(qpage.locator('[role="alert"]')).to_have_count(0)

    # Confirming removal of top item moves keyboard focus to surviving row's Remove button (never document.body)
    qpage.get_by_role("button", name="Remove Beta sensor kit").click()
    qpage.locator(".ledger .actions button", has_text="Remove").click()
    expect(qpage.locator(".ledger .line")).to_have_count(1)
    active_after_first = qpage.evaluate(
        "() => ({ tag: document.activeElement?.tagName, label: document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim() || '' })"
    )
    assert active_after_first["tag"] == "BUTTON" and active_after_first["label"] == "Remove Alpha chiller valve", (
        f"Expected focus on surviving Remove button, got {active_after_first}"
    )

    # Confirming removal of final item moves keyboard focus cleanly to the ledger heading (never document.body)
    qpage.get_by_role("button", name="Remove Alpha chiller valve").click()
    qpage.locator(".ledger .actions button", has_text="Remove").click()
    expect(qpage.locator(".ledger .line")).to_have_count(0)
    active_after_last = qpage.evaluate(
        "() => ({ tag: document.activeElement?.tagName, text: document.activeElement?.textContent?.trim() || '' })"
    )
    assert active_after_last["tag"] == "H2" and "Draft estimates" in active_after_last["text"], (
        f"Expected focus on Draft estimates heading, got {active_after_last}"
    )

    # Session 17 — Focus restoration on self-unmounting Clear search / Remove file / Reload saved drafts,
    # non-stacking Cost export error on invalid submit, and decorative swatch / MRT north aria-hidden parity
    qpage.goto(uri + "#review/assets/L08-AHU", wait_until="load")
    qpage.get_by_label("Find equipment or point").fill("zzzz-no-match")
    clear_btn = qpage.get_by_role("button", name="Clear search")
    expect(clear_btn).to_be_visible()
    clear_btn.focus()
    qpage.keyboard.press("Enter")
    expect(qpage.get_by_label("Find equipment or point")).to_have_value("")
    active_after_clear = qpage.evaluate(
        "() => ({ tag: document.activeElement?.tagName, type: document.activeElement?.getAttribute('type') || '' })"
    )
    assert active_after_clear["tag"] == "INPUT" and active_after_clear["type"] == "search", (
        f"Expected Clear search to restore focus to search input, got {active_after_clear}"
    )

    # Site MRT: decorative north indicator aria-hidden and Remove file restores focus to GTFS file input
    qpage.goto(uri + "#site/13987546455", wait_until="load")
    expect(qpage.locator(".mrt-maphead > span")).to_have_attribute("aria-hidden", "true")
    gtfs_buf = io.BytesIO()
    with zipfile.ZipFile(gtfs_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("agency.txt", "agency_name,agency_timezone\nTest,Asia/Singapore\n")
        zf.writestr("calendar_dates.txt", "service_id,date,exception_type\nX,20261216,1\n")
        zf.writestr("routes.txt", "route_id,route_type\nF,1\n")
        zf.writestr("trips.txt", "route_id,service_id,trip_id\nF,X,1\n")
        zf.writestr("stops.txt", "stop_id,stop_name\nA,CC32\nB,Cantonment\n")
        zf.writestr("stop_times.txt", "trip_id,stop_id,stop_sequence,departure_time\n1,A,1,11:30:00\n1,B,2,11:33:00\n")
    qpage.locator('.mrt-import input[type="file"]').set_input_files(
        {"name": "focus-check.zip", "mimeType": "application/zip", "buffer": gtfs_buf.getvalue()}
    )
    remove_gtfs_btn = qpage.get_by_role("button", name="Remove file")
    expect(remove_gtfs_btn).to_be_visible()
    remove_gtfs_btn.focus()
    qpage.keyboard.press("Enter")
    expect(remove_gtfs_btn).to_have_count(0)
    active_after_remove_gtfs = qpage.evaluate(
        "() => ({ tag: document.activeElement?.tagName, type: document.activeElement?.getAttribute('type') || '' })"
    )
    assert active_after_remove_gtfs["tag"] == "INPUT" and active_after_remove_gtfs["type"] == "file", (
        f"Expected Remove file to restore focus to GTFS file input, got {active_after_remove_gtfs}"
    )

    # Cost Planner: Reload saved drafts restores focus to ledger heading, and invalid submit clears stale export alert
    qpage.goto(uri + "#cost", wait_until="load")
    qpage.evaluate("() => localStorage.removeItem('newport.draft.v1')")
    qpage.reload(wait_until="load")
    qpage.locator('input[name="description"]').fill("Pump seal")
    qpage.locator('input[name="value"]').fill("320.00")
    qpage.get_by_role("button", name="Save cost").click()
    # Mutate localStorage externally to trigger stale-storage Reload saved drafts button
    qpage.evaluate("""() => {
      const cur = JSON.parse(localStorage.getItem('newport.draft.v1') || '[]');
      cur.push({ id: 'ext-1', asset: 'L08-AHU', kind: 'OPEX', year: new Date().getFullYear(), cents: 50000, description: 'External tab edit' });
      localStorage.setItem('newport.draft.v1', JSON.stringify(cur));
    }""")
    qpage.locator('input[name="description"]').fill("Local conflicting edit")
    qpage.locator('input[name="value"]').fill("100.00")
    qpage.get_by_role("button", name="Save cost").click()
    reload_btn = qpage.get_by_role("button", name="Reload saved drafts")
    expect(reload_btn).to_be_visible()
    reload_btn.focus()
    qpage.keyboard.press("Enter")
    expect(qpage.locator('#cost-form-error')).to_have_count(0)
    expect(qpage.locator(".ledger .line")).to_have_count(2)
    active_after_reload = qpage.evaluate(
        "() => ({ tag: document.activeElement?.tagName, text: document.activeElement?.textContent?.trim() || '' })"
    )
    assert active_after_reload["tag"] == "H2" and "Draft estimates" in active_after_reload["text"], (
        f"Expected Reload saved drafts to focus Draft estimates heading, got {active_after_reload}"
    )
    # Trigger export error, restore createObjectURL, then submit empty form -> only 1 alert (#cost-form-error), no stacked export alert
    qpage.evaluate("""() => {
      window.__origCreateObjectURL = URL.createObjectURL;
      URL.createObjectURL = () => { throw new Error('simulated blob failure'); };
    }""")
    qpage.get_by_role("button", name="Export all years").click()
    expect(qpage.locator('[role="alert"]')).to_have_count(1)
    qpage.evaluate("() => { URL.createObjectURL = window.__origCreateObjectURL; }")
    qpage.locator('input[name="description"]').fill("")
    qpage.locator('input[name="value"]').fill("")
    qpage.get_by_role("button", name="Save cost").click()
    expect(qpage.locator('[role="alert"]')).to_have_count(1)
    expect(qpage.locator('#cost-form-error[role="alert"]')).to_be_visible()

    # Decorative swatches carry aria-hidden="true" across Building & Systems
    qpage.goto(uri + "#building/8/cooling/SE/L08-AHU", wait_until="load")
    unhidden_building = qpage.evaluate("""() => {
      return [...document.querySelectorAll('.b-hist-legend i, .b-key i')].filter(el => el.getAttribute('aria-hidden') !== 'true').length;
    }""")
    assert unhidden_building == 0, f"Expected all Building legend swatches to have aria-hidden='true', found {unhidden_building} without"
    qpage.goto(uri + "#systems/cooling/SE/L08-AHU", wait_until="load")
    unhidden_systems = qpage.evaluate("""() => {
      return [...document.querySelectorAll('.service-legend i')].filter(el => el.getAttribute('aria-hidden') !== 'true').length;
    }""")
    assert unhidden_systems == 0, f"Expected all Systems legend swatches to have aria-hidden='true', found {unhidden_systems} without"

    # Session 18 — Playback Floor SVG role="img", scoped export alert clearing on zone/metric change,
    # IFC conflict property-set visibility, and uniform dark-bar focus ring on .air-guide button
    qpage.goto(uri + "#simulation/reference/SE/660/co2", wait_until="load")
    expect(qpage.locator(".lab-plan svg")).to_have_attribute("role", "img")
    qpage.evaluate("""() => {
      window.__origCreateObjectURL = URL.createObjectURL;
      URL.createObjectURL = () => { throw new Error('simulated playback export failure'); };
    }""")
    qpage.get_by_role("button", name="Export day CSV").click()
    expect(qpage.locator('.lab [role="alert"]')).to_have_count(1)
    qpage.locator('[data-sim-zone="NW"]').click()
    expect(qpage.locator('.lab [role="alert"]')).to_have_count(0)
    qpage.get_by_role("button", name="Export day CSV").click()
    expect(qpage.locator('.lab [role="alert"]')).to_have_count(1)
    qpage.locator('.lab-trend select').select_option("temp")
    expect(qpage.locator('.lab [role="alert"]')).to_have_count(0)
    qpage.evaluate("() => { URL.createObjectURL = window.__origCreateObjectURL; }")

    # Service register IFC revision-conflict list displays conflicting propertySet names
    qpage.goto(uri + "#review/assets/VAV-SE/SE/cooling", wait_until="load")
    qpage.get_by_label("Test revision-conflict probe (VAV-SE)").check()
    conflicts_text = qpage.locator(".ifc-conflicts").inner_text()
    assert "Pset_AirTerminalBoxTypeCommon" in conflicts_text and "Pset_DamperTypeControlDamper" in conflicts_text, (
        f"Expected conflicting propertySet names in .ifc-conflicts, got: {conflicts_text!r}"
    )

    # Systems .air-guide button uses uniform 3px var(--focus-dark) (#f4b068) dark-bar focus ring
    qpage.goto(uri + "#systems/cooling/SE/L08-AHU", wait_until="load")
    air_btn = qpage.locator(".air-guide button")
    expect(air_btn).to_be_visible()
    qpage.keyboard.press("Tab")
    air_btn.focus()
    air_focus = qpage.evaluate("""() => {
      const btn = document.querySelector('.air-guide button');
      const cs = btn ? getComputedStyle(btn) : null;
      return cs ? { width: cs.outlineWidth, color: cs.outlineColor, matches: btn.matches(':focus-visible') } : null;
    }""")
    assert air_focus and air_focus["matches"] and air_focus["width"] == "3px" and air_focus["color"] == "rgb(244, 176, 104)", (
        f"Expected .air-guide button :focus-visible to use 3px rgb(244, 176, 104) (--focus-dark), got {air_focus}"
    )

    # Session 19 Slice 2 — Interactive ServicePlan SVG keeps descendant zone links accessible,
    # and Cost Planner rejects pasted control chars (tabs) as Description field error (not browser storage error)
    expect(qpage.locator("svg.service-plan").get_by_role("link", name="Show Bernam west")).to_have_count(1)
    qpage.goto(uri + "#cost", wait_until="load")
    before_cost_storage = qpage.evaluate("localStorage.getItem('newport.draft.v1')")
    desc_input = qpage.get_by_label("Description")
    desc_input.fill("Filter\tchange")
    qpage.get_by_label("Amount (SGD)").fill("120")
    qpage.get_by_role("button", name="Save cost").click()
    expect(desc_input).to_have_attribute("aria-invalid", "true")
    cost_alert = qpage.locator('.paper [role="alert"]').inner_text()
    assert "control characters" in cost_alert.lower() and "browser storage" not in cost_alert.lower(), (
        f"Expected honest control-char Description validation alert, got: {cost_alert!r}"
    )
    assert qpage.evaluate("localStorage.getItem('newport.draft.v1')") == before_cost_storage

    # Session 19 Slice 3 — Same-scenario Investigation preset pauses ZoneTrends playback at 06:30,
    # and switching equipment on the same 3D cooling route preserves paused airflow arrow phase
    qpage.goto(uri + "#building/8/cooling/SE", wait_until="load")
    sim_play = qpage.get_by_role("button", name="Play simulation", exact=True)
    sim_pause = qpage.get_by_role("button", name="Pause simulation", exact=True)
    sim_scrub = qpage.get_by_label("Simulation time", exact=True)
    sim_play.click()
    expect(sim_pause).to_be_visible()
    qpage.wait_for_function("Number(document.querySelector('.b-scrub input')?.value ?? 0) > 660")
    qpage.locator('[data-inv-preset="inactivity"]').click()
    expect(sim_play).to_be_visible()
    expect(sim_scrub).to_have_value("390")
    qpage.wait_for_timeout(500)
    expect(sim_scrub).to_have_value("390")

    # Session 20 Slice 3 — Building home workspace (#building/8/cooling/SE/L08-AHU) preserves paused
    # 3D airflow arrow phase across same-route equipment switches via viewer.tsx (memoized route)
    qpage.goto(uri + "#building/8/cooling/SE/L08-AHU", wait_until="load")
    b_canvas3d = qpage.locator("canvas")
    expect(b_canvas3d).to_be_visible()
    qpage.wait_for_timeout(150)
    b_phase0 = b_canvas3d.screenshot()
    qpage.get_by_role("button", name="Play airflow", exact=True).click()
    qpage.wait_for_timeout(360)
    qpage.get_by_role("button", name="Pause airflow", exact=True).click()
    qpage.wait_for_timeout(150)
    b_paused = b_canvas3d.screenshot()
    assert b_paused != b_phase0, "Expected Building 3D airflow cones to advance while playing"
    qpage.get_by_label("Equipment on route").select_option("VAV-SE")
    qpage.wait_for_timeout(120)
    qpage.get_by_label("Equipment on route").select_option("L08-AHU")
    qpage.wait_for_timeout(150)
    b_after_switch = b_canvas3d.screenshot()
    assert b_after_switch == b_paused, (
        "Expected paused Building 3D airflow arrow phase to persist across same-route equipment switch"
    )

    qpage.goto(uri + "#systems/cooling/SE/L08-AHU/3d", wait_until="load")
    canvas3d = qpage.locator("canvas")
    expect(canvas3d).to_be_visible()
    qpage.wait_for_timeout(150)
    canvas_phase0 = canvas3d.screenshot()
    qpage.get_by_role("button", name="Play airflow", exact=True).click()
    qpage.wait_for_timeout(360)
    qpage.get_by_role("button", name="Pause airflow", exact=True).click()
    qpage.wait_for_timeout(150)
    canvas_paused = canvas3d.screenshot()
    assert canvas_paused != canvas_phase0, "Expected 3D airflow cones to advance while playing"
    qpage.locator('.service-tree [data-device="VAV-SE"]').click()
    qpage.wait_for_timeout(120)
    qpage.locator('.service-tree [data-device="L08-AHU"]').click()
    qpage.wait_for_timeout(150)
    canvas_after_switch = canvas3d.screenshot()
    assert canvas_after_switch == canvas_paused, (
        "Expected paused 3D airflow arrow phase to persist across same-route equipment switch"
    )

    # Session 21 Slice 3 — AirGuide resets phase to 0 on zone change (SE -> NW) in both 2D plan and 3D Building,
    # Service Register search normalizes Unicode subscript CO₂, and #review/data renders semantic <ol> steps
    qpage.goto(uri + "#systems/cooling/NW", wait_until="load")
    expect(qpage.locator('svg g[data-air-zone="NW"] path')).to_have_count(7)
    nw_svg_phase0 = qpage.locator('svg g[data-air-zone="NW"] path').evaluate_all(
        "els => els.map(e => e.getAttribute('transform'))"
    )
    qpage.goto(uri + "#systems/cooling/SE", wait_until="load")
    qpage.get_by_role("button", name="Play airflow", exact=True).click()
    qpage.wait_for_timeout(360)
    qpage.get_by_role("button", name="Pause airflow", exact=True).click()
    qpage.locator('a[href="#systems/cooling/NW"]').first.click()
    expect(qpage.locator('svg g[data-air-zone="NW"] path')).to_have_count(7)
    nw_svg_after_switch = qpage.locator('svg g[data-air-zone="NW"] path').evaluate_all(
        "els => els.map(e => e.getAttribute('transform'))"
    )
    assert nw_svg_after_switch == nw_svg_phase0, (
        "Expected paused 2D airflow phase from SE to reset cleanly to phase 0 when switching to NW"
    )

    qpage.goto(uri + "#building/8/cooling/NW", wait_until="load")
    expect(qpage.locator("canvas")).to_be_visible()
    qpage.wait_for_timeout(180)
    b_nw_phase0 = qpage.locator("canvas").screenshot()
    qpage.goto(uri + "#building/8/cooling/SE/L08-AHU", wait_until="load")
    expect(qpage.locator("canvas")).to_be_visible()
    qpage.get_by_role("button", name="Play airflow", exact=True).click()
    qpage.wait_for_timeout(360)
    qpage.get_by_role("button", name="Pause airflow", exact=True).click()
    qpage.locator('.b-zones a[href="#building/8/cooling/NW"]').click()
    expect(qpage.locator(".air-guide")).to_contain_text("VAV-NW")
    qpage.wait_for_timeout(180)
    b_nw_after_switch = qpage.locator("canvas").screenshot()
    assert b_nw_after_switch == b_nw_phase0, (
        "Expected paused Building 3D airflow phase from SE to reset cleanly to phase 0 when switching to NW"
    )

    qpage.goto(uri + "#review/assets", wait_until="load")
    reg_search = qpage.get_by_label("Find equipment or point", exact=True)
    reg_search.fill("CO₂")
    expect(qpage.locator(".device-index a")).to_have_count(4)
    reg_search.fill("L08-IAQ.CO₂")
    expect(qpage.locator(".device-index a")).to_have_count(1)
    expect(qpage.locator(".device-index a").first).to_contain_text("L08-IAQ")

    qpage.goto(uri + "#review/data", wait_until="load")
    data_steps = qpage.locator("article > ol > li")
    expect(data_steps).to_have_count(5)
    expect(data_steps.first).to_contain_text("Owner and BMS operator:")
    expect(data_steps.last).to_contain_text("Building (future):")
    for vw in (1280, 390, 320):
        qpage.set_viewport_size({"width": vw, "height": 840})
        assert qpage.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            f"Unexpected horizontal overflow on #review/data at {vw}px"
        )
    qpage.set_viewport_size({"width": 1280, "height": 840})

    # Session 22 Slice 3 — Every #review/* article has exactly one <h1> as its FIRST heading (no h2/h3 before h1)
    for review_hash in (
        "#review/assets/L08-AHU",
        "#review/investigation/fan/SE/660",
        "#review/historian/recovery/L08-IAQ.CO2",
        "#review/data",
        "#review/green",
        "#review/travel",
    ):
        qpage.goto(uri + review_hash, wait_until="load")
        levels = qpage.evaluate(
            """() => Array.from(document.querySelectorAll('main article h1, main article h2, main article h3, main article h4'))
                .filter(h => getComputedStyle(h).display !== 'none')
                .map(h => Number(h.tagName[1]))"""
        )
        assert levels and levels[0] == 1, f"Expected {review_hash} article to start with h1, got heading outline {levels}"
        assert levels.count(1) == 1, f"Expected exactly one h1 inside {review_hash} article, got heading outline {levels}"
        for idx in range(1, len(levels)):
            assert levels[idx] <= levels[idx - 1] + 1, (
                f"Skipped heading level on {review_hash}: {levels}"
            )
    for review_hash in ("#review/data", "#review/travel"):
        qpage.goto(uri + review_hash, wait_until="load")
        for vw in (1280, 390, 320):
            qpage.set_viewport_size({"width": vw, "height": 840})
            assert qpage.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
                f"Unexpected horizontal overflow on {review_hash} at {vw}px"
            )
    qpage.set_viewport_size({"width": 1280, "height": 840})

    # Session 23 Slice 3 — Expanded Building disclosures keep valid h1-first outline & overlay titles preserve typography
    qpage.goto(uri + "#building", wait_until="load")
    for summary_text in ("Green Mark · Evidence gaps", "Operator guide & limitations", "Architecture & sources"):
        qpage.locator("details.b-more > summary", has_text=summary_text).click()
    expanded_levels = qpage.evaluate(
        """() => Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).filter(h => {
            if (getComputedStyle(h).display === 'none') return false;
            const det = h.closest('details');
            return !det || det.open;
        }).map(h => Number(h.tagName[1]))"""
    )
    assert expanded_levels and expanded_levels[0] == 1, f"Expanded #building outline must start with h1: {expanded_levels}"
    assert expanded_levels.count(1) == 1, f"Expanded #building outline must have one h1: {expanded_levels}"
    for idx in range(1, len(expanded_levels)):
        assert expanded_levels[idx] <= expanded_levels[idx - 1] + 1, (
            f"Skipped heading level on expanded #building: {expanded_levels}"
        )
    b_overlay = qpage.locator(".viewtitle .viewtitle-title")
    expect(b_overlay).to_be_visible()
    expect(b_overlay).to_have_text("Newport Plaza")
    b_style = b_overlay.evaluate("el => ({ tag: el.tagName, weight: getComputedStyle(el).fontWeight, size: parseFloat(getComputedStyle(el).fontSize) })")
    assert b_style["tag"] == "P" and b_style["weight"] == "630" and b_style["size"] >= 20, f"Unexpected building overlay style: {b_style}"
    for vw in (1280, 390, 320):
        qpage.set_viewport_size({"width": vw, "height": 840})
        assert qpage.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            f"Unexpected horizontal overflow on expanded #building at {vw}px"
        )
    qpage.set_viewport_size({"width": 1280, "height": 840})

    qpage.goto(uri + "#site", wait_until="load")
    s_overlay = qpage.locator(".viewtitle .viewtitle-title")
    expect(s_overlay).to_be_visible()
    expect(s_overlay).to_have_text("Site context")
    assert s_overlay.evaluate("el => el.tagName") == "P"

    qpage.goto(uri + "#site/13987546455", wait_until="load")
    m_overlay = qpage.locator(".mrt-maphead .mrt-maptitle")
    expect(m_overlay).to_be_visible()
    expect(m_overlay).to_have_text("Nearby MRT")
    m_style = m_overlay.evaluate("el => ({ tag: el.tagName, weight: getComputedStyle(el).fontWeight, size: parseFloat(getComputedStyle(el).fontSize) })")
    assert m_style["tag"] == "P" and m_style["weight"] == "630" and m_style["size"] >= 20, f"Unexpected MRT overlay style: {m_style}"

    assert not qerrors, f"Queue 6 browser errors: {qerrors}"
    qctx.close()

    # Standalone renamed portable Newport.html 5-stop demo handoff verification (zero network, separate folder)
    portable_dir = shots / "portable-handoff"
    shutil.rmtree(portable_dir, ignore_errors=True)
    portable_dir.mkdir(parents=True, exist_ok=True)
    try:
        portable_file = portable_dir / "Newport.html"
        shutil.copy2("dist/index.html", portable_file)
        portable_uri = portable_file.resolve().as_uri()
        pctx = browser.new_context(viewport={"width": 1280, "height": 840}, reduced_motion="reduce")
        ppage = pctx.new_page()
        perrors = []
        pexternal = []
        ppage.on("pageerror", lambda e: perrors.append(str(e)))
        ppage.on("console", lambda m: perrors.append(m.text) if m.type == "error" else None)
        ppage.on("request", lambda r: pexternal.append(r.url) if r.url.startswith(("http://", "https://")) else None)
        for stop_hash, expected_text in [
            ("#building/8/cooling/SE/L08-AHU", "Play airflow"),
            ("#review/assets/VAV-SE/SE/cooling", "35 mapped"),
            ("#review/investigation/fan/SE/660", "SYNTH-WO-"),
            ("#review/historian/recovery/L08-IAQ.CO2", "L08-IAQ.CO2"),
            ("#green/iaq/unconnected", "No certification or credit claimed"),
            ("#review/travel", "EW4"),
        ]:
            ppage.goto(portable_uri + stop_hash, wait_until="load")
            expect(ppage.locator("body")).to_contain_text(expected_text)
        assert not pexternal, f"Portable Newport.html triggered external requests: {pexternal}"
        assert not perrors, f"Portable Newport.html console/page errors: {perrors}"
        pctx.close()
    finally:
        shutil.rmtree(portable_dir, ignore_errors=True)

    # Live CLI entrypoint subprocess verification (exercises Windows case-variant path normalization when on Windows)
    repo_root = pathlib.Path.cwd()
    cli_path = str(repo_root / "02_build" / "output" / "local.ts")
    if os.name == "nt" and len(cli_path) >= 2 and cli_path[1] == ":":
        cli_path = cli_path[0].swapcase() + cli_path[1:]
    cli_proc = subprocess.Popen(
        ["node", cli_path],
        cwd=repo_root,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    try:
        assert cli_proc.stdout is not None
        cli_url = cli_proc.stdout.readline().strip()
        assert cli_url.startswith("http://127.0.0.1:") and cli_url.endswith("/"), (
            f"CLI did not emit loopback URL for {cli_path}: {cli_url!r}"
        )
        with urllib.request.urlopen(cli_url, timeout=5) as resp:
            assert resp.status == 200
            assert "newport-local" in resp.read().decode("utf-8")
    finally:
        cli_proc.terminate()
        try:
            cli_proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            cli_proc.kill()
            cli_proc.wait(timeout=5)

    browser.close()

print("PASS: Stabilisation sweep - keyboard skip-link, ARIA landmarks/labels/headings, secondary nav contrast, travel & green hash sync, Back/Forward history, 3D WebGL keyboard orbit/context-loss, GTFS worker resilience, CSP, WCAG 1.4.11 focus contrast, 20-route 1280/390/320px reduced-motion, no-WebGL guidance, operator guide & loopback recovery")
