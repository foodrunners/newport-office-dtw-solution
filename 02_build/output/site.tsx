import { useState } from "react";
import { validateRegisterGeometry } from "./geometry-validation";
import { MrtBoard } from "./mrt-board";
import { codes, stations } from "./mrt";
import { register } from "./register";
import { Bus, TrainFront, Building2, Plus, Minus, LocateFixed, ArrowUpRight } from "lucide-react";
import d from "../../01_evidence/output/district.json" with { type: "json" };

const geometryReport = validateRegisterGeometry(register);
const serviceNames = { cooling: "Cooling", power: "Electrical", bms: "BMS" } as const;
const serviceMetrics = { cooling: "temp", power: "power", bms: "co2" } as const;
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
  const deviceMode = stop === "device";
  const deviceFeature =
    deviceMode && next ? (register.features.find((f) => f.id === next) ?? null) : null;
  const devicePos = deviceFeature?.properties.locationMetresEastSouth ?? null;
  const deviceRoute = deviceFeature?.properties.routes[0] ?? null;
  const sel = deviceMode ? 0 : (d.stops.find((s) => String(s.id) === stop)?.id ?? 0);
  const active = d.stops.find((s) => s.id === sel);
  const code = codes.find((c) => stations[c].entrance === sel);
  if (code)
    return (
      <MrtBoard code={code} next={next}>
        {baseMap}
      </MrtBoard>
    );
  const [cx, cz] = devicePos ? devicePos : active ? active.p : [0, -104];
  const span = (devicePos ? 340 : 660) / zoom;
  const center = () => {
    if (!deviceMode) location.hash = "site";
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
          <title>North-up street context and transport stops around Newport Plaza</title>
          {baseMap}
          <g transform={`scale(${1 / zoom})`}>
            <rect x={-45} y={-61} width={90} height={23} rx={5} fill="#113340" />
            <text x={0} y={-46} fontSize={12} fontWeight={700} fill="white" textAnchor="middle">
              Newport
            </text>
          </g>
          {d.stops.map((s) => (
            <g key={s.id} transform={`translate(${s.p}) scale(${1 / zoom})`}>
              <a
                href={`#site/${s.id}`}
                aria-label={`Locate ${s.name}`}
                aria-current={sel === s.id ? "true" : undefined}
              >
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
          {deviceFeature && devicePos && (
            <g
              data-site-device={deviceFeature.id}
              transform={`translate(${devicePos[0]}, ${devicePos[1]}) scale(${1 / zoom})`}
            >
              <title>
                {deviceFeature.properties.tag} · {deviceFeature.properties.name} (approximate
                diagram anchor, not surveyed)
              </title>
              <circle r={15} fill="rgba(0, 117, 109, 0.25)" stroke="#00756d" strokeWidth={2.5} />
              <circle r={5} fill="#112936" stroke="white" strokeWidth={1.5} />
            </g>
          )}
        </svg>
        <div className="viewtitle">
          <span className="kicker">Tanjong Pagar</span>
          <p className="viewtitle-title">Site context</p>
        </div>
        <div className="north" aria-hidden="true">↑ N</div>
        <div className="tools">
          <button
            type="button"
            title="Zoom out"
            aria-label="Zoom out"
            disabled={zoom <= 1}
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
          >
            <Minus />
          </button>
          <button type="button" title="Reset map" aria-label="Reset map" onClick={center}>
            <LocateFixed />
          </button>
          <button
            type="button"
            title="Zoom in"
            aria-label="Zoom in"
            disabled={zoom >= 3}
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(2))))}
          >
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
        {deviceMode ? (
          deviceFeature ? (
            <>
              <p className="kicker">
                {deviceFeature.properties.site} → {deviceFeature.properties.level} →{" "}
                {deviceFeature.properties.zones.join(", ")} →{" "}
                {deviceFeature.properties.services.join(", ")} → {deviceFeature.id}
              </p>
              <h1>
                {deviceFeature.properties.tag} · {deviceFeature.properties.name}
              </h1>
              <p>
                <b>Function:</b> {deviceFeature.properties.deviceFunction}
              </p>
              <p>{deviceFeature.properties.note}</p>
              <p className="muted">
                {deviceFeature.geometry && devicePos
                  ? `Approximate diagram anchor: ${deviceFeature.geometry.coordinates[1].toFixed(5)}° N, ${deviceFeature.geometry.coordinates[0].toFixed(5)}° E (${devicePos[0]} m E, ${devicePos[1]} m S inside L08 plate; geometry ${geometryReport.passed ? "verified" : "flagged"}). Not surveyed.`
                  : "Off-floor Plant device — unmapped geometry omitted from site placement (no invented coordinates)."}
              </p>
              {deviceRoute && (
                <>
                  <a
                    className="inline"
                    href={`#building/8/${deviceRoute.layer}/${deviceRoute.zone}/${deviceFeature.id}`}
                  >
                    Return to 3D Building ({serviceNames[deviceRoute.layer]} · {deviceRoute.zone}){" "}
                    <ArrowUpRight size={15} />
                  </a>
                  <a
                    className="inline"
                    href={`#systems/${deviceRoute.layer}/${deviceRoute.zone}/${deviceFeature.id}`}
                  >
                    Floor plan <ArrowUpRight size={15} />
                  </a>
                  <a
                    className="inline"
                    href={`#review/assets/${deviceFeature.id}/${deviceRoute.zone}/${deviceRoute.layer}`}
                  >
                    Service register
                  </a>
                  <a
                    className="inline"
                    href={`#simulation/reference/${deviceRoute.zone}/660/${serviceMetrics[deviceRoute.layer]}`}
                  >
                    Zone trends <ArrowUpRight size={15} />
                  </a>
                </>
              )}
              <a className="inline" href="#site">
                All nearby stops &amp; MRT
              </a>
            </>
          ) : (
            <>
              <p className="kicker">Site context · Device lookup</p>
              <h1>Unknown device</h1>
              <p className="muted">
                {next
                  ? `No device matches “${next}” in the Level 8 service register.`
                  : "No device ID was specified in the URL. Choose a device from the service register or return to the site map."}
              </p>
              <a className="inline" href="#review/assets">
                Open service register
              </a>
              <a className="inline" href="#site">
                All nearby stops &amp; MRT
              </a>
            </>
          )
        ) : (
          <>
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
              Selected stops and entrances. Distances are straight lines from the model origin, not
              walking routes.
            </p>
            <button
              type="button"
              className={`pick ${!sel ? "selected" : ""}`}
              aria-pressed={!sel}
              onClick={center}
            >
              <Building2 />
              <span>
                Newport Plaza<small>Approximate footprint</small>
              </span>
            </button>
            {d.stops.map((s) => (
              <button
                type="button"
                className={`pick ${sel === s.id ? "selected" : ""}`}
                aria-pressed={sel === s.id}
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
            <a className="inline" href="#review/assets">
              Level 8 service register · GeoJSON
            </a>
            <a className="inline" href="#review/travel">
              Changi journey &amp; road readiness gates →
            </a>
            <p className="note">
              OSM snapshot · 13 Dec 2026. Pick an MRT entrance for regular train times. No live
              arrivals, traffic, airport ETAs or vehicle positions; bus expansion deferred.
            </p>
            <a className="inline" href="#building">
              Open building <ArrowUpRight size={15} />
            </a>
          </>
        )}
      </aside>
    </main>
  );
}
