# Level 8 · proposed simulation contract v1

**Decision for review:** can a planner distinguish one restricted terminal from a shared fan failure, a common water-side change or simply a missing observation? This is a reproducible teaching model, not a calibrated building forecast. The reviewed [service layout](level-8-services.md) supplies the identifiers, AHU pairings and the proposed meter boundary. The [point schedule](../../02_build/output/services.ts) supplies units and roles. All numbers, schedules, responses and events below are test assumptions, not Newport specifications, meter history, comfort criteria or recommended control settings.

## One synthetic day

Use a fixed fictional date (3 January 2000), Singapore time (UTC+08), 06:00–22:00 inclusive, every five minutes. Export UTC as well. The same seed and occupancy schedule drive the reference and every comparison. Each timestamp describes the start of a step. Counters start at zero and include only completed steps. At 22:00 they include the final interval. Do not add instantaneous kW values as if they were kWh.

- **Zones:** SE is the test area. SW shares its south AHU; NW and NE share the north AHU. Occupants add heat, moisture and CO₂; outdoor-air dilution depends on delivered airflow. Use a mixed-zone concentration balance, a lumped sensible heat balance and an illustrative humidity response, not a psychrometric calculation. Occupants are an input, not a BMS point.
- **Air:** request fans 07:30–19:00; keep request, run proof, airflow target, actual flow and damper feedback separate. A cold supply does not imply delivery. In the absence of fan proof, flow is zero and leaving-air temperature is not applicable.
- **Cooling:** use a secondary circulation proxy. Use simulated water flow (L/s) × 4.186 × return-minus-supply temperature (K) for sensible kW thermal, then integrate over hours. `HX.ENERGY` is the modelled floor contribution only; no landlord totals, plant efficiency or billing inference. The assumed pump differential pressure is illustrative. No on-site chiller model.
- **Power:** `MTR.KW` and `MTR.KWH` cover simulated lighting and socket demand only. Neither fan, pump nor purchased thermal energy is summed into that tenant meter. Lighting feedback is not a lux reading.
- **Observation:** every proposed point has a simulated record or an explicit reason for absence. A controller communications loss hides downstream observations, not physical processes. Keep independent interface, pump and riser signals visible as a scenario assumption. Do not interpolate over gaps. Use a separate simulation namespace, version, seed, scenario, timestamp, quality, role and units. Never write into draft costs, evidence indicators, alarms or equipment.

## Reproduce the model

Version `simulation.newport.l08.v1` uses seed `8045`. The [engine](../../02_build/output/simulation.ts) derives the sensor and AHU references from each zone's service paths. The schedule contains 45 proposed points. One case exports 193 instants × 45 points = 8,685 rows. `simulated` denotes a synthetic value, `inactive` an inapplicable measurement and `missing` a lost observation. The last two have blank values. Occupancy is an input shown separately, not an additional measured point.

The reference uses attendance envelopes of 32, 38, 34 and 42 people for NW, NE, SW and SE. Attendance ramps up 08:00–09:00, dips to 38% at lunch, then tails off 17:00–19:00. A seeded factor modifies that schedule, not the sensor readings. Each area has 0.55 kW standing socket load, 0.039 kW per person and 1.4 kW lighting during 08:00–19:00. The tenant meter counts those loads once.

Sensible gains include occupants, tenant power and an assumed daily outdoor/solar profile. The terminal target balances gains with a correction around 24 °C and limits of 300–1,550 L/s during fan hours. Delivered sensible cooling in kW is `max(0, 0.0012 × L/s × (room °C − supply °C))`. The room changes by net sensible kWh divided by 8 kWh/K. The mixed CO₂ balance assumes 1,200 m³, 430 ppm outside, 4.2 mL/s per person and fresh air of 15 L/s plus 28% of delivered flow. Humidity is a lagged proxy. The water circuit assumes a 5 K rise; supply air is 7 K above the water supply. Valve, pump and damper responses are illustrative, not equipment curves. No latent load, occupancy sensing, detailed mixing, thermal network or real weather is inferred.

## Experiments for discussion

Compare each case against the same reference day. One change applies from 10:00 up to but not including 11:30. After release, the model retains thermal and concentration history; energy counters do not reset.

| Case | Input change | What to compare |
|---|---|---|
| Reference office day | No disturbance | Morning start, lunch dip, evening shutdown |
| SE meeting | 24 extra occupants in SE | CO₂, terminal demand, sensible cooling and plug power |
| SE restricted damper | Cap SE delivery at 180 L/s | SE airflow versus target and SW airflow on the same AHU |
| South fan failure | Command remains on, run proof off | Both south flows versus the unaffected north pair |
| Warmer chilled water | Increase supply temperature from 7 to 12 °C for both AHUs | Coil response and room trends across both branches |
| SE lighting fault | SE relay stuck open | Lighting feedback and tenant kW; sockets remain energised |
| Controller outage | Lose the floor observation path | Missing values versus proven off, and cumulative readings after recovery |

Before extending this exercise, agree scenario timing, zone capacities, plant and tenant ownership, metering coverage, point visibility and expected fault signatures. Check approved trends, schedules and calibrated sensor locations before interpreting any simulated magnitude as representative of the property.
