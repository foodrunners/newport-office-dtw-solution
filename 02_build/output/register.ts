import district from "../../01_evidence/output/district.json" with { type: "json" };
import { layers, pointList, trace, zones, type Device, type Layer, type XY, type Zone } from "./services.ts";

export const SITE_ID = "SG-NEWPORT-80ANSON";
export const SITE_NAME = "Newport Plaza · 80 Anson Road";
export const METRES_PER_DEG_LON = 111290;
export const METRES_PER_DEG_LAT = 110575;
export const ORIGIN_LON_LAT: readonly [number, number] = [district.origin[0], district.origin[1]];

const SERVICE_NAMES: Record<Layer, string> = {
  cooling: "Cooling",
  power: "Electrical",
  bms: "BMS",
};

function classifyFunction(device: Device): string {
  if (device.id === "DCS" || device.id === "HX" || device.id === "PUMP" || device.id === "CHW") {
    return "Chilled-water distribution";
  }
  if (device.tag.startsWith("AHU")) return "Air handling & ventilation";
  if (device.tag === "VAV") return "Zone airflow terminal & damper";
  if (device.tag === "DIF") return "Supply air diffuser outlet";
  if (device.tag === "IAQ") return "Zone air quality sensing (CO2, temp, RH)";
  if (device.id === "DDC" || device.id === "BMS") return "Supervisory monitoring & control";
  if (device.id === "MTR") return "Electrical submetering & energy monitoring";
  if (device.id === "IN" || device.id === "LV" || device.id === "L08-DB" || device.id === "MCC") {
    return "Electrical power distribution";
  }
  if (device.tag === "RLY" || device.tag === "LT" || device.tag === "LS") {
    return "Lighting relay & local switching";
  }
  if (device.tag === "SO") return "Zone socket power";
  return "Building service device";
}

export type ServiceEdge = Readonly<{
  deviceId: string;
  layer: Layer;
  zone: Zone["id"];
  kind: string;
}>;

// Reverse the small-area approximation in _tools/district.py, not a surveyed transform.
export function geographic([east, south]: XY): [number, number] {
  return [ORIGIN_LON_LAT[0] + east / METRES_PER_DEG_LON, ORIGIN_LON_LAT[1] - south / METRES_PER_DEG_LAT];
}

function dedupeEdges(edges: ServiceEdge[]): ServiceEdge[] {
  const seen = new Set<string>();
  return edges.filter((e) => {
    const key = `${e.deviceId}|${e.layer}|${e.zone}|${e.kind}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function serviceRegister() {
  const index = new Map<
    string,
    {
      device: Device;
      routes: { zone: Zone["id"]; layer: Layer }[];
      upstream: ServiceEdge[];
      downstream: ServiceEdge[];
    }
  >();

  for (const zone of zones) {
    for (const layer of layers) {
      const path = trace(zone, layer);
      const ensure = (device: Device) => {
        const existing = index.get(device.id);
        if (existing) return existing;
        const created = { device, routes: [], upstream: [], downstream: [] };
        index.set(device.id, created);
        return created;
      };
      for (const device of [...path.steps, ...path.branches]) {
        const entry = ensure(device);
        entry.routes.push({ zone: zone.id, layer });
      }
      // Record logical steps and physical floor runs so off-floor chains stay traversable too.
      for (let i = 0; i < path.steps.length - 1; i += 1) {
        const from = ensure(path.steps[i]);
        const to = ensure(path.steps[i + 1]);
        const matchingRun = path.runs.find((r) => r.from === from.device.id && r.to === to.device.id);
        const kind = matchingRun?.kind ?? (layer === "cooling" ? "water" : layer === "power" ? "electric" : "data");
        from.downstream.push({ deviceId: to.device.id, layer, zone: zone.id, kind });
        to.upstream.push({ deviceId: from.device.id, layer, zone: zone.id, kind });
      }
      for (const r of path.runs) {
        const from = index.get(r.from);
        const to = index.get(r.to);
        if (from && to) {
          from.downstream.push({ deviceId: r.to, layer, zone: zone.id, kind: r.kind });
          to.upstream.push({ deviceId: r.from, layer, zone: zone.id, kind: r.kind });
        }
      }
    }
  }

  const schedule = pointList();
  return {
    type: "FeatureCollection" as const,
    name: "Newport · proposed L8 service network",
    attribution: district.credit,
    origin: ORIGIN_LON_LAT,
    features: Array.from(index.values(), ({ device: d, routes, upstream, downstream }) => {
      const zoneIds = [...new Set(routes.map((r) => r.zone))];
      const layerIds = [...new Set(routes.map((r) => r.layer))];
      const services = layerIds.map((l) => SERVICE_NAMES[l]);
      const level = d.location ? ("L08" as const) : ("Plant" as const);
      const points = schedule.filter((p) => p.id.startsWith(`${d.id}.`));
      const deviceFunction = classifyFunction(d);
      return {
        type: "Feature" as const,
        id: d.id,
        geometry: d.location ? { type: "Point" as const, coordinates: geographic(d.location) } : null,
        properties: {
          siteId: SITE_ID,
          site: SITE_NAME,
          level,
          tag: d.tag,
          name: d.title,
          scope: d.scope,
          deviceFunction,
          note: d.note,
          confidence: "proposed" as const,
          locationMetresEastSouth: d.location ?? null,
          zones: zoneIds,
          layers: layerIds,
          services,
          routes,
          points,
          hierarchy: {
            site: SITE_ID,
            level,
            zones: zoneIds,
            services,
            device: d.id,
            points: points.map((p) => p.id),
          },
          upstream: dedupeEdges(upstream),
          downstream: dedupeEdges(downstream),
        },
      };
    }),
  };
}

export const register = serviceRegister();
export type RegisterCollection = typeof register;
export type RegisterFeature = RegisterCollection["features"][number];

export function searchRegister(features: readonly RegisterFeature[], query: string): RegisterFeature[] {
  const list: readonly RegisterFeature[] = Array.isArray(features) ? features : [];
  const needle = typeof query === "string" ? query.normalize("NFKC").trim().toLowerCase() : "";
  if (!needle) return [...list];
  const terms = needle.split(/\s+/).filter(Boolean);
  return list.filter(({ id, properties: p }) => {
    const haystack = [
      id,
      p.siteId,
      p.site,
      p.level,
      p.tag,
      p.name,
      p.scope,
      p.deviceFunction,
      ...p.zones,
      ...p.layers,
      ...p.services,
      ...p.points.flatMap((pt) => [pt.id, pt.label, pt.role, pt.unit]),
    ]
      .join(" ")
      .normalize("NFKC")
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}
