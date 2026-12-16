import { useState } from "react";
import { AlertTriangle, ArrowUpRight, RefreshCw } from "lucide-react";
import {
  compareReads,
  formatSgt,
  formatValue,
  historianPath,
  historianScenarios,
  SCENARIO_BASE_MS,
  scenarioById,
  stateLabel,
  zonePeerPoint,
  zonePrimaryPoint,
  type HistorianRead,
  type HistorianScenarioId,
} from "./historian";
import { useHistorianReads } from "./historian-client";
import type { Zone } from "./services";
import { safeSeriesBounds } from "./trends";

function defaultCheckpointFor(scenarioId: HistorianScenarioId): string {
  const meta = scenarioById.get(scenarioId) ?? historianScenarios[0];
  return meta.checkpoints.find((c) => c.at === meta.defaultAt)?.id ?? meta.checkpoints[0].id;
}

function HistorianChart({
  primary,
  peer,
  comparableUnit,
}: {
  primary: HistorianRead;
  peer: HistorianRead | null;
  comparableUnit: boolean;
}) {
  const allSeries = comparableUnit && peer ? [...primary.series, ...peer.series] : primary.series;
  const nums = allSeries
    .filter((b) => b.state === "accepted" && typeof b.value === "number")
    .map((b) => b.value as number);
  const unit = primary.current.unit;
  const tick = unit === "ppm" || unit === "L/s" ? 50 : 1;
  const { lo, hi } = safeSeriesBounds(nums, tick);
  const startMs = SCENARIO_BASE_MS;
  const endMs = SCENARIO_BASE_MS + 240_000;
  const x = (ms: number) => 46 + (296 * Math.max(0, Math.min(endMs - startMs, ms - startMs))) / (endMs - startMs);
  const y = (v: number) => 56 - (44 * (v - lo)) / (hi - lo);
  const primaryD = historianPath(primary.series, x, y);
  const peerD = comparableUnit && peer ? historianPath(peer.series, x, y) : "";
  const evalX = x(primary.evaluatedAt);

  return (
    <svg
      className="b-hist-svg"
      data-historian-chart={primary.current.pointId}
      viewBox="0 0 354 72"
      role="img"
      aria-label={`${primary.current.pointId} synthetic historian timeline (${stateLabel(primary.current.state)})`}
    >
      {[lo, hi].map((n) => (
        <g key={n}>
          <text x={39} y={y(n) + 4} textAnchor="end">
            {n}
          </text>
          <line x1={46} x2={342} y1={y(n)} y2={y(n)} stroke="#d7e4e8" />
        </g>
      ))}
      {[0, 60, 120, 180, 240].map((sec) => {
        const tx = x(startMs + sec * 1000);
        return (
          <g key={sec}>
            <line x1={tx} x2={tx} y1={10} y2={58} stroke="#e4ecef" />
            <text x={tx} y={69} textAnchor={sec === 0 ? "start" : sec === 240 ? "end" : "middle"}>
              {`09:0${sec / 60}`}
            </text>
          </g>
        );
      })}
      {peerD && (
        <path
          className="b-hist-peer"
          d={peerD}
          fill="none"
          stroke="#6b8591"
          strokeWidth="1.6"
          strokeDasharray="4 3"
        />
      )}
      {primaryD && (
        <path
          className="b-hist-line"
          d={primaryD}
          fill="none"
          stroke="#00756d"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
      )}
      {primary.series.map((b) => {
        const cx = x(Date.parse(b.observedAt));
        if (b.state !== "accepted" || typeof b.value !== "number") {
          return (
            <g key={b.observedAt} data-bucket-state={b.state}>
              <line x1={cx} x2={cx} y1={10} y2={58} stroke="#9c4221" strokeDasharray="3 2" strokeWidth="1.4" />
              <rect
                x={cx - 4.5}
                y={29.5}
                width={9}
                height={9}
                fill="#fff6ee"
                stroke="#9c4221"
                strokeWidth="1.8"
              />
            </g>
          );
        }
        const cy = y(b.value);
        return (
          <g key={b.observedAt} data-bucket-state="accepted">
            {b.late && <circle cx={cx} cy={cy} r="7" fill="none" stroke="#8a5a19" strokeWidth="1.4" strokeDasharray="2 2" />}
            <circle cx={cx} cy={cy} r="4.2" fill="#00756d" stroke="white" strokeWidth="1.6" />
          </g>
        );
      })}
      <line x1={evalX} x2={evalX} y1={6} y2={60} stroke="#112936" strokeDasharray="2 2" strokeWidth="1.3" />
    </svg>
  );
}

function compareSummary(primary: HistorianRead, peer: HistorianRead): string {
  const cmp = compareReads(primary, peer);
  if (cmp.comparable && cmp.delta !== null && cmp.unit) {
    const sign = cmp.delta > 0 ? "+" : "";
    return `vs ${cmp.peerPointId}: ${sign}${formatValue(cmp.delta, cmp.unit)}`;
  }
  if (cmp.reason === "incompatible-units") {
    return `vs ${cmp.peerPointId}: Incompatible units`;
  }
  return `vs ${cmp.peerPointId}: Comparison withheld (${cmp.reason.replaceAll("-", " ")})`;
}

