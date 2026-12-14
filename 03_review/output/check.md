pass
# Review · Queue 6 Green Mark loopback parity, request-target & UTC bounds, Simulation reset, Register landmarks & Planner recovery

- `npm run check` (76 files linted with 0 warnings, strict TypeScript, 96/96 Node tests, `dist/index.html` SHA-256 `41d40c03724b25bcb9edb1187ec38c87d87f62e5005817d1f8935e2b2022c37e`), `python -I _tools/links.py` (18 files, 91 links, 0 broken) and all fourteen Chrome Playwright suites in `README.md` passed against the rebuilt standalone bundle and loopback `127.0.0.1` server.
- Verified in isolated Chrome (`03_review/stabilisation_smoke.py`, offline `file://` + loopback `http://127.0.0.1`, reduced motion, zero console/page errors, zero external requests):
  - Loopback rejects protocol-relative and backslash host-confusion paths (`//evil.example/`, `/\evil.example/`) with HTTP 400 and rejects duplicate/unexpected/invalid `/api/v1/green-mark/summary` query parameters (`400 duplicate-parameter`, `invalid-green-mark-parameter`).
  - Green Mark `#green/<indicator>/<probe>` queries loopback `/api/v1/green-mark/summary?indicator=...&probe=...`, rejects malformed or certification-claiming 200 JSON payloads (`FAKE CERTIFIED` never shown), disables `Export readiness JSON`, renders `.gm-outage[role="alert"]`, and recovers cleanly via `Retry` (while offline `file://` stays zero-network).
  - Clicking top-nav `#simulation` after interactive `replaceState` (`#simulation/fan/NW/660/temp`) cleanly resets controls and trend plot to `reference / SE` without remounting or stale-hash bailout.
  - Service Register outage, loading and unknown-device views (`#review/assets/UNKNOWN`) each preserve exactly one `<main> <h1>` landmark, and enabling the IFC conflict probe on a non-`VAV-SE` device surfaces a direct `#review/assets/VAV-SE/SE/cooling` jump link.
  - Cost Planner cross-tab `localStorage` mutation raises `#cost-form-error[role="alert"]` without overwriting external edits and recovers in-place via `Reload saved drafts`.

## Queue 6 backend/frontend resilience, Back/Forward history, 3D WebGL keyboard/context-loss & WCAG 1.4.11 focus contrast

- `npm run check` (76 files linted with 0 warnings, strict TypeScript, 92/92 Node tests, `dist/index.html` SHA-256 `57a8de57027f741edd466165458e02a38a9c6bb3a79947f9c0898e05b6382203`), `python -I _tools/links.py` (18 files, 91 links, 0 broken) and all fourteen Chrome Playwright suites in `README.md` passed against the rebuilt standalone bundle and loopback `127.0.0.1` server.
- Verified in isolated Chrome (`03_review/stabilisation_smoke.py`, offline `file://` + loopback `http://127.0.0.1`, reduced motion, zero console/page errors, zero external requests):
  - Loopback serves strict `Content-Security-Policy` headers on API (`default-src 'none'; frame-ancestors 'none'`) and document (`connect-src 'self'`, `frame-ancestors 'none'`) responses, rejects out-of-range `at=999999999999999` with `400 invalid-at-clock`, and returns structured JSON `404 { error: "not-found" }` on unknown `/api/*` routes.
  - Under live loopback CSP, the local GTFS worker cleanly rejects 0-byte and corrupt ZIP files without locking `<input type="file">`, loads a valid synthetic ZIP archive, and resets cleanly via `Remove file` with zero CSP/console errors.
  - Browser Back/Forward traversal across `#building`, `#green/eui/unconnected`, `#review/travel/road/road-missing-segment/T3`, and `#review/investigation/fan/NW/660` restores URL hashes and control values cleanly; synthetic `HashChangeEvent` with empty `oldURL` throws zero errors.
  - Historian `Compare point` disables the currently selected `Proposed point` option dynamically, preventing manual self-comparison.
  - CSS `--mono` is defined and `:focus-visible` contrast tokens (`#b85400` on white/`#eff4f5` >= `4.4:1`, `#f4b068` on `#112936` >= `8.0:1`) pass WCAG 2.1 SC 1.4.11 (`>= 3.0:1`) with inset `-3px` rings on `header nav a`, `.viewer canvas` and `.device-index a`.
  - Building 3D `<canvas>` supports keyboard focus (`tabIndex=0`), orbits via `ArrowRight` (verified on `.compass i`), resets via `Home`, and on cancelable `webglcontextlost` calls `preventDefault()`, disposes resources, renders `.fallback[role="status"]` and removes the canvas from tab order (`tabIndex=-1`).

