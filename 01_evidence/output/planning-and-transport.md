# After architecture · decisions and data needed

Research note · 13 December 2026 · proposal only, not a deployed integration. The current cost page contains single-entry annual drafts. The site map is static.

## Sequence

1. Review the architecture, then agree an **illustrative M&E topology**. Establish first whether cooling is central, tenant-controlled, or purchased. Trace the cooling supply through any pumps, coils, air handlers and terminal devices to a served zone. Trace the electrical supply through metering, boards and switches independently. Do not assume a tenant owns chillers or has access to landlord points. Mark each edge as proposed, evidenced or unknown. Establish BAS/BMS visibility separately from physical connectivity and ownership.
2. Only after that review, agree a **simulation contract** per system: point identity, units, sample interval, operating schedule, dependencies, missing values and fault scenarios. Keep a simulation namespace, scenario seed and quality labels. Preserve the distinction between command, status and measurement. No control path. Review a single zone and its electricity boundary before aggregating; do not sum parent and child meters together.
3. With the [offline MRT study](mrt.md) available, follow the [current review order](../../_shared/contract.md): Building integration, live data architecture, LTA / Changi travel, then Green Mark. Cost charts and bus feeds are deferred. The transport table below records the earlier research, not a statement of active connections.

## Cost plan · make the graph answer a financial question

RICS describes NRM 3 linking maintainable assets to task schedules and renewals.[24] BCA’s cooling-tower example illustrates why physical access can change maintenance cost over the life of a building.[23] Neither is a source of Newport rates. Model the work scope and access method; do not import an example saving as this project’s forecast.

**Proposed inputs.** Versioned approved baseline by period and cost centre; asset and zone mapping; vendor contract schedule and index dates; work orders and labour/material estimates; utility meter intervals, tariff versions and charges; purchase orders, invoices, credits, remaining obligations and finance’s asset capitalisation rules. Keep operating and renewal cases separate. Link each series to supporting documents and its last reconciliation. Start with reconciled local imports, not live finance writes.

| Decision | Proposed chart and drill-down | Calculation and guardrail |
|---|---|---|
| Are we on budget? | Monthly SGD bars for posted OPEX, remaining commitments and uncommitted forecast, with a budget line. Select a month to see the purchase orders. | Full-year outlook = posted actuals + uninvoiced balance of valid commitments + estimate for work not already committed. Match invoices to PO lines; never add full PO value again. Show missing periods as gaps. |
| What caused the variance? | Waterfall from approved budget to outlook by energy, preventive work, corrective work, service contracts and other costs. Select a bar for cost centre → asset → work order. | Positive outlook minus budget is overspend. Reconcile contributions in SGD cents to the exact total. No percentage when the baseline is zero. |
| Which system drives the increase? | Ranked horizontal bars with quantity and unit-rate detail, plus meter trends where available. | For energy, split the change into usage at baseline rate and rate change at current usage. Show demand and fixed charges separately. Keep measured kWh separate from scenario kWh. |
| Repair now or replace later? | Annual CAPEX renewal bars and side-by-side cumulative operating and capital cash flows for retain vs replace. Flag the year of highest funding need. | Specify asset age, service life range, outage/access assumptions, escalation, discount basis and horizon. Show sensitivities and residual value. Report no crossover if none occurs. Never count a replacement as both CAPEX and an OPEX repair. |

**First acceptance test:** reconcile a partial invoice, remaining order, credit, recurring service and uncommitted work against a finance-approved period. Filter by floor and year; every chart must tie to its accessible table and exported rows. If only the existing drafts are available, show *planned* totals only, not fabricated actuals, budget, savings or forecasts.

## Transport · start with arrivals, then movement

The source reviewed is the LTA DataMall API User Guide v6.11 (30 October 2026), not a successful authenticated feed test.[25] Page numbers below count from the PDF cover as page 1; the printed footers are one lower. Catalogue pages returned maintenance notices during this review. No key was requested or used.

| Layer | What is documented | Proposed display |
|---|---|---|
| Bus | §2.1, p. 15: `v3/BusArrival`, queried by stop, optional service. Up to three arrivals, 20-second update frequency. `Monitored=1` is location-based; `0` is schedule-based. Coordinates are estimates.[25] | Validate stop codes 05651 and 03222 against current LTA stops and identify each direction. Show service, destination, next arrivals, estimate type and update age. Blank later arrivals stay blank. Only show a position if valid; do not treat the ordinal next bus as a persistent vehicle ID. |
| Normal MRT service | §2.31, p. 57: static GTFS Schedule for trains.[25] | Check station/platform, direction, service date, calendar exceptions and time zone. Show **scheduled** countdown only if timed departures exist, otherwise show frequency or unavailable. A station entrance is not a track or platform. Confirm service at each station first. |
| Disruption | §§2.32–2.33, pp. 58–59: service alerts and **disruption** trip updates, including predictions, delays and cancellations.[25] | Overlay only current, matching updates. Suppress cancelled trips; show stale alerts and conflicting information explicitly. No update does not prove normal running. |
| 3D rail | No routine live train-location feed or universal live arrival feed was established in those sections.[25] | Verify rail alignment and direction first. A moving train derived from stop times must say **simulated from timetable**, not live GPS. An ETA alone cannot locate a train. Use a live label only with an authorised observation source and freshness checks. |

**Integration gate.** Check LTA licence, permitted display and quotas. Keep any key on a server-side adapter, never in the portable HTML. Cache one request per stop across users; show source time, retrieval time and stale status. Test late-night service day changes, an empty response, invalid coordinates, cancellations, delayed responses and loss of connectivity before relying on countdowns. An official service notice is distinct from a countdown or a position.

## Sources

[23] https://www1.bca.gov.sg/resources/newsroom/new-study-shows-cost-and-manpower-savings-from-design-for-maintainability-measures
[24] https://ww3.rics.org/uk/en/journals/construction-journal/nrm-3-asset-life-cycle-data-structure.html
[25] https://datamall.lta.gov.sg/content/dam/datamall/datasets/LTA_DataMall_API_User_Guide.pdf
