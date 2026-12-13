pass
# Evidence gate · Green Mark selected indicator & readiness gate

Pass for a selectable Green Mark v7 readiness indicator panel inside Building, per-indicator metric/coverage/source/boundary drill-down (`#green/<indicator>/<probe>`), deterministic evidence-gate tests (no live feed, simulated input rejected, partial coverage withheld, incompatible units/boundary rejected, missing observation gaps withheld, and synthetic schema rehearsal explicitly not real evidence) and an honest JSON readiness pack (`schema: "newport.green-mark-readiness-export.v1"`). Derived strictly from the reviewed [Green Mark evidence matrix](green-mark-evidence.md) and proposed [Level 8 point schedule](level-8-services.md). Every evaluation and export enforces `containsRealEvidence: false`, `qualifiedForVerification: false`, `certificationClaim: false` and `wholeBuildingValid: false`; simulated readings and L8/L9 study slices never count as real Green Mark evidence or certification credit.

## Operational investigation & read-only synthetic maintenance log

Pass for deterministic operational investigation against the reviewed [Level 8 simulation](simulation.md), proposed [service paths](level-8-services.md) and a read-only synthetic maintenance log (`SYNTH-WO-` study records) only. Separates fan run proof (`FAN_RUN`) from command echo (`FAN_REQ`), local zone restrictions (`VAV-SE`, `RLY-SE`) from shared air-handler (`L08-AHU`) or common chilled-water (`CHW`) faults, and controller observation outages (`DDC.COMMS = Lost`, `quality = "missing"`) from scheduled unoccupied inactivity (`DDC.COMMS = Available`, `quality = "inactive"`). Findings are explicitly stamped `provenance: "simulated-study"`, `liveAlarmState: false`, `autoDispatch: false`, `acknowledgementEnabled: false`, remain independent of directional airflow arrows and real BMS alarms, and never imply live plant status or CMMS write access.

## Unified BIM / GIS graph & synthetic IFC crosswalk

Pass for a unified study vocabulary (`site → level → zone → service → device → point`), function search, connected service-chain navigation, geometry validation and a small reviewable synthetic IFC crosswalk only. Derives all 41 device records, 45 proposed points and upstream/downstream edges from the reviewed [service paths](level-8-services.md) and [site extract](../../_tools/district.py). Explicitly validates Singapore origin, `+east/+lon` and `+south/-lat` axes, Level 8 plate containment (35 mapped devices) and omitted geometry for off-floor plant (6 unmapped devices). Crosswalk entries use `SYNTHETIC-IFC-` placeholder references with `approvedPlacement: false`; absent mappings and revision conflicts fail closed without inventing real IFC GlobalIds, claiming complete IFC support, or implying surveyed positions.

## Synthetic iBMS historian

Pass for a versioned, read-only local synthetic historian and Building drill-down only. Reuses the reviewed [offline validator](live-data.md) and proposed [Level 8 point schedule](level-8-services.md) without adding a second identifier namespace, live BMS feed, operator credentials, control path or operating thresholds. Every mapped point preserves its proposed native unit, versioned mapping revision, `fixture-` source prefix, canonical UTC observation and receipt times, and native quality. Missing, conflicting, invalid-quality and expired readings remain withheld (`null`), never zero or normal, and are never substituted by [simulation](simulation.md).

## Level 8 register and evidence

Pass for a proposed Level 8 service register and directional arrows, synthetic replay and offline reference views only. Derive device IDs, roles and zone membership from the [service paths](level-8-services.md). Invert the [site extract](../../_tools/district.py) metre scales for approximate GeoJSON; omit positions for unmapped plant. This is not IFC registration, surveyed placement or live airflow. The [Green Mark matrix](green-mark-evidence.md) and [Changi requirements](lta-changi.md) identify missing evidence, not assessment results or journey times.

[Read-only data proposal](live-data.md): the point schedule establishes a proposed SE carbon dioxide reading in ppm, not an installed sensor. Pass for offline fixture validation only. No signed mapping, source permissions, operational thresholds or real observations supplied.

Building workspace: reuse the reviewed [basis](basis.md) without adding observations. Isolate existing model geometry only; L8/L9 equipment, L8 zone trends, building-level evidence gaps and district rail symbols have different scopes. The rail overlay is diagrammatic, not tunnel depth or a visitor route. No airport times or live feeds are cleared.

MRT: [operator timetable and geometry review](mrt.md) passed for offline reference and illustrative movement. Inspected SMRT's rendered tables, LTA line and feed documentation, holiday dates and OSM stop membership. No authorised LTA export tested, live predictions, disruption status, surveyed paths or tracked trains.

Level 8 simulation: [contract](simulation.md) cleared for a synthetic experiment against the reviewed service layout. The identifiers and roles come from the proposed point schedule; the clock, loads, coefficients and faults are explicit assumptions. No calibration, operating, metering or savings claim is supported.

Level 8 services: [brochure and bare plan review](level-8-services.md) passed for an illustrative layout. Checked the source PDF specifications, including district chilled water and two AHUs on L8. No assumption of an on-site chiller, actual metering topology, BMS access, controls or commissioning. Zone boundaries, ownership, local asset tags and points are proposals.

Architecture increment: passed for a comparative study. Checked the L2–9 bare plans, L1 access plan, garden locators and roof against the illustrations; recorded the L9 NLA discrepancy and registration assumptions in [architecture](architecture.md). Separate [planning research](planning-and-transport.md) distinguishes intended charts and documented feeds from data in hand. No private model, cost ledger or live feed supplied. Source IDs and URLs resolve in the working ledger.

CDL programme and height checked against the press release, L8 and L9 against the public plans, and the two dashboard groups against BCA R1 pp. 16–17. Citation ledger verification passed. The map uses the commercial building way, not the conflicting postal metadata. Only approximate geometry, explicitly hypothetical equipment, an unconnected requirements view and user-entered costs are cleared. No as-built, transport-service, operating, certification or control claim.