## Loopback Fetch Metadata, URL reload fidelity & full table/form accessibility

- `npm run check` (76 files linted with 0 warnings, strict TypeScript, 89/89 Node tests, `dist/index.html` SHA-256 `b2a22cd453d14f4b3cc7179916c1fb3bf2bfb51e1b8aa50ff7eca593278b7372`), `python -I _tools/links.py` (18 files, 91 links, 0 broken) and all fourteen Chrome Playwright suites in `README.md` passed against the rebuilt standalone bundle and loopback `127.0.0.1` server.
- Verified in isolated Chrome (`03_review/stabilisation_smoke.py`, offline `file://` + loopback `http://127.0.0.1`, reduced motion, zero console/page errors, zero external requests):
  - Interactive control changes in `#green`, `#review/travel` and `#review/investigation` sync `location.hash`, survive reload cleanly, and eliminate the `#green` bottom-card dead-link desync without scroll-jumping.
  - Switching Historian `Proposed point` to `IAQ-NW.CO2` automatically swaps `Compare point` to `L08-IAQ.CO2` via `defaultPeerPoint` so self-comparison cannot occur.
  - Every visible `<table>` across all 20 routes × 3 viewports (`1280×900`, `390×844`, `320×740`) now exposes a non-empty accessible name (`aria-label`).
  - Invalid Cost draft submission marks empty/malformed inputs with `aria-invalid="true"` and `aria-describedby="cost-form-error"` linked to `#cost-form-error[role="alert"]`, clearing cleanly on valid submission.
  - Live loopback checks confirm `400 incompatible-mode-scenario` on cross-mode Changi queries, `403` on cross-site/same-site `Sec-Fetch-Site`, and exact `Content-Length` on `HEAD` responses.

## Loopback contract hardening, export verification & keyboard QA

