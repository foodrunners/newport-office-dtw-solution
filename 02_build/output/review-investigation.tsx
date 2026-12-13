import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, Download, RefreshCw } from "lucide-react";
import {
  clampStudyMinute,
  defaultMaintenanceHistory,
  investigateScenario,
  investigationPresets,
  validateMaintenanceHistory,
  type InvestigationReport,
  type SyntheticMaintenanceRecord,
} from "./investigation";
import type { Selection } from "./review";
import { zones, type Zone } from "./services";
import { cases, clock, type Scenario } from "./simulation";

const local =
  location.protocol === "http:" &&
  location.hostname === "127.0.0.1" &&
  Boolean(document.querySelector('meta[name="newport-local"][content="v1"]'));

const TIME_STOPS: readonly { minute: number; label: string }[] = [
  { minute: 390, label: "06:30 SGT · Unoccupied (scheduled off)" },
  { minute: 570, label: "09:30 SGT · Before event window" },
  { minute: 630, label: "10:30 SGT · Early event window" },
  { minute: 660, label: "11:00 SGT · Mid event window" },
  { minute: 685, label: "11:25 SGT · Late event window" },
  { minute: 750, label: "12:30 SGT · After recovery" },
  { minute: 1200, label: "20:00 SGT · Evening unoccupied" },
];

function resolveScenario(raw?: string): Scenario {
  return raw && Object.hasOwn(cases, raw) ? (raw as Scenario) : "fan";
}

function resolveZone(raw?: string): Zone["id"] {
  const match = zones.find((z) => z.id === raw);
  return match ? match.id : "SE";
}

function resolveMinute(raw?: string): number {
  if (!raw || !/^\d{3,4}$/.test(raw)) return 660;
  return clampStudyMinute(Number(raw));
}

