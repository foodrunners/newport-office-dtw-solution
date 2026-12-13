# Newport · Office twin

A local design study for an office facilities planner. **Building** is the main workspace. The other views provide larger diagrams, point schedules, scenario comparisons, transit timetables, evidence requirements and draft costs. No sample costs or telemetry are preloaded.

## Continue on another laptop

Clone this repository or extract the GitHub source ZIP. Install Node 22.18+ and follow **Run** below. For a no-install demo, open the portable `Newport.html` from the handoff ZIP in Chrome or Edge. It runs without a server. The ZIP also contains the source at its recorded revision. Only a Git clone includes the history. Use a separate branch for your edits.

**Five-stop demo route** (also available from **Operator guide & limitations** on Building home):

1. **L8 cooling cutaway (`#building/8/cooling/SE/L08-AHU`)** — play directional airflow from `AHU-S` through `VAV-SE` to `DIF-SE` (illustrative direction only, not velocity or fan proof; dashed blue is returning chilled water).
2. **BIM/GIS service register (`#review/assets/VAV-SE/SE/cooling`)** — inspect unified `site → level → zone → service → device → point` vocabulary, geometry validation (`35 mapped · 6 off-floor unmapped`), upstream/downstream service chain, Site pin and synthetic IFC crosswalk (including revision-conflict withholding; never invented GlobalIds).
3. **Operational investigation (`#review/investigation/SE/ahu_trip/660`)** — compare fan run proof (`FAN_RUN`) vs command echo (`FAN_REQ`), local zone vs shared fault, controller outage vs scheduled inactivity, and read-only synthetic maintenance notes (`SYNTH-WO-`; never auto-dispatched or acknowledged).
4. **Synthetic iBMS historian (`#review/historian/recovery/L08-IAQ.CO2`)** — inspect deterministic gaps, late arrivals never overwriting newer gaps, invalid-quality withholding, conflicting duplicates, 60 s observation-time expiry, recovery and zone comparison.
5. **Green Mark & Changi readiness gates (`#green/iaq/unconnected` & `#review/travel`)** — test fail-closed evidence and leg/freshness gates (missing, partial, incompatible, cancelled, closed, after-midnight past `23:21`, stale updates) and download honest JSON readiness packs.

**Three-minute walkthrough:** open M&E → Cooling → SE → Play airflow. Follow AHU-S through VAV-SE to DIF-SE. Switch to SW to see the other branch, then compare NW on AHU-N. The arrows also work in the 3D cutaway and Building. They start paused and show proposed direction only, not velocity, fan status or room coverage. Dashed blue is returning chilled water, not air.

Select **Service register** from a circuit. Search `L08-IAQ.CO2`, choose the sensor and open its BMS route or test a conflicting reading. Search `L08-AHU` to compare the shared southern and northern branches. **Export GeoJSON** includes all proposed service devices and point definitions; unmapped plant has null geometry. Longitude/latitude invert the local scales in the [district converter](_tools/district.py). These diagram anchors are not surveyed or imported IFC placements. The site reference is © OpenStreetMap contributors, ODbL 1.0.

**Reading quality** exercises the actual [offline validator](01_evidence/output/live-data.md), not a live data feed. Compare 59 and 60 seconds. Only a valid synthetic reading can display a number. The [Green Mark evidence matrix](01_evidence/output/green-mark-evidence.md) and [Changi journey requirements](01_evidence/output/lta-changi.md) are available offline from the same page. No score, traffic feed or airport ETA is implied.

## Work in Building