export function ZoneHistorian({ zone, deviceId }: { zone: Zone; deviceId?: string }) {
  const [scenario, setScenario] = useState<HistorianScenarioId>("recovery");
  const [checkpointId, setCheckpointId] = useState<string>(() => defaultCheckpointFor("recovery"));
  const meta = scenarioById.get(scenario) ?? historianScenarios[0];
  const checkpoint = meta.checkpoints.find((c) => c.id === checkpointId) ?? meta.checkpoints[0];
  const vavFocus = zone.id === "SE" && deviceId === "VAV-SE";
  const primaryPointId = vavFocus ? "VAV-SE.FLOW" : zonePrimaryPoint[zone.id];
  const peerPointId = vavFocus ? "L08-IAQ.CO2" : zonePeerPoint[zone.id];

  const { mode, loading, failed, primary, peer, retry } = useHistorianReads(
    scenario,
    primaryPointId,
    peerPointId,
    checkpoint.at,
  );
  const comparableUnit = Boolean(
    peer && primary?.mapping?.unit && primary.mapping.unit === peer.mapping?.unit,
  );

  return (
    <section className="b-hist" aria-label="Level 8 synthetic historian">
      <div className="between">
        <h2>L8 · {zone.id} historian</h2>
        <span className="b-hist-badge">Synthetic fixture</span>
      </div>
      <p className="muted">
        {mode === "local-api" ? "Local API · read-only store" : "Offline synthetic store"} · Not live telemetry
      </p>
      <div className="b-hist-controls">
        <select
          aria-label="Historian scenario"
          value={scenario}
          onChange={(e) => {
            const next = e.target.value as HistorianScenarioId;
            setScenario(next);
            setCheckpointId(defaultCheckpointFor(next));
          }}
        >
          {historianScenarios.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Historian clock"
          value={checkpoint.id}
          onChange={(e) => setCheckpointId(e.target.value)}
        >
          {meta.checkpoints.map((cp) => (
            <option key={cp.id} value={cp.id}>
              {cp.label}
            </option>
          ))}
        </select>
      </div>

      {failed ? (
        <div className="b-hist-alert" role="alert">
          <AlertTriangle size={16} />
          <div>
            <b>Historian API unavailable.</b>
            <p>Check the local read-only server. No fallback or simulated reading is shown.</p>
            <button type="button" className="secondary" onClick={retry}>
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        </div>
      ) : loading || !primary ? (
        <p className="muted" aria-live="polite">Checking synthetic historian…</p>
      ) : (
        <>
          <div className="b-hist-card" data-historian-state={primary.current.state}>
            <div className="between">
              <code>{primary.current.pointId}</code>
              <strong>
                {primary.current.state === "accepted" && primary.current.value !== null
                  ? formatValue(primary.current.value, primary.current.unit)
                  : `Withheld · ${stateLabel(primary.current.state)}`}
              </strong>
            </div>
            <p className="b-hist-meta">
              {primary.current.source} · {primary.current.mappingRevision} · tag{" "}
              <code>{primary.current.nativeTag}</code>
            </p>
            <p className="b-hist-meta">
              Obs: {primary.current.observedAt !== null ? formatSgt(primary.current.observedAt) : "—"} · Rcpt:{" "}
              {primary.current.receivedAt !== null ? formatSgt(primary.current.receivedAt) : "—"} · Age:{" "}
              {primary.current.ageMs !== null ? `${Math.round(primary.current.ageMs / 1000)} s` : "—"} /{" "}
              {Math.round(primary.current.maxAgeMs / 1000)} s
            </p>
            <p className="b-hist-note">{checkpoint.note}</p>
          </div>

          <HistorianChart
            primary={primary}
            peer={peer}
            comparableUnit={comparableUnit}
          />

          <div className="b-hist-legend">
            <span>
              <i className="solid" aria-hidden="true" /> {primaryPointId}
            </span>
            {comparableUnit && (
              <span>
                <i className="dashed" aria-hidden="true" /> {peerPointId}
              </span>
            )}
            <span>
              <i className="gap" aria-hidden="true" /> Gap / withheld
            </span>
          </div>

          {peer && (
            <p className="b-hist-compare" data-historian-compare={primary.current.state}>
              {compareSummary(primary, peer)}
            </p>
          )}
        </>
      )}

      <div className="between b-detail">
        <span>{primary ? `${primary.summary.totalBuckets} buckets · ${primary.summary.late} late` : "Read-only"}</span>
        <a className="inline" href={`#review/historian/${scenario}/${primaryPointId}/${checkpoint.id}`}>
          Historian drill-down <ArrowUpRight size={15} />
        </a>
      </div>
    </section>
  );
}
