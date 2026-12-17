import { useCallback, useState, useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Pause, Play, RotateCcw, Upload } from "lucide-react";
import district from "../../01_evidence/output/district.json" with { type: "json" };
import {
  boundaries,
  clock,
  codes,
  directions,
  patterns,
  railDay,
  stations,
  trainPose,
  type Code,
  type Pattern,
} from "./mrt";
import { maxZip, upcoming, type Schedule } from "./gtfs";
import Reader from "./gtfs-worker?worker&inline";
import "./mrt.css";

type Choice = { code: Code; way: 0 | 1 };
const entrance = (code: Code) => district.stops.find((s) => s.id === stations[code].entrance);
const path = (code: Code) => `#site/${stations[code].entrance}`;
const external = { target: "_blank", rel: "noreferrer" };

const WORKER_TIMEOUT_MS = 15000;

function Departures({ code, way, now }: Choice & { now: number }) {
  const [feed, setFeed] = useState<Schedule>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const job = useRef<Worker | null>(null);
  const timer = useRef<number | null>(null);
  const mounted = useRef(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stopJob = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    job.current?.terminate();
    job.current = null;
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopJob();
    };
  }, [stopJob]);
  async function read(file: File) {
    stopJob();
    setError("");
    setFeed(undefined);
    if (file.size === 0) {
      setError("Select a non-empty GTFS ZIP archive.");
      return;
    }
    if (file.size > maxZip) {
      setError("Select a GTFS ZIP up to 16 MiB.");
      return;
    }
    setBusy(true);
    try {
      const worker = new Reader();
      job.current = worker;
      const done = () => {
        if (job.current !== worker) return false;
        stopJob();
        setBusy(false);
        return true;
      };
      timer.current = window.setTimeout(() => {
        if (done()) setError("Timed out reading timetable archive.");
      }, WORKER_TIMEOUT_MS);
      worker.onmessage = ({ data }) => {
        if (!done()) return;
        if (!data || typeof data !== "object") {
          setError("Could not read schedule data from worker.");
          return;
        }
        const reply = data as { feed?: Schedule; error?: unknown };
        if (reply.error) {
          setError(`Could not load timetable: ${String(reply.error)}`);
          return;
        }
        if (reply.feed && Array.isArray(reply.feed.entries) && reply.feed.services instanceof Map) {
          setFeed(reply.feed);
        } else {
          setError("Could not read schedule data from worker.");
        }
      };
      worker.onmessageerror = () => {
        if (done()) setError("Could not read schedule data from worker.");
      };
      worker.onerror = () => {
        if (done()) setError("The schedule reader could not run. Try a current browser.");
      };
      const buffer = await file.arrayBuffer();
      if (mounted.current && job.current === worker) worker.postMessage(buffer, [buffer]);
    } catch {
      stopJob();
      if (mounted.current) {
        setBusy(false);
        setError("Could not read this file.");
      }
    }
  }
  const departures = feed ? upcoming(feed, now, code, way) : [];
  return (
    <section className="mrt-import">
      <h2>
        {feed ? "Scheduled departures" : "Next trains"}{" "}
        <span aria-live="polite">
          {busy ? "Reading timetable…" : feed ? "Local GTFS" : "No timetable loaded"}
        </span>
      </h2>
      {feed ? (
        <>
          <p>Via {directions[code][way].next} · next 90 min · now (SGT)</p>
          {departures.length ? (
            <ol>
              {departures.map((d) => (
                <li key={`${d.at}-${d.id}`}>
                  <b>
                    {d.time}
                    {d.nextDay ? " +1" : ""}
                  </b>
                  {d.wait} min
                </li>
              ))}
            </ol>
          ) : (
            <p>No matching departures in this file. Check coverage, service dates and direction.</p>
          )}
          <p>Imported schedule only. No delay or cancellation updates.</p>
        </>
      ) : (
        <p>Import a Singapore train timetable to see scheduled departures. The file stays in this view.</p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="mrt-files">
        <label className="mrt-load">
          <Upload size={15} aria-hidden="true" />
          {busy ? "Reading…" : feed ? "Replace ZIP" : "Import GTFS ZIP"}
          <input
            ref={fileInputRef}
            type="file"
            aria-label={busy ? "Reading…" : feed ? "Replace ZIP" : "Import GTFS ZIP"}
            accept=".zip,application/zip"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void read(file);
            }}
          />
        </label>
        {feed && (
          <button
            type="button"
            onClick={() => {
              setFeed(undefined);
              setError("");
              fileInputRef.current?.focus();
            }}
          >
            Remove file
          </button>
        )}
      </div>
    </section>
  );
}

