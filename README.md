# Newport · Office twin

A local design study for an office facilities planner. **Building** is the main workspace. The other views provide larger diagrams, point schedules, scenario comparisons, transit timetables, evidence requirements and draft costs. No sample costs or telemetry are preloaded.

## Work in Building

- **Filter the model.** Click an exterior floor or choose any level from **All levels**. Drag to orbit. Only L8 and L9 have equipment concepts; the other floors isolate the exterior geometry, not measured interiors. Select **All levels** to return. From an L8 or L9 asset, **Plan a cost** opens a local draft.
- **L8 M&E** shows an exploded route on the existing canvas. Switch between assets, cooling, electrical and BMS layers. Select a zone and inspect a device. **Floor plan & point details** opens the larger schematic. **Level 8 model** returns to the same route and device. Try `#building/8/cooling/NW/VAV-NW`.
- **Trends** show a simulated Level 8 zone, never a building average. Choose **South fan failure** and compare SE with NW at 11:00. Then choose **Controller outage**: a gap is not zero. Play or scrub the model day; select a chart for the same zone, scenario, time and metric in Simulation. Electrical shows tenant power for the floor, not a zone. The Building clock resets on reload. **Green Mark · Evidence gaps** lists the two groups of possible indicators, not performance or credit.
- **MRT** fits both rail lines and Newport in 3D. Select an entrance, choose the direction and press **Play train**. The illustrative train stops at the track ring, not at the entrance. Height, train size and motion are diagrammatic. **Service hours & timetable** opens the selected station and direction in Site map. Try `#building/mrt/EW15/EW14`. No live tracking, traffic or airport travel estimates.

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
npm run dev
```

Use the loopback URL printed by Vite. Alternatively, open the generated `dist/index.html` directly in Chrome or Edge. The file includes all code, type and context data. WebGL 2 enables orbit and zoom; the site outline is the fallback. The source links are optional and require internet access. No server, API token or account is required for a local study.

The planner stores **drafts only** in browser local storage. Each entry is an amount in SGD for one calendar year, not a repeating expense. Reuse the same file path and browser profile, or a stable localhost origin. Do not edit from multiple tabs. File URL storage is browser-dependent; export JSON regularly (integer cents). The export is for handoff, not automatic restore. Do not store confidential information here.

## Review

`npm run check` covers lint, strict type checks, Node tests and the single-file build. With Python, Playwright and local Chrome, verify the actual bundle:

```sh
uv run --with playwright python 03_review/smoke.py
uv run --with playwright python 03_review/building_smoke.py
uv run --with playwright python 03_review/services_smoke.py
uv run --with playwright python 03_review/simulation_smoke.py
uv run --with playwright python 03_review/mrt_smoke.py
python -I _tools/links.py
```

The smoke test uses a disposable browser profile and saves captures in `.local/`. Keep the checked-in map for reproducibility. To refresh, review the [source boundary](01_evidence/output/basis.md), download its OSM source 11 as a JSON file outside the repo and run `python _tools/district.py PATH_TO_OSM_JSON`. Recheck IDs, coordinates, attribution and tests before replacing the snapshot. The extract is © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright); the ICM checker is distributed under [its MIT licence](_tools/LICENSE.icm).

## Project navigation

[ICM handoffs](CONTEXT.md) · [Product contract and next decisions](_shared/contract.md) · [Evidence and source links](01_evidence/output/basis.md) · [Build](02_build/CONTEXT.md) · [Review](03_review/CONTEXT.md). The original note and generated HTML are excluded from Git. No automatic deployment.
