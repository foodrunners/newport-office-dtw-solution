import { useEffect, useState } from "react";
import { AlertTriangle, ArrowLeft, Download, RefreshCw } from "lucide-react";
import {
  compareReads,
  DATASET_REVISION,
  defaultPeerPoint,
  formatSgt,
  formatValue,
  historianMappings,
  historianPath,
  historianScenarios,
  isValidHistorianRead,
  mappingByPoint,
  pointContext,
  SCENARIO_BASE_MS,
  scenarioById,
  stateLabel,
  type HistorianRead,
  type HistorianScenarioId,
} from "./historian";
import { useHistorianReads } from "./historian-client";
import { downloadTextFile } from "./local-clients";
import type { Selection } from "./review";
import { safeSeriesBounds } from "./trends";

function resolveScenario(raw?: string): HistorianScenarioId {
  return raw && scenarioById.has(raw as HistorianScenarioId) ? (raw as HistorianScenarioId) : "recovery";
}

function resolvePoint(raw?: string): string {
  return raw && mappingByPoint.has(raw) ? raw : "L08-IAQ.CO2";
}

function resolveCheckpoint(scenarioId: HistorianScenarioId, raw?: string): string {
  const meta = scenarioById.get(scenarioId) ?? historianScenarios[0];
  if (raw && meta.checkpoints.some((c) => c.id === raw)) return raw;
  return meta.checkpoints.find((c) => c.at === meta.defaultAt)?.id ?? meta.checkpoints[0].id;
}

function DrillChart({
  primary,
  peer,
  sameUnits,
}: {
  primary: HistorianRead;
  peer: HistorianRead | null;
  sameUnits: boolean;
}) {
  const all = sameUnits && peer ? [...primary.series, ...peer.series] : primary.series;
  const values = all
    .filter((b) => b.state === "accepted" && typeof b.value === "number")
    .map((b) => b.value as number);
  const unit = primary.current.unit;
  const tick = unit === "ppm" || unit === "L/s" ? 50 : 1;
  const { lo, hi } = safeSeriesBounds(values, tick);
  const startMs = SCENARIO_BASE_MS;
  const endMs = SCENARIO_BASE_MS + 240_000;
  const x = (ms: number) => 56 + (520 * Math.max(0, Math.min(endMs - startMs, ms - startMs))) / (endMs - startMs);
  const y = (v: number) => 122 - (94 * (v - lo)) / (hi - lo);
  const primaryD = historianPath(primary.series, x, y);
  const peerD = sameUnits && peer ? historianPath(peer.series, x, y) : "";
  const evalX = x(primary.evaluatedAt);

  return (
    <svg
      className="hist-drill-svg"
      viewBox="0 0 600 150"
      role="img"
      aria-label={`Historian timeline for ${primary.current.pointId} (${stateLabel(primary.current.state)})`}
    >
      {[lo, (lo + hi) / 2, hi].map((n) => (
        <g key={n}>
          <text x={48} y={y(n) + 4} textAnchor="end">
            {Number.isInteger(n) ? n : n.toFixed(1)}
          </text>
          <line x1={56} x2={576} y1={y(n)} y2={y(n)} stroke="#d7e4e8" />
        </g>
      ))}
      {[0, 60, 120, 180, 240].map((sec) => {
        const tx = x(startMs + sec * 1000);
        return (
          <g key={sec}>
            <line x1={tx} x2={tx} y1={22} y2={124} stroke="#e7eff1" />
            <text x={tx} y={142} textAnchor={sec === 0 ? "start" : sec === 240 ? "end" : "middle"}>
              {`09:0${sec / 60} SGT`}
            </text>
          </g>
        );
      })}
      {peerD && (
        <path d={peerD} fill="none" stroke="#6b8591" strokeWidth="2" strokeDasharray="5 4" />
      )}
      {primaryD && (
        <path d={primaryD} fill="none" stroke="#00756d" strokeWidth="2.8" strokeLinejoin="round" />
      )}
      {primary.series.map((b) => {
        const cx = x(Date.parse(b.observedAt));
        if (b.state !== "accepted" || typeof b.value !== "number") {
          return (
            <g key={b.observedAt}>
              <line x1={cx} x2={cx} y1={22} y2={124} stroke="#9c4221" strokeDasharray="4 3" strokeWidth="1.6" />
              <rect x={cx - 5.5} y={67} width={11} height={11} fill="#fff6ee" stroke="#9c4221" strokeWidth="2" />
            </g>
          );
        }
        const cy = y(b.value);
        return (
          <g key={b.observedAt}>
            {b.late && <circle cx={cx} cy={cy} r="9" fill="none" stroke="#8a5a19" strokeWidth="1.6" strokeDasharray="3 2" />}
            <circle cx={cx} cy={cy} r="5" fill="#00756d" stroke="white" strokeWidth="2" />
          </g>
        );
      })}
      <line x1={evalX} x2={evalX} y1={16} y2={126} stroke="#112936" strokeDasharray="3 2" strokeWidth="1.5" />
    </svg>
  );
}