- `npm run check` (76 files linted with 0 warnings, strict TypeScript, 87/87 Node tests, `dist/index.html` SHA-256 `10c51f8c7fda4bd839840b3f00b6951dc600e45f65c0e9c9b710558a027e7b25`), `python -I _tools/links.py` (18 files, 91 links, 0 broken) and all fourteen Chrome Playwright suites in `README.md` passed against the rebuilt standalone bundle and loopback `127.0.0.1` server.
- Verified in isolated Chrome (`03_review/stabilisation_smoke.py`, offline `file://` + loopback `http://127.0.0.1`, reduced motion, zero console/page errors, zero external requests and zero unintended `localStorage` writes):
  - Keyboard-only `Enter`/`Space`/`Tab`/`ArrowRight` traversal across Operator guide, L8 cutaway `<details>` disclosures, Simulation time slider, Site MRT `Train demo` slider (`aria-valuetext` verified across all range inputs on all 20 routes × 3 viewports) and Cost draft form submission.
  - Real browser download verification across all 8 JSON/CSV/GeoJSON exports (Green Mark readiness pack, Changi transport readiness pack, Historian synthetic JSON, Investigation JSON, 41-device GeoJSON, 45-row proposed point CSV, 193×45 Simulation outage CSV with blank missing values, and Cost draft JSON in integer cents).
  - Live loopback verification of `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, HTTP 400 `duplicate-parameter` / `unexpected-parameter` rejections, and malformed-200-JSON fail-closed handling across Historian, Transport and Investigation clients (surfacing `[role="alert"]` and disabling stale exports).

## Stabilisation, accessibility & handoff readiness

- `npm run check` (75 files linted with 0 warnings, strict TypeScript, 80/80 Node tests, `dist/index.html` SHA-256 `414ba52c3f24fab81d9e8b77b8eb9ccc2e6e9dfd31ebef63024747f2df3d1497`), `python -I _tools/links.py` and all fourteen Chrome Playwright suites in `README.md` passed against the rebuilt standalone bundle and loopback `127.0.0.1` server.
- Verified in isolated Chrome (`03_review/stabilisation_smoke.py`, offline `file://` + loopback `http://127.0.0.1`, reduced motion, zero console/page errors, zero external requests and zero `localStorage` writes):
  - Keyboard `Tab` → `Enter` on `Skip to main content` focuses `<main>` without mutating the hash route.
  - All 20 routes pass landmark (`1 <main>`, `>= 1 <h1>`, labelled `<nav>`), clean heading hierarchy (zero `h1→h3` or `h2→h4` skips across Building L8/L9, Building MRT, Systems and Site MRT), visible button accessible-name, secondary `<nav>` link contrast/non-column layout, and zero horizontal overflow checks at `1280×900`, `390×844` and `320×740`.
  - Secondary `<nav>` links (`nav.bim-jump-bar a`) retain readable teal ink on hover (fixing the pre-existing `nav a:hover { color: white }` contrast defect).
  - Mounted hash navigation resyncs controls and verdicts across both `#review/travel/...` (`data-trv-status="suppressed-missing-leg"`) and `#green/...` (`#green/eui/partial-coverage` → `#green/iaq` → `#green` resets omitted segments cleanly to defaults).
  - `TrainPlayer` and Reading quality sample-age sliders expose descriptive `aria-valuetext`; structured data tables carry `aria-label`; Building home renders **Operator guide & limitations** collapsed by default and expands to reveal study limitations and the verified 5-stop demo route (`#review/investigation/fan/SE/660`).
  - WebGL-disabled fallback (`role="status"`) offers direct contextual navigation (`Open Site map`, `Open 2D Floor plan`, `Open EW15 service hours`, `Open Changi travel gate`) across Building, L8 cutaway, MRT and Systems 3D.
  - All seven read-only loopback endpoints return `200` with `Cache-Control: no-store`, and Service Register outage clears stale state into `.reg-outage[role="alert"]` and recovers via `Retry`.
- **Recorded actual gaps (outside local study scope until owner-supplied inputs & approvals exist):**
  1. No live iBMS/BMS connection, operator credentials, signed point schedule or alarm/control/dispatch path (all historian and investigation views use deterministic synthetic fixtures and simulations).
  2. No measured BIM/IFC files or surveyed coordinates (diagram anchors invert `_tools/district.py` scales; IFC crosswalk uses `SYNTHETIC-IFC-` placeholders only).
  3. No real Green Mark v7 verification evidence or whole-building utility/meter dataset (L8/L9 study slices never certify whole-building compliance).
  4. No permitted live LTA/SMRT feed, real-time Changi ETA, live traffic feed or bus arrival integration (bus expansion and new OPEX/CAPEX workflows remain deferred).
  5. Draft cost entries remain browser-profile local storage only (no shared multi-user database, authentication or finance ledger sync; export JSON before stopping loopback on ephemeral ports).
- **Short working demo route (5 stops):** `#building/8/cooling/SE/L08-AHU` → `#review/assets/VAV-SE/SE/cooling` → `#review/investigation/fan/SE/660` → `#review/historian/recovery/L08-IAQ.CO2` → `#green/iaq/unconnected` & `#review/travel`.

## Changi transport leg completeness & freshness gates

