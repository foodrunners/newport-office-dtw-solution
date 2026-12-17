import { validateRegisterGeometry, type GeometryValidationReport } from "./geometry-validation.ts";
import { register } from "./register.ts";

// Small reviewable synthetic IFC identity/property crosswalk.
// Never invents real 22-char IFC GlobalIds, complete IFC support, or approved positions.
export const IFC_CROSSWALK_SCHEMA = "newport.ifc-crosswalk.v1";
export const BIM_GIS_SUMMARY_SCHEMA = "newport.bim-gis-summary.v1";

export type SyntheticIfcEntry = Readonly<{
  deviceId: string;
  ifcClass: string;
  syntheticRef: string;
  modelRevision: string;
  provenance: "synthetic-study";
  approvedPlacement: false;
  propertySet: string;
  expectedProperties: readonly string[];
}>;

export type IfcCrosswalkResolution =
  | Readonly<{
      status: "mapped";
      deviceId: string;
      entry: SyntheticIfcEntry;
      conflicts: readonly SyntheticIfcEntry[];
      note: string;
    }>
  | Readonly<{
      status: "absent";
      deviceId: string;
      entry: null;
      conflicts: readonly SyntheticIfcEntry[];
      note: string;
    }>
  | Readonly<{
      status: "revision-conflict";
      deviceId: string;
      entry: null;
      conflicts: readonly SyntheticIfcEntry[];
      note: string;
    }>;

const SYNTHETIC_REF_PATTERN = /^SYNTHETIC-IFC-[A-Z0-9-]{4,48}$/;
const registerDeviceIds = new Set(register.features.map((f) => f.id));

export const defaultIfcCrosswalk: readonly SyntheticIfcEntry[] = [
  {
    deviceId: "L08-AHU",
    ifcClass: "IfcUnitaryEquipment",
    syntheticRef: "SYNTHETIC-IFC-L08-AHU-S-001",
    modelRevision: "mep-study-r1",
    provenance: "synthetic-study",
    approvedPlacement: false,
    propertySet: "Pset_UnitaryEquipmentTypeAirHandler",
    expectedProperties: ["NominalSupplyAirFlow", "FanOperationProof", "CoolingCoilValvePosition"],
  },
  {
    deviceId: "L08-AHU-N",
    ifcClass: "IfcUnitaryEquipment",
    syntheticRef: "SYNTHETIC-IFC-L08-AHU-N-002",
    modelRevision: "mep-study-r1",
    provenance: "synthetic-study",
    approvedPlacement: false,
    propertySet: "Pset_UnitaryEquipmentTypeAirHandler",
    expectedProperties: ["NominalSupplyAirFlow", "FanOperationProof", "CoolingCoilValvePosition"],
  },
  {
    deviceId: "VAV-SE",
    ifcClass: "IfcAirTerminalBox",
    syntheticRef: "SYNTHETIC-IFC-L08-VAV-SE-003",
    modelRevision: "mep-study-r1",
    provenance: "synthetic-study",
    approvedPlacement: false,
    propertySet: "Pset_AirTerminalBoxTypeCommon",
    expectedProperties: ["NominalAirFlowRate", "DamperPositionFeedback"],
  },
  {
    deviceId: "VAV-NW",
    ifcClass: "IfcAirTerminalBox",
    syntheticRef: "SYNTHETIC-IFC-L08-VAV-NW-004",
    modelRevision: "mep-study-r1",
    provenance: "synthetic-study",
    approvedPlacement: false,
    propertySet: "Pset_AirTerminalBoxTypeCommon",
    expectedProperties: ["NominalAirFlowRate", "DamperPositionFeedback"],
  },
  {
    deviceId: "L08-IAQ",
    ifcClass: "IfcSensor",
    syntheticRef: "SYNTHETIC-IFC-L08-IAQ-SE-005",
    modelRevision: "mep-study-r1",
    provenance: "synthetic-study",
    approvedPlacement: false,
    propertySet: "Pset_SensorTypeCO2Sensor",
    expectedProperties: ["SetPointConcentration", "RoomTemperatureRange", "RelativeHumidityRange"],
  },
  {
    deviceId: "L08-DB",
    ifcClass: "IfcElectricDistributionBoard",
    syntheticRef: "SYNTHETIC-IFC-L08-DB-006",
    modelRevision: "mep-study-r1",
    provenance: "synthetic-study",
    approvedPlacement: false,
    propertySet: "Pset_ElectricDistributionBoardOccurrence",
    expectedProperties: ["MainSwitchRating", "FeederScheduleRef"],
  },
  {
    deviceId: "MTR",
    ifcClass: "IfcFlowMeter",
    syntheticRef: "SYNTHETIC-IFC-L08-MTR-007",
    modelRevision: "mep-study-r1",
    provenance: "synthetic-study",
    approvedPlacement: false,
    propertySet: "Pset_FlowMeterTypeEnergyMeter",
    expectedProperties: ["ActivePowerUnit", "CTRatioConfirmed"],
  },
  {
    deviceId: "CHW",
    ifcClass: "IfcPipeSegment",
    syntheticRef: "SYNTHETIC-IFC-L08-CHW-008",
    modelRevision: "mep-study-r1",
    provenance: "synthetic-study",
    approvedPlacement: false,
    propertySet: "Pset_PipeSegmentTypeCommon",
    expectedProperties: ["SupplyWaterTempPoint", "ReturnWaterTempPoint", "FlowRatePoint"],
  },
];

