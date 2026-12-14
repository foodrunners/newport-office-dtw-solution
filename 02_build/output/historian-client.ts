import { useCallback, useEffect, useState } from "react";
import {
  isValidHistorianRead,
  readScenarioHistory,
  type HistorianRead,
  type HistorianScenarioId,
} from "./historian";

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
  const response = await fetch(`/api/v1/historian/points?${params.toString()}`, {
    signal,
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Historian API returned ${response.status}`);
  const parsed: unknown = await response.json();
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
  const [state, setState] = useState<{
    loading: boolean;
    failed: boolean;
    primary: HistorianRead | null;
    peer: HistorianRead | null;
    attempt: number;
  }>(() =>
    local
      ? { loading: true, failed: false, primary: null, peer: null, attempt: 0 }
      : {
          loading: false,
          failed: false,
          primary: readScenarioHistory(scenario, primaryPointId, at),
          peer:
            primaryPointId === peerPointId
              ? null
              : readScenarioHistory(scenario, peerPointId, at),
          attempt: 0,
        },
  );

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    const samePoint = primaryPointId === peerPointId;
    if (!local) {
      setState({
        loading: false,
        failed: false,
        primary: readScenarioHistory(scenario, primaryPointId, at),
        peer: samePoint ? null : readScenarioHistory(scenario, peerPointId, at),
        attempt,
      });
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    let active = true;
    // Clear prior readings while requesting or on outage so stale numbers never masquerade as current.
    setState({ loading: true, failed: false, primary: null, peer: null, attempt });
    Promise.all([
      fetchLocalPoint(scenario, primaryPointId, at, controller.signal),
      samePoint ? Promise.resolve(null) : fetchLocalPoint(scenario, peerPointId, at, controller.signal),
    ])
      .then(([primary, peer]) => {
        if (!active) return;
        setState({ loading: false, failed: false, primary, peer, attempt });
      })
      .catch(() => {
        if (!active) return;
        setState({ loading: false, failed: true, primary: null, peer: null, attempt });
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [local, scenario, primaryPointId, peerPointId, at, attempt]);

  return {
    mode: local ? "local-api" : "offline",
    loading: state.loading,
    failed: state.failed,
    primary: state.primary,
    peer: state.peer,
    retry,
  };
}
