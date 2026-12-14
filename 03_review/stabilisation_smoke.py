import json
import os
import pathlib
import subprocess
import time
import urllib.error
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

        # Verify HPP / unexpected parameter / cross-mode rejections live on loopback
        for bad_ep, expected_err in [
            ("api/v1/transport/changi?mode=rail&mode=bus&scenario=unconnected&terminal=T3", "duplicate-parameter"),
            ("api/v1/transport/changi?mode=road&scenario=rail-cancellation&terminal=T3", "incompatible-mode-scenario"),
            ("api/v1/green-mark/summary?unexpected=1", "unexpected-parameter"),
        ]:
            try:
                urllib.request.urlopen(base_url + bad_ep, timeout=5)
                raise AssertionError(f"Expected 400 on {bad_ep}")
            except urllib.error.HTTPError as exc:
                assert exc.code == 400, f"{bad_ep} returned {exc.code}"
                body = json.loads(exc.read().decode("utf-8"))
                assert body.get("error") == expected_err, f"{bad_ep} body: {body}"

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
        expect(lpage.locator('[role="alert"]')).to_be_visible()
        expect(lpage.locator("body")).not_to_contain_text("Tampered")
        lpage.unroute("**/api/v1/transport/changi*")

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
