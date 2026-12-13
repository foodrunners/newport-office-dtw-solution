import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Download, Info, Pause, Play } from "lucide-react";
import { Underlay } from "./service-plan";
import {
  cases,
  clock,
  end,
  onset,
  release,
  rooms,
  schedule,
  seed,
  simulate,
  source,
  start,
  step,
  type Frame,
  type Room,
  type Scenario,
} from "./simulation";
import "./playback.css";

const trends = {
  temp: { label: "Room temperature", id: (r: Room) => `${r.sensor}.TEMP` },
  co2: { label: "Carbon dioxide", id: (r: Room) => `${r.sensor}.CO2` },
  rh: { label: "Relative humidity", id: (r: Room) => `${r.sensor}.RH` },
  flow: { label: "Delivered airflow", id: (r: Room) => `${r.vav}.FLOW` },
  power: { label: "Tenant power", id: () => "MTR.KW" },
  cooling: { label: "Thermal energy", id: () => "HX.ENERGY" },
};
type Metric = keyof typeof trends;
const units = new Map(schedule.map((p) => [p.id, p.unit]));
const centres = { NW: [-38, -12], NE: [-8, -17], SW: [-41, 17], SE: [-9, 16] };
const digits = (unit: string) => (unit === "ppm" || unit === "L/s" ? 0 : unit === "kW" ? 2 : 1);
function display(frame: Frame, id: string, compact = false) {
  const sample = frame.points[id];
  if (sample.value === null) return sample.quality === "missing" ? "Missing" : "Inactive";
  if (typeof sample.value === "string") return sample.value;
  const unit = units.get(id) ?? "";
  return `${sample.value.toFixed(digits(unit))}${compact ? "" : ` ${unit}`}`;
}

function exportDay(day: Frame[]) {
  const rows = ["source,scenario,seed,utc,sgt,point,role,unit,quality,value"];
  for (const frame of day) {
    for (const { id, role, unit } of schedule) {
      const { quality, value } = frame.points[id];
      const fields = [
        source,
        frame.scenario,
        seed,
        frame.utc,
        clock(frame.minute),
        id,
        role,
        unit,
        quality,
        typeof value === "number" ? Number(value.toFixed(6)) : (value ?? ""),
      ];
      rows.push(fields.map((s) => `"${String(s).replaceAll('"', '""')}"`).join(","));
    }
  }
  const a = document.createElement("a");
  a.download = `Newport-L08-simulation-${day[0].scenario}.csv`;
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF", rows.join("\r\n")], { type: "text/csv;charset=utf-8" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function Floor({
  frame,
  room,
  metric,
  select,
}: {
  frame: Frame;
  room: Room;
  metric: Metric;
  select: (r: Room) => void;
}) {
  const field = trends[metric === "power" || metric === "cooling" ? "temp" : metric];
  return (
    <section className="lab-floor lab-panel">
      <div className="lab-title">
        <h2>Zone comparison</h2>
        <span>
          {field.label} · {units.get(field.id(room))}
        </span>
      </div>
      <div className="lab-plan">
        <svg viewBox="-59 -30 92 62" textAnchor="middle">
          <title>Level 8 · Bernam to the north and Keppel to the south</title>
          <Underlay />
          {rooms.map((r) => (
            <polygon
              key={r.id}
              points={r.area.map((pair) => pair.join(",")).join(" ")}
              fill={r === room ? "#b6e9df" : "#e6eff0"}
              stroke={r === room ? "#00756d" : "#90adb6"}
              strokeWidth=".27"
              strokeDasharray={r === room ? undefined : ".7 .4"}
            />
          ))}
        </svg>
        {rooms.map((r) => {
          const [x, y] = centres[r.id];
          const value = display(frame, field.id(r), true);
          return (
            <button
              key={r.id}
              type="button"
              data-sim-zone={r.id}
              aria-pressed={room === r}
              aria-label={`${r.name}, ${display(frame, field.id(r))}`}
              onClick={() => select(r)}
              style={{ left: `${((x + 59) / 92) * 100}%`, top: `${((y + 30) / 62) * 100}%` }}
            >
              <b>{r.id}</b> {value}
            </button>
          );
        })}
      </div>
      <div className="lab-caption">
        <b>
          {room.id} · {room.name}
        </b>
        <span>
          {room.fan.tag} · shared with {rooms.find((r) => r.fan.id === room.fan.id && r !== room)?.id}
        </span>
      </div>
    </section>
  );
}

