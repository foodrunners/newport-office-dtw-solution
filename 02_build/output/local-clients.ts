import { useCallback, useEffect, useState } from "react";
import {
  buildGreenMarkExport,
  evaluateGreenMarkEvidence,
  isValidGreenMarkEvaluation,
  validateGreenMarkExport,
  type GreenMarkEvaluation,
  type GreenMarkIndicatorId,
  type GreenMarkProbeId,
} from "./green-mark";
import { isLocalHistorianMode } from "./historian-client";
import { buildBimGisSummary, isValidBimGisSummary, type BimGisSummary } from "./ifc-crosswalk";
import {
  defaultMaintenanceHistory,
  isValidMaintenancePayload,
  type SyntheticMaintenanceRecord,
} from "./investigation";
import { register } from "./register";
import {
  evaluateChangiScenario,
  isValidTransportEvaluation,
  type ChangiTerminal,
  type TransportEvaluation,
  type TransportMode,
  type TransportScenarioId,
} from "./transport";

const EXPECTED_REGISTER_JSON = JSON.stringify(register);

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
  bom = false,
): boolean {
  try {
    const parts = bom ? ["\uFEFF", content] : [content];
    const url = URL.createObjectURL(new Blob(parts, { type: mimeType }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch {
    return false;
  }
}

export function downloadGreenMarkReadinessPack(evaluation: GreenMarkEvaluation): boolean {
  const pack = buildGreenMarkExport(evaluation, new Date().toISOString());
  if (!validateGreenMarkExport(pack).valid) return false;
  return downloadTextFile(
    `newport-green-mark-${evaluation.indicator.id}-${evaluation.probeId}.json`,
    JSON.stringify(pack, null, 2),
    "application/json",
  );
}

export type GreenMarkClientState = Readonly<{
  mode: "local-api" | "offline";
  loading: boolean;
  failed: boolean;
  evaluation: GreenMarkEvaluation | null;
  retry: () => void;
}>;

export function useGreenMarkEvaluation(
  indicatorId: GreenMarkIndicatorId,
  probeId: GreenMarkProbeId,
): GreenMarkClientState {
  const localApi = isLocalHistorianMode();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    loading: boolean;
    failed: boolean;
    evaluation: GreenMarkEvaluation | null;
    attempt: number;
  }>(() =>
    localApi
      ? { loading: true, failed: false, evaluation: null, attempt: 0 }
      : {
          loading: false,
          failed: false,
          evaluation: evaluateGreenMarkEvidence(indicatorId, probeId),
          attempt: 0,
        },
  );

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!localApi) {
      setState({
        loading: false,
        failed: false,
        evaluation: evaluateGreenMarkEvidence(indicatorId, probeId),
        attempt,
      });
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    let active = true;
    // Clear prior evaluation while loading or on API loss so stale gates never masquerade as current.
    setState({ loading: true, failed: false, evaluation: null, attempt });
    const params = new URLSearchParams({ indicator: indicatorId, probe: probeId });
    fetch(`/api/v1/green-mark/summary?${params.toString()}`, {
      signal: controller.signal,
      redirect: "error",
      cache: "no-store",
    })
      .then((res) => {
        if (!res.ok) throw new Error(`Green Mark API returned ${res.status}`);
        return res.json();
      })
      .then((parsed: unknown) => {
        if (!active) return;
        if (!isValidGreenMarkEvaluation(parsed, { indicatorId, probeId })) {
          throw new Error("Green Mark API payload failed contract check");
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
  }, [localApi, indicatorId, probeId, attempt]);

  return {
    mode: localApi ? "local-api" : "offline",
    loading: state.loading,
    failed: state.failed,
    evaluation: state.evaluation,
    retry,
  };
}

export type MaintenanceClientState = Readonly<{
  mode: "local-api" | "offline";
  loading: boolean;
  failed: boolean;
  records: readonly SyntheticMaintenanceRecord[] | null;
  retry: () => void;
}>;

export function useMaintenanceHistory(): MaintenanceClientState {
  const localApi = isLocalHistorianMode();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    loading: boolean;
    failed: boolean;
    records: readonly SyntheticMaintenanceRecord[] | null;
    attempt: number;
  }>(() =>
    localApi
      ? { loading: true, failed: false, records: null, attempt: 0 }
      : { loading: false, failed: false, records: defaultMaintenanceHistory, attempt: 0 },
  );

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!localApi) {
      setState({ loading: false, failed: false, records: defaultMaintenanceHistory, attempt });
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    let active = true;
    setState({ loading: true, failed: false, records: null, attempt });
    fetch("/api/v1/investigation/maintenance", {
      signal: controller.signal,
      redirect: "error",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Maintenance log request failed");
        const payload: unknown = await res.json();
        if (!isValidMaintenancePayload(payload)) {
          throw new Error("Invalid maintenance payload");
        }
        if (active) setState({ loading: false, failed: false, records: payload.records, attempt });
      })
      .catch(() => {
        if (active) setState({ loading: false, failed: true, records: null, attempt });
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [localApi, attempt]);

  return {
    mode: localApi ? "local-api" : "offline",
    loading: state.loading,
    failed: state.failed,
    records: state.records,
    retry,
  };
}

export type ChangiClientState = Readonly<{
  mode: "local-api" | "offline";
  loading: boolean;
  failed: boolean;
  evaluation: TransportEvaluation | null;
  retry: () => void;
}>;

export function useChangiEvaluation(
  corridorMode: TransportMode,
  scenarioId: TransportScenarioId,
  terminal: ChangiTerminal,
): ChangiClientState {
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
          evaluation: evaluateChangiScenario(corridorMode, scenarioId, terminal),
          attempt: 0,
        },
  );

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!localApi) {
      setState({
        loading: false,
        failed: false,
        evaluation: evaluateChangiScenario(corridorMode, scenarioId, terminal),
        attempt,
      });
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    let active = true;
    // Clear prior evaluation while loading or on API loss so stale gates never masquerade as current.
    setState({ loading: true, failed: false, evaluation: null, attempt });
    const params = new URLSearchParams({ mode: corridorMode, scenario: scenarioId, terminal });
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
        if (!isValidTransportEvaluation(parsed, { mode: corridorMode, scenarioId, terminal })) {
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
  }, [localApi, corridorMode, scenarioId, terminal, attempt]);

  return {
    mode: localApi ? "local-api" : "offline",
    loading: state.loading,
    failed: state.failed,
    evaluation: state.evaluation,
    retry,
  };
}

