import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Fan,
  Wind,
  Zap,
  MapPin,
  Info,
  ExternalLink,
  Layers,
} from "lucide-react";
import { assets, floors } from "./assets";
import { Viewer } from "./viewer";
import { plate } from "./model";
function Sources() {
  return (
    <details className="sources">
      <summary>
        <Info size={16} /> Model sources
      </summary>
      <p className="muted">
        Public references, not as-built documentation. The project programme and overall height come from
        CDL. Floor shapes, façade, landscaping and storey heights are approximations.
      </p>
      {Object.entries({
        "CDL · development brief":
          "https://www.cdl.com.sg/newsroom/cdl-kicks-off-2026-with-the-launch-of-newport-residences-part-of-rare-freehold-mixed-use-development-at-the-gateway-to-the-cbd-and-the-future-greater-southern-waterfront",
        "Tower · e-brochure": "https://www.newporttower.com.sg/assets/pdf/e-brochure.pdf",
        "Tower · office plans": "https://www.newporttower.com.sg/workspace.html",
        "L8 · bare plan": "https://www.newporttower.com.sg/assets/images/floorplans/L8-Bare.jpg",
        "L9 · bare plan": "https://www.newporttower.com.sg/assets/images/floorplans/L9-Bare.jpg",
        "L34 · Club Vista": "https://newportsingapore.com/images/residence-plan-l34.jpg",
        "Roof · Newport Sky": "https://newportsingapore.com/images/residence-plan-roof-garden.jpg",
        "OSM · commercial footprint": "https://www.openstreetmap.org/way/1343518026",
      }).map(([name, url]) => (
        <a href={url} key={name} className="inline" target="_blank" rel="noreferrer">
          {name}
          <ExternalLink size={13} />
        </a>
      ))}
    </details>
  );
}
function Overview() {
  return (
    <>
      <p className="kicker">Building overview</p>
      <h1>Newport Tower</h1>
      <a className="address" href="#site">
        <MapPin size={14} />
        80 Anson Road <ArrowUpRight size={14} />
      </a>
      <div className="facts">
        <div>
          <strong>45</strong>
          <span>Plaza storeys</span>
        </div>
        <div>
          <strong>
            215 <i>m</i>
          </strong>
          <span>Overall height</span>
        </div>
      </div>
      <div className="between">
        <h3>Office floors</h3>
        <span className="tag">L02–09</span>
      </div>
      <p className="muted">
        Choose a floor, then Plan to compare the two office wings without equipment.
      </p>
      <a href="#systems/cooling/SE" className="inline service-link">Explore Level 8 M&E <ArrowUpRight size={16}/></a>
      {floors.map((n) => (
        <a className="pick floor" key={n} href={`#building/${n}`}>
          <svg viewBox="-64 -36 96 72" aria-hidden="true">
            <polygon
              points={plate(n)
                .map((p) => p.join(","))
                .join(" ")}
              stroke="#008977"
              strokeWidth={2}
              fill="#bce6dd"
            />
            <path d="M-43 6l23-23 9 8-24 24Z" fill="#479e95" />
            <path d="M-12 -9H8V5H-12Z" fill="#8cb9c7" />
          </svg>
          <span>
            <b>Level {n}</b>
            <small>Office · {n === 9 ? "Shorter south wing" : "Anson terrace"}</small>
          </span>
          <ChevronRight />
        </a>
      ))}
      <h3 className="subhead">Development mix</h3>
      <div className="mix">
        {[
          ["23–45", "Residences"],
          ["10–22", "Serviced apartments"],
          ["02–09", "Grade A offices"],
          ["01", "Food & beverage"],
        ].map(([id, v]) => (
          <div key={id}>
            <span>L{id}</span>
            {v}
          </div>
        ))}
      </div>
      <h3 className="subhead">Garden levels</h3>
      <p className="muted">
        L25 Play · L29 Wellness · L34 Club Vista · L37 Fitness · L41 Horizon. Orbit to see the corner
        gardens. Roof lifts the cover to reveal the pool.
      </p>
      <Sources />
    </>
  );
}
function Detail({ level, active }: { level: number; active?: string }) {
  const selected = assets.find((a) => a.id === active && a.level === level);
  return (
    <>
      <a href="#building" className="inline">
        <ArrowLeft size={16} /> Whole building
      </a>
      <div className="between subhead">
        <h1>Level {level}</h1>
        <a className="tag" href={`#building/${level === 9 ? 8 : 9}`}>
          <Layers size={14} /> Go to level {level === 9 ? 8 : 9}
        </a>
      </div>
      <p className="muted">
        {level === 8
          ? "The south wing reaches past the north wing."
          : "The south wing steps back behind the north wing."}{" "}
        The gridded glass canopy spans the void below. This is not a measured plan.
      </p>
      <div className="alert">
        <Info size={17} />
        {level===8?'Proposed layout. No BMS connected.':'Partial study only. One of two specified AHUs shown. No BMS connected.'}
      </div>
      {level===8 && <a className="inline service-link" href={selected?`#systems/${selected.tag==='DB'?'power':selected.tag==='IAQ'?'bms':'cooling'}/${selected.tag==='AHU-N'?'NE':'SE'}/${selected.id}`:'#systems/cooling/SE'}>Trace Level 8 services <ArrowUpRight size={16}/></a>}
      <h3>Mechanical & electrical</h3>
      {assets
        .filter((a) => a.level === level)
        .map((a) => {
          const Icon = a.tag.startsWith("AHU") ? Fan : a.tag === "DB" ? Zap : Wind;
          return (
            <a
              key={a.id}
              className={`pick ${active === a.id ? "selected" : ""}`}
              href={`#building/${level}/${a.id}`}
            >
              <Icon color={`#${a.color.toString(16).padStart(6, "0")}`} />
              <span>
                <b>{a.name}</b>
                <small>{a.id}{a.label==='AHU-S'?' · South':''}</small>
              </span>
              <ChevronRight />
            </a>
          );
        })}
      {selected && (
        <section className="asset">
          <p className="kicker">Data needed · {selected.id}</p>
          <p>{selected.need}</p>
          <a className="primary" href={`#cost/${selected.id}`}>
            Plan a cost <ArrowUpRight size={16} />
          </a>
        </section>
      )}
      <Sources />
    </>
  );
}
export function Building({ level, active }: { level: number; active?: string }) {
  return (
    <main className="workspace">
      <Viewer key={level} level={level} active={active} />
      <aside key={`info-${level}`}>
        {level ? <Detail level={level} active={active} /> : <Overview />}
      </aside>
    </main>
  );
}
