"""Verify Green Mark selected indicator inside Building, drill-down to metrics/coverage/sources/rejection, missing/partial/incompatible probes, honest JSON export and loopback summary API."""
import json
from pathlib import Path
import subprocess
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
folder = root / ".local" / "green-mark"
folder.mkdir(parents=True, exist_ok=True)
file_uri = (root / "dist/index.html").as_uri()

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader"])
    errors: list[str] = []

    # 1. Offline file: Building selected Green Mark indicator + probes + drill-down + honest export
    page = browser.new_page(offline=True, reduced_motion="reduce", viewport={"width": 1280, "height": 900})
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: errors.append(r.url) if r.url.startswith("http") else None)

    page.goto(file_uri + "#building", wait_until="networkidle")
    gm = page.locator(".b-gm-selected")
    expect(gm).to_be_visible()
    expect(gm).to_contain_text("Indoor air quality")
    expect(gm).to_contain_text("WITHHELD · NO LIVE FEED")
    expect(gm).to_contain_text("Not whole-building")

    # Test probes directly in Building: simulated -> rejected, partial -> withheld, incompatible -> rejected, gap -> withheld
    probe_select = gm.get_by_label("Green Mark evidence test")
    probe_select.select_option("simulated-only")
    expect(gm).to_contain_text("REJECTED · SIMULATED INPUT")
    expect(gm).to_contain_text("simulation.newport.l08.v1")

    probe_select.select_option("partial-coverage")
    expect(gm).to_contain_text("WITHHELD · PARTIAL COVERAGE")
    expect(gm).to_contain_text("1 / 4 metrics")

    probe_select.select_option("incompatible-boundary")
    expect(gm).to_contain_text("REJECTED · INCOMPATIBLE")
    expect(gm).to_contain_text("ppb instead of ppm")

    probe_select.select_option("missing-gap")
    expect(gm).to_contain_text("WITHHELD · MISSING INTERVALS")

    probe_select.select_option("synthetic-rehearsal")
    expect(gm).to_contain_text("SYNTHETIC REHEARSAL · NOT REAL EVIDENCE")

    # Switch indicator to Energy use intensity (EUI) and test incompatible boundary
    gm.get_by_label("Selected Green Mark indicator").select_option("eui")
    probe_select.select_option("incompatible-boundary")
    expect(gm).to_contain_text("Energy use intensity")
    expect(gm).to_contain_text("Mismatched area and meter coverage")

    # Drill down to #green/<indicator>/<probe>
    gm.get_by_role("link", name="Drill into metric & coverage").click()
    drill = page.locator(".gm-drill")
    expect(drill).to_be_visible()
    expect(drill).to_contain_text("Energy use intensity")
    expect(drill).to_contain_text("REJECTED · INCOMPATIBLE")
    expect(drill).to_contain_text("kWh/m²/year")
    expect(drill).to_contain_text("Energy manager")
    # All 10 selectable indicator cards remain intact
    expect(page.locator("[data-indicator]")).to_have_count(10)

    # Switch back to IAQ simulated-only and export honest JSON readiness pack
    page.locator('[data-indicator="Indoor air quality"] a').click()
    drill.get_by_label("Evidence gate test case").select_option("simulated-only")
    expect(drill).to_contain_text("REJECTED · SIMULATED INPUT")
    with page.expect_download() as dl:
        drill.get_by_role("button", name="Export readiness JSON").click()
    pack = json.loads(dl.value.path().read_text(encoding="utf-8"))
    assert pack["schema"] == "newport.green-mark-readiness-export.v1"
    assert pack["provenance"] == "study-readiness-pack"
    assert pack["containsRealEvidence"] is False
    assert pack["qualifiedForVerification"] is False
    assert pack["certificationClaim"] is False
    assert pack["indicatorId"] == "iaq"
    assert pack["probeId"] == "simulated-only"
    assert pack["evaluationStatus"] == "rejected-incompatible"

    # Follow linked device back into Building 3D
    drill.locator('a[href="#building/8/bms/SE/L08-IAQ"]').click()
    expect(page.locator(".b-circuit")).to_contain_text("L08-IAQ")

    # Responsive checks on #green drill-down (1280, 390, 320 px)
    for width in (1280, 390, 320):
        page.set_viewport_size({"width": width, "height": 850})
        page.goto(file_uri + "#green/iaq/partial-coverage", wait_until="networkidle")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"green overflow at {width}"
        page.screenshot(path=str(folder / f"green-{width}.png"))

    assert page.evaluate("localStorage.length") == 0
    assert not errors, errors
    page.close()

    # 2. Loopback read-only Green Mark summary API check
    proc = subprocess.Popen(["node", "02_build/output/local.ts"], cwd=root, stdout=subprocess.PIPE, text=True)
    try:
        assert proc.stdout is not None
        url = proc.stdout.readline().strip()
        assert url.startswith("http://127.0.0.1:"), url
        page = browser.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: errors.append(r.url) if not r.url.startswith(url) else None)
        res = page.request.get(url + "api/v1/green-mark/summary")
        assert res.status == 200
        body = res.json()
        assert body["schema"] == "newport.green-mark-summary.v1"
        assert body["certificationClaim"] is False
        assert body["qualifiedForVerification"] is False
        assert body["indicatorCount"] == 10
        assert not errors, errors
    finally:
        proc.terminate()
        proc.wait(timeout=10)
        browser.close()

print("PASS: Green Mark selected indicator in Building, metric/coverage/source/rejection drill-down, missing/partial/incompatible probes, honest JSON export and API")
