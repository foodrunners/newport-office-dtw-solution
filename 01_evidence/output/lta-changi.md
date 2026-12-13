# Newport → Changi · data requirements draft

**Status:** proposed design decisions only; no connected service or validated journey estimate. Rail first, then road conditions, following the [contract](../../_shared/contract.md). Evidence boundary: [MRT review](mrt.md) and [transport planning](planning-and-transport.md), reviewed 13 December 2026. No meaning is assigned to “LRT1”.

## Rail first

**Known inputs:** the MRT review identifies CC32 and EW15, selected mapped entrances, and operator first/last service boundaries. EW15’s Changi entry is a connection, not a through train. These boundaries are not intermediate departures or station waits. Entrance distances are straight lines, not accessible walking routes. Static train GTFS, alerts and disruption trip updates are documented; an authorised usable export and routine live train-position feed have not been established.

**Required, still unknown:** approved service-date coverage; timed departures, station/platform and direction identifiers; complete connection sequence and transfer feasibility; Newport exit-to-entrance walking path; accessibility/luggage constraints; airport station-to-selected-terminal endpoint and transfer time. Do not assert a route or duration until these are evidenced.

**Proposed proof test:** with one authorised local GTFS export, trace one dated Newport-to-selected-terminal itinerary through pickup-eligible departures, connections and terminal access. Compare its rail legs with operator evidence, including an after-midnight service-day boundary; replay a matching cancellation and a missing update. Pass only if cancelled legs disappear and missing updates remain explicitly unknown. This test is not yet run.

## Road conditions second

**Known boundary:** the reviewed notes establish no road-condition dataset, route coverage or validated road travel-time model. The site map is static, not routing evidence.

**Required, still unknown:** permitted road observations, segment identifiers, direction, timestamps, units and coverage; incident/closure validity; approved Newport pickup point and terminal drop-off; routable network and journey-time method; pickup wait and drop-off-to-terminal walking/access time. Conditions alone do not establish a journey duration.

**Proposed proof test:** replay one authorised, timestamped road-condition sample for a verified pickup-to-terminal route against a recorded journey with the same endpoints. Compare predicted and observed leg durations; mask one required segment to verify suppression of an unsupported total. Agree error tolerance before testing. No sample or observed journey is supplied.

## Authority, freshness and release gates

**Proposed requirements:** identify each source owner, revision, permitted display/cache/retention rights and quotas before ingestion. Resolve LTA/operator permissions separately; keep keys server-side, never in portable HTML. Require approved endpoint/access evidence rather than model geometry.

Label **scheduled**, **predicted**, **observed position** and **simulated** separately. An ETA is not a position; disruption predictions do not establish universal live arrivals. Preserve source and retrieval timestamps, timezone and quality; agree per-source expiry thresholds. On stale, empty, conflicting or failed inputs, mark unavailable/stale and suppress unsupported totals; silence is not normal service.

**Release gate:** confirm terminal and departure date/time, rights, complete leg coverage and proof-test acceptance. Then report a qualified door-to-terminal range with walking, waiting, transfers and travel components, assumptions and update age. Keep any flight/check-in safety allowance separate. Until those gates pass, show evidence gaps, not a numeric estimate.
