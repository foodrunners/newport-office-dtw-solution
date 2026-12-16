import { plate } from "./plans.ts";
import {
  METRES_PER_DEG_LAT,
  METRES_PER_DEG_LON,
  ORIGIN_LON_LAT,
  type RegisterCollection,
} from "./register.ts";

export type GeometryIssueCode =
  | "invalid-origin"
  | "invalid-register"
  | "axis-mismatch"
  | "outside-floor-plate"
  | "unmapped-has-geometry"
  | "mapped-missing-geometry"
  | "invalid-floor"
  | "duplicate-device-id";

export type GeometryIssue = Readonly<{
  code: GeometryIssueCode;
  deviceId: string | null;
  detail: string;
}>;

export type GeometryValidationReport = Readonly<{
  passed: boolean;
  origin: readonly [number, number];
  axes: "+east/+lon, +south/-lat";
  floor: "L08";
  mappedCount: number;
  unmappedCount: number;
  unmappedIds: readonly string[];
  issues: readonly GeometryIssue[];
}>;

const l8Plate = plate(8);
const VALID_FLOORS = new Set(["L08", "Plant"]);

function pointInRing(x: number, z: number, ring: readonly number[][]): boolean {
  let inside = false;
  for (let i = 0; i < ring.length; i += 1) {
    const [a, b] = ring[i];
    const [c, d] = ring[(i + 1) % ring.length];
    if (b > z !== d > z && x < a + ((c - a) * (z - b)) / (d - b)) {
      inside = !inside;
    }
  }
  return inside;
}

function isValidSingaporeOrigin(origin: unknown): origin is readonly [number, number] {
  if (!Array.isArray(origin) || origin.length !== 2) return false;
  const [lon, lat] = origin;
  return (
    typeof lon === "number" &&
    typeof lat === "number" &&
    Number.isFinite(lon) &&
    Number.isFinite(lat) &&
    lon >= 103.6 &&
    lon <= 104.1 &&
    lat >= 1.15 &&
    lat <= 1.48 &&
    Math.abs(lon - ORIGIN_LON_LAT[0]) < 1e-6 &&
    Math.abs(lat - ORIGIN_LON_LAT[1]) < 1e-6
  );
}

function isFinitePair(value: unknown): value is readonly [number, number] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === "number" &&
    typeof value[1] === "number" &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1])
  );
}

