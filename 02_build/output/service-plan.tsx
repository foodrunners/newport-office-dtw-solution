import { useCallback, useRef } from "react";
import { AirGuide } from "./air-guide";
import { terraces } from "./architecture";
import { plate, soften, type Ring } from "./plans";
import { airMarkers, supplyPath, lines, trace, zones, type Device, type Run, type Trace, type Zone } from "./services";

const points = (ring: Ring) => ring.map((p) => p.join(",")).join(" ");
const floor = points(plate(8));
const deck = points(soften(terraces[8], 1.2));

// The north-up drawing shares the cutaway's east/south frame. The grey
// branches orient the reader; only the selected trace has equipment links.
export function Underlay() {
  return (
    <g pointerEvents="none">
      <defs>
        <pattern id="canopy-grid" width="2" height="2" patternUnits="userSpaceOnUse">
          <rect width="2" height="2" fill="#deecf0" stroke="#c5dbe0" strokeWidth=".12" />
        </pattern>
        <pattern id="deck-hatch" width=".9" height=".9" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
          <rect width=".9" height=".9" fill="#e0ebdf" />
          <path d="M0 0V.9" stroke="#abcdaf" strokeWidth=".22" />
        </pattern>
      </defs>
      <rect x="-12" y="-9.7" width="20" height="14.7" fill="url(#canopy-grid)" />
      <polygon points={deck} fill="url(#deck-hatch)" stroke="#96b6a2" strokeWidth=".18" />
      <polygon points={floor} fill="#fff" stroke="#66838c" strokeWidth=".28" />
      <g transform={`translate(-28 -1) rotate(${(-0.84 * 180) / Math.PI})`}>
        <rect x="-15" y="-6.5" width="30" height="13" fill="#edf1f2" stroke="#b2c3c8" strokeWidth=".15" />
        {[-1, 1].map((side) => (
          <g key={side} fill="#d6e0e3" stroke="#aebfc6" strokeWidth=".14">
            <rect x={side * 11.76 - 2.95} y="-6.22" width="5.9" height="12.44" />
            {[-2, -1, 0, 1, 2].map((i) => (
              <rect key={i} x={i * 3.38 - 1.52} y={side * 4.13 - 1.99} width="3.04" height="3.98" />
            ))}
          </g>
        ))}
      </g>
      <rect x="-3.5" y="5.1" width="7" height="3.3" fill="#c9d8dd" />
      <g className="drawing-label">
        <text x="-20" y="-26.5">BERNAM STREET</text>
        <text x="-20" y="29.6">KEPPEL ROAD</text>
        <text x="-2" y="-2.1">VOID</text>
        <text transform="translate(15.7 9.2) rotate(-39)">TERRACE</text>
      </g>
      <g transform="translate(24 -19)" fill="#36565f">
        <path d="M0 -3L-1.5 1L0 0L1.5 1Z" />
        <text y="3" fontSize="1.65" fontWeight="700">N</text>
      </g>
    </g>
  );
}

function Path({ run }: { run: Run }) {
  const { path, kind } = run;
  const colour = lines[kind][1];
  const weight = kind === "air" ? 0.79 : 0.43;
  // One static directional chevron on the longest span. This is not flow data.
  let length = 0, index = 1;
  for (let i = 1; i < path.length; i++) {
    const dist = Math.hypot(path[i][0] - path[i-1][0], path[i][1] - path[i-1][1]);
    if (dist > length) {
      index = i;
      length = dist;
    }
  }
  const [x, y] = path[index-1], [u, v] = path[index];
  const angle = (Math.atan2(v-y, u-x) * 180) / Math.PI;
  return (
    <g fill="none" strokeLinejoin="round" strokeLinecap="round" pointerEvents="none">
      <polyline points={points(path)} stroke="white" strokeWidth={weight + 0.28} />
      <polyline points={points(path)} stroke={colour} strokeWidth={weight}
        strokeDasharray={kind === "return" ? "1.2 .55" : kind === "local" || kind === "data" ? ".48 .57" : undefined} />
      {kind !== "air" && length > 6 && (
        <path d="M-.62 -.77L.37 0L-.62 .77" stroke={colour} strokeWidth=".44"
          transform={`translate(${(x+u)/2} ${(y+v)/2}) rotate(${angle})`} />
      )}
    </g>
  );
}

