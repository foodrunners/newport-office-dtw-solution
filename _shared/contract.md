# Product contract · local feasibility build

The facilities planner needs to (1) move from site to a candidate M&E asset, (2) identify missing operational evidence and (3) cost a proposed intervention. Single user on one trusted browser profile; no building credentials, controllers, remote accounts or production writes. Do not put confidential records in the prototype.

## Design decisions

- Local integration: one planner may inspect the same proposed device, associated zones and BMS point definitions from Building, M&E and a GeoJSON register. Use the existing local model, not fabricated IFC GUIDs. A Node loopback server may serve the built page and a fixed read-only model API on the same origin. The standalone HTML uses the same in-memory model without networking. Fail closed on inconsistent data. Only synthetic records may exercise the observation contract. No confidential data, persistence or operational controls in this slice.

- React and strict TypeScript, Vite for a portable offline HTML file. Hash navigation for floor/asset, site, readiness and costs. Three.js orthographic model in local metres; move to measured IFC → GLB with stable asset IDs when licensed. No scene or map is survey or routing data.
- Browser storage adapter for draft costs only. Validate before save and on load; surface write failures, separate cents, years and classes. One line is a one-time planned amount, not recurring spend or an approved budget. Local drafts belong to a browser and origin. Export for handoff.
- Proposed shared backend: Fastify + TypeScript and PostgreSQL/PostGIS. Site/level/asset/point identities, versioned observations with units, UTC timestamps, quality and source. Site roles and audit before shared writes. No hosted service needed in the first slice. Only approved read-only BMS and maintenance-system data; controls and alarms stay with authorised systems and operators. Finance owns actual costs.
- Test keyboard alternatives, narrow-screen reflow, explicit source states, offline reload, and no runtime credentials. Missing data never represents normal plant status.

## Review order

1. **Building is the workspace.** Filter the existing model by level, inspect proposed Level 8 circuits and simulated zone trends, and view [nearby MRT](../01_evidence/output/mrt.md) movement in the same canvas. Keep route diagrams, point tables, timetable imports, evidence and exports in detail views. Show Green Mark evidence gaps, not a score. No new persistence or data feeds.
2. **Live data architecture.** Agree read-only sources, identifiers, freshness, access, quality and outage handling before connecting services. Validate one approved path independently of the simulated clock.
3. **LTA and visitor travel.** Prioritise rail, traffic and travel time to Changi Airport. Confirm permitted sources and routing coverage before showing any estimates. Treat predictions separately from positions.
4. **Green Mark.** Bring verified operational and managerial indicators into Building with evidence and drill-downs.

Keep bus integration and OPEX/CAPEX expansion on hold. See [planning and transport](../01_evidence/output/planning-and-transport.md). Without approved drawings, layouts remain hypotheses. Simulation must stay distinct from telemetry.

## Gates for operational use

1. Owner confirms assessment scope, revisions, geometry rights, equipment schedule, BMS point export and serving zones. Reconcile one asset through drawing → point → trend → work order → budget line. Never treat L8/L9 as whole-building coverage.
2. Agree finance periods, recurrence, asset life, replacements, committed vs actual costs and cost-centre rules. Reconcile against approved samples before reporting variances.
3. Deliver both dashboard layers with actual digital sources and verification evidence. Check LTA permissions and rail data availability separately from bus arrivals. Animate only time-stamped observations or clearly labelled interpolation. An ETA is not a position.
4. Compare analytics against existing BMS functions and a simple baseline. Evaluate Open-RMF offline only after approved maps and lift interfaces exist. No dispatch or control in this scope.