export function validateRegisterGeometry(
  reg: RegisterCollection,
  options?: { origin?: readonly [number, number] },
): GeometryValidationReport {
  const issues: GeometryIssue[] = [];
  const unmappedIds: string[] = [];
  const seenIds = new Set<string>();
  let mappedCount = 0;

  if (!reg || typeof reg !== "object" || Array.isArray(reg)) {
    return {
      passed: false,
      origin: ORIGIN_LON_LAT,
      axes: "+east/+lon, +south/-lat",
      floor: "L08",
      mappedCount: 0,
      unmappedCount: 0,
      unmappedIds: [],
      issues: [
        {
          code: "invalid-register",
          deviceId: null,
          detail: "Service register payload must be a plain object",
        },
      ],
    };
  }

  const rawOrigin: unknown =
    options && Object.hasOwn(options, "origin")
      ? options.origin
      : reg.origin !== undefined
        ? reg.origin
        : ORIGIN_LON_LAT;
  const reportOrigin: readonly [number, number] = isFinitePair(rawOrigin)
    ? rawOrigin
    : ORIGIN_LON_LAT;

  if (!isValidSingaporeOrigin(rawOrigin)) {
    issues.push({
      code: "invalid-origin",
      deviceId: null,
      detail: `Origin ${Array.isArray(rawOrigin) ? `[${String(rawOrigin[0])}, ${String(rawOrigin[1])}]` : String(rawOrigin)} does not match verified Newport Plaza Singapore origin`,
    });
  }

  if (!Array.isArray(reg.features)) {
    issues.push({
      code: "invalid-register",
      deviceId: null,
      detail: "Service register features must be an array",
    });
    return {
      passed: false,
      origin: reportOrigin,
      axes: "+east/+lon, +south/-lat",
      floor: "L08",
      mappedCount: 0,
      unmappedCount: 0,
      unmappedIds: [],
      issues,
    };
  }

  for (const feature of reg.features) {
    if (!feature || typeof feature !== "object" || Array.isArray(feature)) {
      issues.push({
        code: "invalid-register",
        deviceId: null,
        detail: "Register contains a null or non-object feature entry",
      });
      continue;
    }
    const { id, geometry, properties: p } = feature;
    if (typeof id !== "string" || id.trim().length === 0 || seenIds.has(id)) {
      issues.push({
        code: "duplicate-device-id",
        deviceId: typeof id === "string" && id.trim().length > 0 ? id : null,
        detail: `Duplicate or empty device ID "${String(id)}" detected in register`,
      });
      continue;
    }
    seenIds.add(id);

    if (!p || typeof p !== "object" || Array.isArray(p)) {
      issues.push({
        code: "invalid-register",
        deviceId: id,
        detail: `Feature "${id}" is missing a valid properties object`,
      });
      continue;
    }

    if (!VALID_FLOORS.has(p.level)) {
      issues.push({
        code: "invalid-floor",
        deviceId: id,
        detail: `Level "${String(p.level)}" is not in the valid Level 8 / Plant study set`,
      });
      continue;
    }

    const loc = p.locationMetresEastSouth;
    if (p.level === "Plant") {
      unmappedIds.push(id);
      if (geometry !== null || loc !== null) {
        issues.push({
          code: "unmapped-has-geometry",
          deviceId: id,
          detail: "Off-floor Plant device must omit map coordinates rather than inventing geometry",
        });
      }
      continue;
    }

    if (
      !geometry ||
      typeof geometry !== "object" ||
      !Array.isArray(loc) ||
      loc.length !== 2 ||
      geometry.type !== "Point" ||
      !Array.isArray(geometry.coordinates) ||
      geometry.coordinates.length !== 2
    ) {
      issues.push({
        code: "mapped-missing-geometry",
        deviceId: id,
        detail: "Floor-level device is missing local-metre or GeoJSON point coordinates",
      });
      continue;
    }

    const [east, south] = loc;
    const [lon, lat] = geometry.coordinates;
    if (![east, south, lon, lat].every((n) => typeof n === "number" && Number.isFinite(n))) {
      issues.push({
        code: "mapped-missing-geometry",
        deviceId: id,
        detail: "Non-finite coordinate values detected",
      });
      continue;
    }

    // Verify exact axis sign & scale: +east increases longitude, +south decreases latitude.
    const roundTripEast = (lon - reportOrigin[0]) * METRES_PER_DEG_LON;
    const roundTripSouth = (reportOrigin[1] - lat) * METRES_PER_DEG_LAT;
    if (Math.abs(roundTripEast - east) > 0.01 || Math.abs(roundTripSouth - south) > 0.01) {
      issues.push({
        code: "axis-mismatch",
        deviceId: id,
        detail: `GeoJSON [${lon.toFixed(6)}, ${lat.toFixed(6)}] disagrees with local [${east}, ${south}] m`,
      });
    }

    if (!pointInRing(east, south, l8Plate)) {
      issues.push({
        code: "outside-floor-plate",
        deviceId: id,
        detail: `Local coordinates [${east}, ${south}] m fall outside the L8 floor plate`,
      });
    }

    mappedCount += 1;
  }

  return {
    passed: issues.length === 0,
    origin: reportOrigin,
    axes: "+east/+lon, +south/-lat",
    floor: "L08",
    mappedCount,
    unmappedCount: unmappedIds.length,
    unmappedIds,
    issues,
  };
}
