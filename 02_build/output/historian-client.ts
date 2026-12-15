import { useCallback, useEffect, useMemo, useState } from "react";
import {
  isValidHistorianRead,
  readScenarioHistory,
  type HistorianRead,
  type HistorianScenarioId,
} from "./historian";
import { fetchLocalJson } from "./local-fetch";

export function isLocalHistorianMode(): boolean {
  return (
    typeof location !== "undefined" &&
    typeof document !== "undefined" &&
    location.protocol === "http:" &&
    location.hostname === "127.0.0.1" &&
    Boolean(document.querySelector('meta[name="newport-local"][content="v1"]'))
  );
}

async function fetchLocalPoint(
  scenario: HistorianScenarioId,
  pointId: string,
  at: number,
  signal: AbortSignal,
): Promise<HistorianRead> {
  const params = new URLSearchParams({ scenario, point: pointId, at: String(at) });
  const parsed = await fetchLocalJson(`/api/v1/historian/points?${params.toString()}`, {
    signal,
  });
  if (!isValidHistorianRead(parsed, pointId, at)) {
    throw new Error("Historian API payload failed contract check");
  }
  return parsed;
}

export type HistorianClientState = Readonly<{
  mode: "local-api" | "offline";
  loading: boolean;
  failed: boolean;
  primary: HistorianRead | null;
  peer: HistorianRead | null;
  retry: () => void;
}>;

export function useHistorianReads(
  scenario: HistorianScenarioId,
  primaryPointId: string,
  peerPointId: string,
  at: number,
): HistorianClientState {
  const local = isLocalHistorianMode();
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${scenario}|${primaryPointId}|${peerPointId}|${at}|${attempt}`;
  const offlineReads = useMemo(() => {
    if (local) return null;
    const samePoint = primaryPointId === peerPointId;
    return {
      primary: readScenarioHistory(scenario, primaryPointId, at),
      peer: samePoint ? null : readScenarioHistory(scenario, peerPointId, at),
    };
  }, [local, scenario, primaryPointId, peerPointId, at]);

  const [state, setState] = useState<{
    key: string;
    loading: boolean;
    failed: boolean;
    primary: HistorianRead | null;
    peer: HistorianRead | null;
  }>(() => ({ key: requestKey, loading: true, failed: false, primary: null, peer: null }));

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!local) return;
    const samePoint = primaryPointId === peerPointId;
    const controller = new AbortController();
    let active = true;
    // Clear prior readings while requesting or on outage so stale numbers never masquerade as current.
    setState({ key: requestKey, loading: true, failed: false, primary: null, peer: null });
    Promise.all([
      fetchLocalPoint(scenario, primaryPointId, at, controller.signal),
      samePoint ? Promise.resolve(null) : fetchLocalPoint(scenario, peerPointId, at, controller.signal),
    ])
      .then(([primary, peer]) => {
        if (!active) return;
        setState({ key: requestKey, loading: false, failed: false, primary, peer });
      })
      .catch(() => {
        if (!active) return;
        setState({ key: requestKey, loading: false, failed: true, primary: null, peer: null });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [local, scenario, primaryPointId, peerPointId, at, requestKey]);

  if (!local) {
    return {
      mode: "offline",
      loading: false,
      failed: false,
      primary: offlineReads?.primary ?? null,
      peer: offlineReads?.peer ?? null,
      retry,
    };
  }
  const stale = state.key !== requestKey;
  return {
    mode: "local-api",
    loading: stale ? true : state.loading,
    failed: stale ? false : state.failed,
    primary: stale ? null : state.primary,
    peer: stale ? null : state.peer,
    retry,
  };
}