// Synthetic conflict dataset demonstrating how disagreeing revisions fail closed and withhold a match.
export const syntheticConflictEntries: readonly SyntheticIfcEntry[] = [
  ...defaultIfcCrosswalk,
  {
    deviceId: "VAV-SE",
    ifcClass: "IfcDamper",
    syntheticRef: "SYNTHETIC-IFC-L08-VAV-SE-R2-CONFLICT",
    modelRevision: "mep-study-r2-draft",
    provenance: "synthetic-study",
    approvedPlacement: false,
    propertySet: "Pset_DamperTypeControlDamper",
    expectedProperties: ["DamperPositionFeedback"],
  },
];

export function validateCrosswalkEntries(entries: readonly SyntheticIfcEntry[]): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!Array.isArray(entries)) {
    return { valid: false, errors: ["Crosswalk entries must be an array"] };
  }
  const refOwners = new Map<string, string>();
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push(`Crosswalk entry at index ${i} must be an object`);
      continue;
    }
    if (typeof entry.deviceId !== "string" || !registerDeviceIds.has(entry.deviceId)) {
      errors.push(`Unknown deviceId "${String(entry.deviceId)}"`);
    }
    if (typeof entry.ifcClass !== "string" || entry.ifcClass.trim().length === 0) {
      errors.push(`Entry for "${String(entry.deviceId)}" must specify a non-empty ifcClass`);
    }
    if (typeof entry.syntheticRef !== "string" || !SYNTHETIC_REF_PATTERN.test(entry.syntheticRef)) {
      errors.push(
        `Crosswalk ref "${String(entry.syntheticRef)}" must use SYNTHETIC-IFC- prefix (never invent real GlobalIds)`,
      );
    } else if (typeof entry.deviceId === "string" && registerDeviceIds.has(entry.deviceId)) {
      const existingOwner = refOwners.get(entry.syntheticRef);
      if (existingOwner && existingOwner !== entry.deviceId) {
        errors.push(
          `Duplicate syntheticRef "${entry.syntheticRef}" assigned to both "${existingOwner}" and "${entry.deviceId}"`,
        );
      } else {
        refOwners.set(entry.syntheticRef, entry.deviceId);
      }
    }
    if (typeof entry.modelRevision !== "string" || entry.modelRevision.trim().length === 0) {
      errors.push(`Entry for "${String(entry.deviceId)}" must specify a non-empty modelRevision`);
    }
    if (entry.provenance !== "synthetic-study") {
      errors.push(`Entry for "${String(entry.deviceId)}" must declare provenance "synthetic-study"`);
    }
    if (entry.approvedPlacement !== false) {
      errors.push(`Entry for "${String(entry.deviceId)}" must keep approvedPlacement=false`);
    }
    if (typeof entry.propertySet !== "string" || entry.propertySet.trim().length === 0) {
      errors.push(`Entry for "${String(entry.deviceId)}" must specify a non-empty propertySet`);
    }
    if (
      !Array.isArray(entry.expectedProperties) ||
      entry.expectedProperties.length === 0 ||
      !entry.expectedProperties.every((p: unknown) => typeof p === "string" && p.trim().length > 0)
    ) {
      errors.push(
        `Entry for "${String(entry.deviceId)}" must list at least one non-empty expected property`,
      );
    }
  }
  return { valid: errors.length === 0, errors };
}

