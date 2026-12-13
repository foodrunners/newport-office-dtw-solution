# MRT near Newport · offline integration

**Decision:** Which entrance and direction serve a trip, and what timing evidence is available? Source review: 13 December 2026. The user prioritised rail ahead of cost charts and bus feeds. Do not use the fictional BMS clock for transport.

## Station information

LTA confirms that Circle Line 6 added Prince Edward Road between HarbourFront and Marina Bay. The loop sequence places Cantonment and Marina Bay on either side.[76][77] The operator lists Prince Edward Road as CC32 and Tanjong Pagar as EW15. These are schedule references, not assurances of service today.[60][61]

The operator's rendered **First & Last Train** tables, read in Chrome on the review date, are the source of these Singapore-time boundaries. The Monday–Friday and Saturday values coincide in this snapshot. Times after midnight belong to the previous service day. A dash means the row does not publish a first time.[60][61]

| Station and service | Mon–Sat first | Sun/PH first | Regular last |
|---|---|---|---|
| CC32 clockwise towards HarbourFront · full loop | 06:01 | 06:25 | 22:40 |
| CC32 clockwise · ends at Marina Bay | — | — | 22:53 |
| CC32 clockwise · ends at Mountbatten | — | — | 23:33 |
| CC32 clockwise · ends at Bartley | — | — | 23:55 |
| CC32 anticlockwise towards Marina Bay · ends at Caldecott | 05:54 | 06:19 | 23:58 |
| EW15 towards Tuas Link | 06:02 | 06:28 | 00:00 +1 |
| EW15 towards Pasir Ris | 05:56 | 06:24 | 00:05 +1 |
| EW15 towards Changi Airport (connection, not a through train) | 05:56 | 06:24 | 23:21 |

These are **regular** boundary times, not headways, intermediate departures, live predictions or ticketing advice. In particular 22:40 is not the last clockwise departure. SMRT lists separate eve values at EW15; its holiday notice also announces extensions on 24 and 31 December 2026. Do not apply a generic extension to a specific evening or station.[60][61][72] The board uses the Singapore civil date with an assumed 03:00 turnover, applies the Sunday template on listed 2026–27 holidays and flagged substitute Mondays, and warns on holiday eves. Outside that calendar or before the snapshot it cannot establish date applicability. Check operator notices on the day.[66][64] LTA’s network guide gives 2–3 minutes at 07:00–09:00 and about 5–7 minutes off peak. This is context only, not a station wait or basis for interpolating arrivals.[62]

## Track and entrance layer

Reuse the [district frame](basis.md) and the same OSM extract. Entrance nodes 13987546455 (1) and 1839626476 (A) are separate from stop positions. Show these selected entrances, not a claim of shortest accessible path. Distances are planar straight lines from the tower model origin, not walking routes.[11]

The mapped subway ways have forward preferred direction. Associate local segments by geometry, next station and stop-position membership: CC32 way 1537521199 → stop 4896824813 towards Cantonment; 1537521198 → 12849271708 towards Marina Bay. EW15 way 1347519880 → 7684365293 towards Outram Park; 1347519881 → 7684365292 towards Raffles Place. The CC32 alignments nearly overlap in plan. These are map approximations, not platform numbers or engineering drawings.[11][60][61] The separate [rail extract](rail.json) is © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Regenerate with `python _tools/district.py PATH_TO_OSM_JSON` from the same snapshot.

The opt-in movement study interpolates along distance on one mapped alignment, pauses at its stop node and leaves. Its relative playback time, speed, dwell and vehicle size are illustrative. This animation has no link to the wall clock, timetable or a physical train.

## Departure feed boundary

LTA DataMall guide v6.11, pp. 9 and 57–59 (PDF pages): AccountKey header, static train schedule ZIP with expiring download link, real-time alerts and disruption trip updates. The latter do not establish a routine vehicle position feed.[25] An anonymous request to `GTFSScheduleTrain` returned HTTP 404 in this environment, not a usable dataset. No authenticated request, key, transit account, alerts or operator ZIP was provided. A failure to retrieve alerts says nothing about current service.

Only open an authorised local Singapore train GTFS ZIP. The optional reader uses service calendars and exceptions, including times over 24:00. It requires a rail trip, a recognised stop or parent, the adjacent station in sequence and a timed departure permitting normal pickup. It omits frequency templates and approximate timepoints; a file may not cover these stations or the selected day. Imported schedules are not authenticated by this app and do not incorporate disruption updates or cancellations outside the static calendar.[80] Validate against an actual licensed export before operational use. Never commit the ZIP or a signed URL, expose a key in HTML or reconstruct arrivals from a frequency.

## Sources

[11] https://api.openstreetmap.org/api/0.6/map.json?bbox=103.8394,1.2696,103.8479,1.2775
[25] https://datamall.lta.gov.sg/content/dam/datamall/datasets/LTA_DataMall_API_User_Guide.pdf
[60] https://journey.smrt.com.sg/journey/station_info/prince-edward-road/first-and-last-train
[61] https://journey.smrt.com.sg/journey/station_info/tanjong-pagar/first-and-last-train
[62] https://www.lta.gov.sg/content/ltagov/en/getting_around/public_transport/rail_network.html
[64] https://www.lta.gov.sg/content/ltagov/en/map/train.html
[66] https://www.mom.gov.sg/employment-practices/public-holidays
[72] https://www.smrt.com.sg/news-publications/newsroom/service-announcements/last-bus-train-timings-extension-for-christmas-eve-and-new-year%E2%80%99s-eve-2026
[76] https://www.lta.gov.sg/content/ltagov/en/upcoming_projects/rail_expansion/circle_line_6.html
[77] https://www.lta.gov.sg/cclwayfinding/education/loop
[80] https://gtfs.org/documentation/schedule/reference