- **Filter the model.** Click an exterior floor or choose any level from **All levels**. Drag to orbit. Only L8 and L9 have equipment concepts; the other floors isolate the exterior geometry, not measured interiors. Select **All levels** to return. From an L8 or L9 asset, **Plan a cost** opens a local draft.
- **L8 M&E** shows an exploded route on the existing canvas. Switch between assets, cooling, electrical and BMS layers. Select a zone and inspect a device. **Floor plan & point details** opens the larger schematic. **Level 8 model** returns to the same route and device. Try `#building/8/cooling/NW/VAV-NW`.
- **Trends** show a simulated Level 8 zone, never a building average. Choose **South fan failure** and compare SE with NW at 11:00. Then choose **Controller outage**: a gap is not zero. Play or scrub the model day; select a chart for the same zone, scenario, time and metric in Simulation. Electrical shows tenant power for the floor, not a zone. The Building clock resets on reload. **L8 · Operational investigation** compares fan run proof vs command echo, zone vs shared faults, and controller outage vs scheduled inactivity with text status labels, equipment-served links, a read-only synthetic maintenance log (never auto-dispatched or acknowledged), and an **Investigation drill-down** (`#review/investigation`); simulated findings stay independent of directional airflow arrows and real BMS alarm state. **L8 historian** below Trends exercises the versioned read-only synthetic iBMS historian (gaps, late arrivals, conflicting duplicates, invalid quality, 60 s expiry and zone comparison) with a **Historian drill-down** and readable loopback outage/retry; offline HTML runs the exact same synthetic scenarios without a server. **Green Mark · Selected indicator** brings any of the ten selectable indicators directly into Building to inspect required metrics, scoped coverage (`L8 SE ≠ whole-building`), proposed sources and fail-closed rejection reasons (no live feed, simulated input, partial data, incompatible units/boundary, missing intervals and synthetic schema rehearsal), export an honest readiness JSON pack (never representing simulated readings as real evidence or claiming certification), and drill into `#green/<indicator>/<probe>`. **Green Mark · Evidence gaps** below it lists all ten indicators across Operational and Managerial layers.
- **MRT** fits both rail lines and Newport in 3D. Select an entrance, choose the direction and press **Play train**. The illustrative train stops at the track ring, not at the entrance. Height, train size and motion are diagrammatic. **Service hours & timetable** opens the selected station and direction in Site map, and **Changi leg & freshness gates** (`#review/travel`) exercises rail (`EW15 → EW4 transfer → CG2`, never a through train) and road-condition completeness/freshness gates on fictional scenarios (cancellations, missing legs, after-midnight past `23:21`, stale updates and road closures) with explicit modality distinctions (`SCHEDULED`, `PREDICTED`, `OBSERVED POSITION`, `ILLUSTRATIVE MOTION`) and honest readiness JSON export. Try `#building/mrt/EW15/EW14`. No live tracking, bus arrivals, traffic or airport travel estimates.

## Review the architecture

Choose **Podium** to look back along the planted Anson steps. Use **Sky gardens** and rotate to compare the projecting balconies with recessed gardens. **Roof** removes the screened cover; **Whole** restores it. Isolate **Level 8** or **Level 9**, then select **Plan** to hide the illustrative equipment and examine the canopy below the void. **3D** restores the equipment layer. The dimensions are not surveyed. The [reconstruction notes](01_evidence/output/architecture.md) link to the public plans and explain the approximations.

## Review the Level 8 services

Select **M&E**, or use **Trace Level 8 services** from an asset and then **Floor plan & point details**. Pick a zone in the plan or below the drawing. **Fit route** isolates that path. **3D cutaway** lifts the selected branch above the architectural model; use the equipment list to inspect it. The north-up **Floor plan** works without WebGL. Copy the URL to return to a zone, system, device and view.

- **Cooling:** compare NW and NE, then SW and SE. Each pair shares an air handler in the proposed layout. District chilled water and the two AHUs are in the brochure. The interface, pump, coil connections, terminals and zone boundaries are hypotheses. There is no assumed tenant chiller.
- **Electrical:** trace the lighting relay, local switch signal and independent sockets. The proposed mechanical feeder bypasses the tenant meter.
- **BMS:** select a sensor or air handler to compare readings, command echoes and response proofs. **Export point list** saves an all-zone CSV with proposed point IDs, roles and units, not readings. **Plan a cost** is available for registered assets. The original `L08-AHU` draft key is retained for the south study branch; check older generic estimates before using them as south-specific costs.

See the [specifications and assumptions](01_evidence/output/level-8-services.md). No equipment is connected. [Cost planning and transport research](01_evidence/output/planning-and-transport.md) covers charts, inputs, LTA timing coverage and animation limits for later phases.

## Try the Level 8 simulation

Select **Simulation** → **South fan failure** at **11:00**. Compare SE and SW, then try **SE damper restricted**. Under **Trend** select **Delivered airflow**. Only SE is restricted in the second experiment. Now choose **Controller outage**. Missing observations leave a gap, not a zero. Use **09:30**, **11:00** and **12:30** to compare before, during and after each event, or play the day from the slider. Click a zone to inspect it; changing the selection does not move the fault.

This is a scenario exercise, not current building performance. See the [simulation contract](01_evidence/output/simulation.md) for assumptions. **Export day CSV** creates a separate timestamped simulation dataset, not an upload or an actual cost. Copy the URL to reopen a scenario, zone, time and trend. For example: `#simulation/fan/SE/660/flow`.

## Explore the nearby MRT

Open **Site map → Explore MRT**. Select **Prince Edward Road (CC32)** or **Tanjong Pagar (EW15)**, then choose a direction. The map marks the selected entrance separately from the train stop. Distances are straight lines from Newport, not walking routes. **Play demo** follows the selected track at an illustrative speed. It does not track a real train.

- **Regular hours** uses a dated SMRT snapshot. Compare weekdays, Saturdays and Sundays/public holidays. For CC32 clockwise, check the last full loop separately from later trains that terminate early. At EW15, **+1 day** means after midnight. Auto uses the current Singapore clock, not the Level 8 simulation. See the [timetable sources and limits](01_evidence/output/mrt.md).
- **Import GTFS ZIP** opens an authorised local Singapore rail timetable (up to 16 MiB). It shows up to three matching fixed departures in the next 90 minutes, based on the current time even when comparing regular hours. It does not use frequency templates or provide live delays. **Remove file**, leave the MRT view or reload to clear it. No timetable is uploaded or saved.
- **All stops** returns to the site map. Share a station and direction using the URL, for example `#site/1839626476/EW14`. The link contains no imported data.