const refDay = simulate("reference");
function Chart({
  day,
  index,
  room,
  metric,
  setMetric,
}: {
  day: Frame[];
  index: number;
  room: Room;
  metric: Metric;
  setMetric: (m: Metric) => void;
}) {
  const id = trends[metric].id(room);
  const unit = units.get(id) ?? "";
  const frame = day[index];
  const active = frame.scenario !== "reference";
  const gap = day.some((f) => f.points[id].quality === "missing");
  const floor = metric === "power" || metric === "cooling";
  const series = [...day, ...refDay]
    .map((f) => f.points[id].value)
    .filter((v): v is number => typeof v === "number");
  const lo = Math.floor(Math.min(...series)),
    hi = Math.max(lo + 1, Math.ceil(Math.max(...series)));
  const x = (t: number) => 49 + (525 * (t - start)) / (end - start);
  const y = (v: number) => 185 - ((v - lo) / (hi - lo)) * 164;
  function line(data: Frame[]) {
    let path = "",
      pen = "M";
    for (const f of data) {
      const v = f.points[id].value;
      if (typeof v !== "number") {
        pen = "M";
        continue;
      }
      path += `${pen}${x(f.minute).toFixed(2)},${y(v).toFixed(2)}`;
      pen = "L";
    }
    return path;
  }
  const value = frame.points[id].value;
  return (
    <section className="lab-panel lab-trend">
      <div className="lab-title">
        <h2>{floor ? "Level 8" : room.id} trend</h2>
        <select aria-label="Trend" value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
          {Object.entries(trends).map(([key, item]) => (
            <option key={key} value={key}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <div className="lab-result">
        <strong>{display(frame, id)}</strong>
        <span>
          {gap
            ? "Controller outage · reference hidden"
            : active
              ? `Reference ${display(refDay[index], id)}`
              : "Reference office day"}
        </span>
      </div>
      <svg className="lab-chart" viewBox="0 0 600 220">
        <title>{`${trends[metric].label} (${unit}) · ${clock(frame.minute)} SGT · ${display(frame, id)}`}</title>
        {active && (
          <rect x={x(onset)} y="15" width={x(release) - x(onset)} height="170" fill="#fbead1" />
        )}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const v = lo + (hi - lo) * ratio;
          return (
            <g key={ratio}>
              <line x1="49" x2="574" y1={y(v)} y2={y(v)} stroke="#d6e1e4" />
              <text x="40" y={y(v) + 4} textAnchor="end">
                {Number(v.toFixed(2))}
              </text>
            </g>
          );
        })}
        {[360, 600, 840, 1080, 1320].map((t) => (
          <text key={t} x={x(t)} y="208" textAnchor="middle">
            {clock(t)}
          </text>
        ))}
        {active && !gap && (
          <path d={line(refDay)} fill="none" stroke="#5c7286" strokeWidth="2.5" strokeDasharray="6 4" />
        )}
        <path
          data-series="selected"
          d={line(day)}
          fill="none"
          stroke="#00756d"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <line
          x1={x(frame.minute)}
          x2={x(frame.minute)}
          y1="11"
          y2="185"
          stroke="#15313e"
          strokeDasharray="3 3"
        />
        {gap && (
          <text
            transform={`translate(${x((onset + release) / 2)} 100) rotate(-90)`}
            textAnchor="middle"
            className="gap-label"
          >
            No data
          </text>
        )}
        {typeof value === "number" && (
          <circle
            cx={x(frame.minute)}
            cy={y(value)}
            r="5.5"
            fill="#00756d"
            stroke="white"
            strokeWidth="2"
          />
        )}
      </svg>
      <div className="lab-key">
        <span>Selected day</span>
        {active && !gap && <span>Reference</span>}
        {active && <span>10:00–11:30 event</span>}
      </div>
      <p className="lab-explain">{cases[frame.scenario].note}</p>
    </section>
  );
}

function Readings({ room, frame }: { room: Room; frame: Frame }) {
  const { fan, sensor, vav, relay } = room;
  function row(label: string, id: string) {
    return (
      <div title={id}>
        <dt>{label}</dt>
        <dd data-reading={id} data-quality={frame.points[id].quality}>
          {display(frame, id)}
        </dd>
      </div>
    );
  }
  return (
    <section className="lab-readings lab-panel">
      <div>
        <h3>{room.id} · Room</h3>
        <dl>
          <div>
            <dt>Occupants · input</dt>
            <dd>{frame.people[room.id]}</dd>
          </div>
          {row("Temperature", `${sensor}.TEMP`)}
          {row("Relative humidity", `${sensor}.RH`)}
          {row("CO₂", `${sensor}.CO2`)}
          {row("Floor controller", "DDC.COMMS")}
        </dl>
        <a href={`#systems/bms/${room.id}/${sensor}`} className="inline">
          Trace BMS <ArrowUpRight size={14} />
        </a>
      </div>
      <div>
        <h3>{fan.tag} · Air delivery</h3>
        <dl>
          {row("Fan request", `${fan.id}.FAN_REQ`)}
          {row("Run proof", `${fan.id}.FAN_RUN`)}
          {row("Supply air", `${fan.id}.SAT`)}
          {row("Target flow", `${vav}.FLOW_SP`)}
          {row("Delivered", `${vav}.FLOW`)}
          {row("Damper", `${vav}.DAMPER`)}
        </dl>
        <a href={`#systems/cooling/${room.id}/${fan.id}`} className="inline">
          Trace cooling <ArrowUpRight size={14} />
        </a>
      </div>
      <div>
        <h3>Chilled water · L8</h3>
        <dl>
          {row("Secondary pump", "PUMP.RUN")}
          {row("Supply", "CHW.CHWS")}
          {row("Return", "CHW.CHWR")}
          {row("Water flow", "CHW.FLOW")}
          {row("Since 06:00", "HX.ENERGY")}
        </dl>
        <p>Sensible cooling only. Not a utility bill.</p>
      </div>
      <div>
        <h3>Tenant meter · L8</h3>
        <dl>
          {row(`${room.id} lighting relay`, `${relay}.FB`)}
          {row("Demand", "MTR.KW")}
          {row("Since 06:00", "MTR.KWH")}
        </dl>
        <p>Lighting and sockets only. Fans and pumps are on a separate supply.</p>
        <a href={`#systems/power/${room.id}/L08-DB`} className="inline">
          Trace power <ArrowUpRight size={14} />
        </a>
      </div>
    </section>
  );
}

