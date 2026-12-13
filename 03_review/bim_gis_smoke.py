"""Verify unified BIM/GIS vocabulary, function search, cross-view return, site pin, geometry checks and synthetic IFC crosswalk."""
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
folder = root / ".local" / "bim-gis"
folder.mkdir(parents=True, exist_ok=True)
file_uri = (root / "dist/index.html").as_uri()

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader"])
    errors: list[str] = []

    # 1. Offline file: search by function, follow select-once loop across 3D, floor plan, site/GeoJSON, chain and trends
    page = browser.new_page(offline=True, reduced_motion="reduce")
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: errors.append(r.url) if r.url.startswith("http") else None)

    page.goto(file_uri + "#review/assets", wait_until="networkidle")
    expect(page.locator(".bim-status[data-geometry-passed='true']")).to_be_visible()
    expect(page.locator(".bim-status")).to_contain_text("35 mapped inside L08 plate")
    expect(page.locator(".bim-status")).to_contain_text("6 off-floor unmapped")

    # Search by function ("airflow terminal") -> VAV-SE
    page.get_by_label("Find equipment or point").fill("airflow terminal")
    expect(page.locator(".device-index a")).to_have_count(4)
    page.locator('.device-index a[href="#review/assets/VAV-SE"]').click()
    expect(page.locator("h1")).to_contain_text("VAV")
    expect(page.locator(".device-record")).to_contain_text("Newport Plaza · 80 Anson Road → L08 → SE")
    expect(page.locator(".device-record")).to_contain_text("VAV-SE")
    expect(page.locator(".chain-grid")).to_contain_text("L08-AHU")
    expect(page.locator(".chain-grid")).to_contain_text("DIF-SE")

    # Synthetic IFC crosswalk: mapped -> toggle revision-conflict probe -> withheld conflict
    expect(page.locator('.ifc-card[data-ifc-status="mapped"]')).to_be_visible()
    expect(page.locator(".ifc-card")).to_contain_text("SYNTHETIC-IFC-L08-VAV-SE-003")
    page.get_by_label("Test revision-conflict probe (VAV-SE)").check()
    expect(page.locator('.ifc-card[data-ifc-status="revision-conflict"]')).to_be_visible()
    expect(page.locator(".ifc-card")).to_contain_text("mep-study-r2-draft")
    expect(page.locator(".ifc-card")).to_contain_text("no invented real GlobalIds")

    # Follow once: Service register -> Site / GeoJSON map -> 3D Building -> Floor plan -> Zone trends -> back to register
    page.locator('.bim-jump-bar a[href="#site/device/VAV-SE"]').click()
    expect(page.locator('svg g[data-site-device="VAV-SE"]')).to_be_visible()
    expect(page.locator("aside")).to_contain_text("inside L08 plate")
    expect(page.locator("aside")).to_contain_text("Not surveyed")

    # Return from Site directly to 3D Building in context
    page.locator('aside a[href="#building/8/cooling/SE/VAV-SE"]').click()
    expect(page.locator(".b-circuit")).to_contain_text("Newport Plaza · L08 · SE · Cooling · VAV-SE")

    # Follow from 3D Building -> Floor plan -> Service register
    page.locator('.b-circuit a[href="#systems/cooling/SE/VAV-SE"]').click()
    expect(page.locator("aside")).to_contain_text("VAV-SE")
    page.locator('aside a[href="#review/assets/VAV-SE/SE/cooling"]').click()
    expect(page.locator(".device-record")).to_contain_text("VAV-SE")

    # Follow to Zone trends in context
    page.locator('.bim-jump-bar a[href="#simulation/reference/SE/660/temp"]').click()
    expect(page.locator("main")).to_contain_text("Reference office day")
    expect(page.locator("main")).to_contain_text("SE trend")

    # Check absent IFC mapping and explicit unmapped geometry on off-floor Plant device (BMS)
    page.goto(file_uri + "#review/assets/BMS", wait_until="networkidle")
    expect(page.locator('.ifc-card[data-ifc-status="absent"]')).to_be_visible()
    expect(page.locator(".ifc-card")).to_contain_text("Unmapped in synthetic IFC crosswalk")
    page.goto(file_uri + "#site/device/BMS", wait_until="networkidle")
    expect(page.locator('svg g[data-site-device="BMS"]')).to_have_count(0)
    expect(page.locator("aside")).to_contain_text("Off-floor Plant device")

    # Responsive checks
    page.goto(file_uri + "#review/assets/VAV-SE", wait_until="networkidle")
    for width in (1280, 390, 320):
        page.set_viewport_size({"width": width, "height": 850})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"overflow at {width}"
        page.screenshot(path=str(folder / f"bim-gis-{width}.png"))

    assert not errors, errors
    page.close()

    # 2. Loopback read-only BIM/GIS summary API check
    proc = subprocess.Popen(["node", "02_build/output/local.ts"], cwd=root, stdout=subprocess.PIPE, text=True)
    try:
        assert proc.stdout is not None
        url = proc.stdout.readline().strip()
        assert url.startswith("http://127.0.0.1:"), url
        page = browser.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: errors.append(r.url) if not r.url.startswith(url) else None)
        res = page.request.get(url + "api/v1/bim-gis/summary")
        assert res.status == 200
        summary = res.json()
        assert summary["schema"] == "newport.bim-gis-summary.v1"
        assert summary["geometry"]["passed"] is True
        assert summary["geometry"]["mappedCount"] == 35
        assert summary["geometry"]["unmappedCount"] == 6
        assert summary["ifcCrosswalk"]["approvedPlacement"] is False
        assert not errors, errors
    finally:
        proc.terminate()
        proc.wait(timeout=10)
        browser.close()

print("PASS: unified BIM/GIS vocabulary, function search, cross-view return, site pin, geometry checks, IFC crosswalk and API")
