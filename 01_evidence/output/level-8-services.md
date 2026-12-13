# Level 8 · mechanical, electrical and BMS study

Decision: choose a candidate service zone, trace its cooling and electricity separately, then identify which records could distinguish a zone problem from a common supply problem. **Design review only.** No connection to equipment, no observed values, no simulated data and no construction layouts.

## What Newport publishes

Checked 13 December 2026 against the Specifications spread (PDF page 7) and the bare L8 plan. These are published design statements, not commissioning results.

- The brochure lists 24-hour chilled water from district cooling, pre-cooled fresh air for offices and an auxiliary chilled-water tap-off provision for after-hours air conditioning.[9] Water availability does not establish round-the-clock operation of the floor AHUs.
- It lists two AHUs per floor on L8 and L9.[9] The floor drawing indicates AHU rooms near opposite ends of the diagonal core.[42] Their labels do not prove served zones. Use north and south as **study IDs**, not room numbers or actual tags.
- The incoming supply is described as dual feed at 22 kV. The electrical table lists power at 80 W/m², lighting at 5 W/m² and average office illumination of 500 lux.[9] Do not add the allowances, infer load, calculate bills from them or treat the incoming voltage as a floor board rating.
- The brochure describes an integrated BMS for monitoring major M&E equipment.[9] It does not establish individual point availability, tenant access, a network protocol or command rights. Specifications may change.

## Proposed model, not established by the sources

| Scope | Candidate service path | Evidence needed to confirm |
|---|---|---|
| External and base building | District network transfers cooling at a proposed building interface. A secondary pump circulates building water through the riser and AHU coils; water returns to the interface. | Cooling agreement, transfer schematic, differential pressure and thermal-meter boundary. Neither a dedicated tenant chiller nor a specific exchanger or pump installation is inferred. |
| Floor air | Pre-cooled outdoor air and return air enter each proposed air handler. Supply duct → variable air volume (VAV) terminal → diffuser group. Each AHU serves a pair of concept areas on its side of the core. | AHU schedule, ventilation and return-air design, actual terminals, balancing report and tenancy split. The after-hours connection is a provision, not an installed branch load. |
| Electrical | Building transformation and distribution upstream. Separate illustrative landlord mechanical feeder for fans and tenant metered board for lighting and sockets. A local switch requests a lighting relay; the switch is not the source of outlet power. | Electrical single-line, meter coverage, circuit and relay schedules, lighting plans and actual demarcation. Do not charge landlord fan use to a tenant meter without evidence. |
| BMS | Proposed zone air sensor and terminal feedback → local controller → supervisory BMS. Fan and meter observations may come through separate interfaces. | Point export, device register, units, calibration, trend interval and read permissions. Keep command echoes, proven running status and analog measurements distinct. |

Four review areas (NW, NE, SW, SE) group the office portions facing Bernam Street or Keppel Road. They do not define fire compartments, leases or measured thermal zones. The west link, circulation, core, canopy and outdoor terrace are not assigned separate loads. The plan and cutaway share local coordinates. Paths are connectivity sketches: elevations are exaggerated for visibility. Only representative branches are shown, not a complete duct return, wiring, fresh-air or piping layout. No sizing or compliance assessment is made.

**Airflow illustration.** Follow the selected supply duct from AHU-N (NW or NE) or AHU-S (SW or SE) through its VAV box to its representative diffuser. The same two air segments drive the floor plan and the cutaway. The arrows show proposed direction only, independent of fan status and the scenario clock. Their speed and spacing have no physical meaning. The dashed blue line carries return water, not air. No return-air duct layout or room air distribution is inferred.

**Review exercise.** If only one area feels warm, compare its temperature and terminal airflow against its neighbour on the same AHU. If both areas are affected, review shared fan proof, supply-air temperature and chilled-water conditions before inferring a cause. A command is not proof of response. No points are live. Agree ownership, zoning and availability before defining any simulations.

## Sources

[9] https://www.newporttower.com.sg/assets/pdf/e-brochure.pdf
[42] https://www.newporttower.com.sg/assets/images/floorplans/L8-Bare.jpg
