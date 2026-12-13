import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Download, RefreshCw } from "lucide-react";
import { isLocalHistorianMode } from "./historian-client";
import {
  CHANGI_TERMINALS,
  TRANSPORT_MODALITIES,
  buildChangiExport,
  changiScenarios,
  evaluateChangiScenario,
  resolveChangiTerminal,
  resolveTransportMode,
  resolveTransportScenario,
  validateChangiExport,
  type ChangiTerminal,
  type LegGateResult,
  type TransportEvaluation,
  type TransportMode,
  type TransportScenarioId,
} from "./transport";

function isValidEvaluationPayload(payload: unknown): payload is TransportEvaluation {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  const p = payload as Record<string, unknown>;
  return (
    p.liveFeedConnected === false &&
    p.isRealEta === false &&
    p.isObservedPosition === false &&
    p.isThroughTrain === false &&
    p.liveEtaMinutes === null &&
    Array.isArray(p.legs) &&
    typeof p.badgeText === "string" &&
    typeof p.status === "string"
  );
}

function downloadChangiPack(evaluation: TransportEvaluation) {
  const pack = buildChangiExport(evaluation, new Date().toISOString());
  if (!validateChangiExport(pack).valid) return;
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(
    new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" }),
  );
  anchor.download = `newport-changi-${evaluation.mode}-${evaluation.scenarioId}-${evaluation.terminal}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1500);
}

function durationCell(leg: LegGateResult): string {
  if (leg.status === "fictional-pass" && leg.durationMinutes !== null) {
    return `Fictional ${leg.durationMinutes} min`;
  }
  if (leg.status === "cancelled") return "Cancelled (removed)";
  if (leg.status === "closed") return "Closed (blocked)";
  if (leg.status === "stale") return "Stale (withheld)";
  if (leg.status === "out-of-calendar") return "Outside service window";
  if (leg.status === "missing") return "Missing (not 0)";
  if (leg.status === "rejected") return "Rejected";
  return "Withheld (no feed)";
}

function freshnessCell(leg: LegGateResult): string {
  if (leg.status === "unconnected" || !leg.observedAtUtc) {
    return leg.maxAgeSeconds !== null
      ? `No source · gate ≤ ${leg.maxAgeSeconds} s`
      : "No source connected";
  }
  const agePart =
    leg.ageSeconds !== null && leg.maxAgeSeconds !== null
      ? `age ${leg.ageSeconds} s / limit ${leg.maxAgeSeconds} s`
      : leg.ageSeconds !== null
        ? `age ${leg.ageSeconds} s (static check)`
        : "clock rejected";
  return `${leg.source} · ${leg.observedAtSgt ?? leg.observedAtUtc} · ${agePart}`;
}

export function TravelGate({
  selected,
  zone,
  layer,
}: {
  selected?: string;
  zone?: string;
  layer?: string;
}) {
  const initialMode: TransportMode =
    selected === "rail" || selected === "road"
      ? selected
      : (changiScenarios.find((s) => s.id === selected)?.defaultMode ?? "rail");
  const initialScenario: TransportScenarioId =
    selected === "rail" || selected === "road"
      ? resolveTransportScenario(zone)
      : resolveTransportScenario(selected);
  const initialTerminal: ChangiTerminal =
    selected === "rail" || selected === "road"
      ? resolveChangiTerminal(layer)
      : resolveChangiTerminal(zone);

  const [mode, setMode] = useState<TransportMode>(initialMode);
  const [scenarioId, setScenarioId] = useState<TransportScenarioId>(initialScenario);
  const [terminal, setTerminal] = useState<ChangiTerminal>(initialTerminal);

  const localApi = isLocalHistorianMode();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    loading: boolean;
    failed: boolean;
    evaluation: TransportEvaluation | null;
    attempt: number;
  }>(() =>
    localApi
      ? { loading: true, failed: false, evaluation: null, attempt: 0 }
      : {
          loading: false,
          failed: false,
          evaluation: evaluateChangiScenario(initialMode, initialScenario, initialTerminal),
          attempt: 0,
        },
  );

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!localApi) {
      setState({
        loading: false,
        failed: false,
        evaluation: evaluateChangiScenario(mode, scenarioId, terminal),
        attempt,
      });
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    let active = true;
    // Clear prior evaluation while loading or on API loss so stale gates never masquerade as current.
    setState({ loading: true, failed: false, evaluation: null, attempt });
    const params = new URLSearchParams({ mode, scenario: scenarioId, terminal });
    fetch(`/api/v1/transport/changi?${params.toString()}`, {
      signal: controller.signal,
      redirect: "error",
      cache: "no-store",
    })
      .then((res) => {
        if (!res.ok) throw new Error(`Transport API returned ${res.status}`);
        return res.json();
      })
      .then((parsed: unknown) => {
        if (!active) return;
        if (!isValidEvaluationPayload(parsed)) {
          throw new Error("Transport API payload failed contract check");
        }
        setState({ loading: false, failed: false, evaluation: parsed, attempt });
      })
      .catch(() => {
        if (!active) return;
        setState({ loading: false, failed: true, evaluation: null, attempt });
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [localApi, mode, scenarioId, terminal, attempt]);

  const handleModeChange = (nextMode: TransportMode) => {
    setMode(nextMode);
    const meta = changiScenarios.find((s) => s.id === scenarioId);
    if (meta && !meta.appliesTo.includes(nextMode)) {
      setScenarioId("unconnected");
    }
  };

  const handleScenarioChange = (nextScenario: TransportScenarioId) => {
    setScenarioId(nextScenario);
    const meta = changiScenarios.find((s) => s.id === nextScenario);
    if (meta && !meta.appliesTo.includes(mode)) {
      setMode(meta.defaultMode);
    }
  };

  const ev = state.evaluation;

  return (
    <section className="trv-gate" aria-label="Changi leg completeness and freshness gate">
      <div className="trv-head">
        <div>
          <p className="kicker">Changi Airport · Leg completeness &amp; freshness gate</p>
          <h2>Newport → Changi Airport readiness</h2>
          <p className="muted">
            {localApi
              ? "Read-only local loopback API (/api/v1/transport/changi)"
              : "Offline study gate (zero network calls)"}{" "}
            · No live LTA/SMRT feed, no invented ETAs, no through trains, bus expansion deferred.
          </p>
        </div>
        <div className="trv-actions">
          {ev && (
            <button
              type="button"
              className="secondary"
              onClick={() => downloadChangiPack(ev)}
            >
              <Download size={15} /> Export readiness JSON
            </button>
          )}
          <a className="inline" href="#building/mrt/EW15/EW14">
            Building MRT 3D <ArrowUpRight size={15} />
          </a>
        </div>
      </div>

      <div className="trv-controls">
        <label>
          Corridor mode
          <select
            aria-label="Changi corridor mode"
            value={mode}
            onChange={(e) => handleModeChange(resolveTransportMode(e.target.value))}
          >
            <option value="rail">Rail · EW15 → EW4 transfer → CG2 (connection)</option>
            <option value="road">Road conditions · Newport → ECP → Changi</option>
          </select>
        </label>
        <label>
          Gate test scenario (fictional data)
          <select
            aria-label="Changi gate test scenario"
            value={scenarioId}
            onChange={(e) => handleScenarioChange(resolveTransportScenario(e.target.value))}
          >
            {changiScenarios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Changi terminal
          <select
            aria-label="Selected Changi terminal"
            value={terminal}
            onChange={(e) => setTerminal(resolveChangiTerminal(e.target.value))}
          >
            {CHANGI_TERMINALS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {state.failed && (
        <div className="trv-outage" role="alert">
          <p>
            <b>Local transport gate API unavailable.</b> Prior readiness outputs have been cleared
            rather than displaying stale data. Restart <code>npm start</code> or open the standalone
            offline HTML.
          </p>
          <button type="button" className="secondary" onClick={retry}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {state.loading && !ev && (
        <p className="muted" aria-live="polite">
          Checking local Changi transport gate…
        </p>
      )}

      {ev && (
        <>
          <div className="trv-verdict" data-trv-status={ev.status}>
            <div className="trv-verdict-top">
              <span className="trv-badge">{ev.badgeText}</span>
              <span className="muted">
                Evaluated {ev.evaluatedAtSgt} ({ev.evaluatedAtUtc}) · {ev.passedLegCount} /{" "}
                {ev.requiredLegCount} legs passed gate
              </span>
            </div>
            <div className="trv-kpis">
              <div className="trv-kpi">
                <span>Live journey ETA / traffic</span>
                <strong>Withheld · No live feed</strong>
                <small>
                  {ev.mode === "rail"
                    ? "EW15 → Changi is a connection at Tanah Merah (EW4), not a through train."
                    : "No permitted LTA road-condition dataset or live traffic feed connected."}
                </small>
              </div>
              <div className="trv-kpi">
                <span>
                  {ev.rehearsalMinutes !== null
                    ? "Fictional gate rehearsal total (NOT a real ETA)"
                    : "Door-to-terminal total"}
                </span>
                <strong>
                  {ev.rehearsalMinutes !== null
                    ? `Fictional ${ev.rehearsalMinutes} min · ${ev.terminal}`
                    : "Suppressed (null)"}
                </strong>
                <small>
                  {ev.breakdown
                    ? `Walk ${ev.breakdown.walkMinutes} min · Wait ${ev.breakdown.waitMinutes} min · Transfer ${ev.breakdown.transferMinutes} min · Travel ${ev.breakdown.travelMinutes} min. ${ev.breakdown.flightAllowanceNote}`
                    : "Unsupported totals are suppressed whenever any required leg is unconnected, cancelled, closed, stale or missing."}
                </small>
              </div>
            </div>
            <ul className="trv-reasons">
              {ev.suppressionReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            <p className="muted">
              <b>Next step:</b> {ev.nextAction}
            </p>
          </div>

          <table className="trv-table">
            <thead>
              <tr>
                <th scope="col">Required leg</th>
                <th scope="col">Component</th>
                <th scope="col">Modality</th>
                <th scope="col">Source &amp; freshness</th>
                <th scope="col">Gate status (text)</th>
                <th scope="col">Duration</th>
                <th scope="col">Notes</th>
              </tr>
            </thead>
            <tbody>
              {ev.legs.map((leg) => (
                <tr key={leg.id} data-leg-id={leg.id} data-leg-status={leg.status}>
                  <th scope="row">{leg.label}</th>
                  <td data-label="Component">{leg.component}</td>
                  <td data-label="Modality">
                    <code>{leg.modalityBadge}</code>
                  </td>
                  <td data-label="Source & freshness">{freshnessCell(leg)}</td>
                  <td data-label="Gate status">
                    <b>{leg.statusText}</b>
                  </td>
                  <td data-label="Duration">{durationCell(leg)}</td>
                  <td data-label="Notes">{leg.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <section className="trv-modalities" aria-label="Transport data modality distinctions">
        <h3>Data modality distinctions (kept strictly separate)</h3>
        <div className="trv-mod-grid">
          {TRANSPORT_MODALITIES.map((m) => (
            <div key={m.id} className="trv-mod-card" data-modality={m.id}>
              <code>{m.badge}</code>
              <b>{m.label}</b>
              <p>{m.description}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="trv-links">
        <a className="inline" href="#site/1839626476/EW14">
          Open EW15 timetable &amp; local GTFS ZIP import →
        </a>
        <a className="inline" href="#building/mrt/EW15/EW14">
          Open Building 3D MRT context →
        </a>
        <a className="inline" href="#site">
          All nearby stops →
        </a>
      </div>
    </section>
  );
}