- `npm run check` (79/79 tests), `python -I _tools/links.py` and all thirteen Playwright scripts in the README passed against the rebuilt bundle (`dist/index.html`) and local `127.0.0.1` server.
- Verified in isolated Chrome (offline `file://` and loopback `http://127.0.0.1`, reduced motion, zero external requests and zero `localStorage` writes): Building MRT (`#building/mrt/EW15/EW14`) shows the `[WITHHELD · NO LIVE FEED]` Changi readiness card distinguishing illustrative rail motion from timetables and routes into `#review/travel`; `#review/travel` exercises `unconnected`, `rail-cancellation` (`EW4 → CG2` branch cancelled), `rail-missing-leg` (`walk-to-station` & `terminal-access` missing, never zero), `rail-after-midnight` (`00:10 SGT` past EW15 `23:21` last Changi connection), `rail-stale-update` (`180 s ≥ 120 s` measured from source UTC, never receipt time), `road-missing-segment` (ECP corridor masked), `road-closure-stale` (closure + `360 s ≥ 300 s`), and `fictional-rehearsal-complete` (`T3` vs `T4` shuttle transfer with walk/wait/transfer/travel breakdown separated from flight allowance while keeping `liveEtaMinutes: null`).
- Verified all four data modalities (`SCHEDULED`, `PREDICTED`, `OBSERVED POSITION`, `ILLUSTRATIVE MOTION`) remain visibly distinct, honest JSON readiness export enforces `liveFeedConnected: false`, `containsRealEta: false`, `containsObservedPositions: false`, `containsLiveTraffic: false`, `throughTrainClaimed: false`, `qualifiedForOperationalUse: false` and `busExpansionDeferred: true`, loopback API outage clears stale verdicts and recovers cleanly via Retry, existing MRT / local GTFS ZIP worker / cost drafts (`L08-AHU`, `OPEX`/`CAPEX`) pass untouched, and widths 1280 / 965 / 740 / 390 / 320 px show zero horizontal overflow. Next decision: proceed to Queue 6 stabilisation, accessibility, error handling, fresh-clone regression and handoff polish.

## Green Mark selected indicator & readiness gate

- `npm run check` (73/73 tests), `python -I _tools/links.py` and all twelve Playwright scripts in the README passed against the rebuilt bundle (`dist/index.html`) and local `127.0.0.1` server.
- Verified in isolated Chrome (offline `file://` and loopback `http://127.0.0.1`, reduced motion, zero external requests and zero `localStorage` writes): Building's **Green Mark · Selected indicator** panel defaults to Indoor Air Quality (L8 SE candidate, `[WITHHELD · NO LIVE FEED]`, `Not whole-building`), fails closed on simulated input (`simulation.newport.l08.v1` → `[REJECTED · SIMULATED INPUT]`), partial data (`1 / 4 metrics` → `[WITHHELD · PARTIAL COVERAGE]`), incompatible units/boundary (`ppb instead of ppm` on IAQ; mismatched area/meter coverage on EUI → `[REJECTED · INCOMPATIBLE BOUNDARY / UNITS]`), missing observation intervals (`[WITHHELD · MISSING INTERVALS]`), and synthetic schema rehearsal (`[SYNTHETIC REHEARSAL · NOT REAL EVIDENCE]`).
- Verified drill-down to `#green/<indicator>/<probe>` (preserving all 10 selectable indicator cards and the untouched 10-row `#review/green` evidence matrix), round-trip navigation back into Building 3D (`#building/8/bms/SE/L08-IAQ`) and Service register, honest JSON readiness export (`schema: "newport.green-mark-readiness-export.v1"`, `containsRealEvidence: false`, `qualifiedForVerification: false`, `certificationClaim: false`), read-only `/api/v1/green-mark/summary` API, and responsive widths (1280, 390, 320 px) with zero horizontal overflow. Next decision: proceed to Queue 5 (Changi transport and context honesty: LTA/Changi readiness panel, explicit missing-data behaviour, no fake live journey time or bus arrival, and offline resilience).

