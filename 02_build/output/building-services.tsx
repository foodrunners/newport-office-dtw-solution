import { ArrowUpRight, ArrowLeft } from "lucide-react";
import { layers, lines, zones, type Layer, type Device, type Trace, type Zone } from "./services";

const names = { cooling: "Cooling", power: "Electrical", bms: "BMS" };
export function ZoneLinks({ zone, level, layer }: { zone: Zone; level: number; layer?: Layer }) {
  return (
    <fieldset className="b-options b-zones" aria-label="Level 8 zone">
      {zones.map((z) => (
        <a
          href={`#building/${level}/${layer ?? "zone"}/${z.id}`}
          key={z.id}
          aria-current={zone.id === z.id ? "true" : undefined}
          title={z.name}
        >
          {z.id}
        </a>
      ))}
    </fieldset>
  );
}
export function ServiceLayers({ zone, layer }: { zone: Zone; layer?: Layer }) {
  return (
    <div className="b-layers">
      <fieldset className="b-options" aria-label="Level 8 layers">
        <a href={`#building/8/zone/${zone.id}`} aria-current={!layer ? "true" : undefined}>
          Assets
        </a>
        {layers.map((id) => (
          <a
            key={id}
            href={`#building/8/${id}/${zone.id}`}
            aria-current={layer === id ? "true" : undefined}
          >
            {names[id]}
          </a>
        ))}
      </fieldset>
      <ZoneLinks level={8} zone={zone} layer={layer} />
    </div>
  );
}
export function Circuit({ route, device }: { route: Trace; device: Device }) {
  const { layer, zone, steps, branches, runs } = route;
  const path = `${layer}/${zone.id}`;
  return (
    <section className="b-circuit">
      <a href="#building" className="inline">
        <ArrowLeft size={15} /> Whole building
      </a>
      <p className="kicker">
        Newport Plaza · L08 · {zone.id} · {names[layer]} · {device.id}
      </p>
      <h1>
        {names[layer]} · {zone.name}
      </h1>
      <div className="b-key">
        {Array.from(new Set(runs.map((r) => r.kind))).map((k) => (
          <span key={k}>
            <i
              aria-hidden="true"
              style={{
                borderColor: lines[k][1],
                borderStyle: k === "return" || k === "data" || k === "local" ? "dashed" : "solid",
              }}
            />
            {lines[k][0]}
          </span>
        ))}
      </div>
      <select
        aria-label="Equipment on route"
        value={device.id}
        onChange={(e) => {
          location.hash = `building/8/${path}/${e.target.value}`;
        }}
      >
        {[...steps, ...branches].map((d) => (
          <option key={d.id} value={d.id}>
            {d.tag} · {d.title}
          </option>
        ))}
      </select>
      <p className="muted">
        {!device.location && <b>No floor position. </b>}
        {device.note}
      </p>
      <a className="inline" href={`#systems/${path}/${device.id}`}>
        Floor plan & point details <ArrowUpRight size={15} />
      </a>
      <a className="inline" href={`#site/device/${device.id}`}>
        Site / GeoJSON context
      </a>
      <a className="inline" href={`#review/assets/${device.id}/${zone.id}/${layer}`}>Service register</a>
    </section>
  );
}
