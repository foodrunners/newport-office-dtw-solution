import { useMemo, useState } from "react";
import { ArrowUpRight, Download } from "lucide-react";
import {
  buildGreenMarkExport,
  evaluateGreenMarkEvidence,
  greenMarkIndicators,
  greenMarkProbes,
  validateGreenMarkExport,
  type GreenMarkIndicatorId,
  type GreenMarkProbeId,
} from "./green-mark";

function downloadReadinessPack(indicatorId: GreenMarkIndicatorId, probeId: GreenMarkProbeId) {
  const evaluation = evaluateGreenMarkEvidence(indicatorId, probeId);
  const pack = buildGreenMarkExport(evaluation, new Date().toISOString());
  if (!validateGreenMarkExport(pack).valid) return;
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(
    new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" }),
  );
  anchor.download = `newport-green-mark-${indicatorId}-${probeId}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1500);
}

export function SelectedGreenIndicator() {
  const [indicatorId, setIndicatorId] = useState<GreenMarkIndicatorId>("iaq");
  const [probeId, setProbeId] = useState<GreenMarkProbeId>("unconnected");
  const evaluation = useMemo(
    () => evaluateGreenMarkEvidence(indicatorId, probeId),
    [indicatorId, probeId],
  );
  const ind = evaluation.indicator;

  return (
    <section className="b-gm-selected" aria-label="Selected Green Mark indicator">
      <div className="between">
        <h2>Green Mark · Selected indicator</h2>
        <span className="b-gm-pill">No certification claim</span>
      </div>
      <p className="muted">
        {ind.layer} · Owner: {ind.proposedOwner} · Not whole-building verification
      </p>

      <div className="b-gm-controls">
        <select
          aria-label="Selected Green Mark indicator"
          value={indicatorId}
          onChange={(e) => setIndicatorId(e.target.value as GreenMarkIndicatorId)}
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
          onChange={(e) => setProbeId(e.target.value as GreenMarkProbeId)}
        >
          {greenMarkProbes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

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

      <div className="b-gm-actions">
        <button
          type="button"
          className="secondary"
          onClick={() => downloadReadinessPack(indicatorId, probeId)}
        >
          <Download size={14} /> Export readiness JSON
        </button>
        <a className="inline" href={`#green/${indicatorId}/${probeId}`}>
          Drill into metric &amp; coverage <ArrowUpRight size={15} />
        </a>
      </div>
    </section>
  );
}
