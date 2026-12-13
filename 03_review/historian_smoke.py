"""Exercise Building synthetic historian, drill-down, offline independence, and loopback outage/retry."""
import json
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
folder = root / ".local" / "historian-qa"
folder.mkdir(parents=True, exist_ok=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader"])
    errors = []

    # 1. Offline single-file HTML: zero HTTP requests, UTC timezone proves deterministic SGT display
    page = browser.new_page(
        viewport={"width": 1280, "height": 900},
        offline=True,
        reduced_motion="reduce",
        timezone_id="UTC",
    )
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: errors.append(r.url) if r.url.startswith("http") else None)
    page.set_default_timeout(6000)

    file_url = (root / "dist/index.html").as_uri()
    page.goto(file_url + "#building", wait_until="networkidle")

    hist = page.locator(".b-hist")
    expect(hist).to_be_visible()
    expect(hist).to_contain_text("Synthetic fixture")
    expect(hist).to_contain_text("Offline synthetic store")
    expect(hist).to_contain_text("L08-IAQ.CO2")
    # Default recovery checkpoint is 'late' (09:02:20): explicit gap stays withheld even after late arrival
    expect(hist.locator("[data-historian-state]")).to_have_attribute("data-historian-state", "missing")
    expect(hist).to_contain_text("Withheld")
    expect(hist.locator("[data-historian-compare]")).to_contain_text("withheld")

    # Advance deterministic clock to recovery -> value returns and comparison computes delta
    page.get_by_label("Historian clock", exact=True).select_option("recovered")
    expect(hist.locator("[data-historian-state]")).to_have_attribute("data-historian-state", "accepted")
    expect(hist).to_contain_text("672 ppm")
    expect(hist.locator("[data-historian-compare]")).to_contain_text("IAQ-NW.CO2")
    expect(hist.locator("[data-historian-compare]")).to_contain_text("ppm")
    # SVG path must split across the missing bucket (2 M commands)
    chart_path = hist.locator("[data-historian-chart] path.b-hist-line").get_attribute("d")
    assert chart_path and chart_path.count("M") == 2, f"Expected broken path across gap, got {chart_path}"

    # Switch scenarios in Building: conflict, invalid-quality, expiry
    scenario_select = page.get_by_label("Historian scenario", exact=True)
    scenario_select.select_option("conflict")
    expect(hist.locator("[data-historian-state]")).to_have_attribute("data-historian-state", "conflict")
    expect(hist).to_contain_text("Conflict")

    scenario_select.select_option("invalid-quality")
    expect(hist.locator("[data-historian-state]")).to_have_attribute("data-historian-state", "invalid")
    expect(hist).to_contain_text("Invalid")

    scenario_select.select_option("expiry")
    expect(hist.locator("[data-historian-state]")).to_have_attribute("data-historian-state", "stale")
    expect(hist).to_contain_text("Stale")
    page.get_by_label("Historian clock", exact=True).select_option("fresh59")
    expect(hist.locator("[data-historian-state]")).to_have_attribute("data-historian-state", "accepted")
    expect(hist).to_contain_text("695 ppm")

    # Drill down to full Historian inspector
    scenario_select.select_option("recovery")
    hist.get_by_role("link", name="Historian drill-down").click()
    expect(page.locator("article")).to_contain_text("L08-IAQ.CO2")
    expect(page.locator("article")).to_contain_text("map-2026-12-r1")
    expect(page.locator("article")).to_contain_text("fixture-ibms-l08")
    expect(page.locator("article tbody tr")).to_have_count(3)
    expect(page.locator("article")).to_contain_text("Late")

    # Test incompatible unit comparison in drill-down
    page.get_by_label("Compare point", exact=True).select_option("L08-IAQ.TEMP")
    expect(page.locator("[data-historian-compare]")).to_contain_text("Incompatible units")

    # Export synthetic JSON audit handoff and verify provenance & withheld gap semantics
    with page.expect_download() as download:
        page.get_by_role("button", name="Export synthetic JSON").click()
    exported = json.loads(download.value.path().read_text(encoding="utf-8"))
    assert exported["schema"] == "newport.historian-read.v1"
    assert exported["provenance"] == "synthetic-fixture"
    assert exported["current"]["state"] == "missing"
    assert exported["current"]["value"] is None

    # Return to Building in context and check device-linked VAV-SE.FLOW point
    page.get_by_role("link", name="Back to Building").click()
    expect(page.locator(".service-pin")).to_have_text("IAQ")
    page.goto(file_url + "#building/8/cooling/SE/VAV-SE", wait_until="networkidle")
    expect(page.locator(".b-hist")).to_contain_text("VAV-SE.FLOW")
    expect(page.locator(".b-hist")).to_contain_text("Incompatible units")

    # Responsive checks offline across desktop and narrow phone widths
    for width in (1280, 390, 320):
        page.set_viewport_size({"width": width, "height": 850})
        page.goto(file_url + "#building", wait_until="networkidle")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"building overflow {width}"
        assert page.evaluate(
            'document.querySelector("aside").scrollWidth <= document.querySelector("aside").clientWidth'
        ), f"aside overflow {width}"
        page.screenshot(path=str(folder / f"building-{width}.png"), full_page=True)
        page.goto(file_url + "#review/historian/recovery/L08-IAQ.CO2/recovered", wait_until="networkidle")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"drilldown overflow {width}"
        page.screenshot(path=str(folder / f"drilldown-{width}.png"), full_page=True)

    assert page.evaluate("localStorage.length") == 0
    assert not errors, errors
    page.close()

    # 2. Loopback read-only server: live local API readback + outage/retry behavior
    proc = subprocess.Popen(["node", "02_build/output/local.ts"], cwd=root, stdout=subprocess.PIPE, text=True)
    try:
        assert proc.stdout is not None
        url = proc.stdout.readline().strip()
        assert url.startswith("http://127.0.0.1:"), url
        page = browser.new_page(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: errors.append(r.url) if not r.url.startswith(url) else None)
        page.goto(url + "#building", wait_until="networkidle")

        hist = page.locator(".b-hist")
        expect(hist).to_contain_text("Local API")
        expect(hist.locator("[data-historian-state]")).to_have_attribute("data-historian-state", "missing")

        # Simulate historian API outage: must show readable alert and withhold readings (never fake/stale fallback)
        page.route("**/api/v1/historian/points**", lambda r: r.abort())
        page.get_by_label("Historian clock", exact=True).select_option("recovered")
        expect(hist.locator('[role="alert"]')).to_contain_text("Historian API unavailable")
        expect(hist).not_to_contain_text("672 ppm")

        # Restore API and Retry -> recovers cleanly
        page.unroute("**/api/v1/historian/points**")
        hist.get_by_role("button", name="Retry").click()
        expect(hist.locator("[data-historian-state]")).to_have_attribute("data-historian-state", "accepted")
        expect(hist).to_contain_text("672 ppm")

        # Also test drill-down outage and retry on loopback
        hist.get_by_role("link", name="Historian drill-down").click()
        expect(page.locator("article")).to_contain_text("Local API")
        expect(page.locator("article")).to_contain_text("672 ppm")
        page.route("**/api/v1/historian/points**", lambda r: r.abort())
        page.get_by_label("Historian scenario", exact=True).select_option("conflict")
        expect(page.locator('article [role="alert"]')).to_contain_text("Historian API unavailable")
        page.unroute("**/api/v1/historian/points**")
        page.locator("article").get_by_role("button", name="Retry").click()
        expect(page.locator("article [data-historian-state]")).to_have_attribute("data-historian-state", "conflict")

        assert not errors, errors
    finally:
        proc.terminate()
        proc.wait(timeout=10)
        browser.close()

    # 3. WebGL-disabled fallback still renders Building historian cleanly
    fallback = pw.chromium.launch(channel="chrome", args=["--disable-webgl"])
    page = fallback.new_page(viewport={"width": 320, "height": 740}, offline=True, timezone_id="UTC")
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(file_url + "#building", wait_until="networkidle")
    expect(page.locator(".fallback")).to_contain_text("WebGL")
    expect(page.locator(".b-hist")).to_contain_text("L08-IAQ.CO2")
    expect(page.locator(".b-hist")).to_contain_text("09:02:00 SGT")
    assert not errors, errors
    fallback.close()

    print("PASS: offline historian, Building panel, gaps/conflicts/invalid/expiry, export, device link, no-WebGL, responsive and loopback outage/retry")
