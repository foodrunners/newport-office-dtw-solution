import { useCallback, useEffect, useMemo, useState } from "react";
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
import { fetchLocalJson, validateDownloadFilename } from "./local-fetch";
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
const GEOJSON_CONTENT_TYPES = ["application/geo+json", "application/json"] as const;

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
  bom = false,
): boolean {
  if (!validateDownloadFilename(filename)) return false;
  let url: string | null = null;
  try {
    const parts = bom ? ["\uFEFF", content] : [content];
    url = URL.createObjectURL(new Blob(parts, { type: mimeType }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    const createdUrl = url;
    window.setTimeout(() => URL.revokeObjectURL(createdUrl), 2000);
    return true;
  } catch {
    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore secondary revoke failures when browser storage/URL APIs are unavailable.
      }
    }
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
  const requestKey = `${indicatorId}|${probeId}|${attempt}`;
  const offlineEvaluation = useMemo(
    () => (localApi ? null : evaluateGreenMarkEvidence(indicatorId, probeId)),
    [localApi, indicatorId, probeId],
  );
  const [state, setState] = useState<{
    key: string;
    loading: boolean;
    failed: boolean;
    evaluation: GreenMarkEvaluation | null;
  }>(() => ({ key: requestKey, loading: true, failed: false, evaluation: null }));

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!localApi) return;
    const controller = new AbortController();
    let active = true;
    // Clear prior evaluation while loading or on API loss so stale gates never masquerade as current.
    setState({ key: requestKey, loading: true, failed: false, evaluation: null });
    const params = new URLSearchParams({ indicator: indicatorId, probe: probeId });
    fetchLocalJson(`/api/v1/green-mark/summary?${params.toString()}`, {
      signal: controller.signal,
    })
      .then((parsed: unknown) => {
        if (!active) return;
        if (!isValidGreenMarkEvaluation(parsed, { indicatorId, probeId })) {
          throw new Error("Green Mark API payload failed contract check");
        }
        setState({ key: requestKey, loading: false, failed: false, evaluation: parsed });
      })
      .catch(() => {
        if (!active) return;
        setState({ key: requestKey, loading: false, failed: true, evaluation: null });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [localApi, indicatorId, probeId, requestKey]);

  if (!localApi) {
    return {
      mode: "offline",
      loading: false,
      failed: false,
      evaluation: offlineEvaluation,
      retry,
    };
  }
  const stale = state.key !== requestKey;
  return {
    mode: "local-api",
    loading: stale ? true : state.loading,
    failed: stale ? false : state.failed,
    evaluation: stale ? null : state.evaluation,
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
  const requestKey = `${attempt}`;
  const [state, setState] = useState<{
    key: string;
    loading: boolean;
    failed: boolean;
    records: readonly SyntheticMaintenanceRecord[] | null;
  }>(() => ({ key: requestKey, loading: true, failed: false, records: null }));

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!localApi) return;
    const controller = new AbortController();
    let active = true;
    setState({ key: requestKey, loading: true, failed: false, records: null });
    fetchLocalJson("/api/v1/investigation/maintenance", { signal: controller.signal })
      .then((payload: unknown) => {
        if (!isValidMaintenancePayload(payload)) {
          throw new Error("Invalid maintenance payload");
        }
        if (active) {
          setState({ key: requestKey, loading: false, failed: false, records: payload.records });
        }
      })
      .catch(() => {
        if (active) setState({ key: requestKey, loading: false, failed: true, records: null });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [localApi, requestKey]);

  if (!localApi) {
    return {
      mode: "offline",
      loading: false,
      failed: false,
      records: defaultMaintenanceHistory,
      retry,
    };
  }
  const stale = state.key !== requestKey;
  return {
    mode: "local-api",
    loading: stale ? true : state.loading,
    failed: stale ? false : state.failed,
    records: stale ? null : state.records,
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
  const requestKey = `${corridorMode}|${scenarioId}|${terminal}|${attempt}`;
  const offlineEvaluation = useMemo(
    () => (localApi ? null : evaluateChangiScenario(corridorMode, scenarioId, terminal)),
    [localApi, corridorMode, scenarioId, terminal],
  );
  const [state, setState] = useState<{
    key: string;
    loading: boolean;
    failed: boolean;
    evaluation: TransportEvaluation | null;
  }>(() => ({ key: requestKey, loading: true, failed: false, evaluation: null }));

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!localApi) return;
    const controller = new AbortController();
    let active = true;
    // Clear prior evaluation while loading or on API loss so stale gates never masquerade as current.
    setState({ key: requestKey, loading: true, failed: false, evaluation: null });
    const params = new URLSearchParams({ mode: corridorMode, scenario: scenarioId, terminal });
    fetchLocalJson(`/api/v1/transport/changi?${params.toString()}`, {
      signal: controller.signal,
    })
      .then((parsed: unknown) => {
        if (!active) return;
        if (!isValidTransportEvaluation(parsed, { mode: corridorMode, scenarioId, terminal })) {
          throw new Error("Transport API payload failed contract check");
        }
        setState({ key: requestKey, loading: false, failed: false, evaluation: parsed });
      })
      .catch(() => {
        if (!active) return;
        setState({ key: requestKey, loading: false, failed: true, evaluation: null });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [localApi, corridorMode, scenarioId, terminal, requestKey]);

  if (!localApi) {
    return {
      mode: "offline",
      loading: false,
      failed: false,
      evaluation: offlineEvaluation,
      retry,
    };
  }
  const stale = state.key !== requestKey;
  return {
    mode: "local-api",
    loading: stale ? true : state.loading,
    failed: stale ? false : state.failed,
    evaluation: stale ? null : state.evaluation,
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
  const requestKey = `${attempt}`;
  const offlineSummary = useMemo(() => (localApi ? null : buildBimGisSummary()), [localApi]);
  const [state, setState] = useState<{
    key: string;
    loading: boolean;
    failed: boolean;
    model: typeof register | null;
    summary: BimGisSummary | null;
  }>(() => ({ key: requestKey, loading: true, failed: false, model: null, summary: null }));

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!localApi) return;
    const controller = new AbortController();
    let active = true;
    setState({ key: requestKey, loading: true, failed: false, model: null, summary: null });
    Promise.all([
      fetchLocalJson("/api/v1/services.geojson", {
        signal: controller.signal,
        allowedContentTypes: GEOJSON_CONTENT_TYPES,
      }),
      fetchLocalJson("/api/v1/bim-gis/summary", { signal: controller.signal }),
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
          key: requestKey,
          loading: false,
          failed: false,
          model: nextGeo as typeof register,
          summary: nextSummary,
        });
      })
      .catch(() => {
        if (!active) return;
        setState({ key: requestKey, loading: false, failed: true, model: null, summary: null });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [localApi, requestKey]);

  if (!localApi) {
    return {
      mode: "offline",
      loading: false,
      failed: false,
      model: register,
      summary: offlineSummary,
      retry,
    };
  }
  const stale = state.key !== requestKey;
  return {
    mode: "local-api",
    loading: stale ? true : state.loading,
    failed: stale ? false : state.failed,
    model: stale ? null : state.model,
    summary: stale ? null : state.summary,
    retry,
  };
}
