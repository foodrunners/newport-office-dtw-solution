pass
# Build gate · Loopback Fetch Metadata / cross-mode hardening, detail-view hash sync & accessible tables/forms

`npm run check` passed on Node 22.23.1: 76 files linted cleanly with Biome (0 warnings), strict TypeScript, 89/89 Node tests and the standalone Vite single-file build (`dist/index.html`, SHA-256 `b2a22cd453d14f4b3cc7179916c1fb3bf2bfb51e1b8aa50ff7eca593278b7372`). No new npm dependencies. Hardens loopback `local.ts` to reject cross-mode Changi queries (`400 incompatible-mode-scenario`), enforce Fetch Metadata (`Sec-Fetch-Site` rejects `cross-site` and cross-port `same-site` with `403` even without `Origin`), and send accurate UTF-8 `Content-Length` headers on `GET` and `HEAD`; adds pure `defaultPeerPoint` (`historian.ts`) and `resolveInvestigationSelection` (`investigation.ts`); syncs URL hashes cleanly on interactive controls across `#green`, `#review/travel` and `#review/investigation` without scroll-jump (`green.tsx`, `review-travel.tsx`, `review-investigation.tsx`, `main.tsx`) while preventing dead-link desync on `#green` cards and Historian self-comparison (`review-historian.tsx`); adds section-derived `aria-label` to Markdown pipe tables in `Note` (`review.tsx`); and links invalid Cost form inputs via `aria-invalid` and `aria-describedby="cost-form-error"` (`planner.tsx`). Vite still ignores two Lucide `use client` directives.

## Loopback contract hardening, export validation & keyboard accessibility

`npm run check` passed on Node 22.23.1: 76 files linted cleanly with Biome (0 warnings), strict TypeScript, 87/87 Node tests (adding `03_review/contracts.test.ts` plus new loopback HPP and concurrent-rebuild tests) and the standalone Vite single-file build (`dist/index.html`, SHA-256 `10c51f8c7fda4bd839840b3f00b6951dc600e45f65c0e9c9b710558a027e7b25`). No new npm dependencies. Hardens loopback `local.ts` with `Referrer-Policy: no-referrer`, HTTP 400 `duplicate-parameter` rejection on HPP duplicate query keys (`/api/v1/transport/changi`, `/api/v1/historian/points`) and HTTP 400 `unexpected-parameter` on parameterless endpoints; serializes per-path rebuilds with randomized `.tmp` suffixes and failure cleanup in `historian-store.ts`; exports deep fail-closed client payload validators (`isValidHistorianRead`, `isValidTransportEvaluation`, `isValidMaintenancePayload`) wired into `historian-client.ts`, `review-travel.tsx` and `review-investigation.tsx` (also disabling `Export investigation JSON` when maintenance data is absent/failed); strengthens `validateGreenMarkExport` and `validateChangiExport`; adds `validateInvestigationReport`, `buildCostExport`/`validateCostExport`, `formatPointScheduleCsv` and `formatSimulationDayCsv` wired into `review-historian.tsx`, `review-investigation.tsx`, `planner.tsx`, `systems.tsx` and `playback.tsx`; and adds descriptive `aria-valuetext` to Site MRT `Train demo` slider (`mrt-board.tsx`). Vite still ignores two Lucide `use client` directives.

## Stabilisation, accessibility & observed defects

