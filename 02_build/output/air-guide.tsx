import { Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { supplyPath, type Trace } from "./services";

// Opt in even without prefers-reduced-motion. The arrow clock is deliberately
// independent of trend playback, fan proofs, alarms and measured velocities.
export function AirGuide({ route, move }: { route: Trace; move: (phase: number) => void }) {
  const [playing, setPlaying] = useState(false);
  const routeKey = `${route.layer}:${route.zone.id}`;
  const lastRouteKey = useRef(routeKey);
  const phase = useRef(0);
  const path = useMemo(() => supplyPath(route), [route]);
  useEffect(() => {
    if (lastRouteKey.current !== routeKey) {
      lastRouteKey.current = routeKey;
      phase.current = 0;
    }
    if (!path) {
      setPlaying(false);
      return;
    }
    move(phase.current);
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(step);
    function step(now: number) {
      const elapsed = now - last;
      if (elapsed >= 32) {
        phase.current += Math.min(elapsed, 100) * 0.004;
        move(phase.current);
        last = now;
      }
      frame = requestAnimationFrame(step);
    }
    return () => cancelAnimationFrame(frame);
  }, [playing, move, path, routeKey]);
  if (!path) return null;
  const Icon = playing ? Pause : Play;
  return (
    <div className="air-guide">
      <button type="button" aria-pressed={playing} onClick={() => setPlaying(!playing)}>
        <Icon size={15} aria-hidden="true" />{playing ? "Pause" : "Play"} airflow
      </button>
      <div>
        <b>{path.source} → {path.terminal} → {path.outlet}</b>
        <span>{route.zone.name} · Direction only, not fan status or speed</span>
      </div>
    </div>
  );
}