## Operational investigation & read-only synthetic maintenance log

- `npm run check` (69/69 tests), `python -I _tools/links.py` and all eleven Playwright scripts in the README passed against the rebuilt bundle (`dist/index.html`) and local `127.0.0.1` server.
- Verified in isolated Chrome (offline `file://` and loopback `http://127.0.0.1`, reduced motion, zero external requests and zero `localStorage` writes): Building operational investigation separates fan run proof vs command echo (`L08-AHU.FAN_REQ = On` vs `FAN_RUN = Off` → `[SHARED FAULT · PROOF MISMATCH]` on `SE` & `SW`, `NW` & `NE` unaffected), zone vs shared fault (`VAV-SE` restricted → `[ZONE FAULT · LOCAL TERMINAL]` with peer `SW` normal), controller outage (`DDC.COMMS = Lost` → `[OUTAGE · MISSING DATA]`, upstream plant still visible), and scheduled inactivity (`06:30` → `[INACTIVE · SCHEDULED]`, `DDC.COMMS = Available`).
- Verified directional airflow arrows remain paused and independent of simulated findings, text alternatives label every status (never colour alone), zero acknowledge/dispatch buttons exist, read-only synthetic maintenance history (`SYNTH-WO-2026-001`..`008`) survives loopback outage/Retry without fabricating fallbacks, JSON export stamps `provenance: "simulated-study"`, `liveAlarmState: false`, `autoDispatch: false`, `acknowledgementEnabled: false`, and desktop/mobile widths (1280, 390, 320 px) show zero horizontal overflow. Next decision: proceed to Queue 4 (Green Mark selected indicator inside Building with scoped coverage, sources, rejection reasons, missing/partial/incompatible tests and honest export).

## Unified BIM / GIS graph & synthetic IFC crosswalk

- `npm run check` (64/64 tests), `python -I _tools/links.py` and all ten Playwright scripts in the README passed against the rebuilt bundle (`dist/index.html`) and local `127.0.0.1` server.
- Verified in isolated Chrome (offline `file://` and loopback `http://127.0.0.1`): function search (`airflow terminal` → 4 VAV terminals), unified `site → level → zone → service → device → point` vocabulary, upstream/downstream service-chain links, Site/GeoJSON device pin (`#site/device/VAV-SE`) with approximate anchor caveat, explicit unmapped geometry on off-floor Plant (`BMS`), return-in-context loop across Service register → Site → 3D Building → Floor plan → Service register → Zone trends, geometry checks banner (`35 mapped inside L08 plate · 6 off-floor unmapped`), synthetic IFC crosswalk (`mapped`, `absent`, and toggled `revision-conflict` probe withholding conflicting revisions without inventing real GlobalIds), and read-only `/api/v1/bim-gis/summary`.
- Checked desktop and narrow mobile widths (1280, 390, 320 px): zero horizontal overflow, zero console/page errors, zero external requests. Next decision: proceed to Queue 3 (operational investigation workflow in Building: filter/compare zones, equipment, points, issues and time windows across historian, simulation, cost and evidence).

## Synthetic iBMS historian

- `npm run check` (60/60 tests), `python -I _tools/links.py` and all nine Playwright scripts in the README passed against the rebuilt bundle (`dist/index.html`) and local `127.0.0.1` server.
- Verified in isolated Chrome (offline `file://`, UTC host timezone, reduced motion and WebGL-disabled fallback): Building historian shows synthetic provenance, explicit gaps broken cleanly on the timeline SVG, late arrivals recorded without replacing newer gaps, recovery, conflicts, invalid-quality withholding, 59 s vs 60 s expiry, withheld comparison on gaps and incompatible units, device-linked `VAV-SE.FLOW`, drill-down audit table, ingress order log and synthetic JSON export (`provenance: "synthetic-fixture"`, `value: null` during gaps).
- Verified loopback `/api/v1/historian/scenarios` and `/api/v1/historian/points` agree with offline reads, survive server restart and clean rebuild on a disposable `.local/` NDJSON store, fail closed on corrupt files or path escapes, and show readable outage alerts with Retry (clearing prior values rather than falling back to stale or simulated readings). Checked desktop and narrow mobile widths (320, 390, 1280 px): zero horizontal overflow, zero console/page errors, zero `localStorage` writes.
- No live BMS telemetry, operator credentials, alarms or control paths. Next decision: unify the BIM/GIS vocabulary (`site → level → zone → service → device → point`) and cross-view selection with geometry validation and a synthetic IFC crosswalk.

