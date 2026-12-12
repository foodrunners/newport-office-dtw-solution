# Newport · Office twin

A local design study for an office facilities planner. Start with the building, select **Level 8** or **Level 9**, choose a candidate asset, then **Plan a cost**. The site map locates selected transport stops. Green Mark lists the data gaps, not a score. No sample costs or telemetry are preloaded.

## Review the architecture

Choose **Podium** to look back along the planted Anson steps. Use **Sky gardens** and rotate to compare the projecting balconies with recessed gardens. **Roof** removes the screened cover; **Whole** restores it. Isolate **Level 8** or **Level 9**, then select **Plan** to hide the illustrative equipment and examine the canopy below the void. **3D** restores the equipment layer. The dimensions are not surveyed. The [reconstruction notes](01_evidence/output/architecture.md) link to the public plans and explain the approximations.

The next discussion is the M&E layout and ownership boundary, followed by system-by-system simulation. [Cost planning and transport research](01_evidence/output/planning-and-transport.md) covers charts, inputs, LTA timing coverage and animation limits for later phases. These are proposals, not active feeds.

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
python -I _tools/links.py
```

The smoke test uses a disposable browser profile and saves captures in `.local/`. Keep the checked-in map for reproducibility. To refresh, review the [source boundary](01_evidence/output/basis.md), download its OSM source 11 as a JSON file outside the repo and run `python _tools/district.py PATH_TO_OSM_JSON`. Recheck IDs, coordinates, attribution and tests before replacing the snapshot. The extract is © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright); the ICM checker is distributed under [its MIT licence](_tools/LICENSE.icm).

## Project navigation

[ICM handoffs](CONTEXT.md) · [Product contract and next decisions](_shared/contract.md) · [Evidence and source links](01_evidence/output/basis.md) · [Build](02_build/CONTEXT.md) · [Review](03_review/CONTEXT.md). The original note and generated HTML are excluded from Git. No automatic deployment.