## Run

Use Node 22.18+ (tested with Node 22). From the repository root:

```sh
npm ci --ignore-scripts
npm run check
npm start
```

Open the printed `http://127.0.0.1:…/` address. `npm start` serves the built app, read-only `/api/v1/services.geojson`, read-only `/api/v1/bim-gis/summary` (geometry validation and synthetic IFC crosswalk summary), read-only `/api/v1/investigation/maintenance` (synthetic study maintenance notes, never dispatch/acknowledge), read-only `/api/v1/green-mark/summary` (readiness gate without certification claims), read-only `/api/v1/transport/changi` (Changi rail/road leg completeness and freshness gates without live ETAs, bus arrivals or traffic), and read-only synthetic historian endpoints (`/api/v1/historian/scenarios` and `/api/v1/historian/points` backed by a disposable NDJSON dataset in `.local/historian/`) on an automatically assigned local port. The register requires the exact matching API snapshot there. Stop with Ctrl+C; rebuild and restart after changes. No server database, authentication or building connection. Do not expose this study server to a network. **Export drafts before stopping** because the port and therefore the browser storage origin can change.

For frontend development, `npm run dev` uses Vite. Alternatively, open `dist/index.html` directly in Chrome or Edge. Both use the bundled register instead of the local API. The file includes all code, type and context data. WebGL 2 enables orbit and zoom; the site outline is the fallback. Source links are optional and require internet access. No API token or account is required for a local study.

The planner stores **drafts only** in browser local storage. Each entry is an amount in SGD for one calendar year, not a repeating expense. Reuse the same file path and browser profile, or a stable localhost origin. Do not edit from multiple tabs. File URL storage is browser-dependent; export JSON regularly (integer cents). The export is for handoff, not automatic restore. Do not store confidential information here.

## Review

`npm run check` covers lint, strict type checks, Node tests and the single-file build. With Python, Playwright and local Chrome, verify the actual bundle:

```sh
uv run --with playwright python 03_review/smoke.py
uv run --with playwright python 03_review/building_smoke.py
uv run --with playwright python 03_review/services_smoke.py
uv run --with playwright python 03_review/simulation_smoke.py
uv run --with playwright python 03_review/mrt_smoke.py
uv run --with playwright python 03_review/airflow_smoke.py
uv run --with playwright python 03_review/evidence_smoke.py
uv run --with playwright python 03_review/register_smoke.py
uv run --with playwright python 03_review/historian_smoke.py
uv run --with playwright python 03_review/bim_gis_smoke.py
uv run --with playwright python 03_review/investigation_smoke.py
uv run --with playwright python 03_review/green_mark_smoke.py
uv run --with playwright python 03_review/transport_smoke.py
uv run --with playwright python 03_review/stabilisation_smoke.py
python -I _tools/links.py
```

## Known limitations & remaining operational gaps

- **No live BMS/CMMS connection:** historian, operational investigation and maintenance records use deterministic synthetic fixtures and simulations only; no operator credentials, alarm acknowledgement, dispatch or control writes exist.
- **No surveyed geometry or real IFC:** floor/site anchors invert `_tools/district.py` metre scales; IFC crosswalk entries use `SYNTHETIC-IFC-` placeholders with `approvedPlacement: false`.
- **No Green Mark certification claim:** L8/L9 study slices and simulated metrics never count as real evidence or whole-building verification.
- **No live LTA/SMRT feed or Changi ETA:** rail animation is illustrative only, EW15 → Changi is modelled strictly as a Tanah Merah (`EW4`) connection (never a through train), and bus expansion / new OPEX-CAPEX features remain deferred.
- **Local-only cost drafts:** cost entries stay in browser `localStorage` per file path/origin; export JSON before closing an ephemeral loopback server port.

The smoke test uses a disposable browser profile and saves captures in `.local/`. Keep the checked-in map for reproducibility. To refresh, review the [source boundary](01_evidence/output/basis.md), download its OSM source 11 as a JSON file outside the repo and run `python _tools/district.py PATH_TO_OSM_JSON`. Recheck IDs, coordinates, attribution and tests before replacing the snapshot. The extract is © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright); the ICM checker is distributed under [its MIT licence](_tools/LICENSE.icm).

## Project navigation

[ICM handoffs](CONTEXT.md) · [Product contract and next decisions](_shared/contract.md) · [Evidence and source links](01_evidence/output/basis.md) · [Build](02_build/CONTEXT.md) · [Review](03_review/CONTEXT.md). The original note and generated HTML are excluded from Git. No automatic deployment.