function Timetable({ code, way }: Choice) {
  const [now, setNow] = useState(Date.now);
  const [override, setOverride] = useState<Pattern | "">("");
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 10000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const today = railDay(now),
    day = override || today.day;
  const station = stations[code],
    dir = directions[code][way],
    entry = entrance(code);
  const { first, last } = boundaries(dir, { day });
  const isRegular = !override && !today.eve && today.inCalendar;
  const before = today.minute < first;
  const remaining = (before ? first : last) - today.minute;
  const dayLabel = new Date(`${today.date}T00:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return (
    <aside className="mrt-panel" aria-label="MRT information">
      <div className="mrt-head">
        <a href="#site" className="inline">
          <ArrowLeft size={15} />
          All stops
        </a>
        <span>Not live · {clock(today.minute)} SGT</span>
      </div>
      <div className="mrt-picker">
        {codes.map((c) => (
          <a key={c} href={path(c)} aria-current={c === code ? "page" : undefined}>
            <b data-code={c}>{c}</b>
            {stations[c].line}
          </a>
        ))}
      </div>
      <h1>{station.name}</h1>
      {entry && (
        <p className="mrt-distance">
          Exit {entry.ref} · ~{Math.round(Math.hypot(...entry.p))} m straight line from Newport
        </p>
      )}
      <div className="mrt-directions">
        {directions[code].map((d, i) => (
          <a
            key={d.nextCode}
            href={`${path(code)}/${d.nextCode}`}
            aria-label={`Towards ${d.towards}`}
            aria-current={i === way ? "true" : undefined}
          >
            <span>{d.label}</span>
            <b>{d.towards}</b>
          </a>
        ))}
      </div>
      <div className="mrt-next">
        <b>{code}</b>
        <ArrowRight size={16} />
        Next stop: {dir.next} · {dir.nextCode}
      </div>
      <Departures code={code} way={way} now={now} />
      <section className="mrt-times">
        <div className="mrt-head">
          <h2>Regular hours</h2>
          <select
            aria-label="Service day pattern"
            value={override}
            onChange={(e) => setOverride(e.target.value as Pattern | "")}
          >
            <option value="">Auto · {today.day}</option>
            {patterns.map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </div>
        <p>
          {dir.scope} · {override ? "Compare day types" : dayLabel}
        </p>
        <div className="mrt-pair">
          <div>
            First train<strong>{clock(first)}</strong>
          </div>
          <div>
            {dir.scope === "Full loop" ? "Last full loop" : "Last train"}
            <strong>
              {clock(last)}
              {last >= 1440 && <sup>+1 day</sup>}
            </strong>
          </div>
        </div>
        {dir.scope === "Full loop" && <p className="mrt-short">Later trains terminate early</p>}
        {dir.other.map(([label, time]) => (
          <div key={label} className="mrt-extra">
            <span>{label}</span>
            <b>{time}</b>
          </div>
        ))}
        {isRegular && remaining >= 0 && (
          <p className="mrt-limit">
            Scheduled {before ? "first" : "last"} {dir.scope === "Full loop" ? "full loop" : "train"}{" "}
            {remaining === 0
              ? "at this minute"
              : `in ${Math.floor(remaining / 60)} h ${remaining % 60} min`}
          </p>
        )}
        {!override && today.inCalendar && today.eve && (
          <p className="mrt-warn">Holiday eve · check special hours with SMRT. Regular times only.</p>
        )}
        {!override && !today.inCalendar && (
          <p className="mrt-warn">
            Calendar outside snapshot. Confirm dates and public holidays with SMRT.
          </p>
        )}
        <p className="mrt-source">
          SMRT · Snapshot 13 Dec 2026
          <br />
          This view changes service day at 03:00 SGT. Check for special hours and disruptions before travelling.
        </p>
        <div className="mrt-links">
          <a
            {...external}
            href={`https://journey.smrt.com.sg/journey/station_info/${station.slug}/first-and-last-train/`}
          >
            SMRT timetable <ArrowUpRight size={14} />
          </a>
          <a {...external} href="https://www.lta.gov.sg/content/ltagov/en/map/train.html">
            LTA status <ArrowUpRight size={14} />
          </a>
        </div>
      </section>
      <details>
        <summary>Frequency &amp; sources</summary>
        <p>
          <a
            className="inline"
            {...external}
            href="https://www.lta.gov.sg/content/ltagov/en/getting_around/public_transport/rail_network.html"
          >
            LTA network guide ↗
          </a>
          : 2–3 min at 07:00–09:00, about 5–7 min off peak. Not a wait estimate for this station.
        </p>
        <p>
          Regular timetable snapshot only. Auto uses the{" "}
          <a
            className="inline"
            {...external}
            href="https://www.mom.gov.sg/employment-practices/public-holidays"
          >
            Singapore holiday calendar ↗
          </a>{" "}
          from 13 Dec 2026 through 2027. Only a local static train ZIP can supply individual scheduled
          trips. No live alerts or positions.
        </p>
      </details>
      <a className="inline" href="#review/travel">Changi journey requirements →</a>
    </aside>
  );
}

