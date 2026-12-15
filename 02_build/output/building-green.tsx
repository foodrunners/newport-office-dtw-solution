import { useState } from "react";
import { AlertTriangle, ArrowUpRight, Download, RefreshCw } from "lucide-react";
import {
  greenMarkIndicators,
  greenMarkProbes,
  resolveGreenMarkIndicator,
  type GreenMarkIndicatorId,
  type GreenMarkProbeId,
} from "./green-mark";
import {
  downloadGreenMarkReadinessPack as downloadReadinessPack,
  useGreenMarkEvaluation,
} from "./local-clients";

export function SelectedGreenIndicator() {
  const [indicatorId, setIndicatorId] = useState<GreenMarkIndicatorId>("iaq");
  const [probeId, setProbeId] = useState<GreenMarkProbeId>("unconnected");
  const exportScopeKey = `${indicatorId}:${probeId}`;
  const [exportFailure, setExportFailure] = useState<{ key: string; message: string } | null>(null);
  const exportError = exportFailure?.key === exportScopeKey ? exportFailure.message : "";
  const { mode, loading, failed, evaluation, retry } = useGreenMarkEvaluation(indicatorId, probeId);
  const ind = evaluation?.indicator ?? resolveGreenMarkIndicator(indicatorId);

  return (
    <section className="b-gm-selected" aria-label="Green Mark indicator readiness">
      <div className="between">
        <h2>Green Mark · Selected indicator</h2>
        <span className="b-gm-pill">No certification claim</span>
      </div>
      <p className="muted">
        {ind.layer} · {mode === "local-api" ? "Local API · readiness gate" : "Offline readiness gate"}{" "}
        · Owner: {ind.proposedOwner} · Not whole-building verification
      </p>

      <div className="b-gm-controls">
        <select
          aria-label="Selected Green Mark indicator"
          value={indicatorId}
          onChange={(e) => {
            setIndicatorId(e.target.value as GreenMarkIndicatorId);
          }}
        >
          {greenMarkIndicators.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} ({item.layer})
            </option>
          ))}
        </select>
        <select
          aria-label="Green Mark evidence test"
          value={probeId}
          onChange={(e) => {
            setProbeId(e.target.value as GreenMarkProbeId);
          }}
        >
          {greenMarkProbes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      {failed ? (
        <div className="b-hist-alert" role="alert">
          <AlertTriangle size={16} />
          <div>
            <b>Green Mark API unavailable.</b>
            <p>Check the local read-only server. Prior readiness outputs have been cleared.</p>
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
        </div>
      ) : loading || !evaluation ? (
        <p className="muted" aria-live="polite">
          Checking local Green Mark readiness gate…
        </p>
      ) : (
        <div className="b-gm-card" data-gm-status={evaluation.status}>
          <span className="b-inv-badge">{evaluation.badgeText}</span>
          <h3>{ind.name}</h3>
          <p className="b-gm-meta">
            <b>Coverage:</b> {evaluation.scopedCoverage.coverageRatio} ·{" "}
            {evaluation.scopedCoverage.scopeLabel}
          </p>
          <p className="b-gm-meta">
            <b>Sources:</b> {ind.proposedSources.join("; ")}
          </p>
          <ul className="b-gm-reasons">
            {evaluation.rejectionReasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="b-gm-actions">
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
          <Download size={14} /> Export readiness JSON
        </button>
        <a className="inline" href={`#green/${indicatorId}/${probeId}`}>
          Drill into metric &amp; coverage <ArrowUpRight size={15} />
        </a>
      </div>
      {exportError && (
        <div className="b-hist-alert" role="alert">
          <AlertTriangle size={16} />
          <div>{exportError}</div>
        </div>
      )}
    </section>
  );
}
