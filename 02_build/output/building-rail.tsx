import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ArrowLeft, Pause, Play, RotateCcw } from "lucide-react";
import { codes, directions, stations, trainPose, type Code } from "./mrt";
import { exitFor, type RailChoice } from "./rail-model";

const stationLink = (code: Code) => `#building/mrt/${code}`;
export function StationPins({ code }: RailChoice) {
  return (
    <>
      {codes.map((c) => {
        const { p, ref } = exitFor(c);
        return (
          <a
            key={c}
            className="b-station"
            data-station={c}
            aria-current={c === code ? "true" : undefined}
            data-anchor={`${p[0]},26,${p[1]}`}
            href={stationLink(c)}
          >
            <b>{c}</b>
            <span>{stations[c].name}</span> · Exit {ref}
          </a>
        );
      })}
    </>
  );
}
export function RailPanel({ code, way }: RailChoice) {
  const station = stations[code],
    exit = exitFor(code),
    dir = directions[code][way];
  return (
    <section className="b-rail-panel">
      <a className="inline" href="#building">
        <ArrowLeft size={15} /> Whole building
      </a>
      <div className="b-options">
        {codes.map((c) => (
          <a key={c} aria-current={c === code ? "true" : undefined} href={stationLink(c)}>
            {c} · {stations[c].line}
          </a>
        ))}
      </div>
      <h1>{station.name}</h1>
      <p className="muted">
        Exit {exit.ref} · ~{Math.round(Math.hypot(...exit.p))} m straight-line from Newport
      </p>
      <h2>Train towards</h2>
      <div className="b-options">
        {directions[code].map((d, i) => (
          <a
            key={d.nextCode}
            aria-current={i === way ? "true" : undefined}
            href={`${stationLink(code)}/${d.nextCode}`}
          >
            {d.towards}
          </a>
        ))}
      </div>
      <p>
        {dir.label} · Next: <b>{dir.next}</b>
      </p>
      <p className="muted">
        Pins mark entrances. Rings mark train stops. Tracks are lifted for visibility, not shown at
        actual depth. Motion is independent of timetables.
      </p>
      <a className="inline" href={`#site/${station.entrance}/${dir.nextCode}`}>
        Service hours & timetable <ArrowUpRight size={15} />
      </a>
      <div className="b-changi-gate">
        <span className="b-inv-badge">[WITHHELD · NO LIVE FEED]</span>
        <p className="b-changi-note">
          <b>Changi travel &amp; road gates:</b> EW15 → Changi is a connection at Tanah Merah
          (EW4), never a through train. No live ETAs, bus arrivals or traffic connected; rail motion
          is illustrative only.
        </p>
        <a className="inline" href="#review/travel">
          Changi leg &amp; freshness gates <ArrowUpRight size={15} />
        </a>
      </div>
    </section>
  );
}
export function TrainPlayer({
  choice,
  move,
}: {
  choice: RailChoice;
  move: (choice: RailChoice, t: number) => void;
}) {
  const [t, setTime] = useState(0),
    [playing, setPlaying] = useState(false);
  const { code, way } = choice;
  const origin = useRef(0);
  useEffect(() => {
    if (!playing) return;
    const start = origin.current;
    const timer = window.setInterval(() => {
      const elapsed = Math.max(0, Math.min(12, (performance.now() - start) / 1000));
      setTime(elapsed);
      if (elapsed === 12) setPlaying(false);
    }, 50);
    return () => window.clearInterval(timer);
  }, [playing]);
  useEffect(() => move({ code, way }, t), [code, way, t, move]);
  const pose = trainPose(stations[code].tracks[way], t);
  return (
    <div className="b-train">
      <button
        type="button"
        aria-pressed={playing}
        onClick={() => {
          if (!playing) origin.current = performance.now() - (t >= 12 ? 0 : t * 1000);
          if (t >= 12) setTime(0);
          setPlaying(!playing);
        }}
      >
        {playing ? <Pause size={16} /> : t >= 12 ? <RotateCcw size={16} /> : <Play size={16} />}
        {playing ? "Pause train" : t >= 12 ? "Replay train" : "Play train"}
      </button>
      <input
        type="range"
        aria-label="Train playback"
        aria-valuetext={`${code} · ${pose.phase} · ${t.toFixed(1)} s`}
        min="0"
        max="12"
        step="0.05"
        value={t}
        onChange={(e) => {
          const next = Number(e.target.value);
          setPlaying(false);
          setTime(Number.isFinite(next) ? Math.max(0, Math.min(12, next)) : 0);
        }}
      />
      <span>
        {code} · {pose.phase}
      </span>
    </div>
  );
}