## Level 8 register and evidence

- `npm run check`, `python -I _tools/links.py` and all eight Playwright scripts in the README passed. In isolated Chrome, followed the proposed air route in the SVG, cutaway and Building; confirmed motion and pause by comparing rendered frames. Rechecked fallback, keyboard, mobile, MRT imports, 45 levels, scenario gaps and cost drafts.
- The file and loopback GeoJSON agreed. The register contains 41 unique study devices with 45 proposed points. Only 35 devices have diagram anchors. Verified API loss and retry; no fallback reading or invented coordinates. Reviewed phone and desktop captures: no visible horizontal clipping. Dense labels near duct bends are easiest to inspect with Fit route.
- Reading quality uses synthetic input, including a stale value at 60 seconds. Green Mark and Changi are requirements, not evidence of compliance or a journey estimate. Next decision: reconcile an authorised observation against an identified real asset and its source. No production sign-off.

## Earlier validator-only review

- The nine offline tests include malformed mappings, the fictional sensor range, out-of-order receipt, duplicate readings, conflicting values or quality, recovery and a later gap. The batch replay has no persistent state or live source.
- The fixture tests reject the existing simulation frame and a simulated sample, unrecognised identities, unexpected fields, wrong units, invalid quality, unsafe clocks and readings at the expiry boundary. Missing data stays null; a delayed receipt cannot make an old value fresh. No real permission or source was tested.
- `npm run check`, the link check and `03_review/building_smoke.py` passed. The HTML is byte-identical to the reviewed Building build; its desktop and phone findings below still apply. No UI or live integration is claimed. Obtain the operator's approval and reconcile a redacted historian extract before considering a connection.

## Building workspace

- `npm run check` passed (35 tests). All five offline Chrome walkthroughs passed against the rebuilt `dist/index.html`, as did the ICM link check. Checked the 45-level selector, same-canvas floor filtering, both MRT pins and playback, all 12 Level 8 zone/service paths, simulated zeros versus missing samples, detail links, fallback and narrow layouts.
- Inspected the 1280 px overview and 320 px MRT captures. No major clipping seen; chart ticks, attribution and train symbols are small. Use the detail views for closer inspection. The rail animation is illustrative, the zone trends are simulated, and Green Mark shows evidence gaps rather than verified performance.
- Next decision: agree one read-only source, point mapping, units, freshness, quality, permissions and outage behaviour before any live connection. This pass covers only the offline study.

## Previous increment · Nearby MRT

- Tested the single-file build offline. `npm run check` passed (32 tests), as did all four Chrome walkthroughs and the ICM link check. Exercised station and direction links, keyboard playback, stop and entrance selection, midnight rollover, holiday warnings, reload and return to the site map. The MRT test ran with WebGL disabled and a non-Singapore browser time zone. Checked the import control at ten widths from 320 to 1280 px, and the map on a short screen. Inspected desktop, narrow phone and imported timetable captures. Small street labels are for context, not navigation.
- Cross-checked 36 displayed times in the standalone review copy against the saved SMRT tables for four directions and three regular day patterns, including the later short workings and airport connection. Demo positions come from interpolating mapped track segments, not from the timetable. No live service, train position or walking-route claims.
- Tested a synthetic GTFS fixture in the inline worker and rejection of invalid and oversized files. Removal, reload and leaving the MRT view cleared the schedule. No HTTP requests, console errors or local storage entries in those offline checks. Before relying on individual departures, validate stop identities, coverage and exceptions against an authorised Singapore timetable. A live connection would need a separately approved data source.