function formatUtcDay(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

function exportInvestigation(report: InvestigationReport) {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  anchor.download = `newport-investigation-${report.scenario}-${report.focusZone}-${report.minute}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1500);
}

export function InvestigationDrilldown({ selected, zone, layer }: Selection) {
  const [scenario, setScenario] = useState<Scenario>(() => resolveScenario(selected));
  const [focusZone, setFocusZone] = useState<Zone["id"]>(() => resolveZone(zone));
  const [minute, setMinute] = useState<number>(() => resolveMinute(layer));
  const [showAllMaint, setShowAllMaint] = useState(false);

  // Read-only synthetic maintenance history: fetched from local API on loopback, bundled offline.
  const [maintRecords, setMaintRecords] = useState<readonly SyntheticMaintenanceRecord[] | null>(
    local ? null : defaultMaintenanceHistory,
  );
  const [maintFailed, setMaintFailed] = useState(false);

  useEffect(() => {
    setScenario(resolveScenario(selected));
    setFocusZone(resolveZone(zone));
    setMinute(resolveMinute(layer));
  }, [selected, zone, layer]);

  useEffect(() => {
    if (!local || maintFailed) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let active = true;
    setMaintRecords(null);
    fetch("/api/v1/investigation/maintenance", {
      signal: controller.signal,
      redirect: "error",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Maintenance log request failed");
        const payload = (await res.json()) as {
          schema?: string;
          readOnly?: boolean;
          autoDispatch?: boolean;
          acknowledgementEnabled?: boolean;
          records?: SyntheticMaintenanceRecord[];
        };
        if (
          payload.schema !== "newport.maintenance-log.v1" ||
          payload.readOnly !== true ||
          payload.autoDispatch !== false ||
          payload.acknowledgementEnabled !== false ||
          !Array.isArray(payload.records) ||
          !validateMaintenanceHistory(payload.records).valid
        ) {
          throw new Error("Invalid maintenance payload");
        }
        if (active) setMaintRecords(payload.records);
      })
      .catch(() => {
        if (active) {
          setMaintRecords(null);
          setMaintFailed(true);
        }
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [maintFailed]);

  const activeMaint = maintRecords ?? [];
  const report = useMemo(
    () => investigateScenario(scenario, minute, focusZone, activeMaint),
    [scenario, minute, focusZone, activeMaint],
  );
  const finding = report.findings[0];

  const timeOptions = useMemo(() => {
    if (TIME_STOPS.some((t) => t.minute === minute)) return TIME_STOPS;
    return [
      ...TIME_STOPS,
      { minute, label: `${clock(minute)} SGT · Selected time` },
    ].sort((a, b) => a.minute - b.minute);
  }, [minute]);

  const visibleMaintenance = showAllMaint ? activeMaint : finding?.maintenance ?? [];

  return (
    <section className="inv-drill">
      <div className="register-head">
        <div>
          <p className="kicker">Level 8 · Operational investigation · Simulated study</p>
          <h1>Operational investigation drill-down</h1>
          <p className="muted">
            {local ? "Local API · read-only synthetic log" : "Offline synthetic log · read-only"} ·
            Simulated findings only · Independent of airflow arrows &amp; live alarms · No dispatch or
            acknowledgement
          </p>
        </div>
        <div className="hist-drill-actions">
          <button type="button" className="secondary" onClick={() => exportInvestigation(report)}>
            <Download size={16} /> Export investigation JSON
          </button>
          <a className="inline" href={`#building/8/${finding?.primaryLayer ?? "cooling"}/${focusZone}`}>
            <ArrowLeft size={15} /> Back to Building
          </a>
        </div>
      </div>

      <fieldset className="inv-preset-bar" aria-label="Core operational distinctions">
        {investigationPresets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="secondary"
            aria-pressed={scenario === preset.scenario && minute === preset.minute}
            onClick={() => {
              setScenario(preset.scenario);
              setMinute(preset.minute);
              setFocusZone(preset.zone);
            }}
          >
            {preset.label}
          </button>
        ))}
      </fieldset>

      <div className="inv-drill-bar">
        <label>
          Scenario
          <select
            aria-label="Investigation scenario"
            value={scenario}
            onChange={(e) => setScenario(e.target.value as Scenario)}
          >
            {Object.entries(cases).map(([id, c]) => (
              <option key={id} value={id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Focus zone
          <select
            aria-label="Investigation zone"
            value={focusZone}
            onChange={(e) => setFocusZone(e.target.value as Zone["id"])}
          >
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.id} · {z.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Study time
          <select
            aria-label="Investigation time"
            value={minute}
            onChange={(e) => setMinute(Number(e.target.value))}
          >
            {timeOptions.map((opt) => (
              <option key={opt.minute} value={opt.minute}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {finding && (
        <>
          <div className="inv-summary-grid">
            <section
              className="inv-panel"
              data-inv-category={finding.category}
              data-inv-scope={finding.scope}
            >
              <span className="b-inv-badge">{finding.badgeText}</span>
              <h2>{finding.title}</h2>
              <p>{finding.summary}</p>
              <p className="muted">
                <b>Scope:</b> {finding.scopeLabel}
              </p>
              <p className="muted">
                <b>Distinction:</b> {finding.distinction.takeaway}
              </p>
            </section>

            <section className="inv-panel" data-outage-state={report.outageVsInactivity.state}>
              <p className="kicker">Outage vs scheduled inactivity gate</p>
              <strong>{report.outageVsInactivity.label}</strong>
              <p>{report.outageVsInactivity.explanation}</p>
              <p className="muted">
                DDC.COMMS: <b>{report.outageVsInactivity.ddcComms}</b> · Missing:{" "}
                <b>{report.outageVsInactivity.missingCount}</b> · Inactive:{" "}
                <b>{report.outageVsInactivity.inactiveCount}</b> · Upstream plant observable:{" "}
                <b>{report.outageVsInactivity.upstreamObservable ? "Yes" : "No"}</b>
              </p>
            </section>
          </div>

          <h2>Fan proof vs command echo</h2>
          <table aria-label="Fan proof vs command echo">
            <thead>
              <tr>
                <th scope="col">AHU</th>
                <th scope="col">Zones served</th>
                <th scope="col">Command echo (FAN_REQ)</th>
                <th scope="col">Run proof (FAN_RUN)</th>
                <th scope="col">Supply air (SAT)</th>
                <th scope="col">Verdict (text)</th>
              </tr>
            </thead>
            <tbody>
              {report.fanProofSummary.map((fan) => (
                <tr key={fan.ahuId}>
                  <th scope="row">
                    <code>{fan.ahuId}</code> ({fan.tag})
                  </th>
                  <td data-label="Zones served">{fan.zonesServed.join(", ")}</td>
                  <td data-label="Command echo">{fan.commandEcho}</td>
                  <td data-label="Run proof">{fan.runProof}</td>
                  <td data-label="Supply air">{fan.supplyAirTemp}</td>
                  <td data-label="Verdict">
                    <b>{fan.statusText}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2>Zone vs shared comparison ({report.sgt} SGT)</h2>
          <table aria-label="Zone vs shared comparison">
            <thead>
              <tr>
                <th scope="col">Zone</th>
                <th scope="col">Serving AHU</th>
                <th scope="col">Delivered / target airflow</th>
                <th scope="col">Room temp</th>
                <th scope="col">CO₂</th>
                <th scope="col">Lighting relay</th>
                <th scope="col">Status (text)</th>
              </tr>
            </thead>
            <tbody>
              {report.zoneComparison.map((z) => (
                <tr key={z.zoneId} data-zone-row={z.zoneId}>
                  <th scope="row">
                    {z.zoneId} · {z.zoneName}
                  </th>
                  <td data-label="Serving AHU">
                    <code>{z.ahuId}</code> ({z.ahuTag})
                  </td>
                  <td data-label="Airflow">
                    {z.flow} / {z.flowTarget}
                  </td>
                  <td data-label="Temp">{z.temp}</td>
                  <td data-label="CO2">{z.co2}</td>
                  <td data-label="Lighting relay">{z.lightingRelay}</td>
                  <td data-label="Status">
                    <b>{z.statusText}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2>Diagnostic evidence checks</h2>
          <table aria-label="Diagnostic evidence checks">
            <thead>
              <tr>
                <th scope="col">Check</th>
                <th scope="col">Proposed points</th>
                <th scope="col">Observed in study</th>
                <th scope="col">Engineering basis</th>
                <th scope="col">Status (text)</th>
              </tr>
            </thead>
            <tbody>
              {finding.evidence.map((ev) => (
                <tr key={ev.id}>
                  <th scope="row">{ev.label}</th>
                  <td data-label="Points">
                    <code>{ev.pointIds.join(", ")}</code>
                  </td>
                  <td data-label="Observed">{ev.observed}</td>
                  <td data-label="Basis">{ev.expectedOrBasis}</td>
                  <td data-label="Status">
                    <b>{ev.statusText}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2>Equipment served &amp; cross-view navigation</h2>
          <div className="inv-equip-bar">
            <a className="inline" href={finding.links.simulationTrend}>
              Open trend ({finding.trendMetric} · {report.sgt} SGT) →
            </a>
            <a className="inline" href={finding.links.evidenceQuality}>
              Test reading quality validator →
            </a>
            {finding.links.historian && (
              <a className="inline" href={finding.links.historian}>
                Open synthetic historian →
              </a>
            )}
          </div>
          <div className="inv-equip">
            {finding.equipmentServed.map((eq) => (
              <div key={`${eq.deviceId}-${eq.role}`} className="inv-equip-card">
                <div>
                  <code>{eq.deviceId}</code> · <b>{eq.name}</b>{" "}
                  <small className="muted">
                    ({eq.level} · {eq.zones.join(", ")} · {eq.role.replace("-", " ")})
                  </small>
                </div>
                <div className="inv-equip-links">
                  <a href={`#building/8/${eq.primaryLayer}/${eq.primaryZone}/${eq.deviceId}`}>
                    3D Building →
                  </a>
                  <a href={`#systems/${eq.primaryLayer}/${eq.primaryZone}/${eq.deviceId}`}>
                    Floor plan →
                  </a>
                  <a href={`#review/assets/${eq.deviceId}/${eq.primaryZone}/${eq.primaryLayer}`}>
                    Service register →
                  </a>
                  <a href={`#site/device/${eq.deviceId}`}>Site / GeoJSON →</a>
                </div>
              </div>
            ))}
          </div>

          <div className="register-head">
            <div>
              <h2>Read-only synthetic maintenance history</h2>
              <p className="muted">
                Synthetic study records linked by canonical device ID · read-only reference · never
                auto-dispatches work orders or acknowledges alarms.
              </p>
            </div>
            <label className="ifc-toggle">
              <input
                type="checkbox"
                checked={showAllMaint}
                onChange={(e) => setShowAllMaint(e.target.checked)}
              />
              Show all study records ({activeMaint.length})
            </label>
          </div>

          {maintFailed ? (
            <div className="b-hist-alert" role="alert">
              <AlertTriangle size={16} />
              <div>
                <b>Maintenance log API unavailable.</b>
                <p>Check the local read-only server. No fallback records are fabricated.</p>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setMaintFailed(false)}
                >
                  <RefreshCw size={14} /> Retry
                </button>
              </div>
            </div>
          ) : maintRecords === null ? (
            <p className="muted">Checking local read-only synthetic maintenance log…</p>
          ) : visibleMaintenance.length === 0 ? (
            <p className="muted">
              No synthetic maintenance record linked to the currently implicated device(s). Toggle
              “Show all study records” to inspect the full read-only study log.
            </p>
          ) : (
            <table className="inv-maint-table" aria-label="Read-only synthetic maintenance history">
              <thead>
                <tr>
                  <th scope="col">Study ID</th>
                  <th scope="col">Device</th>
                  <th scope="col">Logged (UTC)</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Status</th>
                  <th scope="col">Study summary</th>
                </tr>
              </thead>
              <tbody>
                {visibleMaintenance.map((rec) => (
                  <tr key={rec.recordId}>
                    <th scope="row">
                      <code>{rec.recordId}</code>
                    </th>
                    <td data-label="Device">
                      <a href={`#review/assets/${rec.deviceId}`}>
                        <code>{rec.deviceId}</code>
                      </a>
                    </td>
                    <td data-label="Logged">{formatUtcDay(rec.loggedAtUtc)}</td>
                    <td data-label="Kind">{rec.kind}</td>
                    <td data-label="Status">Read-only · {rec.status}</td>
                    <td data-label="Summary">{rec.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
