import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, Box, ChevronRight, Download, ExternalLink, Fan, Info, Layers, Network, Scan, Zap } from "lucide-react";
import { assets } from "./assets";
import { downloadTextFile } from "./local-clients";
import { ServicePlan } from "./service-plan";
import { deviceOn, formatPointScheduleCsv, layers, lines, pointList, trace, zones, type Device, type Layer, type Zone } from "./services";
import { Viewer } from "./viewer";
import "./systems.css";

const systems = {
  cooling: { label: "Cooling", icon: Fan, title: "Cooling path", basis: "District chilled water and two air handlers on Level 8.", note: "Water returns from the coil to the riser. Only the air continues to the zone." },
  power: { label: "Electrical", icon: Zap, title: "Lighting circuit", basis: "Dual 22 kV incoming supply at building level.", note: "The switch signals the relay. Sockets branch from the DB. The mechanical board feeds the fan separately." },
  bms: { label: "BMS", icon: Network, title: "Monitoring path", basis: "Integrated monitoring of major M&E equipment.", note: "Dashed lines show possible inputs to a controller, not cabling or a way to control equipment." },
};
const schedule = pointList();
function exportSchedule(): boolean {
  return downloadTextFile(
    "Newport-L08-proposed-points.csv",
    formatPointScheduleCsv(schedule),
    "text/csv;charset=utf-8",
    true,
  );
}

function Evidence({ layer }: {layer: Layer}) {
  return (
    <details className="sources">
      <summary><Info size={16} /> Design basis & limitations</summary>
      <p className="muted"><b>Published:</b> {systems[layer].basis} The brochure gives design specifications, not installed conditions.</p>
      <p className="muted"><b>Proposed:</b> four zones, equipment positions, connections, ownership, tags and points. Routes are schematic. Cutaway heights are exaggerated. No live or simulated readings.</p>
      <a className="inline" target="_blank" rel="noreferrer" href="https://www.newporttower.com.sg/assets/pdf/e-brochure.pdf#page=7">Specifications · p. 7 <ExternalLink size={14} /></a>
      <a className="inline" target="_blank" rel="noreferrer" href="https://www.newporttower.com.sg/assets/images/floorplans/L8-Bare.jpg">Level 8 bare plan <ExternalLink size={14} /></a>
    </details>
  );
}

function DeviceDetail({ device }: {device: Device}) {
  const records = Object.entries(device.points ?? {});
  return (
    <section className="device-detail" aria-live="polite">
      <p className="kicker">{device.id} · {device.scope}</p>
      <h3>{device.title}</h3>
      <p className="muted">{device.note}</p>
      {!device.location && <p className="off-floor">Schematic only · No floor position assigned</p>}
      {records.length > 0 && (
        <div className="point-rows">
          <h4>Proposed points</h4>
          {records.map(([suffix, [label, role, unit]]) => (
            <div key={suffix} title={`${device.id}.${suffix}`}><span>{label}<small>{role}</small></span><b>{unit}</b></div>
          ))}
        </div>
      )}
      {assets.some((a) => a.id === device.id) && (
        <a className="inline" href={`#cost/${device.id}`}>Plan a cost <ArrowUpRight size={15} /></a>
      )}
    </section>
  );
}

function url(layer: Layer, zone: Zone, cutaway: boolean, device?: Device) {
  return `#systems/${layer}/${zone.id}${device ? `/${device.id}` : ""}${cutaway ? "/3d" : ""}`;
}

