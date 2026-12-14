import { useMemo } from "react";
import { ZoneTrends, Readiness, type StudyControl } from "./building-trends";
import { ZoneInvestigation } from "./building-investigation";
import { ZoneHistorian } from "./building-historian";
import { SelectedGreenIndicator } from "./building-green";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Fan,
  Wind,
  Zap,
  MapPin,
  TrainFront,
  Info,
  ExternalLink,
  Layers,
} from "lucide-react";
import { assets, floors } from "./assets";
import { Viewer } from "./viewer";
import "./building.css";
import { Circuit, ServiceLayers } from "./building-services";
import { deviceOn, layers, trace, zones, type Zone } from "./services";
import { RailPanel } from "./building-rail";
import { directions, type Code } from "./mrt";
import type { RailChoice } from "./rail-model";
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
const storeys = Array.from({ length: 45 }, (_, i) => i + 1);
function programme(level: number) {
  return level === 1
    ? "Food & beverage"
    : level < 10
      ? "Offices"
      : level < 23
        ? "Serviced apartments"
        : "Residences";
}
function Filter({
  level,
  mrt,
  zone,
  cutaway,
}: {
  level: number;
  mrt: boolean;
  zone: Zone;
  cutaway: boolean;
}) {
  return (
    <div className="b-filter">
      <label>
        <Layers size={17} />
        <select
          aria-label="Filter by level"
          value={mrt ? "mrt" : level}
          onChange={(e) => {
            location.hash = e.target.value === "0" ? "building" : `building/${e.target.value}`;
          }}
        >
          {mrt && (
            <option value="mrt" disabled>
              MRT context
            </option>
          )}
          <option value={0}>All levels</option>
          {storeys.map((n) => (
            <option key={n} value={n}>
              L{String(n).padStart(2, "0")} · {programme(n)}
            </option>
          ))}
        </select>
      </label>
      {floors
        .slice()
        .reverse()
        .map((n) => (
          <a
            key={n}
            href={n === 8 ? `#building/8/zone/${zone.id}` : `#building/${n}`}
            aria-current={!cutaway && level === n ? "true" : undefined}
          >
            Level {n}
          </a>
        ))}
      <a href={`#building/8/cooling/${zone.id}`} aria-current={cutaway ? "true" : undefined}>
        L8 M&E
      </a>
      <a href="#building/mrt/CC32" aria-current={mrt ? "true" : undefined}>
        <TrainFront size={16} /> MRT
      </a>
    </div>
  );
}
function Envelope({ level }: { level: number }) {
  return (
    <>
      <p className="kicker">{programme(level)} · Exterior</p>
      <h1>Level {level}</h1>
      <p className="muted">
        Only the architectural envelope is modelled here. Equipment studies cover L8 and L9. Zone trends
        are available on L8 only.
      </p>
      <a className="inline" href="#building">
        <ArrowLeft size={16} /> Whole building
      </a>
    </>
  );
}
function Overview() {
  return (
    <>
      <p className="kicker">Newport Plaza · Office study</p>
      <h1>Newport Tower</h1>
      <a className="address" href="#site">
        <MapPin size={14} />
        80 Anson Road <ArrowUpRight size={14} />
      </a>
      <p className="muted">45 storeys · 215 m · Concept model</p>
    </>
  );
}
function Guide() {
  return (
    <details className="b-more b-guide">
      <summary>Operator guide &amp; limitations</summary>
      <p className="muted">
        Study workspace only. No live BMS telemetry, surveyed BIM/IFC placements, Green Mark
        certification, real Changi ETAs or control/dispatch paths are connected. Missing values are
        always withheld rather than shown as zero or normal.
      </p>
      <h3 className="subhead">5-stop demo route</h3>
      <ol className="b-guide-list">
        <li>
          <a className="inline b-guide-link" href="#building/8/cooling/SE/L08-AHU">
            L8 cooling cutaway
          </a>{" "}
          — follow AHU-S → VAV-SE and directional air guide.
        </li>
        <li>
          <a className="inline b-guide-link" href="#review/assets/VAV-SE/SE/cooling">
            BIM/GIS service register
          </a>{" "}
          — inspect geometry bounds, service chain and synthetic IFC crosswalk.
        </li>
        <li>
          <a className="inline b-guide-link" href="#review/investigation/fan/SE/660">
            Operational investigation
          </a>{" "}
          — compare fan run proof vs command echo, outage vs inactivity and read-only maintenance
          notes.
        </li>
        <li>
          <a className="inline b-guide-link" href="#review/historian/recovery/L08-IAQ.CO2">
            Synthetic iBMS historian
          </a>{" "}
          — verify explicit gaps, late arrivals, conflicts, 60 s expiry and recovery.
        </li>
        <li>
          <a className="inline b-guide-link" href="#green/iaq/unconnected">
            Green Mark gate
          </a>{" "}
          &amp;{" "}
          <a className="inline b-guide-link" href="#review/travel">
            Changi travel gate
          </a>{" "}
          — inspect fail-closed readiness gates and honest JSON exports.
        </li>
      </ol>
    </details>
  );
}
function Context() {
  return (
    <details className="b-more">
      <summary>Architecture & sources</summary>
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
    </details>
  );
}
function Detail({ level, active, zone }: { level: number; active?: string; zone: Zone }) {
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
        {level === 8
          ? "Proposed layout. No BMS connected."
          : "Partial study only. One of two specified AHUs shown. No BMS connected."}
      </div>
      {level === 8 && (
        <a
          className="inline service-link"
          href={
            selected
              ? `#building/8/${selected.tag === "DB" ? "power" : selected.tag === "IAQ" ? "bms" : "cooling"}/${zone.id}/${selected.id}`
              : `#building/8/cooling/${zone.id}`
          }
        >
          Trace Level 8 services <ArrowUpRight size={16} />
        </a>
      )}
      <h2 className="b-sub-h2">Mechanical & electrical</h2>
      {assets
        .filter((a) => a.level === level)
        .map((a) => {
          const Icon = a.tag.startsWith("AHU") ? Fan : a.tag === "DB" ? Zap : Wind;
          return (
            <a
              key={a.id}
              className={`pick ${active === a.id ? "selected" : ""}`}
              aria-current={active === a.id ? "true" : undefined}
              href={`#building/${level}/${a.id}`}
            >
              <Icon color={`#${a.color.toString(16).padStart(6, "0")}`} />
              <span>
                <b>{a.name}</b>
                <small>
                  {a.id}
                  {a.label === "AHU-S" ? " · South" : ""}
                </small>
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
    </>
  );
}
export function Building({
  level,
  active,
  mrt,
  selection,
  deviceId,
  study,
  setStudy,
}: StudyControl & {
  level: number;
  active?: string;
  mrt: boolean;
  selection?: string;
  deviceId?: string;
}) {
  const layer = level === 8 ? layers.find((id) => id === active) : undefined;
  const zoneId = layer || active === "zone" ? selection : active === "L08-AHU-N" ? "NE" : "SE";
  const zone = zones.find((z) => z.id === zoneId) ?? zones[3];
  const route = useMemo(() => (layer ? trace(zone, layer) : undefined), [layer, zone]);
  const device = route && deviceOn(route, deviceId);
  const code: Code = active === "EW15" ? "EW15" : "CC32";
  const rail: RailChoice | undefined = mrt
    ? { code, way: directions[code][1].nextCode === selection ? 1 : 0 }
    : undefined;
  return (
    <main className="workspace hub">
      <section className="b-stage" aria-label="Building model">
        <Filter level={level} mrt={mrt} zone={zone} cutaway={!!route} />
        <Viewer level={level} zone={zone} active={device?.id ?? active} services={route} rail={rail} />
        {level === 8 && <ServiceLayers zone={zone} layer={layer} />}
      </section>
      <aside key={`info-${mrt ? "mrt" : route ? "route" : level}`}>
        {route && device ? (
          <Circuit route={route} device={device} />
        ) : rail ? (
          <RailPanel {...rail} />
        ) : level && !floors.includes(level) ? (
          <Envelope level={level} />
        ) : level ? (
          <Detail level={level} active={active} zone={zone} />
        ) : (
          <Overview />
        )}
        {(!level || level === 8) && !mrt && (
          <>
            <ZoneTrends
              study={study}
              setStudy={setStudy}
              zone={zone}
              electrical={layer === "power" || active === "L08-DB"}
              overview={!level}
            />
            <ZoneInvestigation study={study} setStudy={setStudy} zone={zone} />
            <ZoneHistorian zone={zone} deviceId={device?.id ?? active} />
          </>
        )}
        <SelectedGreenIndicator />
        <Readiness />
        <Guide />
        <Context />
      </aside>
    </main>
  );
}
