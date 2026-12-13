import { useState } from "react";
import { MrtBoard } from "./mrt-board";
import { codes, stations } from "./mrt";
import { Bus, TrainFront, Building2, Plus, Minus, LocateFixed, ArrowUpRight } from "lucide-react";
import d from "../../01_evidence/output/district.json" with { type: "json" };
const points = (p: number[][]) => p.map((v) => v.join(",")).join(" ");
const streets = [
  "Anson Road",
  "Keppel Road",
  "Tanjong Pagar Road",
  "Cantonment Road",
  "Enggor Street",
  "Hoe Chiang Road",
  "Maxwell Road",
];
const paths = streets
  .map((name) => d.roads.filter((r) => r.name === name).sort((a, b) => length(b.p) - length(a.p))[0])
  .filter(Boolean);
function length(p: number[][]) {
  return p.slice(1).reduce((l, [x, z], i) => l + Math.hypot(x - p[i][0], z - p[i][1]), 0);
}
const baseMap = (
  <>
    <g fill="#d6dfe0" stroke="#c6d2d4" strokeWidth="0.7">
      {d.buildings.map((p) => (
        <polygon key={points(p)} points={points(p)} />
      ))}
    </g>
    {[true, false].map((outline) => (
      <g
        key={String(outline)}
        stroke={outline ? "#d3dedf" : "#ffffff"}
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      >
        {d.roads.map((r) => (
          <polyline key={points(r.p)} points={points(r.p)} strokeWidth={r.width + (outline ? 2 : 0)} />
        ))}
      </g>
    ))}
    {paths.map((r, i) => {
      const p = r.p[0][0] > r.p[r.p.length - 1][0] ? [...r.p].reverse() : r.p;
      return (
        <g key={r.name}>
          <path id={`road${i}`} d={`M${points(p)}`} fill="none" />
          <text fontSize={9} fill="#556d75" dy="3" textAnchor="middle">
            <textPath href={`#road${i}`} startOffset={r.name === "Tanjong Pagar Road" ? "32%" : "50%"}>
              {r.name}
            </textPath>
          </text>
        </g>
      );
    })}
    <polygon points={points(d.podium)} fill="#39b8a8" stroke="#0d6667" strokeWidth={1.5} />
    <polygon points={points(d.shaft)} fill="#116b6f" />
  </>
);
export function Site({ stop, next }: { stop: string; next?: string }) {
  const [zoom, setZoom] = useState(1);
  const sel = d.stops.find((s) => String(s.id) === stop)?.id ?? 0;
  const active = d.stops.find((s) => s.id === sel);
  const code = codes.find((c) => stations[c].entrance === sel);
  if (code)
    return (
      <MrtBoard code={code} next={next}>
        {baseMap}
      </MrtBoard>
    );
  const [cx, cz] = active ? active.p : [0, -104];
  const span = 660 / zoom;
  const center = () => {
    location.hash = "site";
    setZoom(1);
  };
  return (
    <main className="workspace">
      <div className="view map">
        <svg
          className="atlas"
          viewBox={`${cx - span / 2} ${cz - span / 2} ${span} ${span}`}
          aria-label="North-up street context and transport stops around Newport Plaza"
        >
          {baseMap}
          <g transform={`scale(${1 / zoom})`}>
            <rect x={-45} y={-61} width={90} height={23} rx={5} fill="#113340" />
            <text x={0} y={-46} fontSize={12} fontWeight={700} fill="white" textAnchor="middle">
              Newport
            </text>
          </g>
          {d.stops.map((s) => (
            <g key={s.id} transform={`translate(${s.p}) scale(${1 / zoom})`}>
              <a href={`#site/${s.id}`} aria-label={`Locate ${s.name}`}>
                <title>
                  {s.name} · {s.ref}
                </title>
                <circle
                  r={sel === s.id ? 21 : 16}
                  fill={s.kind === "Bus" ? "#af6035" : "#425d9d"}
                  stroke="white"
                  strokeWidth={3}
                />
                <text fill="white" textAnchor="middle" y={4} fontWeight="bold" fontSize={11}>
                  {s.kind}
                </text>
              </a>
            </g>
          ))}
        </svg>
        <div className="viewtitle">
          <span className="kicker">Tanjong Pagar</span>
          <h2>Site context</h2>
        </div>
        <div className="north">↑ N</div>
        <div className="tools">
          <button
            type="button"
            title="Zoom out"
            disabled={zoom <= 1}
            onClick={() => setZoom(zoom - 0.5)}
          >
            <Minus />
          </button>
          <button type="button" title="Reset map" onClick={center}>
            <LocateFixed />
          </button>
          <button type="button" title="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(zoom + 0.5)}>
            <Plus />
          </button>
        </div>
        <a
          className="credit"
          href="https://www.openstreetmap.org/copyright"
          rel="noreferrer"
          target="_blank"
        >
          © OpenStreetMap contributors · ODbL
        </a>
      </div>
      <aside>
        <p className="kicker">Nearby transport</p>
        <h1>Site map</h1>
        <a className="mrt-start" href={`#site/${stations.CC32.entrance}`} aria-label="Explore MRT">
          <TrainFront size={20} />
          <span>
            Explore MRT<small>Station hours &amp; train demo</small>
          </span>
          <ArrowUpRight size={18} />
        </a>
        <p className="muted">
          Selected stops and entrances. Distances are straight lines from the model origin, not walking
          routes.
        </p>
        <button type="button" className={`pick ${!sel ? "selected" : ""}`} onClick={center}>
          <Building2 />
          <span>
            Newport Plaza<small>Approximate footprint</small>
          </span>
        </button>
        {d.stops.map((s) => (
          <button
            type="button"
            className={`pick ${sel === s.id ? "selected" : ""}`}
            key={s.id}
            onClick={() => {
              location.hash = `site/${s.id}`;
            }}
          >
            {s.kind === "Bus" ? <Bus /> : <TrainFront />}
            <span>
              {s.name}
              <small>
                {s.kind === "Bus" ? "Bus stop" : "MRT entrance"} <span>{s.ref}</span> · ~
                {Math.round(Math.hypot(...s.p))} m
              </small>
            </span>
          </button>
        ))}
        <a className="inline" href="#review/assets">Level 8 service register · GeoJSON</a>
        <p className="note">
          OSM snapshot · 13 Dec 2026. Pick an MRT entrance for regular train times. No live arrivals or
          vehicle positions.
        </p>
        <a className="inline" href="#building">
          Open building <ArrowUpRight size={15} />
        </a>
      </aside>
    </main>
  );
}