type Selection = {layerId?: string; zoneId?: string; deviceId?: string; cutaway: boolean};
export function Systems({layerId, zoneId, deviceId, cutaway}: Selection) {
  const layer = layers.find((id) => id === layerId) ?? "cooling";
  const zone = zones.find((z) => z.id === zoneId) ?? zones[3];
  const route = useMemo(() => trace(zone, layer), [zone, layer]);
  const info = systems[layer];
  const active = deviceOn(route, deviceId);
  const zoneLink = (z: Zone) => url(layer, z, cutaway);
  const deviceLink = (d: Device) => url(layer, zone, cutaway, d);
  const kinds = [...new Set(route.runs.map((r) => r.kind))];
  const [fit,setFit]=useState(false);
  const scopeKey = `${layer}|${zone.id}`;
  const [failedScope, setFailedScope] = useState<string | null>(null);
  const exportFailed = failedScope === scopeKey;
  const panel=useRef<HTMLElement>(null);
  useEffect(()=>{
    if (deviceId && deviceId === active.id) {
      panel.current?.querySelector('.device-detail')?.scrollIntoView({block:'nearest'});
    }
  },[deviceId,active.id]);
  function step(d: Device) {
    return (
      <a href={deviceLink(d)} key={d.id} data-device={d.id} aria-current={active.id === d.id || undefined}>
        <code>{d.tag}</code><span>{d.title}</span><ChevronRight size={14} />
      </a>
    );
  }
  return (
    <main className={`systems system-${layer}`}>
      <section className="drawing" aria-label="Level 8 services">
        <div className="drawing-top">
          <div className="between">
            <h1>Level 8 services</h1>
            <a className="inline" href={`#building/8/${layer}/${zone.id}/${active.id}`}><ArrowLeft size={15} />Level 8 model</a>
          </div>
          <p className="drawing-state">Proposed layout <span>·</span> {cutaway ? 'Exploded view' : 'Schematic routes'} <span>·</span> No live data</p>
          <div className="drawing-bar">
            <div className="layer-links">
              {layers.map((l) => {
                const {label, icon: Icon} = systems[l];
                return <a key={l} href={url(l, zone, cutaway)} aria-current={layer === l || undefined}><Icon size={17} />{label}</a>;
              })}
            </div>
            <div className="mode-links">
              <a href={url(layer, zone, false, active)} aria-current={!cutaway || undefined}><Layers size={15} />Floor plan</a>
              <a href={url(layer, zone, true, active)} aria-current={cutaway || undefined}><Box size={15} />3D cutaway</a>
            </div>
          </div>
        </div>
        <div className="drawing-body">
          {cutaway ? <Viewer level={8} active={active.id} services={route} /> :
            <ServicePlan route={route} active={active.id} zoneLink={zoneLink} deviceLink={deviceLink} fit={fit} />}
        </div>
        <div className="service-legend">
          {kinds.map((kind) => <span key={kind}><i aria-hidden="true" className={`key-${kind}`} style={{borderColor: lines[kind][1]}} />{lines[kind][0]}</span>)}
          {!cutaway && !fit && <span><i aria-hidden="true" className="key-context" />Other zones</span>}
          {!cutaway && <button type="button" className="secondary fit-route" aria-pressed={fit} onClick={()=>setFit(!fit)}><Scan size={15}/>{fit ? 'Full floor' : 'Fit route'}</button>}
        </div>
        <div className="zone-links">
          {zones.map((z) => (
            <a key={z.id} href={zoneLink(z)} aria-current={zone === z || undefined} aria-label={`${z.id} · ${z.name}`}>
              <code>{z.id}</code><span>{z.name}</span>
            </a>
          ))}
        </div>
      </section>
      <aside ref={panel} className="trace-panel" key={`${layer}-${zone.id}`}>
        <div className="trace-heading">
          <p className="kicker">{zone.id} · {zone.name}</p>
          <h2>{info.title}</h2>
          <p className="muted">{info.note}</p>
        </div>
        <div className="service-tree">
          {layer === 'cooling' ? <>
            <h3>Water supply · District to coil</h3>
            <div className="trace-steps">{route.steps.slice(0,5).map(step)}</div>
            <h3>Air supply · From the air handler</h3>
            <div className="trace-steps">{route.steps.slice(5).map(step)}</div>
          </> : <div className="trace-steps">{route.steps.map(step)}</div>}
          {route.branches.length > 0 && (
            <>
              <h3>{layer === "power" ? "Related branches" : "Other proposed inputs"}</h3>
              <div className="trace-branches">{route.branches.map(step)}</div>
            </>
          )}
        </div>
        <DeviceDetail device={active} />
        <a className="inline" href={`#site/device/${active.id}`}>Site / GeoJSON context</a>
        <a className="inline" href={`#review/assets/${active.id}/${zone.id}/${layer}`}>Service register</a>
        <div className="schedule-download">
          <button
            type="button"
            className="secondary"
            onClick={() => setFailedScope(exportSchedule() ? null : scopeKey)}
          >
            <Download size={16} />Export point list
          </button>
          <p>CSV · {schedule.length} proposed points across all zones</p>
          {exportFailed && (
            <p className="off-floor" role="alert">
              Export could not start in this browser context. Retry from a standard tab.
            </p>
          )}
        </div>
        <a className="inline" href={`#simulation/reference/${zone.id}/660/${layer === "power" ? "power" : "temp"}`}>Simulate this zone <ArrowUpRight size={15}/></a>
        <Evidence layer={layer} />
      </aside>
    </main>
  );
}
