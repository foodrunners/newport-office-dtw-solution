"""Verify operational investigation in Building & drill-down: fan proof vs echo, zone vs shared, outage vs inactivity, read-only maintenance log, arrow independence and loopback API."""
import json
from pathlib import Path
import subprocess
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
folder = root / ".local" / "investigation"
folder.mkdir(parents=True, exist_ok=True)
file_uri = (root / "dist/index.html").as_uri()

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader"])
    errors: list[str] = []

    # 1. Offline file: Building operational investigation + independence from airflow arrows + drill-down navigation
    page = browser.new_page(offline=True, reduced_motion="reduce", viewport={"width": 1280, "height": 900})
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: errors.append(r.url) if r.url.startswith("http") else None)

    page.goto(file_uri + "#building/8/cooling/SE", wait_until="networkidle")
    inv = page.locator(".b-inv")
    expect(inv).to_be_visible()
    expect(inv).to_contain_text("Simulated")
    expect(inv).to_contain_text("Not live alarm")
    expect(inv.locator(".b-inv-card")).to_have_attribute("data-inv-category", "clear")
    expect(inv.locator(".b-inv-badge")).to_contain_text("NO SIMULATED EXCEPTION")

    # Verify directional airflow arrows start paused and stay paused when switching operational faults
    play_air = page.get_by_role("button", name="Play airflow", exact=True)
    expect(play_air).to_be_visible()

    # Preset 1: Fan proof vs command echo -> shared L08-AHU fault (SE & SW affected, NW & NE normal)
    inv.locator('[data-inv-preset="fan-proof"]').click()
    expect(inv.locator(".b-inv-card")).to_have_attribute("data-inv-category", "fan-proof-mismatch")
    expect(inv.locator(".b-inv-badge")).to_contain_text("SHARED FAULT")
    expect(inv).to_contain_text("MISMATCH")
    expect(inv.locator('[data-inv-zone="SE"]')).to_have_attribute("data-inv-zone-status", "affected")
    expect(inv.locator('[data-inv-zone="SW"]')).to_have_attribute("data-inv-zone-status", "affected")
    expect(inv.locator('[data-inv-zone="NW"]')).to_have_attribute("data-inv-zone-status", "normal")
    expect(inv.locator('[data-inv-zone="NE"]')).to_have_attribute("data-inv-zone-status", "normal")
    # Airflow arrows remain independent (still paused, never forced on or hidden by simulated fault)
    expect(play_air).to_be_visible()
    # Read-only synthetic maintenance notes present, zero dispatch/ack buttons
    inv.locator(".b-inv-maint summary").click()
    expect(inv.locator(".b-inv-maint")).to_contain_text("SYNTH-WO-2026-001")
    expect(page.get_by_role("button", name="Acknowledge")).to_have_count(0)
    expect(page.get_by_role("button", name="Dispatch")).to_have_count(0)

    # Preset 2: Zone vs shared fault (VAV-SE damper restricted; peer SW on same L08-AHU normal)
    inv.locator('[data-inv-preset="zone-damper"]').click()
    expect(inv.locator(".b-inv-card")).to_have_attribute("data-inv-category", "zone-fault")
    expect(inv.locator(".b-inv-badge")).to_contain_text("ZONE FAULT")
    expect(inv.locator('[data-inv-zone="SE"]')).to_have_attribute("data-inv-zone-status", "affected")
    expect(inv.locator('[data-inv-zone="SW"]')).to_have_attribute("data-inv-zone-status", "normal")

    # Preset 3: Controller outage (missing data, not zero or plant off)
    inv.locator('[data-inv-preset="outage"]').click()
    expect(inv.locator(".b-inv-card")).to_have_attribute("data-inv-category", "observation-outage")
    expect(inv.locator(".b-inv-badge")).to_contain_text("OUTAGE")
    expect(inv.locator('[data-inv-zone="SE"]')).to_have_attribute("data-inv-zone-status", "missing")

    # Preset 4: Scheduled inactivity at 06:30 (DDC available, fans off -> INACTIVE, not outage)
    inv.locator('[data-inv-preset="inactivity"]').click()
    expect(inv.locator(".b-inv-card")).to_have_attribute("data-inv-category", "scheduled-inactivity")
    expect(inv.locator(".b-inv-badge")).to_contain_text("INACTIVE")
    expect(inv.locator('[data-inv-zone="SE"]')).to_have_attribute("data-inv-zone-status", "inactive")

    # Switch back to Fan proof vs echo and follow drill-down: Exception -> Evidence -> Trend -> Equipment served
    inv.locator('[data-inv-preset="fan-proof"]').click()
    inv.get_by_role("link", name="Investigation drill-down").click()
    expect(page.locator(".inv-drill")).to_be_visible()
    expect(page.locator(".inv-drill")).to_contain_text("SHARED FAULT")
    expect(page.locator(".inv-drill")).to_contain_text("L08-AHU.FAN_REQ")
    expect(page.locator(".inv-drill")).to_contain_text("L08-AHU.FAN_RUN")
    expect(page.locator(".inv-drill")).to_contain_text("SYNTH-WO-2026-001")
    expect(page.locator(".inv-drill")).to_contain_text("Offline synthetic log")

    # Export JSON snapshot and verify honest provenance and non-control flags
    with page.expect_download() as dl:
        page.get_by_role("button", name="Export investigation JSON").click()
    exported = json.loads(dl.value.path().read_text(encoding="utf-8"))
    assert exported["schema"] == "newport.investigation.v1"
    assert exported["provenance"] == "simulated-study"
    assert exported["liveAlarmState"] is False
    assert exported["autoDispatch"] is False
    assert exported["acknowledgementEnabled"] is False
    assert exported["findings"][0]["primaryDeviceId"] == "L08-AHU"

    # Follow equipment served -> Service register -> return to Building
    page.locator('.inv-equip a[href="#review/assets/VAV-SE/SE/cooling"]').click()
    expect(page.locator(".device-record")).to_contain_text("VAV-SE")

    # Responsive checks on both Building investigation and Drill-down (1280, 390, 320 px)
    for width in (1280, 390, 320):
        page.set_viewport_size({"width": width, "height": 850})
        page.goto(file_uri + "#review/investigation/fan/SE/660", wait_until="networkidle")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"drill overflow at {width}"
        page.screenshot(path=str(folder / f"drill-{width}.png"))

    assert page.evaluate("localStorage.length") == 0
    assert not errors, errors
    page.close()

    # 2. Loopback read-only maintenance API + outage/retry recovery
    proc = subprocess.Popen(["node", "02_build/output/local.ts"], cwd=root, stdout=subprocess.PIPE, text=True)
    try:
        assert proc.stdout is not None
        url = proc.stdout.readline().strip()
        assert url.startswith("http://127.0.0.1:"), url
        page = browser.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: errors.append(r.url) if not r.url.startswith(url) else None)

        page.goto(url + "#review/investigation/fan/SE/660", wait_until="networkidle")
        expect(page.locator(".inv-drill")).to_contain_text("Local API · read-only synthetic log")
        expect(page.locator(".inv-drill")).to_contain_text("SYNTH-WO-2026-001")

        # Simulate API loss -> readable alert & cleared records, then Retry recovers
        page.route("**/api/v1/investigation/maintenance", lambda r: r.abort())
        page.reload(wait_until="networkidle")
        expect(page.locator('.inv-drill [role="alert"]')).to_contain_text("Maintenance log API unavailable")
        expect(page.locator(".inv-maint-table")).to_have_count(0)
        page.unroute("**/api/v1/investigation/maintenance")
        page.get_by_role("button", name="Retry").click()
        expect(page.locator(".inv-drill")).to_contain_text("SYNTH-WO-2026-001")
        assert not errors, errors
    finally:
        proc.terminate()
        proc.wait(timeout=10)
        browser.close()

print("PASS: operational investigation in Building & drill-down, fan proof vs echo, zone vs shared, outage vs inactivity, arrow independence, JSON export and loopback maintenance API")
