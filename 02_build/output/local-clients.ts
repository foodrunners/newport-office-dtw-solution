import { useCallback, useEffect, useState } from "react";
import {
  evaluateGreenMarkEvidence,
  isValidGreenMarkEvaluation,
  type GreenMarkEvaluation,
  type GreenMarkIndicatorId,
  type GreenMarkProbeId,
} from "./green-mark";
import { isLocalHistorianMode } from "./historian-client";
import {
  defaultMaintenanceHistory,
  isValidMaintenancePayload,
  type SyntheticMaintenanceRecord,
} from "./investigation";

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
