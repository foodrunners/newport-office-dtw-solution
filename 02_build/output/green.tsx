import { useEffect, useState } from "react";
import { ArrowUpRight, Download, ExternalLink, RefreshCw, Unplug } from "lucide-react";
import {
  greenMarkIndicators,
  greenMarkProbes,
  resolveGreenMarkIndicator,
  resolveGreenMarkProbe,
  type GreenMarkIndicatorId,
  type GreenMarkProbeId,
} from "./green-mark";
import {
  downloadGreenMarkReadinessPack as downloadReadinessPack,
  useGreenMarkEvaluation,
} from "./local-clients";
import "./green.css";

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

function idForName(metric: string): GreenMarkIndicatorId {
  return greenMarkIndicators.find((i) => i.name === metric)?.id ?? "iaq";
}

export function Green({ selected, probe }: { selected?: string; probe?: string }) {
  const [indicatorId, setIndicatorId] = useState<GreenMarkIndicatorId>(
    () => resolveGreenMarkIndicator(selected).id,
  );
  const [probeId, setProbeId] = useState<GreenMarkProbeId>(() => resolveGreenMarkProbe(probe));
  const exportScopeKey = `${indicatorId}:${probeId}`;
  const [exportFailure, setExportFailure] = useState<{ key: string; message: string } | null>(null);
  const exportError = exportFailure?.key === exportScopeKey ? exportFailure.message : "";

  useEffect(() => {
    setIndicatorId(resolveGreenMarkIndicator(selected).id);
    setProbeId(resolveGreenMarkProbe(probe));
  }, [selected, probe]);

  const { mode, loading, failed, evaluation, retry } = useGreenMarkEvaluation(indicatorId, probeId);
  const localApi = mode === "local-api";
  const ind = evaluation?.indicator ?? resolveGreenMarkIndicator(indicatorId);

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
          <Unplug size={18} /> No digital feeds connected. Equipment concepts, simulated readings and
          budget lines do not count as evidence.
        </div>
        <a className="inline" href="#review/green">
          Review evidence requirements →
        </a>

        <section
          className="gm-drill"
          data-gm-status={evaluation?.status ?? "missing-evidence"}
          aria-label="Green Mark selected indicator drill-down"
        >
          <div className="gm-drill-head">
            <div>
              {evaluation && <span className="gm-badge">{evaluation.badgeText}</span>}
              <h2>
                {ind.name} · {ind.layer}
              </h2>
              <p className="muted">
                {localApi
                  ? "Local loopback API (/api/v1/green-mark/summary)"
                  : "Offline study gate (zero network calls)"}{" "}
                · Proposed owner: {ind.proposedOwner} · No certification or credit claimed
              </p>
            </div>
            <div className="gm-drill-actions">
              <button
                type="button"
                className="secondary"
                disabled={!evaluation || failed}
                onClick={() => {
                  if (!evaluation) return;
                  setExportFailure(
                    downloadReadinessPack(evaluation)
                      ? null
                      : {
                          key: exportScopeKey,
                          message: "Export failed validation or browser download was blocked.",
                        },
                  );
                }}
              >
                <Download size={16} /> Export readiness JSON
              </button>
              <a
                className="inline"
                href={`#building/8/${ind.primaryRoute.layer}/${ind.primaryRoute.zone}/${ind.primaryRoute.deviceId}`}
              >
                Open in Building 3D <ArrowUpRight size={15} />
              </a>
            </div>
          </div>

          {exportError && (
            <div className="alert" role="alert">
              {exportError}
            </div>
          )}

          <div className="gm-drill-controls">
            <label>
              Selected indicator
              <select
                aria-label="Selected indicator"
                value={indicatorId}
                onChange={(e) => {
                  const next = e.target.value as GreenMarkIndicatorId;
                  setIndicatorId(next);
                  location.hash = `green/${next}/${probeId}`;
                }}
              >
                {greenMarkIndicators.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.layer})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Evidence gate test case
              <select
                aria-label="Evidence gate test case"
                value={probeId}
                onChange={(e) => {
                  const next = e.target.value as GreenMarkProbeId;
                  setProbeId(next);
                  location.hash = `green/${indicatorId}/${next}`;
                }}
              >
                {greenMarkProbes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {failed && (
            <div className="gm-outage" role="alert">
              <p>
                <b>Local Green Mark gate API unavailable.</b> Prior readiness outputs have been
                cleared rather than displaying stale or unverified verdicts. Restart{" "}
                <code>npm start</code> or open the standalone offline HTML.
              </p>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setExportFailure(null);
                  retry();
                }}
              >
                <RefreshCw size={14} /> Retry
              </button>
            </div>
          )}

          {loading && !evaluation && (
            <p className="muted" aria-live="polite">
              Checking local Green Mark readiness gate…
            </p>
          )}

          {evaluation && (
            <>
              <div className="gm-drill-grid">
                <div className="gm-subcard">
                  <h3>Scoped coverage &amp; boundary</h3>
                  <p>
                    <b>Coverage:</b> {evaluation.scopedCoverage.coverageRatio}
                  </p>
                  <p>
                    <b>Scope:</b> {evaluation.scopedCoverage.scopeLabel}
                  </p>
                  <p>
                    <b>Boundary:</b> {ind.boundary}
                  </p>
                  <p>
                    <b>Proposed sources:</b> {ind.proposedSources.join("; ")}
                  </p>
                </div>
                <div className="gm-subcard">
                  <h3>Rejection / withholding reasons</h3>
                  <ul>
                    {evaluation.rejectionReasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                  <p className="muted">
                    <b>Next step:</b> {evaluation.nextAction}
                  </p>
                </div>
              </div>

              <table className="gm-table" aria-label={`Required metrics for ${ind.name}`}>
                <thead>
                  <tr>
                    <th scope="col">Required metric</th>
                    <th scope="col">Expected unit</th>
                    <th scope="col">Test case observation</th>
                    <th scope="col">Gate status (text)</th>
                    <th scope="col">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {evaluation.metricChecks.map((check) => (
                    <tr key={check.key}>
                      <th scope="row">{check.label}</th>
                      <td data-label="Expected unit">
                        <code>{check.expectedUnit}</code>
                      </td>
                      <td data-label="Observation">{check.observed}</td>
                      <td data-label="Status">
                        <b>{check.statusText}</b>
                      </td>
                      <td data-label="Detail">{check.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <div className="gm-links">
            <a
              className="inline"
              href={`#review/assets/${ind.primaryRoute.deviceId}/${ind.primaryRoute.zone}/${ind.primaryRoute.layer}`}
            >
              Inspect {ind.primaryRoute.deviceId} in Service register →
            </a>
            {ind.id === "iaq" && (
              <a className="inline" href="#review/data">
                Test L08-IAQ.CO2 reading quality validator →
              </a>
            )}
            <a className="inline" href="#review/green">
              Open full 10-indicator evidence matrix →
            </a>
          </div>
        </section>

        <div className="columns">
          {layers.map((g) => (
            <section key={g.label} className="box">
              <h2>{g.label}</h2>
              <p className="muted">{g.scope}</p>
              {g.items.map(([metric, need]) => {
                const id = idForName(metric);
                return (
                  <div
                    key={metric}
                    className="metric"
                    data-indicator={metric}
                    data-selected={indicatorId === id ? "true" : undefined}
                  >
                    <b>{metric}</b>
                    <p>{need}</p>
                    <a
                      className="metric-link"
                      href={`#green/${id}/${probeId}`}
                      aria-current={indicatorId === id ? "true" : undefined}
                      onClick={() => document.querySelector(".gm-drill")?.scrollIntoView({ block: "start" })}
                    >
                      {indicatorId === id ? "Selected in evidence gate" : "Inspect in evidence gate →"}
                    </a>
                  </div>
                );
              })}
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