export function resolveIfcCrosswalk(
  deviceId: string,
  entries: readonly SyntheticIfcEntry[] = defaultIfcCrosswalk,
): IfcCrosswalkResolution {
  const safeId = typeof deviceId === "string" ? deviceId : "";
  if (safeId.trim().length === 0 || !Array.isArray(entries)) {
    return {
      status: "absent",
      deviceId: safeId,
      entry: null,
      conflicts: [],
      note: "Unmapped in synthetic IFC crosswalk — absent mapping is explicit; do not invent GlobalIds.",
    };
  }
  const matches = entries.filter(
    (e): e is SyntheticIfcEntry =>
      Boolean(e && typeof e === "object" && !Array.isArray(e) && e.deviceId === safeId),
  );
  if (matches.length === 0) {
    return {
      status: "absent",
      deviceId: safeId,
      entry: null,
      conflicts: [],
      note: "Unmapped in synthetic IFC crosswalk — absent mapping is explicit; do not invent GlobalIds.",
    };
  }
  if (
    !registerDeviceIds.has(safeId) ||
    matches.some((e) => !isSyntheticIfcEntry(e) || !SYNTHETIC_REF_PATTERN.test(e.syntheticRef))
  ) {
    return {
      status: "absent",
      deviceId: safeId,
      entry: null,
      conflicts: [],
      note: "Withheld — invalid synthetic IFC crosswalk entry rejected (never accept invented GlobalIds or approvedPlacement=true).",
    };
  }

  // Deduplicate identical entries; withhold as revision-conflict if any revision, class, ref, property set or property list disagrees.
  const distinct = new Map<string, SyntheticIfcEntry>();
  for (const m of matches) {
    const propsKey = [...m.expectedProperties].sort().join(",");
    const key = `${m.modelRevision}|${m.ifcClass}|${m.syntheticRef}|${m.propertySet}|${propsKey}`;
    distinct.set(key, m);
  }
  const unique = Array.from(distinct.values()).sort((a, b) =>
    `${a.modelRevision}|${a.syntheticRef}|${a.expectedProperties.join(",")}`.localeCompare(
      `${b.modelRevision}|${b.syntheticRef}|${b.expectedProperties.join(",")}`,
    ),
  );

  if (unique.length > 1) {
    return {
      status: "revision-conflict",
      deviceId: safeId,
      entry: null,
      conflicts: unique,
      note: `Withheld due to ${unique.length} conflicting synthetic IFC revisions (${unique.map((u) => u.modelRevision).join(" vs ")}).`,
    };
  }

  return {
    status: "mapped",
    deviceId: safeId,
    entry: unique[0],
    conflicts: [],
    note: "Synthetic IFC4.3 study crosswalk only — not an imported IFC model or approved placement.",
  };
}

export function ifcCrosswalkSummary(entries: readonly SyntheticIfcEntry[] = defaultIfcCrosswalk) {
  const check = validateCrosswalkEntries(entries);
  const safeEntries = Array.isArray(entries) ? entries : [];
  const resolutions = register.features.map((f) => resolveIfcCrosswalk(f.id, safeEntries));
  return {
    schema: IFC_CROSSWALK_SCHEMA,
    provenance: "synthetic-study" as const,
    approvedPlacement: false as const,
    valid: check.valid,
    mappedCount: resolutions.filter((r) => r.status === "mapped").length,
    absentCount: resolutions.filter((r) => r.status === "absent").length,
    conflictCount: resolutions.filter((r) => r.status === "revision-conflict").length,
    totalDevices: resolutions.length,
    entries: safeEntries,
  };
}

export type BimGisSummary = Readonly<{
  schema: typeof BIM_GIS_SUMMARY_SCHEMA;
  provenance: "synthetic-study";
  geometry: GeometryValidationReport;
  ifcCrosswalk: ReturnType<typeof ifcCrosswalkSummary>;
}>;

export function buildBimGisSummary(): BimGisSummary {
  return {
    schema: BIM_GIS_SUMMARY_SCHEMA,
    provenance: "synthetic-study",
    geometry: validateRegisterGeometry(register),
    ifcCrosswalk: ifcCrosswalkSummary(),
  };
}