export function Playback({ initial }: { initial: string[] }) {
  const [name, zoneId, time, field] = initial;
  const [scenario, setScenario] = useState<Scenario>(
    Object.hasOwn(cases, name) ? (name as Scenario) : "reference",
  );
  const [room, setRoom] = useState(rooms.find((r) => r.id === zoneId) ?? rooms[3]);
  const [metric, setMetric] = useState<Metric>(
    Object.hasOwn(trends, field) ? (field as Metric) : "temp",
  );
  const [minute, setMinute] = useState(
    Number(time) >= start && Number(time) <= end && Number(time) % step === 0 ? Number(time) : 660,
  );
  const [playing, setPlaying] = useState(false);
  const day = useMemo(() => (scenario === "reference" ? refDay : simulate(scenario)), [scenario]);
  const index = (minute - start) / step;
  const frame = day[index];
  useEffect(() => {
    if (!playing) return;
    if (minute === end) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setMinute(minute + step), 350);
    return () => window.clearTimeout(timer);
  }, [playing, minute]);
  useEffect(() => {
    if (location.hash.split("/")[0] === "#simulation") {
      history.replaceState(null, "", `#simulation/${scenario}/${room.id}/${minute}/${metric}`);
    }
  }, [scenario, room, minute, metric]);
  function seek(t: number) {
    setPlaying(false);
    setMinute(t);
  }
  const phase =
    scenario === "reference"
      ? "Reference"
      : minute < onset
        ? "Before event"
        : minute < release
          ? "Event active"
          : "After event";
  return (
    <main className="lab">
      <div className="lab-intro">
        <div>
          <p className="kicker">Simulated · No live BMS</p>
          <h1>Level 8 simulation</h1>
        </div>
        <label>
          Scenario
          <select
            value={scenario}
            onChange={(e) => {
              setPlaying(false);
              setScenario(e.target.value as Scenario);
            }}
          >
            {Object.entries(cases).map(([k, c]) => (
              <option key={k} value={k}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="secondary" onClick={() => exportDay(day)}>
          <Download size={16} />
          Export day CSV
        </button>
      </div>
      <section className="lab-clock" aria-label="Scenario playback">
        <div className="lab-stamp">
          <b>
            {clock(minute)} <small>SGT</small>
          </b>
          <span className="lab-phase">{phase}</span>
        </div>
        <div className="lab-actions">
          <button
            type="button"
            disabled={minute === start}
            aria-label="Previous five minutes"
            onClick={() => seek(minute - step)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            aria-label={playing ? "Pause" : "Play"}
            onClick={() => {
              if (minute === end) setMinute(start);
              setPlaying(!playing);
            }}
          >
            {playing ? <Pause size={17} /> : <Play size={17} />}
          </button>
          <button
            type="button"
            disabled={minute === end}
            aria-label="Next five minutes"
            onClick={() => seek(minute + step)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <label className="lab-scrub">
          <span>06:00</span>
          <input
            aria-label="Simulation time"
            aria-valuetext={`${clock(minute)} SGT`}
            type="range"
            min={start}
            max={end}
            step={step}
            value={minute}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <span>22:00</span>
        </label>
        <div className="lab-jumps">
          {[570, 660, 750].map((t) => (
            <button type="button" key={t} aria-pressed={t === minute} onClick={() => seek(t)}>
              {clock(t)}
            </button>
          ))}
        </div>
      </section>
      <div className="lab-visuals">
        <Floor frame={frame} room={room} metric={metric} select={setRoom} />
        <Chart day={day} index={index} room={room} metric={metric} setMetric={setMetric} />
      </div>
      <Readings room={room} frame={frame} />
      <details className="lab-method sources">
        <summary>
          <Info size={16} />
          Model assumptions & export
        </summary>
        <p>
          Fictional 3 January 2000, Singapore time. Each playback step advances five minutes. The same
          attendance seed ({seed}) drives every case. The event always targets the named equipment, even
          if you inspect another zone.
        </p>
        <p>
          Occupants add heat and CO₂. Airflow affects dilution and cooling; room conditions carry over
          between steps. These are assumed schedules and simplified responses, not calibrated predictions
          or comfort thresholds.
        </p>
        <p>
          Export includes all {schedule.length} proposed points at {day.length} instants. Inactive means
          a reading does not apply; missing means the observation path is lost. Neither is zero.
          Simulation writes nothing to costs, Green Mark or building systems.
        </p>
      </details>
    </main>
  );
}
