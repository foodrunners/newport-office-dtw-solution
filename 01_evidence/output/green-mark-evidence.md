# Newport · proposed Green Mark evidence matrix

**Draft recommendations, not verified operational evidence.** The ten selectable indicators below follow the [basis](basis.md) and [readiness checklist](../../02_build/output/green.tsx); they are not ten mandatory tests. Owners must confirm responsibilities. No thresholds, score or certification claims.

Following the [contract](../../_shared/contract.md), confirm assessment scope, revisions and selected metrics before collection. Every proposed dataset needs stable site/zone/asset/point identifiers, units, UTC timestamps, source/version and quality. Missing data must remain missing. L8/L9 cannot represent the whole building.

## Operational · current

| Indicator | Minimum inputs / units | Proposed source / owner | Boundary | Reject or withhold rule |
|---|---|---|---|---|
| ACMV total system efficiency | Coincident electrical power, kW; cooling output, RT; ratio, kW/RT | Approved power/thermal meter exports; FM and district-cooling provider | Same interval and agreed cooling-system perimeter | Withhold if provider/landlord energy coverage is unresolved. |
| Energy by major system | Meter IDs, end-use map, interval energy, kWh | Approved submeter exports and schedules; FM electrical lead | Matched intervals; explicit tenant/landlord feeders | Reject allocation with overlapping or unmapped meters. |
| Renewable generation | Applicability record; output, kW; cumulative generation, kWh | Asset register and inverter export; owner/energy manager | Named installation and reporting interval | Withhold if applicability is unconfirmed; absence is not zero generation. |
| Indoor air quality | Zone CO₂, ppm; temperature, °C; humidity, % RH; calibration metadata | Approved sensor/BMS trends; FM IAQ lead | Verified sensor location, serving zone and observation window | Reject simulated or uncalibrated readings. |
| Active work orders | Order/asset IDs, status, update time; counts by status | Maintenance-system export; maintenance manager | Agreed asset population and snapshot time | Withhold current counts when status freshness is unknown. |

## Managerial · history

| Indicator | Minimum inputs / units | Proposed source / owner | Boundary | Reject or withhold rule |
|---|---|---|---|---|
| Energy use intensity | Annual energy, kWh; approved gross floor area, m²; kWh/m²/year | Meter/billing records and area schedule; energy manager | Same annual period and premises for numerator/denominator | Reject mismatched area and meter coverage. |
| Mean time between failures | Operating hours, h; failure events/count; asset IDs | Runtime histories and incident register; maintenance manager | Defined equipment cohort, failure definition and history window | Withhold without runtime or a consistent failure definition. |
| Mean time to repair | Failure/restoration timestamps; elapsed repair duration, h | Incident and restoration records; maintenance manager | Same cohort/window; agreed clock convention | Exclude unresolved incidents from completed-repair means; disclose exclusions. |
| Zonal occupancy | Aggregated people counts, zone IDs, timestamps | Approved counting export; workplace manager | Verified zones and aggregation periods | Reject identifiable-person records or synthetic attendance. |
| Utility benchmarking | Electricity, kWh; water, m³; comparable baseline and normalisation basis | Utility records; energy manager/finance | Matching premises, periods and baseline conditions | Withhold comparisons with incompatible boundaries. |

## Recommended first-step IAQ test

Use [proposed services](../../02_build/output/services.ts) to nominate L8 SE, then verify its real sensor placement, calibration, identifiers and mapping. Request an approved read-only export covering an agreed occupied/unoccupied window, with CO₂, temperature, humidity and quality metadata. Reconcile timestamps, units and sample values against the source; expose gaps. Retain the export reference and a screenshot with boundary and provenance.

One simulated CO₂ point has neither measured provenance nor temporal/spatial coverage or companion measurements. The [simulation contract](simulation.md) explicitly separates synthetic records from evidence indicators. This first test validates one observation path only—not building-wide IAQ. Broader verification still needs selected current and historical indicators from relevant systems, as the basis states.