function isSyntheticIfcEntry(raw: unknown): raw is SyntheticIfcEntry {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.deviceId === "string" &&
    r.deviceId.trim().length > 0 &&
    typeof r.ifcClass === "string" &&
    r.ifcClass.trim().length > 0 &&
    typeof r.syntheticRef === "string" &&
    typeof r.modelRevision === "string" &&
    r.modelRevision.trim().length > 0 &&
    r.provenance === "synthetic-study" &&
    r.approvedPlacement === false &&
    typeof r.propertySet === "string" &&
    r.propertySet.trim().length > 0 &&
    Array.isArray(r.expectedProperties) &&
    r.expectedProperties.length > 0 &&
    r.expectedProperties.every((p) => typeof p === "string" && p.trim().length > 0)
  );
}

function entriesMatchCanonical(
  actual: readonly SyntheticIfcEntry[],
  expected: readonly SyntheticIfcEntry[],
): boolean {
  if (actual.length !== expected.length) return false;
  return expected.every((exp, i) => {
    const act = actual[i];
    return (
      act.deviceId === exp.deviceId &&
      act.ifcClass === exp.ifcClass &&
      act.syntheticRef === exp.syntheticRef &&
      act.modelRevision === exp.modelRevision &&
      act.provenance === exp.provenance &&
      act.approvedPlacement === exp.approvedPlacement &&
      act.propertySet === exp.propertySet &&
      act.expectedProperties.length === exp.expectedProperties.length &&
      act.expectedProperties.every((p, j) => p === exp.expectedProperties[j])
    );
  });
}

export function isValidBimGisSummary(raw: unknown): raw is BimGisSummary {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  if (obj.schema !== BIM_GIS_SUMMARY_SCHEMA || obj.provenance !== "synthetic-study") {
    return false;
  }
  const expectedGeo = validateRegisterGeometry(register);
  const geo = obj.geometry;
  if (!geo || typeof geo !== "object" || Array.isArray(geo)) return false;
  const g = geo as Record<string, unknown>;
  if (
    g.passed !== true ||
    g.floor !== expectedGeo.floor ||
    g.axes !== expectedGeo.axes ||
    g.mappedCount !== expectedGeo.mappedCount ||
    g.unmappedCount !== expectedGeo.unmappedCount ||
    !Array.isArray(g.origin) ||
    g.origin.length !== 2 ||
    g.origin[0] !== expectedGeo.origin[0] ||
    g.origin[1] !== expectedGeo.origin[1] ||
    !Array.isArray(g.issues) ||
    g.issues.length !== 0 ||
    !Array.isArray(g.unmappedIds) ||
    g.unmappedIds.length !== expectedGeo.unmappedIds.length ||
    !g.unmappedIds.every((id, i) => id === expectedGeo.unmappedIds[i])
  ) {
    return false;
  }

  const xwalk = obj.ifcCrosswalk;
  if (!xwalk || typeof xwalk !== "object" || Array.isArray(xwalk)) return false;
  const x = xwalk as Record<string, unknown>;
  if (
    x.schema !== IFC_CROSSWALK_SCHEMA ||
    x.provenance !== "synthetic-study" ||
    x.approvedPlacement !== false ||
    x.valid !== true ||
    !Array.isArray(x.entries) ||
    !x.entries.every(isSyntheticIfcEntry)
  ) {
    return false;
  }
  const entries = x.entries as SyntheticIfcEntry[];
  const expectedCrosswalk = ifcCrosswalkSummary(entries);
  const canonicalCrosswalk = ifcCrosswalkSummary(defaultIfcCrosswalk);
  return (
    expectedCrosswalk.valid &&
    entriesMatchCanonical(entries, defaultIfcCrosswalk) &&
    x.mappedCount === expectedCrosswalk.mappedCount &&
    x.mappedCount === canonicalCrosswalk.mappedCount &&
    x.absentCount === expectedCrosswalk.absentCount &&
    x.absentCount === canonicalCrosswalk.absentCount &&
    x.conflictCount === expectedCrosswalk.conflictCount &&
    x.conflictCount === canonicalCrosswalk.conflictCount &&
    x.totalDevices === expectedCrosswalk.totalDevices
  );
}
