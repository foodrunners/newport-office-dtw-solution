"""Verify Changi transport leg completeness & freshness gates offline (file://) and over loopback with outage/retry, modality distinctions, honest JSON export and narrow widths."""
import json
from pathlib import Path
import subprocess
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
folder = root / ".local" / "transport"
folder.mkdir(parents=True, exist_ok=True)
file_uri = (root / "dist/index.html").as_uri()

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader"])
    errors: list[str] = []

    # 1. Offline file:// verification — zero network requests, zero localStorage writes
    page = browser.new_page(offline=True, reduced_motion="reduce", viewport={"width": 1280, "height": 900})
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: errors.append(r.url) if r.url.startswith("http") else None)

    # Start from Building MRT view and follow Changi readiness link
    page.goto(file_uri + "#building/mrt/EW15/EW14", wait_until="networkidle")
    card = page.locator(".b-changi-gate")
    expect(card).to_be_visible()
    expect(card).to_contain_text("WITHHELD · NO LIVE FEED")
    expect(card).to_contain_text("Tanah Merah")
    expect(card).to_contain_text("illustrative only")
    card.get_by_role("link", name="Changi leg & freshness gates").click()

    gate = page.locator(".trv-gate")
    expect(gate).to_be_visible()
    expect(gate).to_contain_text("Offline study gate")
    expect(gate).to_contain_text("WITHHELD · NO LIVE FEED")
    expect(gate).to_contain_text("Suppressed (null)")
    expect(gate.locator(".trv-table tbody tr")).to_have_count(4)
    expect(gate.locator("[data-modality]")).to_have_count(4)
    for mod in ("scheduled", "predicted", "observed-position", "illustrative-motion"):
        expect(gate.locator(f'[data-modality="{mod}"]')).to_be_visible()

    # Preserved lta-changi.md note remains below the interactive gate
    expect(page.locator("article")).to_contain_text("connection, not a through train")
    expect(page.locator("article")).to_contain_text("suppress unsupported totals")

    scenario = gate.get_by_label("Changi gate test scenario")
    mode = gate.get_by_label("Changi corridor mode")
    terminal = gate.get_by_label("Selected Changi terminal")

    # Rail cancellation
    scenario.select_option("rail-cancellation")
    expect(gate).to_contain_text("SUPPRESSED · LEG CANCELLED")
    expect(gate.locator('[data-leg-id="rail-transfer"]')).to_contain_text("CANCELLED · SUPPRESSED")
    expect(gate).to_contain_text("Suppressed (null)")

    # Rail missing leg
    scenario.select_option("rail-missing-leg")
    expect(gate).to_contain_text("SUPPRESSED · MISSING LEG")
    expect(gate.locator('[data-leg-id="walk-to-station"]')).to_contain_text("Missing (not 0)")
    expect(gate).to_contain_text("Suppressed (null)")

    # Rail after midnight past EW15 23:21 last Changi connection
    scenario.select_option("rail-after-midnight")
    expect(gate).to_contain_text("SUPPRESSED · AFTER LAST CONNECTION")
    expect(gate.locator('[data-leg-id="rail-trunk"]')).to_contain_text("OUT OF SERVICE WINDOW")
    expect(gate).to_contain_text("23:21")

    # Rail stale update
    scenario.select_option("rail-stale-update")
    expect(gate).to_contain_text("SUPPRESSED · STALE UPDATE")
    expect(gate.locator('[data-leg-id="rail-trunk"]')).to_contain_text("STALE · EXPIRED")

    # Road missing ECP segment (mode automatically switches to road)
    scenario.select_option("road-missing-segment")
    expect(mode).to_have_value("road")
    expect(gate).to_contain_text("SUPPRESSED · MISSING LEG")
    expect(gate.locator('[data-leg-id="road-ecp-corridor"]')).to_contain_text("MISSING · UNKNOWN")
    expect(gate).to_contain_text("Suppressed (null)")

    # Road closure + stale observation
    scenario.select_option("road-closure-stale")
    expect(gate).to_contain_text("SUPPRESSED · ROAD CLOSURE")
    expect(gate.locator('[data-leg-id="road-city-link"]')).to_contain_text("CLOSED · INCIDENT")
    expect(gate.locator('[data-leg-id="road-ecp-corridor"]')).to_contain_text("STALE · EXPIRED")

    # Fictional complete rehearsal on rail T3 vs T4 shuttle + honest JSON export
    mode.select_option("rail")
    scenario.select_option("fictional-rehearsal-complete")
    terminal.select_option("T3")
    expect(gate).to_contain_text("FICTIONAL REHEARSAL · NOT REAL ETA")
    expect(gate).to_contain_text("Withheld · No live feed")
    expect(gate).to_contain_text("Fictional 51 min · T3")

    terminal.select_option("T4")
    expect(gate).to_contain_text("FICTIONAL REHEARSAL · NOT REAL ETA")
    expect(gate).to_contain_text("Fictional 60 min · T4")
    expect(gate).to_contain_text("shuttle")

    with page.expect_download() as dl:
        gate.get_by_role("button", name="Export readiness JSON").click()
    pack = json.loads(dl.value.path().read_text(encoding="utf-8"))
    assert pack["schema"] == "newport.changi-transport-export.v1"
    assert pack["provenance"] == "fictional-study-gate"
    assert pack["liveFeedConnected"] is False
    assert pack["containsRealEta"] is False
    assert pack["containsObservedPositions"] is False
    assert pack["containsLiveTraffic"] is False
    assert pack["throughTrainClaimed"] is False
    assert pack["qualifiedForOperationalUse"] is False
    assert pack["busExpansionDeferred"] is True
    assert pack["liveEtaMinutes"] is None
    assert pack["rehearsalMinutes"] == 60
    assert pack["terminal"] == "T4"

    # Navigate to preserved EW15 timetable & local GTFS import view
    gate.get_by_role("link", name="Open EW15 timetable & local GTFS ZIP import").click()
    expect(page.locator("main")).to_contain_text("Tanjong Pagar")
    expect(page.locator(".mrt-import")).to_contain_text("Import GTFS ZIP")

    # Responsive checks across widths (zero horizontal overflow)
    for width in (1280, 965, 740, 390, 320):
        page.set_viewport_size({"width": width, "height": 850})
        page.goto(file_uri + "#review/travel/rail/rail-cancellation/T4", wait_until="networkidle")
        expect(page.locator(".trv-gate")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"travel overflow at {width}"
        if width in (1280, 390, 320):
            page.screenshot(path=str(folder / f"travel-{width}.png"))

    assert page.evaluate("localStorage.length") == 0
    assert not errors, errors
    page.close()

    # 2. Loopback read-only /api/v1/transport/changi + outage/Retry handling
    proc = subprocess.Popen(["node", "02_build/output/local.ts"], cwd=root, stdout=subprocess.PIPE, text=True)
    try:
        assert proc.stdout is not None
        url = proc.stdout.readline().strip()
        assert url.startswith("http://127.0.0.1:"), url
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        api_errors: list[str] = []
        page.on("pageerror", lambda e: api_errors.append(str(e)))
        page.on("request", lambda r: api_errors.append(r.url) if not r.url.startswith(url) else None)

        res = page.request.get(url + "api/v1/transport/changi")
        assert res.status == 200
        body = res.json()
        assert body["schema"] == "newport.changi-transport-summary.v1"
        assert body["liveFeedConnected"] is False
        assert body["containsRealEta"] is False
        assert body["busExpansionDeferred"] is True

        page.goto(url + "#review/travel", wait_until="networkidle")
        gate = page.locator(".trv-gate")
        expect(gate).to_contain_text("Read-only local loopback API")
        expect(gate).to_contain_text("WITHHELD · NO LIVE FEED")

        # Simulate loopback outage -> clear stale verdict & show Retry alert
        page.route("**/api/v1/transport/changi*", lambda route: route.abort("failed"))
        gate.get_by_label("Changi gate test scenario").select_option("road-missing-segment")
        expect(gate.locator('[role="alert"]')).to_contain_text("Local transport gate API unavailable")
        expect(gate.locator(".trv-verdict")).to_have_count(0)

        # Recover via Retry button
        page.unroute("**/api/v1/transport/changi*")
        gate.get_by_role("button", name="Retry").click()
        expect(gate).to_contain_text("SUPPRESSED · MISSING LEG")
        expect(gate.locator('[role="alert"]')).to_have_count(0)
        assert not api_errors, api_errors
    finally:
        proc.terminate()
        proc.wait(timeout=10)
        browser.close()

print("PASS: Changi rail/road leg completeness & freshness gates, cancellations, missing legs, modalities, honest export, offline & loopback outage/retry")
