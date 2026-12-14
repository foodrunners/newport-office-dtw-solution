import { useMemo } from "react";
import { AlertTriangle, ArrowUpRight, RefreshCw } from "lucide-react";
import type { StudyControl } from "./building-trends";
import {
  investigateScenario,
  investigationPresets,
  type FanProofEntry,
  type ZoneComparisonEntry,
} from "./investigation";
import { useMaintenanceHistory } from "./local-clients";
import type { Zone } from "./services";

function shortProofTag(status: FanProofEntry["proofStatus"]): string {
  if (status === "command-without-proof" || status === "proof-without-command") return "MISMATCH";
  if (status === "missing") return "MISSING";
  if (status === "scheduled-off") return "INACTIVE";
  return "OK";
}

function shortZoneTag(status: ZoneComparisonEntry["status"]): string {
  if (status === "affected") return "AFFECTED";
  if (status === "missing") return "MISSING";
  if (status === "inactive") return "INACTIVE";
  return "OK";
}

function formatUtcDay(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

export function ZoneInvestigation({
  study,
  setStudy,
  zone,
}: StudyControl & { zone: Zone }) {
  const maint = useMaintenanceHistory();
  const activeMaint = maint.records ?? [];
  const report = useMemo(
    () => investigateScenario(study.scenario, study.minute, zone.id, activeMaint),
    [study.scenario, study.minute, zone.id, activeMaint],
  );
  const finding = report.findings[0];

  return (
    <section className="b-inv" aria-label="Level 8 operational investigation">
      <div className="between">
        <h2>L8 · Operational investigation</h2>
        <span className="b-inv-provenance">Simulated · Not live alarm</span>
      </div>
      <p className="muted">
        {report.scenarioName} · {report.sgt} SGT · Independent of airflow arrows &amp; live alarms · No
        dispatch or acknowledge
      </p>

      <fieldset className="b-inv-presets" aria-label="Investigation comparison presets">
        {investigationPresets.map((preset) => {
          const active = study.scenario === preset.scenario && study.minute === preset.minute;
          return (
            <button
              key={preset.id}
              type="button"
              data-inv-preset={preset.id}
              aria-pressed={active}
              title={preset.distinction}
              onClick={() => setStudy({ scenario: preset.scenario, minute: preset.minute })}
            >
              {preset.shortLabel}
            </button>
          );
        })}
      </fieldset>

      {finding && (
        <>
          <div
            className="b-inv-card"
            data-inv-category={finding.category}
            data-inv-scope={finding.scope}
          >
            <span className="b-inv-badge">{finding.badgeText}</span>
            <h3>{finding.title}</h3>
            <p className="b-inv-summary">{finding.summary}</p>
            <p className="b-inv-meta">
              <b>Scope:</b> {finding.scopeLabel}
            </p>
            {!report.focusZoneAffected && finding.affectedZones.length > 0 && (
              <p className="b-inv-focus-note">
                <b>Focus note:</b> Selected zone {zone.id} is outside the affected branch (
                {finding.affectedZones.join(", ")} affected).
              </p>
            )}
          </div>

          <section className="b-inv-fans" aria-label="Fan proof versus command echo">
            {report.fanProofSummary.map((fan) => (
              <div
                key={fan.ahuId}
                className="b-inv-fan-row"
                data-proof-status={fan.proofStatus}
              >
                <div>
                  <code>{fan.tag}</code> <small>({fan.zonesServed.join(", ")})</small>
                </div>
                <span>
                  REQ {fan.commandEcho} / RUN {fan.runProof}
                </span>
                <strong>{shortProofTag(fan.proofStatus)}</strong>
              </div>
            ))}
          </section>

          <section className="b-inv-zones" aria-label="Zone versus shared comparison">
            {report.zoneComparison.map((z) => (
              <div
                key={z.zoneId}
                className="b-inv-zone"
                data-inv-zone={z.zoneId}
                data-inv-zone-status={z.status}
              >
                <div className="between">
                  <b>
                    {z.zoneId} <small>{z.ahuTag}</small>
                  </b>
                  <strong>{shortZoneTag(z.status)}</strong>
                </div>
                <small>
                  {z.flow} · {z.co2}
                </small>
              </div>
            ))}
          </section>

          <nav className="b-inv-links" aria-label="Follow exception through evidence, trend and equipment">
            <a className="inline" href={finding.links.building3d}>
              Inspect {finding.primaryDeviceId} in 3D
            </a>
            <a className="inline" href={finding.links.serviceRegister}>
              {finding.primaryDeviceId} · Register
            </a>
            <a className="inline" href={finding.links.simulationTrend}>
              Open {finding.trendMetric} trend
            </a>
            <a className="inline" href={finding.links.evidenceQuality}>
              Reading quality
            </a>
          </nav>

          <details className="b-inv-maint">
            <summary>
              Read-only synthetic maintenance (
              {maint.failed ? "unavailable" : maint.records === null ? "checking…" : finding.maintenance.length}
              )
            </summary>
            <p className="muted">
              {maint.mode === "local-api"
                ? "Local API · synthetic study log"
                : "Offline synthetic study log"}{" "}
              · read-only reference, never auto-dispatched or acknowledged.
            </p>
            {maint.failed ? (
              <div className="b-hist-alert" role="alert">
                <AlertTriangle size={16} />
                <div>
                  <b>Maintenance log API unavailable.</b>
                  <p>Check the local read-only server. No fallback records are fabricated.</p>
                  <button type="button" className="secondary" onClick={maint.retry}>
                    <RefreshCw size={14} /> Retry
                  </button>
                </div>
              </div>
            ) : maint.records === null ? (
              <p className="muted" aria-live="polite">
                Checking local read-only synthetic maintenance log…
              </p>
            ) : finding.maintenance.length ? (
              <ul>
                {finding.maintenance.map((rec) => (
                  <li key={rec.recordId}>
                    <div>
                      <code>{rec.recordId}</code> · <code>{rec.deviceId}</code> ·{" "}
                      <span>{formatUtcDay(rec.loggedAtUtc)}</span>
                    </div>
                    <p>{rec.summary}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No synthetic study record linked to this device.</p>
            )}
          </details>

          <div className="between b-detail">
            <span>{report.outageVsInactivity.label}</span>
            <a className="inline" href={finding.links.drilldown}>
              Investigation drill-down <ArrowUpRight size={15} />
            </a>
          </div>
        </>
      )}
    </section>
  );
}
