import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { register } from "./register";
import type { Selection } from "./review";
import { zones } from "./services";

const local = location.protocol === "http:" && location.hostname === "127.0.0.1" &&
  Boolean(document.querySelector('meta[name="newport-local"][content="v1"]'));
const systems = { cooling: "Cooling", power: "Electrical", bms: "BMS" };
function save(model: typeof register) {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(new Blob([JSON.stringify(model)], { type: "application/geo+json" }));
  anchor.download = "newport-l08-proposed.geojson";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

export function Register({ selected, zone, layer }: Selection) {
  const [model, setModel] = useState<typeof register | null>(local ? null : register);
  const [failed, setFailed] = useState(false);

  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!local || failed) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let active = true;
    fetch("/api/v1/services.geojson", { signal: controller.signal, redirect: "error", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Register request failed");
        const next = await response.json();
        // This version is bound to the exact geometry and ID set in the portable model.
        if (JSON.stringify(next) !== JSON.stringify(register)) throw new Error("Different model revision");
        if (active) setModel(next);
      })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [failed]);
  if (failed) return <div role="alert">Register unavailable. Check the local server and rebuild if the model changed.
    <button className="secondary" type="button" onClick={() => setFailed(false)}>Retry</button>
  </div>;
  if (!model) return <p>Checking the local service register…</p>;
  const needle = query.trim().toLowerCase();
  const matches = model.features.filter(({ id, properties: p }) =>
    [id, p.tag, p.name, p.scope, ...p.zones, ...p.layers, ...p.points.flatMap((pt) => [pt.id, pt.label])]
      .some((s) => s.toLowerCase().includes(needle)));
  const current = model.features.find((f) => f.id === (selected || "L08-AHU"));
  const p = current?.properties;
  return <>
    <div className="register-head">
      <div><p className="kicker">Level 8 · Proposed services</p>
        <b>{local ? "Local API · study model" : "Offline model"}</b> · No live readings</div>
      <button type="button" className="secondary" onClick={() => save(model)}><Download size={16} /> Export GeoJSON</button>
    </div>
    <div className="register-grid">
      <section className="device-search">
        <label>Find equipment or point<input type="search" placeholder="AHU-S, SW, CO2…" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <p className="muted">{matches.length} of {model.features.length} devices</p>
        <div className="device-index">
          {matches.map(({ id, properties: d }) => <a key={id} href={`#review/assets/${id}`}
            aria-current={current?.id === id ? "true" : undefined}><code>{id}</code>{d.name}</a>)}
          {!matches.length && <p>No match. Try a zone or point ID.</p>}
        </div>
      </section>
      {current && p ? <section className="device-record">
        <p className="kicker">{current.id} · {p.scope}</p>
        <h1>{p.tag} · {p.name}</h1>
        <p>{p.note}</p>
        <p className="muted">{current.geometry ? `Diagram anchor ≈ ${current.geometry.coordinates[1].toFixed(5)}° N, ${current.geometry.coordinates[0].toFixed(5)}° E · not surveyed` : "No floor position · omitted from map placement"}</p>
        <h2>Linked service routes</h2>
        {p.zones.map((z) => <div className="register-route" key={z}>
          <b>{z} · {zones.find((x) => x.id === z)?.name}</b>
          {p.routes.filter((r) => r.zone === z).map((r) => <a key={r.layer} href={`#building/8/${r.layer}/${z}/${current.id}`}
            aria-current={z === zone && layer === r.layer ? "true" : undefined}>{systems[r.layer]} →</a>)}
        </div>)}
        <h2>Proposed BMS points</h2>
        {p.points.map((point) => <div key={point.id} className="register-point"><code>{point.id}</code>
          <span>{point.label} · {point.unit}</span><small>{point.role}</small></div>)}
        {!p.points.length && <p>No point assigned in this study.</p>}
        {current.id === "L08-IAQ" && <a className="inline" href="#review/data">Test CO₂ reading quality →</a>}
      </section> : <p>Unknown device. Select one from the register.</p>}
    </div>
    <p className="muted">GeoJSON covers the entire register, not this filter. Route membership is not proof of installed service. Approximate site reference · {model.attribution}.</p>
  </>;
}