## Level 8 simulation

- Tested `dist/index.html` as a local file. `npm run check` passed (24 Node tests), and the architecture, M&E and simulation Chrome walkthroughs passed without browser errors. No runtime network requests in the simulation walkthrough. Tested play/pause, keyboard stepping, reload, navigation back to the M&E path, seven viewport widths from 320 to 1280 and a 1440 px desktop. Inspected the phone and desktop captures. The route-fit calculation now includes its zone stamp.
- Checked all seven downloadable CSVs against the same 45 proposed IDs at 193 instants per case. A separate run with WebGL disabled exported 60,795 records in total. During controller loss the chart omits the reference across affected trends, marks the gap and does not connect samples across it. The independent thermal counter remains visible. Recovered readings preserve the system history.
- At 11:00 SGT, SE / SW delivered air (L/s) was 1,021 / 945 in the reference, 180 / 945 for the restricted terminal and 0 / 0 for a failed fan despite a continuing request. The outage returned **missing**, not zero. These are deterministic [scenario results](../../01_evidence/output/simulation.md), not plant evidence. Confirm occupancy assumptions, metering and fault scenarios before using this exercise for further analysis.

## Level 8 services

- Both Playwright suites passed against the saved standalone build. Reviewed the cooling drawing and phone route close-up. The inspector scrolls separately on desktop. The earlier zone-stamp crop was corrected and regression-tested in the simulation increment.
- Tested the point-list export (45 proposed definitions), fan request versus proof, zone and layer changes, keyboard selection, 3D, disabled WebGL, cost links and responsive widths. The user accepted the illustrative layout for the next study, not as evidence of actual equipment.

## Architecture increment

- `npm run check`: 12 tests passed. Three.js ray checks cover the public-space void, separate terraces and recessed canopy, corner garden cutouts, height bounds and louvre end bearing. These verify the model, not engineering adequacy.
- `03_review/smoke.py`: local HTML in disposable Chrome. Switched all architectural views, reset to Whole, isolated L8, hid equipment in Plan, restored 3D on a different asset selection and exercised the cost, readiness, map and mobile L9 paths. No console errors. Visually checked the desktop model, podium, sky gardens, exposed roof, plan and phone captures.
- Additional local Chrome checks at 320, 390, 768, 995, 1280 and 1530 CSS px: no document overflow or clipped view controls in Whole or Roof. With WebGL off, outlines and L9 navigation still work. No deployment or production connection.
- Compare with the [public plans](../../01_evidence/output/architecture.md) before discussing an illustrative M&E layout. No private drawings available. Do not treat current anchors as equipment evidence. Separate [later-phase findings](../../01_evidence/output/planning-and-transport.md) from tested features. No agent instruction file created.

## Kickoff baseline

- Chrome via Playwright, local `dist/index.html`, desktop and phone. Verified rendered orbit change, compass direction, a single canvas on floor switch, L8 → AHU → OPEX, negative amount rejected, reload, CAPEX, JSON export readback in cents, removal and malformed-storage protection. Ten indicator rows. Bus selection persisted in URL; map zoom/reset and L9 phone reload passed. No console errors on this run.
- Additional offline viewport pass: no horizontal document overflow at 320, 390, 768, 995 or 1280 CSS pixels. ICM links and contract inputs resolve. `README.md` is the manual starting point; creation of the customary AGENTS.md was not authorised.
- No as-built checks, live integrations, certification verification, multi-user storage or deployment. Next: request approved L8/L9 revisions, M&E schedule, BMS point list and scope for non-residential assessment. Verify one actual asset end to end before adding operational metrics.