export type ServiceRegisterClientState = Readonly<{
  mode: "local-api" | "offline";
  loading: boolean;
  failed: boolean;
  model: typeof register | null;
  summary: BimGisSummary | null;
  retry: () => void;
}>;

export function useServiceRegister(): ServiceRegisterClientState {
  const localApi = isLocalHistorianMode();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    loading: boolean;
    failed: boolean;
    model: typeof register | null;
    summary: BimGisSummary | null;
    attempt: number;
  }>(() =>
    localApi
      ? { loading: true, failed: false, model: null, summary: null, attempt: 0 }
      : {
          loading: false,
          failed: false,
          model: register,
          summary: buildBimGisSummary(),
          attempt: 0,
        },
  );

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!localApi) {
      setState({
        loading: false,
        failed: false,
        model: register,
        summary: buildBimGisSummary(),
        attempt,
      });
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    let active = true;
    setState({ loading: true, failed: false, model: null, summary: null, attempt });
    const opts: RequestInit = {
      signal: controller.signal,
      redirect: "error",
      cache: "no-store",
    };
    Promise.all([
      fetch("/api/v1/services.geojson", opts).then(async (res) => {
        if (!res.ok) throw new Error(`Register API returned ${res.status}`);
        return res.json();
      }),
      fetch("/api/v1/bim-gis/summary", opts).then(async (res) => {
        if (!res.ok) throw new Error(`BIM/GIS summary API returned ${res.status}`);
        return res.json();
      }),
    ])
      .then(([nextGeo, nextSummary]: [unknown, unknown]) => {
        if (!active) return;
        // Bound to the exact geometry/ID revision in the portable model and valid BIM/GIS summary.
        if (JSON.stringify(nextGeo) !== EXPECTED_REGISTER_JSON) {
          throw new Error("Different model revision");
        }
        if (!isValidBimGisSummary(nextSummary)) {
          throw new Error("BIM/GIS summary API payload failed contract check");
        }
        setState({
          loading: false,
          failed: false,
          model: nextGeo as typeof register,
          summary: nextSummary,
          attempt,
        });
      })
      .catch(() => {
        if (!active) return;
        setState({ loading: false, failed: true, model: null, summary: null, attempt });
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [localApi, attempt]);

  return {
    mode: localApi ? "local-api" : "offline",
    loading: state.loading,
    failed: state.failed,
    model: state.model,
    summary: state.summary,
    retry,
  };
}