function saveSyntheticJson(scenario: string, read: HistorianRead): boolean {
  if (!isValidHistorianRead(read, read.current.pointId)) return false;
  return downloadTextFile(
    `newport-historian-${scenario}-${read.current.pointId}.json`,
    JSON.stringify(read, null, 2),
    "application/json",
  );
}

export function HistorianDrilldown({ selected, zone, layer }: Selection) {
  const [scenario, setScenario] = useState<HistorianScenarioId>(() => resolveScenario(selected));
  const [pointId, setPointId] = useState<string>(() => resolvePoint(zone));
  const [peerId, setPeerId] = useState<string>(() => defaultPeerPoint(resolvePoint(zone)));
  const [checkpointId, setCheckpointId] = useState<string>(() => resolveCheckpoint(resolveScenario(selected), layer));
  const [exportFailure, setExportFailure] = useState<{ key: string; message: string } | null>(null);

  useEffect(() => {
    const nextScenario = resolveScenario(selected);
    const nextPoint = resolvePoint(zone);
    setScenario(nextScenario);
    setPointId(nextPoint);
    setPeerId((prev) => (prev === nextPoint ? defaultPeerPoint(nextPoint) : prev));
    setCheckpointId(resolveCheckpoint(nextScenario, layer));
  }, [selected, zone, layer]);

  const meta = scenarioById.get(scenario) ?? historianScenarios[0];
  const checkpoint = meta.checkpoints.find((c) => c.id === checkpointId) ?? meta.checkpoints[0];
  const exportScopeKey = `${scenario}:${pointId}:${peerId}:${checkpoint.id}`;
  const exportError = exportFailure?.key === exportScopeKey ? exportFailure.message : "";
  const { mode, loading, failed, primary, peer, retry } = useHistorianReads(
    scenario,
    pointId,
    peerId,
    checkpoint.at,
  );
  const ctx = pointContext(pointId);
  const cmp = primary && peer ? compareReads(primary, peer) : null;

  return (
    <section className="hist-drill">
      <div className="register-head">
        <div>
          <p className="kicker">Synthetic iBMS historian · Read-only</p>
          <h1>
            {pointId} · {meta.name}
          </h1>
          <p className="muted">
            {mode === "local-api" ? "Local API · persisted synthetic store" : "Offline synthetic store"} · Dataset{" "}
            <code>{DATASET_REVISION}</code> · Not live telemetry or simulation.
          </p>
        </div>
        <div className="hist-drill-actions">
          <button
            type="button"
            className="secondary"
            disabled={!primary || failed}
            onClick={() => {
              if (!primary) return;
              setExportFailure(
                saveSyntheticJson(scenario, primary)
                  ? null
                  : {
                      key: exportScopeKey,
                      message: "Export failed validation or browser download was blocked.",
                    },
              );
            }}
          >
            <Download size={15} /> Export synthetic JSON
          </button>
          <a className="secondary" href={`#building/8/${ctx.layer}/${ctx.zoneId}/${ctx.deviceId}`}>
            <ArrowLeft size={15} /> Back to Building
          </a>
        </div>
      </div>

      {exportError && (
        <div className="alert" role="alert">
          {exportError}
        </div>
      )}

      <div className="hist-drill-bar">
        <label>
          Scenario
          <select
            aria-label="Historian scenario"
            value={scenario}
            onChange={(e) => {
              const next = e.target.value as HistorianScenarioId;
              const nextCp = resolveCheckpoint(next);
              setScenario(next);
              setCheckpointId(nextCp);
              location.hash = `review/historian/${next}/${pointId}/${nextCp}`;
            }}
          >
            {historianScenarios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Proposed point
          <select
            aria-label="Proposed point"
            value={pointId}
            onChange={(e) => {
              const nextPoint = e.target.value;
              setPointId(nextPoint);
              setPeerId((prev) => (prev === nextPoint ? defaultPeerPoint(nextPoint) : prev));
              location.hash = `review/historian/${scenario}/${nextPoint}/${checkpoint.id}`;
            }}
          >
            {historianMappings.map((m) => (
              <option key={m.pointId} value={m.pointId}>
                {m.pointId} ({m.unit} · {m.scope})
              </option>
            ))}
          </select>
        </label>
        <label>
          Compare point
          <select
            aria-label="Compare point"
            value={peerId}
            onChange={(e) => setPeerId(e.target.value)}
          >
            {historianMappings.map((m) => (
              <option key={m.pointId} value={m.pointId} disabled={m.pointId === pointId}>
                {m.pointId} ({m.unit} · {m.scope})
              </option>
            ))}
          </select>
        </label>
        <label>
          Deterministic clock
          <select
            aria-label="Deterministic clock"
            value={checkpoint.id}
            onChange={(e) => {
              const nextCp = e.target.value;
              setCheckpointId(nextCp);
              location.hash = `review/historian/${scenario}/${pointId}/${nextCp}`;
            }}
          >
            {meta.checkpoints.map((cp) => (
              <option key={cp.id} value={cp.id}>
                {cp.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {failed ? (
        <div className="b-hist-alert" role="alert">
          <AlertTriangle size={18} />
          <div>
            <b>Historian API unavailable.</b>
            <p>The read-only loopback historian endpoint could not be reached. No fallback value is shown.</p>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setExportFailure(null);
                retry();
              }}
            >
              <RefreshCw size={15} /> Retry
            </button>
          </div>
        </div>
      ) : loading || !primary ? (
        <p className="muted" aria-live="polite">
          Loading synthetic historian record…
        </p>
      ) : (
        <>
          <div className="hist-drill-summary">
            <div className="hist-panel" data-historian-state={primary.current.state}>
              <p className="kicker">Current status at {formatSgt(primary.evaluatedAt)}</p>
              <strong>
                {primary.current.state === "accepted" && primary.current.value !== null
                  ? formatValue(primary.current.value, primary.current.unit)
                  : `Withheld · ${stateLabel(primary.current.state)}`}
              </strong>
              <p>{checkpoint.note}</p>
              <p className="muted">
                Source <code>{primary.current.source}</code> · Tag <code>{primary.current.nativeTag}</code> · Mapping{" "}
                <code>{primary.current.mappingRevision}</code> · Freshness limit{" "}
                {Math.round(primary.current.maxAgeMs / 1000)} s
              </p>
              <p className="muted">
                Observed UTC: <code>{primary.current.observedAt ?? "—"}</code> · Receipt UTC:{" "}
                <code>
                  {primary.current.receivedAt !== null
                    ? new Date(primary.current.receivedAt).toISOString()
                    : "—"}
                </code>
              </p>
            </div>
            {cmp && peer && (
              <div className="hist-panel" data-historian-compare={cmp.reason}>
                <p className="kicker">Zone / point comparison</p>
                <strong>
                  {cmp.comparable && cmp.delta !== null && cmp.unit
                    ? `${cmp.delta > 0 ? "+" : ""}${formatValue(cmp.delta, cmp.unit)}`
                    : cmp.reason === "incompatible-units"
                      ? "Incompatible units"
                      : `Comparison withheld (${cmp.reason.replaceAll("-", " ")})`}
                </strong>
                <p>
                  {primary.current.pointId} vs {peer.current.pointId} ({peer.current.scope || "—"})
                </p>
                <p className="muted">
                  Peer status:{" "}
                  {peer.current.state === "accepted" && peer.current.value !== null
                    ? `${formatValue(peer.current.value, peer.current.unit)} (accepted)`
                    : `Withheld · ${stateLabel(peer.current.state)}`}
                  . Missing or invalid points never substitute zero.
                </p>
              </div>
            )}
          </div>

          {(() => {
            const sameUnits = Boolean(
              peer && primary.mapping?.unit && primary.mapping.unit === peer.mapping?.unit,
            );
            return (
              <>
                <DrillChart primary={primary} peer={peer} sameUnits={sameUnits} />
                <div className="hist-drill-legend">
                  <span>
                    <i className="solid" aria-hidden="true" /> {primary.current.pointId}
                  </span>
                  {sameUnits && peer && (
                    <span>
                      <i className="dashed" aria-hidden="true" /> {peer.current.pointId}
                    </span>
                  )}
                  <span>
                    <i className="gap" aria-hidden="true" /> Gap / withheld
                  </span>
                  <span>
                    <i className="late" aria-hidden="true" /> Late arrival
                  </span>
                  <span>
                    <i className="clock" aria-hidden="true" /> Clock ({formatSgt(primary.evaluatedAt)})
                  </span>
                </div>
              </>
            );
          })()}

          <h2>Resolved timeline audit ({primary.summary.totalBuckets} buckets)</h2>
          <p className="muted">
            Accepted: {primary.summary.accepted} · Missing: {primary.summary.missing} · Conflict:{" "}
            {primary.summary.conflict} · Invalid: {primary.summary.invalid} · Late arrivals: {primary.summary.late} ·
            Deduplicated: {primary.summary.deduplicated} · Quarantined: {primary.summary.quarantined}
          </p>
          <table aria-label={`Resolved timeline audit for ${primary.current.pointId}`}>
            <thead>
              <tr>
                <th scope="col">Observed (SGT / UTC)</th>
                <th scope="col">Earliest receipt</th>
                <th scope="col">State & quality</th>
                <th scope="col">Value</th>
                <th scope="col">Provenance & notes</th>
              </tr>
            </thead>
            <tbody>
              {primary.series.map((b) => (
                <tr key={b.observedAt}>
                  <th scope="row">
                    {formatSgt(b.observedAt)}
                    <br />
                    <small>{b.observedAt}</small>
                  </th>
                  <td data-label="Earliest receipt">
                    {formatSgt(b.receivedAt)} ({b.delayMs >= 0 ? "+" : ""}
                    {Math.round(b.delayMs / 1000)} s){b.late ? " · Late" : ""}
                  </td>
                  <td data-label="State & quality">
                    {stateLabel(b.state)} ({b.quality})
                  </td>
                  <td data-label="Value">
                    {b.state === "accepted" && b.value !== null ? formatValue(b.value, b.unit) : "Withheld"}
                  </td>
                  <td data-label="Provenance & notes">
                    rev {b.revisions.join(", ")} · {b.arrivalCount} arrival{b.arrivalCount === 1 ? "" : "s"}
                    {b.reason ? ` · ${b.reason}` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <details className="hist-arrivals">
            <summary>Ingress arrival order ({primary.arrivals.length} records received by {formatSgt(primary.evaluatedAt)})</summary>
            <ol>
              {(() => {
                const seen = new Map<string, number>();
                return primary.arrivals.map((a) => {
                  const base = `${a.receivedAt}-${a.observedAt ?? "none"}-${a.revision ?? 0}-${a.outcome}-${a.quality ?? "none"}-${a.reason ?? "ok"}`;
                  const count = (seen.get(base) ?? 0) + 1;
                  seen.set(base, count);
                  return (
                    <li key={`${base}-${count}`}>
                      Received <code>{new Date(a.receivedAt).toISOString()}</code> → Observed{" "}
                      <code>{a.observedAt ?? "—"}</code> · outcome <b>{a.outcome}</b>
                      {a.quality ? ` (${a.quality})` : ""}
                      {a.revision !== null ? ` · rev ${a.revision}` : ""}
                      {a.reason ? ` · ${a.reason}` : ""}
                    </li>
                  );
                });
              })()}
            </ol>
          </details>

          <div className="hist-links">
            <a className="inline" href={`#review/assets/${ctx.deviceId}/${ctx.zoneId}/${ctx.layer}`}>
              Inspect {ctx.deviceId} in Service register →
            </a>
            <a className="inline" href="#review/data">
              Open Reading quality contract →
            </a>
          </div>
        </>
      )}
    </section>
  );
}
