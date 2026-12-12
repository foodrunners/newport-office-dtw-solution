# Product contract · local feasibility build

The facilities planner needs to (1) move from site to a candidate M&E asset, (2) identify missing operational evidence and (3) cost a proposed intervention. Single user on one trusted browser profile; no building credentials, controllers, remote accounts or production writes. Do not put confidential records in the prototype.

## Design decisions

- React and strict TypeScript, Vite for a portable offline HTML file. Hash navigation for floor/asset, site, readiness and costs. Three.js orthographic model in local metres; move to measured IFC → GLB with stable asset IDs when licensed. No scene or map is survey or routing data.
- Browser storage adapter for draft costs only. Validate before save and on load; surface write failures, separate cents, years and classes. One line is a one-time planned amount, not recurring spend or an approved budget. Local drafts belong to a browser and origin. Export for handoff.
- Proposed shared backend: Fastify + TypeScript and PostgreSQL/PostGIS. Site/level/asset/point identities, versioned observations with units, UTC timestamps, quality and source. Site roles and audit before shared writes. No hosted service needed in the first slice. Only approved read-only BMS and maintenance-system data; controls and alarms stay with authorised systems and operators. Finance owns actual costs.
- Test keyboard alternatives, narrow-screen reflow, explicit source states, offline reload, and no runtime credentials. Missing data never represents normal plant status.

## Review order

First compare the public-plan reconstruction with the project illustrations. Review proposed M&E layouts and landlord/tenant boundaries next, then agree simulation scenarios per system, cost planning with charts and finally transport. See [planning and transport](../01_evidence/output/planning-and-transport.md). Without approved drawings, layouts remain hypotheses. Simulation must stay distinct from telemetry.

## Gates for operational use

1. Owner confirms assessment scope, revisions, geometry rights, equipment schedule, BMS point export and serving zones. Reconcile one asset through drawing → point → trend → work order → budget line. Never treat L8/L9 as whole-building coverage.
2. Agree finance periods, recurrence, asset life, replacements, committed vs actual costs and cost-centre rules. Reconcile against approved samples before reporting variances.
3. Deliver both dashboard layers with actual digital sources and verification evidence. Check LTA permissions and rail data availability separately from bus arrivals. Animate only time-stamped observations or clearly labelled interpolation. An ETA is not a position.
4. Compare analytics against existing BMS functions and a simple baseline. Evaluate Open-RMF offline only after approved maps and lift interfaces exist. No dispatch or control in this scope.