`npm run check` passed on Node 22.23.1: 75 files linted cleanly with Biome (0 warnings), strict TypeScript, 80/80 Node tests and the standalone Vite single-file build (`dist/index.html`, SHA-256 `414ba52c3f24fab81d9e8b77b8eb9ccc2e6e9dfd31ebef63024747f2df3d1497`). No new npm dependencies. Fixes mounted `#review/travel/...` and `#green/...` hash-navigation desync (`resolveTravelSelection` + `useEffect` sync in `transport.ts`, `review-travel.tsx` and `green.tsx`), fixes the 5-stop demo route investigation deep link (`#review/investigation/fan/SE/660`), fixes heading-level skips (`h1→h3`, `h2→h4`) across Building L8/L9, Building MRT, Systems and Site MRT without altering visual styling, adds `aria-label` on structured data tables and `aria-valuetext` on Reading quality sample-age slider, scopes header `<nav>` styles to `header nav` / `header nav a` in `style.css` so secondary `<nav>` bars (`nav.review-links`, `nav.bim-jump-bar`, `nav.b-inv-links`) never inherit header white-on-hover text or mobile 3-column grid layout, adds keyboard-accessible hash-safe `Skip to main content`, `aria-label` on `<nav>` landmarks and `#site` map zoom/reset controls, descriptive `aria-valuetext` on `TrainPlayer`, `Return to Building` recovery action in `Boundary`, contextual no-WebGL navigation links inside `.fallback[role="status"]` (`viewer.tsx`), styled fail-closed Service Register outage/recovery alert clearing stale `model` state (`service-register.tsx`, `review.css`), and collapsed-by-default **Operator guide & limitations** with the 5-stop demo route on Building home (`building.tsx`, `building.css`). Vite still ignores two Lucide `use client` directives.

## Changi transport leg completeness & freshness gates

`npm run check` passed on Node 22.23.1: 75 files linted cleanly with Biome, strict TypeScript, 79/79 Node tests and the standalone Vite single-file build (`dist/index.html`). No new npm dependencies. Adds pure Changi rail & road gate engine, deterministic fictional scenarios, modality taxonomy and export validator (`transport.ts`), read-only `GET /api/v1/transport/changi` loopback endpoint (`local.ts`, supporting both summary and validated `?mode=&scenario=&terminal=` readback with 400 on bad params, 405 on writes and 403 on external Origin), interactive `#review/travel` leg/freshness gate drill-down with loopback outage/retry and offline zero-network parity (`review-travel.tsx`, `review.tsx`, `review.css`), and readiness links in Building MRT (`building-rail.tsx`, `building.css`) and Site map (`site.tsx`). Preserves existing MRT timetables, local GTFS ZIP worker and draft cost IDs; bus expansion and new OPEX/CAPEX features remain deferred. Vite still ignores two Lucide `use client` directives.

## Green Mark selected indicator & readiness gate

`npm run check` passed on Node 22.23.1: 72 files linted cleanly with Biome, strict TypeScript, 73/73 Node tests and the standalone Vite single-file build (`dist/index.html`). No new npm dependencies. Adds pure Green Mark evidence evaluator, 10-indicator catalog and export validator (`green-mark.ts`), read-only `GET /api/v1/green-mark/summary` loopback endpoint (`local.ts`), Building selected indicator panel (`building-green.tsx`), enhanced `#green/<indicator>/<probe>` drill-down (`green.tsx`, `green.css`), and routing support (`main.tsx`). Covers unconnected, simulated-only, partial-coverage, incompatible-boundary, missing-gap and synthetic-rehearsal test cases while enforcing `containsRealEvidence: false`, `qualifiedForVerification: false` and `certificationClaim: false`. Vite still ignores two Lucide `use client` directives.

## Operational investigation & read-only synthetic maintenance log

`npm run check` passed on Node 22.23.1: 68 files linted cleanly with Biome, strict TypeScript, 69/69 Node tests and the standalone Vite single-file build (`dist/index.html`). No new npm dependencies. Adds pure diagnostic engine and read-only synthetic maintenance log validator (`investigation.ts`), read-only `GET /api/v1/investigation/maintenance` loopback endpoint rejecting POST/PUT/PATCH/DELETE with 405 (`local.ts`), Building operational investigation panel (`building-investigation.tsx`) with text-first status badges and preset comparisons, and `#review/investigation` drill-down (`review-investigation.tsx`) connecting exception → evidence → trend → equipment served with offline/loopback outage retry and synthetic JSON export. Directional airflow arrows remain independent. Vite still ignores two Lucide `use client` directives.

## Unified BIM / GIS graph & synthetic IFC crosswalk