function RailScene({ code, way, children }: Choice & { children: ReactNode }) {
  const [elapsed, setElapsed] = useState(0),
    [playing, setPlaying] = useState(false);
  const track = stations[code].tracks[way],
    dir = directions[code][way];
  const pose = trainPose(track, elapsed);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setElapsed((t) => Math.min(12, t + 0.05)), 50);
    return () => clearInterval(timer);
  }, [playing]);
  useEffect(() => {
    if (elapsed >= 12) setPlaying(false);
  }, [elapsed]);
  return (
    <section className="mrt-scene" aria-label="Train movement study">
      <div className="mrt-maphead">
        <div>
          <p className="kicker">Newport Plaza</p>
          <p className="mrt-maptitle">Nearby MRT</p>
        </div>
        <span aria-hidden="true">↑ N</span>
      </div>
      <div className="mrt-plot">
        <svg
          viewBox="-155 -513 747 666"
          aria-label="Newport, mapped MRT lines, station stops and selected entrances"
        >
          <title>Newport, mapped MRT lines, station stops and selected entrances</title>
          {children}
          {codes.map((c) => (
            <g key={c} opacity={c === code ? 1 : 0.54}>
              {stations[c].tracks.map((t, i) => (
                <polyline
                  key={t.way}
                  data-track={t.way}
                  stroke={stations[c].colour}
                  strokeWidth={c === code && i === way ? 8 : 3}
                  points={t.p.map((p) => p.join(",")).join(" ")}
                  fill="none"
                  strokeLinejoin="round"
                />
              ))}
            </g>
          ))}
          <g transform="translate(0 -70)">
            <rect x="-62" y="-20" width="124" height="36" fill="#113340" rx="7" />
            <text fill="white" textAnchor="middle" y="5" fontSize="21" fontWeight="650">
              Newport
            </text>
            <path d="M0,16V38" stroke="#113340" strokeWidth="2" />
          </g>
          {codes.map((c) => {
            const st = stations[c],
              entry = entrance(c),
              t = st.tracks[c === code ? way : 0],
              p = t.p[t.at];
            if (!entry) return null;
            const sign = c === "CC32" ? 1 : -1;
            return (
              <g key={c}>
                <a
                  href={path(c)}
                  aria-label={`Show ${st.name} timetable`}
                  aria-current={c === code ? "page" : undefined}
                >
                  <g transform={`translate(${p})`}>
                    <rect x="-44" y={sign === 1 ? -15 : -83} width="88" height="98" fill="transparent" />{" "}
                    <path stroke="#173745" strokeWidth="2" d={`M0,0v${50 * sign}`} />
                    <circle
                      r={c === code && elapsed > 0 ? 21 : 14}
                      stroke="#153542"
                      strokeWidth="5"
                      fill="white"
                    />
                    <g transform={`translate(0 ${sign * 65})`}>
                      <rect
                        x="-47"
                        y="-21"
                        rx="8"
                        width="94"
                        height="42"
                        stroke="white"
                        strokeWidth="3"
                        fill={st.colour}
                      />
                      <text
                        fill={c === "CC32" ? "#172f39" : "white"}
                        textAnchor="middle"
                        y="8"
                        fontSize="24"
                        fontWeight="750"
                      >
                        {c}
                      </text>
                    </g>
                  </g>
                </a>
                <a href={path(c)} aria-label={`${st.name} exit ${entry.ref}`}>
                  <g transform={`translate(${entry.p})`}>
                    <path
                      d={`M0,0l-44,${sign * 56}h-24`}
                      stroke="#315562"
                      strokeWidth="2"
                      strokeDasharray="5 4"
                      fill="none"
                    />
                    <circle r="9" fill="#163d4b" stroke="white" strokeWidth="3" />
                    <g transform={`translate(-99 ${sign * 56})`}>
                      <rect
                        x="-79"
                        y="-18"
                        width="158"
                        height="36"
                        fill="white"
                        stroke={st.colour}
                        strokeWidth="3"
                        rx="6"
                      />
                      <text fontSize="21" textAnchor="middle" y="7" fontWeight="650" fill="#163747">
                        {c} · Exit {entry.ref}
                      </text>
                    </g>
                  </g>
                </a>
              </g>
            );
          })}
          {elapsed > 0 && (
            <g
              pointerEvents="none"
              data-moving-train={track.stop}
              transform={`translate(${pose.x} ${pose.y}) rotate(${pose.angle})`}
            >
              <rect
                x="-41"
                y="-12"
                width="82"
                height="24"
                rx="9"
                fill="#102936"
                stroke="white"
                strokeWidth="3"
              />
              <path d="M-25,-8v16M-9,-8v16M7,-8v16" stroke="#b4d5df" strokeWidth="4" />
              <path fill="#fff" d="M17,-7L32,0L17,7Z" />
            </g>
          )}
        </svg>
      </div>
      <div className="mrt-key">
        <span>● Entrance　◎ Train stop</span>
        <a {...external} href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap contributors · ODbL
        </a>
      </div>
      <div className="mrt-demo">
        <div className="mrt-head">
          <strong>Simulated movement</strong>
          <span>{elapsed > 0 ? pose.phase : "Not a live position"}</span>
        </div>
        <div className="mrt-bar">
          <button
            className="primary"
            type="button"
            aria-pressed={playing}
            onClick={() => {
              if (elapsed >= 12) setElapsed(0);
              setPlaying(!playing);
            }}
          >
            {playing ? (
              <Pause size={15} />
            ) : elapsed >= 12 ? (
              <RotateCcw size={15} />
            ) : (
              <Play size={15} />
            )}
            {playing ? "Pause demo" : elapsed >= 12 ? "Replay demo" : "Play demo"}
          </button>
          <input
            type="range"
            aria-label="Train demo"
            aria-valuetext={`${elapsed.toFixed(1)} s — ${elapsed > 0 ? pose.phase : "Ready"}`}
            min={0}
            max={12}
            step={0.05}
            value={elapsed}
            onChange={(e) => {
              const next = Number(e.target.value);
              setPlaying(false);
              setElapsed(Number.isFinite(next) ? Math.max(0, Math.min(12, next)) : 0);
            }}
          />
          <span>{elapsed.toFixed(1)} s</span>
        </div>
        <p>
          {code} → {dir.next} · Illustrative speed and dwell, independent of train times.
        </p>
      </div>
    </section>
  );
}

export function MrtBoard({ code, next, children }: { code: Code; next?: string; children: ReactNode }) {
  const way = directions[code][1].nextCode === next ? 1 : 0;
  return (
    <main className="mrt-workspace">
      <RailScene code={code} way={way} key={`${code}-${way}`}>
        {children}
      </RailScene>
      <Timetable code={code} way={way} />
    </main>
  );
}
