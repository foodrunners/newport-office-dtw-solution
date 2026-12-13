import district from "../../01_evidence/output/district.json" with { type: "json" };
import { layers, pointList, trace, zones, type Device, type Layer, type XY, type Zone } from "./services.ts";

// Reverse the small-area approximation in _tools/district.py, not a surveyed transform.
function geographic([east, south]: XY) {
  return [district.origin[0] + east / 111290, district.origin[1] - south / 110575];
}

function serviceRegister() {
  const index = new Map<string, { device: Device; routes: { zone: Zone["id"]; layer: Layer }[] }>();
  for (const zone of zones) {
    for (const layer of layers) {
      const path = trace(zone, layer);
      for (const device of [...path.steps, ...path.branches]) {
        const entry = index.get(device.id) ?? { device, routes: [] };
        entry.routes.push({ zone: zone.id, layer });
        index.set(device.id, entry);
      }
    }
  }
  const schedule = pointList();
  return {
    type: "FeatureCollection",
    name: "Newport · proposed L8 service network",
    attribution: district.credit,
    features: Array.from(index.values(), ({ device: d, routes }) => ({
      type: "Feature",
      id: d.id,
      geometry: d.location ? { type: "Point", coordinates: geographic(d.location) } : null,
      properties: {
        tag: d.tag, name: d.title, scope: d.scope, note: d.note,
        confidence: "proposed", locationMetresEastSouth: d.location ?? null,
        zones: [...new Set(routes.map((r) => r.zone))],
        layers: [...new Set(routes.map((r) => r.layer))], routes,
        points: schedule.filter((p) => p.id.startsWith(`${d.id}.`)),
      },
    })),
  };
}

export const register = serviceRegister();
