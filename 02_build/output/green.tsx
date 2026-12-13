import { ExternalLink, Unplug } from "lucide-react";
export const layers = [
  {
    label: "Operational",
    scope: "Current performance",
    items: [
      ["Total system efficiency", "ACMV power and coincident cooling load · kW/RT"],
      ["Energy by major system", "Mapped submeter readings · kWh by end use"],
      ["Renewable generation", "Confirm applicability; inverter output · kW and cumulative kWh"],
      ["Indoor air quality", "Zone readings and agreed thresholds · CO₂, RH, temperature"],
      ["Active work orders", "Maintenance records by current status and update time"],
    ],
  },
  {
    label: "Managerial",
    scope: "Historical trends",
    items: [
      ["Energy use intensity", "Annual energy and approved gross floor area · kWh/m²/year"],
      ["Mean time between failures", "Equipment operating hours and failure events · h"],
      ["Mean time to repair", "Failure and restoration timestamps · h"],
      ["Zonal occupancy", "Aggregated people counts by zone and period"],
      ["Utility benchmarking", "Comparable electricity or water history and baseline"],
    ],
  },
];
export function Green() {
  return (
    <main className="paper">
      <div className="wrap">
        <p className="kicker">Intelligence &nbsp;/&nbsp; IN2.1(iii) · Non-residential</p>
        <h1>Green Mark v7</h1>
        <p className="lede">
          Performance dashboard readiness. These are selectable indicators, not ten mandatory tests or a
          certification score.
        </p>
        <div className="alert">
          <Unplug size={18} /> No digital feeds connected. Equipment concepts and budget lines do not
          count as evidence.
        </div>
        <a className="inline" href="#review/green">Review evidence requirements →</a>
        <div className="columns">
          {layers.map((g) => (
            <section key={g.label} className="box">
              <h2>{g.label}</h2>
              <p className="muted">{g.scope}</p>
              {g.items.map(([metric, need]) => (
                <div key={metric} className="metric" data-indicator={metric}>
                  <b>{metric}</b>
                  <p>{need}</p>
                </div>
              ))}
            </section>
          ))}
        </div>
        <p className="note">
          Design: specify both layers and their selected indicators. Verification: capture a one-page
          record of current and historical data from the relevant systems. Confirm the assessment
          boundary before claiming any credit.
        </p>
        <a
          className="inline"
          href="https://go.gov.sg/gmv7-in-techguide"
          rel="noreferrer"
          target="_blank"
        >
          BCA Intelligence guide · R1, pp. 16–17 <ExternalLink size={14} />
        </a>
      </div>
    </main>
  );
}