`npm run check` passed on Node 22.23.1: 64 files linted cleanly with Biome, strict TypeScript, 64/64 Node tests and the standalone Vite single-file build (`dist/index.html`). No new npm dependencies. Extends `register.ts` with canonical `site → level → zone → service → device → point` vocabulary, function classification, `searchRegister()` and connected service-chain edges; adds fail-closed geometry validation (`geometry-validation.ts`), reviewable synthetic IFC crosswalk with conflict withholding and GlobalId guardrail (`ifc-crosswalk.ts`), read-only `/api/v1/bim-gis/summary` (`local.ts`), Site device context (`#site/device/<id>` in `site.tsx`), and select-once return links across Building, Floor plan, Service register, Site map, Zone trends and Historian. Vite still ignores two Lucide `use client` directives.

## Synthetic iBMS historian

`npm run check` passed on Node 22.23.1: 61 files linted cleanly with Biome, strict TypeScript, 60/60 Node tests and the standalone Vite single-file build (`dist/index.html`). No new npm dependencies. Reuses `observation.ts` without duplicating validation; adds pure `historian.ts` on the proposed `pointList()` namespace, disposable `.local/` NDJSON persistence (`historian-store.ts`), read-only `/api/v1/historian/*` loopback endpoints (`local.ts`) and Building + drill-down UI (`building-historian.tsx`, `review-historian.tsx`). Covers explicit gap vs late arrival, valid recovery, newer invalid-quality withholding older good values, conflicting unequal-receipt duplicates in both arrival orders, observation-based expiry, quarantine, server restart, clean rebuild, corruption rejection and path confinement. Vite still ignores two Lucide `use client` directives.

## Level 8 register and evidence

`npm run check` passed on Node 22.23.1: 55 files linted, strict TypeScript, 49/49 tests and the portable build. No new dependencies. Includes plan/3D marker parity, one feature per device, zone and point mapping, coordinate reversal, HTTP method, origin and host rejection. The local adapter serves only the built page and the proposed GeoJSON; no remote reads, authentication or control paths. Vite still ignores two Lucide client directives.

## Read-only observation study

`npm run check` passed: Biome, strict TypeScript, 44/44 tests and the single-file build. Nine fixture tests exercise one proposed CO₂ point without any I/O or simulation clock. This validator-only revision produced the same HTML as the Building revision. No upstream adapter, authentication or database.

## Building workspace

`npm run check` on Node 22.23.1: Biome (44 files), strict TypeScript, 35/35 Node tests and the single-file Vite build passed. Checked isolation of every level, four 3D train directions, zone chart gaps and simulated zeros. The existing Lucide directive warnings remain. No new packages, persistence or remote services. The floor selector changes the model in place; detail links retain the selected scope.

## Previous increment · Nearby MRT

`npm run check` on Node 22.23.1 passed: Biome, strict TypeScript, 32 Node tests and the single-file build. Tests cover track orientation, entrance separation, train movement, Singapore service dates and local timetable parsing. The ZIP reader uses `fflate` 0.8.4 as a direct dependency, with its worker inlined for offline use. `npm ls` resolved the installed dependencies. The two existing Lucide client-directive warnings remain.

## Level 8 simulation

`npm run check` passed on Node 22.23.1, including strict TypeScript, 24 Node tests and the single-file Vite build. The simulation reuses the proposed point schedule without amending its definitions or writing to any shared system. No new dependencies.

## Level 8 service study

`npm run check` on Node 22.23.1 passed: Biome, strict TypeScript, 20 Node tests and standalone Vite build. The service tests cover shared assets, cooling, electrical branches, observation roles, zone geometry, path clearance at labels and the removable cutaway. No new dependencies or network integration. As before, Vite ignores two Lucide client directives.

## Architectural study

The architecture increment passed `npm run check` on Node 22.23.1: Biome, strict TypeScript, all 12 Node tests and Vite standalone build. The same Lucide warnings remain. No new package dependency. `dist/index.html` remains a generated artifact.

## Kickoff baseline

Clean lockfile install (`npm ci --ignore-scripts`), Biome lint, strict TypeScript, six Node tests and single-file Vite build passed on Node 22.23.1. The client-only build ignores two `use client` directives in Lucide; no server rendering is used. npm audit reported no known vulnerabilities at check time. Rebuild with `npm run check`.