type PlanProps = {
  route: Trace;
  fit: boolean;
  active: string;
  zoneLink: (zone: Zone) => string;
  deviceLink: (device: Device) => string;
};
function routeBounds(route:Trace){
  const vertices = [...route.runs.flatMap((r)=>r.path), route.zone.badge];
  const x=vertices.map(([u])=>u), y=vertices.map(([,v])=>v);
  const left=Math.min(...x), top=Math.min(...y);
  return [left-5,top-4,Math.max(...x)-left+10,Math.max(...y)-top+8].join(" ");
}
export function ServicePlan({ route, active, zoneLink, deviceLink, fit }: PlanProps) {
  const arrows = useRef<SVGGElement>(null);
  const air = supplyPath(route);
  const move = useCallback((phase: number) => {
    const path = supplyPath(route);
    if (!path) return;
    airMarkers(path.points, phase).forEach(({x,z,angle}, i) => {
      arrows.current?.children[i]?.setAttribute("transform", `translate(${x} ${z}) rotate(${angle * 180 / Math.PI})`);
    });
  }, [route]);
  const devices = [...route.steps, ...route.branches];
  const visibleZones = fit ? [route.zone] : zones;
  const context = visibleZones.filter((z) => z !== route.zone).map((z) => trace(z, route.layer));
  const placed = new Set(devices.map((d) => d.id));
  const neighbours = new Map<string, Device>();
  for (const other of context) {
    for (const d of [...other.steps, ...other.branches]) {
      if (d.location && !placed.has(d.id)) neighbours.set(d.id, d);
    }
  }
  return (
    <>
    <svg
      className="service-plan"
      viewBox={fit ? routeBounds(route) : "-59 -30 92 62"}
      textAnchor="middle"
      aria-label={`Level 8 ${route.layer} floor plan · ${route.zone.name}`}
    >
      <title>Level 8 proposed service zones and equipment</title>
      <Underlay />
      {visibleZones.map((z) => (
        <a key={z.id} data-zone={z.id} aria-label={`Show ${z.name}`} href={zoneLink(z)}
          className="zone-area" aria-current={z === route.zone || undefined}>
          <title>{z.id} · {z.name}</title>
          <polygon points={points(z.area)} />
        </a>
      ))}
      <g stroke="#adc0c6" strokeWidth=".26" fill="none" pointerEvents="none">
        {context.map((other) => (
          <g key={other.zone.id}>
            {other.runs.map((r) => <polyline key={`${r.from}/${r.to}`} points={points(r.path)} />)}
          </g>
        ))}
        {[...neighbours.values()].map((d) => d.location && (
          <g key={d.id} transform={`translate(${d.location.join(" ")})`}>
            {d.tag.startsWith("AHU") ? (
              <>
                <rect x="-3.25" y="-1.3" width="6.5" height="2.6" rx=".5" fill="#fff" />
                <text fill="#546e79" stroke="none" y=".44" className="plan-tag">{d.tag}</text>
              </>
            ) : <circle r=".57" fill="white" />}
          </g>
        ))}
      </g>
      {route.runs.map((run) => <Path key={`${run.from}/${run.to}`} run={run} />)}
      {air && (
        <g ref={arrows} data-air-zone={route.zone.id} pointerEvents="none"
          fill="#eafffc" stroke="#00584f" strokeWidth=".21" strokeLinejoin="round">
          {airMarkers(air.points, 0).map(({x,z,angle}) => (
            <path key={`${route.zone.id}-${x}-${z}-${angle}`} d="M-.86 -.8L1 0L-.86 .8L-.44 0Z"
              transform={`translate(${x} ${z}) rotate(${angle * 180 / Math.PI})`} />
          ))}
        </g>
      )}
      {visibleZones.map((z) => (
        <g key={z.id} className="zone-stamp" pointerEvents="none" transform={`translate(${z.badge.join(" ")})`}>
          <circle r="2.06" fill={z === route.zone ? "var(--route)" : "#e0eaec"} />
          <text y=".54" fill={z === route.zone ? "white" : "#385866"}>{z.id}</text>
        </g>
      ))}
      {devices.map((d) => {
        if (!d.location) return null;
        const width = d.tag.length > 3 ? 6.7 : 4.7;
        return (
          <a href={deviceLink(d)} key={d.id} className="plan-device" aria-label={`Inspect ${d.title}`} aria-current={d.id === active || undefined}>
            <title>{d.title} · {d.id}</title>
            <g transform={`translate(${d.location.join(" ")})`}>
              <rect x={-width/2} y="-1.5" width={width} height="3" rx=".52" />
              <text y=".47" className="plan-tag">{d.tag}</text>
            </g>
          </a>
        );
      })}
    </svg>
    {air && <AirGuide route={route} move={move} />}
    </>
  );
}
