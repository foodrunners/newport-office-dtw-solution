import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ArrowUpRight, Pause, Play } from "lucide-react";
import { ZoneLinks } from "./building-services";
import {
  cases,
  clock,
  end,
  onset,
  release,
  rooms,
  simulate,
  start,
  step,
  type Frame,
  type Room,
  type Scenario,
} from "./simulation";
import {
  display,
  frameIndexForMinute,
  safeSeriesBounds,
  trendLine,
  trends,
  units,
  type Metric,
} from "./trends";
import type { Zone } from "./services";
import { layers as evidence } from "./green";

export type Study = { scenario: Scenario; minute: number };
export type StudyControl = { study: Study; setStudy: Dispatch<SetStateAction<Study>> };
const x = (t: number) => 46 + (300 * (t - start)) / (end - start);
const times = [start, 600, 840, 1080, end];
function Plot({
  day,
  room,
  index,
  metric,
}: {
  day: Frame[];
  room: Room;
  index: number;
  metric: Metric;
}) {
  const frame = day[index];
  const id = trends[metric].id(room),
    unit = units.get(id);
  const values = day.map((f) => f.points[id].value).filter((n): n is number => typeof n === "number");
  const tick = metric === "flow" || metric === "co2" ? 100 : 1;
  const { lo, hi } = safeSeriesBounds(values, tick);
  const y = (v: number) => 51 - (42 * (v - lo)) / (hi - lo);
  const sample = frame.points[id];
  const title =
    metric === "co2"
      ? "Carbon dioxide · CO₂"
      : metric === "power"
        ? "L8 tenant power"
        : trends[metric].label;
  return (
    <a
      className="b-plot"
      data-plot={metric}
      href={`#simulation/${frame.scenario}/${room.id}/${frame.minute}/${metric}`}
    >
      <div>
        <b>{title}</b>
        <strong data-quality={sample.quality}>
          {display(frame, id)}
          {sample.value === null ? ` · ${unit}` : ""}
        </strong>
      </div>
      <svg
        viewBox="0 0 354 59"
        role="img"
        aria-label={`${title} (${unit}) · ${room.id} · ${clock(frame.minute)} SGT · ${display(frame, id)} · open simulation`}
      >
        {frame.scenario !== "reference" && (
          <rect x={x(onset)} y={4} width={x(release) - x(onset)} height={51} fill="#f9e6c8" />
        )}
        {[lo, hi].map((n) => (
          <g key={n}>
            <text x={39} y={y(n) + 4} textAnchor="end">
              {n}
            </text>
            <line x1={x(start)} x2={x(end)} y1={y(n)} y2={y(n)} stroke="#d7e4e8" />
          </g>
        ))}
        {times.map((t) => (
          <line key={t} x1={x(t)} x2={x(t)} y1={9} y2={51} stroke="#d7e4e8" />
        ))}
        <path
          d={trendLine(day, id, x, y)}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          strokeLinejoin="round"
        />
        <line
          x1={x(frame.minute)}
          x2={x(frame.minute)}
          y1={3}
          y2={56}
          stroke="#193c49"
          strokeDasharray="3 2"
        />
        {typeof sample.value === "number" && (
          <circle
            cx={x(frame.minute)}
            cy={y(sample.value)}
            r="4.8"
            stroke="white"
            strokeWidth="2"
            fill="currentColor"
          />
        )}
      </svg>
    </a>
  );
}
export function ZoneTrends({
  zone,
  overview,
  electrical,
  study,
  setStudy,
}: StudyControl & { zone: Zone; overview: boolean; electrical: boolean }) {
  const { scenario, minute } = study;
  const room = rooms.find((r) => r.id === zone.id) ?? rooms[3];
  const [playing, play] = useState(false);
  const expectedTickRef = useRef<number | null>(null);
  const day = useMemo(() => simulate(scenario), [scenario]);
  const index = frameIndexForMinute(minute, day.length);
  useEffect(() => {
    void scenario;
    expectedTickRef.current = null;
    play(false);
  }, [scenario]);
  useEffect(() => {
    if (!playing) {
      expectedTickRef.current = null;
      return;
    }
    if (expectedTickRef.current !== null && minute !== expectedTickRef.current) {
      expectedTickRef.current = null;
      play(false);
      return;
    }
    if (minute >= end) {
      expectedTickRef.current = null;
      play(false);
      return;
    }
    const nextMinute = Math.min(minute + step, end);
    const timer = window.setTimeout(() => {
      expectedTickRef.current = nextMinute;
      setStudy((prev) => ({ ...prev, minute: Math.min(prev.minute + step, end) }));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [playing, minute, setStudy]);
  return (
    <section className="b-data" aria-label="Level 8 simulation">
      <div className="between">
        <h2>L8 · {room.id} trends</h2>
        <span>Simulated · Not live</span>
      </div>
      <p className="muted">
        {room.name} · {room.fan.tag} · Model day: 3 Jan 2000 SGT
      </p>
      {overview && <ZoneLinks zone={zone} level={0} />}
      <select
        aria-label="Building scenario"
        value={scenario}
        onChange={(e) => {
          play(false);
          setStudy({ scenario: e.target.value as Scenario, minute: 660 });
        }}
      >
        {Object.entries(cases).map(([id, c]) => (
          <option key={id} value={id}>
            {c.name}
          </option>
        ))}
      </select>
      <div className="b-scrub">
        <button
          type="button"
          aria-label={playing ? "Pause simulation" : "Play simulation"}
          aria-pressed={playing}
          onClick={() => {
            if (playing) {
              expectedTickRef.current = null;
              play(false);
            } else {
              const startMinute = minute >= end ? start : minute;
              expectedTickRef.current = startMinute;
              if (minute >= end) setStudy({ scenario, minute: start });
              play(true);
            }
          }}
        >
          {playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <input
          type="range"
          aria-label="Simulation time"
          aria-valuetext={`${clock(minute)} SGT`}
          min={start}
          max={end}
          step={step}
          value={minute}
          onChange={(e) => {
            const next = Number(e.target.value);
            play(false);
            setStudy({
              scenario,
              minute: Number.isFinite(next) ? Math.max(start, Math.min(end, next)) : start,
            });
          }}
        />
        <b>{clock(minute)}</b>
      </div>
      {scenario !== "reference" && (
        <div className="b-event">
          10:00–11:30 · {scenario === "outage" ? "Missing observations" : cases[scenario].name}
        </div>
      )}
      {electrical && (
        <p className="muted">
          Tenant power covers L8 lighting and sockets, not mechanical loads or a single zone.
        </p>
      )}
      {(["co2", "temp", electrical ? "power" : "flow"] as const).map((metric) => (
        <Plot key={metric} metric={metric} room={room} day={day} index={index} />
      ))}
      <svg
        className="b-hours"
        viewBox="0 0 354 21"
        role="img"
        aria-label="06:00 to 22:00 SGT, five-minute intervals"
      >
        {times.map((t) => (
          <text
            key={t}
            x={x(t)}
            y={14}
            textAnchor={t === end ? "end" : t === start ? "start" : "middle"}
          >
            {clock(t)}
          </text>
        ))}
      </svg>
      <div className="between b-detail">
        <span>5 min intervals</span>
        <a
          className="inline"
          href={`#simulation/${scenario}/${room.id}/${minute}/${electrical ? "power" : "co2"}`}
        >
          Full simulation <ArrowUpRight size={15} />
        </a>
      </div>
    </section>
  );
}

export function Readiness() {
  return (
    <details className="b-more b-green">
      <summary>Green Mark · Evidence gaps</summary>
      <p className="muted">
        Building scope · No feeds connected. Simulations do not count as evidence or certification.
      </p>
      {evidence.map((group) => (
        <section key={group.label}>
          <h3>{group.label}</h3>
          {group.items.map(([name, need]) => (
            <details key={name} data-evidence={name}>
              <summary>{name}</summary>
              <p className="muted">{need}</p>
            </details>
          ))}
        </section>
      ))}
      <a className="inline" href="#green">
        Review requirements <ArrowUpRight size={15} />
      </a>
    </details>
  );
}
