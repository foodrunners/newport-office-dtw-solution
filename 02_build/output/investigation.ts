import { mappingByPoint } from "./historian.ts";
import { parseCanonicalUtc } from "./observation.ts";
import { register, type RegisterFeature } from "./register.ts";
import type { Layer, Zone } from "./services.ts";
import {
  cases,
  clock,
  end,
  rooms,
  simulate,
  start,
  step,
  type Frame,
  type Room,
  type Scenario,
} from "./simulation.ts";
import { display, type Metric } from "./trends.ts";

export const INVESTIGATION_SCHEMA = "newport.investigation.v1";
export const MAINTENANCE_SCHEMA = "newport.maintenance-log.v1";

export type FindingCategory =
  | "fan-proof-mismatch"
  | "zone-fault"
  | "shared-fault"
  | "observation-outage"
  | "scheduled-inactivity"
  | "zone-load"
  | "clear";

export type FaultScope =
  | "zone"
  | "shared-ahu"
  | "common-plant"
  | "observation-path"
  | "floor-schedule"
  | "none";

export type EvidenceStatus = "mismatch" | "missing" | "inactive" | "elevated" | "ok";

export type EvidenceCheck = Readonly<{
  id: string;
  label: string;
  pointIds: readonly string[];
  observed: string;
  expectedOrBasis: string;
  status: EvidenceStatus;
  statusText: string;
}>;

export type ServedEquipmentLink = Readonly<{
  deviceId: string;
  tag: string;
  name: string;
  level: "L08" | "Plant";
  zones: readonly Zone["id"][];
  primaryLayer: Layer;
  primaryZone: Zone["id"];
  role: "primary-suspect" | "affected-downstream" | "upstream-context" | "observer";
}>;

export type SyntheticMaintenanceRecord = Readonly<{
  recordId: string;
  deviceId: string;
  loggedAtUtc: string;
  kind: "inspection" | "calibration" | "service-note" | "comms-check";
  status: "study-record";
  summary: string;
  provenance: "synthetic-study";
}>;

export type FanProofEntry = Readonly<{
  ahuId: string;
  tag: string;
  zonesServed: readonly Zone["id"][];
  commandEcho: string;
  runProof: string;
  supplyAirTemp: string;
  proofStatus:
    | "proven-running"
    | "command-without-proof"
    | "proof-without-command"
    | "scheduled-off"
    | "missing";
  statusText: string;
}>;

export type ZoneComparisonEntry = Readonly<{
  zoneId: Zone["id"];
  zoneName: string;
  ahuId: string;
  ahuTag: string;
  flow: string;
  flowTarget: string;
  temp: string;
  co2: string;
  lightingRelay: string;
  status: "affected" | "missing" | "inactive" | "normal";
  statusText: string;
}>;

export type OutageVsInactivitySummary = Readonly<{
  state: "outage" | "inactive" | "active-normal" | "active-exception";
  label: string;
  ddcComms: string;
  missingCount: number;
  inactiveCount: number;
  upstreamObservable: boolean;
  explanation: string;
}>;

export type OperationalFinding = Readonly<{
  id: string;
  category: FindingCategory;
  scope: FaultScope;
  scopeLabel: string;
  badgeText: string;
  title: string;
  summary: string;
  distinction: Readonly<{
    axis:
      | "fan-proof-vs-echo"
      | "zone-vs-shared"
      | "outage-vs-inactivity"
      | "demand-vs-fault"
      | "baseline";
    takeaway: string;
  }>;
  provenance: "simulated-study";
  liveAlarmState: false;
  independentOfAirflowArrows: true;
  primaryDeviceId: string;
  primaryLayer: Layer;
  affectedZones: readonly Zone["id"][];
  unaffectedZones: readonly Zone["id"][];
  focusZone: Zone["id"];
  trendMetric: Metric;
  evidence: readonly EvidenceCheck[];
  equipmentServed: readonly ServedEquipmentLink[];
  maintenance: readonly SyntheticMaintenanceRecord[];
  links: Readonly<{
    building3d: string;
    floorPlan: string;
    serviceRegister: string;
    siteMap: string;
    simulationTrend: string;
    evidenceQuality: string;
    historian: string | null;
    drilldown: string;
  }>;
}>;

export type InvestigationReport = Readonly<{
  schema: typeof INVESTIGATION_SCHEMA;
  provenance: "simulated-study";
  liveAlarmState: false;
  autoDispatch: false;
  acknowledgementEnabled: false;
  scenario: Scenario;
  scenarioName: string;
  minute: number;
  sgt: string;
  utc: string;
  focusZone: Zone["id"];
  focusZoneAffected: boolean;
  fanProofSummary: readonly FanProofEntry[];
  outageVsInactivity: OutageVsInactivitySummary;
  zoneComparison: readonly ZoneComparisonEntry[];
  findings: readonly OperationalFinding[];
}>;

export type InvestigationPreset = Readonly<{
  id: string;
  label: string;
  shortLabel: string;
  scenario: Scenario;
  minute: number;
  zone: Zone["id"];
  distinction: string;
}>;

export const investigationPresets: readonly InvestigationPreset[] = [
  {
    id: "fan-proof",
    label: "Fan proof vs command echo (L08-AHU · 11:00)",
    shortLabel: "Fan proof vs echo",
    scenario: "fan",
    minute: 660,
    zone: "SE",
    distinction: "Command echo stays ON while run proof is OFF across shared south zones SE & SW.",
  },
  {
    id: "zone-damper",
    label: "Zone vs shared fault (VAV-SE · 11:00)",
    shortLabel: "Zone vs shared",
    scenario: "damper",
    minute: 660,
    zone: "SE",
    distinction: "Local SE terminal is restricted while peer SW on the same AHU stays normal.",
  },
  {
    id: "outage",
    label: "Controller outage (DDC lost · 11:00)",
    shortLabel: "Outage (missing)",
    scenario: "outage",
    minute: 660,
    zone: "SE",
    distinction: "Missing floor telemetry is an observation outage — not zero flow or plant off.",
  },
  {
    id: "inactivity",
    label: "Scheduled inactivity (Unoccupied · 06:30)",
    shortLabel: "Inactive (06:30)",
    scenario: "reference",
    minute: 390,
    zone: "SE",
    distinction: "DDC comms stay available while plant is scheduled OFF — inactive is not an outage.",
  },
];

// Read-only synthetic maintenance history tied to canonical register IDs.
// Never implies live CMMS tickets, auto-dispatch, or alarm acknowledgement.
export const defaultMaintenanceHistory: readonly SyntheticMaintenanceRecord[] = [
  {
    recordId: "SYNTH-WO-2026-001",
    deviceId: "L08-AHU",
    loggedAtUtc: "2026-11-18T02:15:00.000Z",
    kind: "inspection",
    status: "study-record",
    summary:
      "Synthetic study note: checked drive belt tension and differential-pressure fan run-proof switch wiring on South AHU serving SE & SW.",
    provenance: "synthetic-study",
  },
  {
    recordId: "SYNTH-WO-2026-002",
    deviceId: "L08-AHU-N",
    loggedAtUtc: "2026-11-19T01:40:00.000Z",
    kind: "inspection",
    status: "study-record",
    summary:
      "Synthetic study note: quarterly filter differential check on North AHU serving NW & NE; fan command and run proof aligned during test.",
    provenance: "synthetic-study",
  },
  {
    recordId: "SYNTH-WO-2026-003",
    deviceId: "VAV-SE",
    loggedAtUtc: "2026-11-24T06:30:00.000Z",
    kind: "service-note",
    status: "study-record",
    summary:
      "Synthetic study note: damper actuator linkage showed minor sticking above 20% stroke during commissioning study; recommended physical stroke check.",
    provenance: "synthetic-study",
  },
  {
    recordId: "SYNTH-WO-2026-004",
    deviceId: "DDC",
    loggedAtUtc: "2026-11-29T03:05:00.000Z",
    kind: "comms-check",
    status: "study-record",
    summary:
      "Synthetic study note: floor controller polling dropout observed during switch maintenance; upstream plant points remained visible independently.",
    provenance: "synthetic-study",
  },
  {
    recordId: "SYNTH-WO-2026-005",
    deviceId: "CHW",
    loggedAtUtc: "2026-12-02T00:50:00.000Z",
    kind: "inspection",
    status: "study-record",
    summary:
      "Synthetic study note: verified Level 8 chilled-water riser supply/return thermowells serving both L08-AHU and L08-AHU-N coils.",
    provenance: "synthetic-study",
  },
  {
    recordId: "SYNTH-WO-2026-006",
    deviceId: "RLY-SE",
    loggedAtUtc: "2026-12-04T08:10:00.000Z",
    kind: "service-note",
    status: "study-record",
    summary:
      "Synthetic study note: local lighting relay auxiliary contact tested; confirmed tenant lighting branch stays isolated from mechanical feeder.",
    provenance: "synthetic-study",
  },
  {
    recordId: "SYNTH-WO-2026-007",
    deviceId: "L08-IAQ",
    loggedAtUtc: "2026-12-06T04:20:00.000Z",
    kind: "calibration",
    status: "study-record",
    summary:
      "Synthetic study note: CO2/temp/RH reference span check logged for SE zone sensor; verify placement before equating to breathing-zone air.",
    provenance: "synthetic-study",
  },
  {
    recordId: "SYNTH-WO-2026-008",
    deviceId: "MTR",
    loggedAtUtc: "2026-12-08T01:15:00.000Z",
    kind: "calibration",
    status: "study-record",
    summary:
      "Synthetic study note: tenant submeter CT ratio audit placeholder; covers L8 lighting and sockets only, excluding landlord AHU fans.",
    provenance: "synthetic-study",
  },
];

const SYNTH_WO_PATTERN = /^SYNTH-WO-[0-9]{4}-[0-9]{3,4}$/;
const FORBIDDEN_ACTION_KEYS = new Set([
  "dispatched",
  "autoDispatch",
  "acknowledged",
  "acknowledgedBy",
  "command",
  "action",
  "writeControl",
]);
const ALLOWED_KINDS = new Set(["inspection", "calibration", "service-note", "comms-check"]);
const featureById = new Map<string, RegisterFeature>(register.features.map((f) => [f.id, f]));

export function validateMaintenanceHistory(records: readonly SyntheticMaintenanceRecord[]): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!Array.isArray(records)) {
    return { valid: false, errors: ["Maintenance history must be an array"] };
  }
  const seenIds = new Set<string>();

  for (const record of records) {
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      errors.push("Maintenance entry must be an object");
      continue;
    }
    if (typeof record.recordId !== "string" || !SYNTH_WO_PATTERN.test(record.recordId)) {
      errors.push(`Record "${String(record.recordId)}" must use SYNTH-WO-YYYY-NNN synthetic study ID`);
    }
    if (seenIds.has(record.recordId)) {
      errors.push(`Duplicate maintenance recordId "${record.recordId}"`);
    }
    seenIds.add(record.recordId);

    if (!featureById.has(record.deviceId)) {
      errors.push(`Unknown deviceId "${record.deviceId}" not present in service register`);
    }
    if (record.provenance !== "synthetic-study") {
      errors.push(`Record "${record.recordId}" must declare provenance "synthetic-study"`);
    }
    if (record.status !== "study-record") {
      errors.push(`Record "${record.recordId}" must stay read-only status "study-record"`);
    }
    if (!ALLOWED_KINDS.has(record.kind)) {
      errors.push(`Record "${record.recordId}" has unsupported kind "${String(record.kind)}"`);
    }
    if (parseCanonicalUtc(record.loggedAtUtc) === undefined) {
      errors.push(`Record "${record.recordId}" has non-canonical UTC timestamp "${record.loggedAtUtc}"`);
    }
    if (typeof record.summary !== "string" || record.summary.trim().length === 0) {
      errors.push(`Record "${record.recordId}" must provide a non-empty summary`);
    }
    for (const key of Object.keys(record)) {
      if (FORBIDDEN_ACTION_KEYS.has(key)) {
        errors.push(`Record "${record.recordId}" carries forbidden control/dispatch field "${key}"`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export function maintenanceSummary(
  records: readonly SyntheticMaintenanceRecord[] = defaultMaintenanceHistory,
) {
  const check = validateMaintenanceHistory(records);
  return {
    schema: MAINTENANCE_SCHEMA,
    provenance: "synthetic-study" as const,
    readOnly: true as const,
    autoDispatch: false as const,
    acknowledgementEnabled: false as const,
    valid: check.valid,
    count: records.length,
    records,
  };
}

export type MaintenanceSummaryPayload = ReturnType<typeof maintenanceSummary>;

export function isValidMaintenancePayload(
  payload: unknown,
): payload is MaintenanceSummaryPayload {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  const p = payload as Record<string, unknown>;
  if (
    p.schema !== MAINTENANCE_SCHEMA ||
    p.provenance !== "synthetic-study" ||
    p.readOnly !== true ||
    p.autoDispatch !== false ||
    p.acknowledgementEnabled !== false ||
    p.valid !== true ||
    !Array.isArray(p.records) ||
    p.count !== p.records.length
  ) {
    return false;
  }
  return validateMaintenanceHistory(p.records as readonly SyntheticMaintenanceRecord[]).valid;
}

const scenarioCache = new Map<Scenario, Frame[]>();
function dayFor(scenario: Scenario): Frame[] {
  const cached = scenarioCache.get(scenario);
  if (cached) return cached;
  const generated = simulate(scenario);
  scenarioCache.set(scenario, generated);
  return generated;
}

const ALL_ZONES: readonly Zone["id"][] = rooms.map((r) => r.id);
const AHUS: readonly { id: string; tag: string; zones: readonly Zone["id"][] }[] = [
  { id: "L08-AHU", tag: "AHU-S", zones: ["SW", "SE"] },
  { id: "L08-AHU-N", tag: "AHU-N", zones: ["NW", "NE"] },
];

function servedLink(
  deviceId: string,
  primaryLayer: Layer,
  primaryZone: Zone["id"],
  role: ServedEquipmentLink["role"],
): ServedEquipmentLink {
  const feature = featureById.get(deviceId);
  if (!feature) {
    throw new Error(`Unknown register device in investigation: ${deviceId}`);
  }
  return {
    deviceId: feature.id,
    tag: feature.properties.tag,
    name: feature.properties.name,
    level: feature.properties.level,
    zones: feature.properties.zones,
    primaryLayer,
    primaryZone,
    role,
  };
}

function buildLinks(
  scenario: Scenario,
  minute: number,
  deviceId: string,
  layer: Layer,
  zoneId: Zone["id"],
  metric: Metric,
): OperationalFinding["links"] {
  const feature = featureById.get(deviceId);
  const mappedPoint = feature?.properties.points.find((pt) => mappingByPoint.has(pt.id)) ?? null;
  const histScenario =
    scenario === "outage" ? "recovery" : deviceId === "VAV-SE" ? "recovery" : "conflict";
  return {
    building3d: `#building/8/${layer}/${zoneId}/${deviceId}`,
    floorPlan: `#systems/${layer}/${zoneId}/${deviceId}`,
    serviceRegister: `#review/assets/${deviceId}/${zoneId}/${layer}`,
    siteMap: `#site/device/${deviceId}`,
    simulationTrend: `#simulation/${scenario}/${zoneId}/${minute}/${metric}`,
    evidenceQuality: "#review/data",
    historian: mappedPoint ? `#review/historian/${histScenario}/${mappedPoint.id}` : null,
    drilldown: `#review/investigation/${scenario}/${zoneId}/${minute}`,
  };
}

function maintenanceFor(
  deviceIds: readonly string[],
  records: readonly SyntheticMaintenanceRecord[],
): SyntheticMaintenanceRecord[] {
  const idSet = new Set(deviceIds);
  return records.filter((r) => idSet.has(r.deviceId));
}

function numVal(frame: Frame, pointId: string): number | null {
  const sample = frame.points[pointId];
  return sample && sample.quality === "simulated" && typeof sample.value === "number"
    ? sample.value
    : null;
}

function strVal(frame: Frame, pointId: string): string | null {
  const sample = frame.points[pointId];
  return sample && sample.quality === "simulated" && typeof sample.value === "string"
    ? sample.value
    : null;
}

function evaluateFanProof(frame: Frame): FanProofEntry[] {
  return AHUS.map((ahu) => {
    const req = frame.points[`${ahu.id}.FAN_REQ`];
    const run = frame.points[`${ahu.id}.FAN_RUN`];
    const sat = display(frame, `${ahu.id}.SAT`);

    if (!req || !run || req.quality === "missing" || run.quality === "missing") {
      return {
        ahuId: ahu.id,
        tag: ahu.tag,
        zonesServed: ahu.zones,
        commandEcho: req ? display(frame, `${ahu.id}.FAN_REQ`) : "Missing",
        runProof: run ? display(frame, `${ahu.id}.FAN_RUN`) : "Missing",
        supplyAirTemp: sat,
        proofStatus: "missing",
        statusText: "MISSING · Telemetry lost (cannot verify fan)",
      };
    }

    const reqStr = String(req.value ?? "Inactive");
    const runStr = String(run.value ?? "Inactive");

    if (reqStr === "On" && runStr === "Off") {
      return {
        ahuId: ahu.id,
        tag: ahu.tag,
        zonesServed: ahu.zones,
        commandEcho: reqStr,
        runProof: runStr,
        supplyAirTemp: sat,
        proofStatus: "command-without-proof",
        statusText: "MISMATCH · Command echo ON, run proof OFF",
      };
    }
    if (reqStr === "Off" && runStr === "On") {
      return {
        ahuId: ahu.id,
        tag: ahu.tag,
        zonesServed: ahu.zones,
        commandEcho: reqStr,
        runProof: runStr,
        supplyAirTemp: sat,
        proofStatus: "proof-without-command",
        statusText: "MISMATCH · Run proof ON while command echo OFF",
      };
    }
    if (reqStr === "On" && runStr === "On") {
      return {
        ahuId: ahu.id,
        tag: ahu.tag,
        zonesServed: ahu.zones,
        commandEcho: reqStr,
        runProof: runStr,
        supplyAirTemp: sat,
        proofStatus: "proven-running",
        statusText: "OK · Command ON & run proof ON",
      };
    }
    return {
      ahuId: ahu.id,
      tag: ahu.tag,
      zonesServed: ahu.zones,
      commandEcho: reqStr,
      runProof: runStr,
      supplyAirTemp: sat,
      proofStatus: "scheduled-off",
      statusText: "INACTIVE · Scheduled OFF (echo OFF, proof OFF)",
    };
  });
}

function buildZoneComparison(
  frame: Frame,
  mode: "outage" | "inactive" | "active",
  affectedSet: Set<Zone["id"]>,
  affectedLabel: string,
): ZoneComparisonEntry[] {
  return rooms.map((r: Room) => {
    let status: ZoneComparisonEntry["status"] = "normal";
    let statusText = "OK · Normal in scenario";
    if (mode === "outage") {
      status = "missing";
      statusText = "MISSING · Telemetry lost";
    } else if (mode === "inactive") {
      status = "inactive";
      statusText = "INACTIVE · Scheduled off";
    } else if (affectedSet.has(r.id)) {
      status = "affected";
      statusText = affectedLabel;
    }
    return {
      zoneId: r.id,
      zoneName: r.name,
      ahuId: r.fan.id,
      ahuTag: r.fan.tag,
      flow: display(frame, `${r.vav}.FLOW`),
      flowTarget: display(frame, `${r.vav}.FLOW_SP`),
      temp: display(frame, `${r.sensor}.TEMP`),
      co2: display(frame, `${r.sensor}.CO2`),
      lightingRelay: display(frame, `${r.relay}.FB`),
      status,
      statusText,
    };
  });
}

export function investigateFrame(
  frame: Frame,
  focusZone: Zone["id"] = "SE",
  maintenanceRecords: readonly SyntheticMaintenanceRecord[] = defaultMaintenanceHistory,
): InvestigationReport {
  const sgt = clock(frame.minute);
  const fanProofSummary = evaluateFanProof(frame);
  const pointEntries = Object.entries(frame.points);
  const missingCount = pointEntries.filter(([, s]) => s.quality === "missing").length;
  const inactiveCount = pointEntries.filter(([, s]) => s.quality === "inactive").length;
  const ddcComms = display(frame, "DDC.COMMS");
  const upstreamObservable =
    frame.points["PUMP.RUN"]?.quality === "simulated" &&
    frame.points["HX.ENERGY"]?.quality === "simulated";

  const findings: OperationalFinding[] = [];
  let affectedSet = new Set<Zone["id"]>();
  let affectedZoneText = "AFFECTED";
  let mode: "outage" | "inactive" | "active" = "active";

  // 1. Outage check: DDC comms lost or missing floor observations (never treat as zero or plant off).
  if (ddcComms === "Lost" || missingCount > 0) {
    mode = "outage";
    const served: ServedEquipmentLink[] = [
      servedLink("DDC", "bms", focusZone, "primary-suspect"),
      servedLink("BMS", "bms", focusZone, "observer"),
      servedLink("L08-AHU", "cooling", "SE", "affected-downstream"),
      servedLink("L08-AHU-N", "cooling", "NW", "affected-downstream"),
      servedLink("L08-IAQ", "bms", "SE", "affected-downstream"),
      servedLink("PUMP", "cooling", "SE", "upstream-context"),
      servedLink("CHW", "cooling", "SE", "upstream-context"),
    ];
    findings.push({
      id: "outage-DDC",
      category: "observation-outage",
      scope: "observation-path",
      scopeLabel: "Observation path (DDC lost · upstream plant still reporting)",
      badgeText: "[OUTAGE · MISSING DATA]",
      title: "Floor controller observation outage — floor status unverified",
      summary: `DDC.COMMS is Lost and ${missingCount} floor-level points are missing at ${sgt} SGT. Upstream plant readings (PUMP.RUN = ${display(frame, "PUMP.RUN")}, CHW.CHWS = ${display(frame, "CHW.CHWS")}) remain observable — do not infer zero airflow or plant shutdown.`,
      distinction: {
        axis: "outage-vs-inactivity",
        takeaway:
          "Outage vs inactivity: DDC.COMMS = Lost with quality='missing' means observation loss, unlike scheduled inactivity where DDC.COMMS = Available and fans are commanded Off.",
      },
      provenance: "simulated-study",
      liveAlarmState: false,
      independentOfAirflowArrows: true,
      primaryDeviceId: "DDC",
      primaryLayer: "bms",
      affectedZones: [...ALL_ZONES],
      unaffectedZones: [],
      focusZone,
      trendMetric: "co2",
      evidence: [
        {
          id: "ddc-comms",
          label: "Floor controller communications",
          pointIds: ["DDC.COMMS"],
          observed: ddcComms,
          expectedOrBasis: "Available during normal operation and scheduled inactivity",
          status: "missing",
          statusText: "MISSING · COMMS LOST",
        },
        {
          id: "floor-missing",
          label: "Floor telemetry completeness",
          pointIds: ["L08-IAQ.CO2", "L08-AHU.FAN_RUN", "VAV-SE.FLOW"],
          observed: `${missingCount} floor points missing (value = null)`,
          expectedOrBasis: "Missing values are withheld, never zero or normal",
          status: "missing",
          statusText: "MISSING · WITHHELD",
        },
        {
          id: "upstream-still-visible",
          label: "Upstream plant telemetry",
          pointIds: ["PUMP.RUN", "CHW.CHWS", "HX.ENERGY"],
          observed: `PUMP ${display(frame, "PUMP.RUN")} · CHWS ${display(frame, "CHW.CHWS")} · HX ${display(frame, "HX.ENERGY")}`,
          expectedOrBasis: "Remains observable independently of floor DDC loss",
          status: "ok",
          statusText: "OK · UPSTREAM VISIBLE",
        },
      ],
      equipmentServed: served,
      maintenance: maintenanceFor(["DDC", "L08-IAQ", "L08-AHU"], maintenanceRecords),
      links: buildLinks(frame.scenario, frame.minute, "DDC", "bms", focusZone, "co2"),
    });
  } else if (fanProofSummary.every((f) => f.proofStatus === "scheduled-off")) {
    // 2. Scheduled inactivity: DDC available, all AHUs commanded Off and proven Off.
    mode = "inactive";
    const served: ServedEquipmentLink[] = [
      servedLink("L08-AHU", "cooling", "SE", "upstream-context"),
      servedLink("L08-AHU-N", "cooling", "NW", "upstream-context"),
      servedLink("PUMP", "cooling", "SE", "upstream-context"),
      servedLink("DDC", "bms", focusZone, "observer"),
    ];
    findings.push({
      id: "inactivity-L08",
      category: "scheduled-inactivity",
      scope: "floor-schedule",
      scopeLabel: "Scheduled inactivity (unoccupied plant schedule · not an outage)",
      badgeText: "[INACTIVE · SCHEDULED]",
      title: "Scheduled plant inactivity — unoccupied hours",
      summary: `At ${sgt} SGT, DDC.COMMS is Available and both AHUs have command echo OFF and run proof OFF. ${inactiveCount} active-only points (SAT, CHWS, CHWR) are marked inactive rather than missing.`,
      distinction: {
        axis: "outage-vs-inactivity",
        takeaway:
          "Outage vs inactivity: zero airflow with FAN_REQ = Off, FAN_RUN = Off and DDC.COMMS = Available is expected unoccupied plant state — not a controller outage or fan fault.",
      },
      provenance: "simulated-study",
      liveAlarmState: false,
      independentOfAirflowArrows: true,
      primaryDeviceId: "L08-AHU",
      primaryLayer: "cooling",
      affectedZones: [],
      unaffectedZones: [...ALL_ZONES],
      focusZone,
      trendMetric: "flow",
      evidence: [
        {
          id: "sched-comms",
          label: "Floor controller communications",
          pointIds: ["DDC.COMMS"],
          observed: ddcComms,
          expectedOrBasis: "Available confirms observation path is intact",
          status: "ok",
          statusText: "OK · COMMS INTACT",
        },
        {
          id: "sched-fans",
          label: "AHU command echo & run proof",
          pointIds: ["L08-AHU.FAN_REQ", "L08-AHU.FAN_RUN", "L08-AHU-N.FAN_REQ", "L08-AHU-N.FAN_RUN"],
          observed: "Both AHUs: command echo Off · run proof Off",
          expectedOrBasis: "Command and proof agree (scheduled off outside 07:30–19:00 SGT)",
          status: "inactive",
          statusText: "INACTIVE · ALIGNED OFF",
        },
        {
          id: "sched-inactive-points",
          label: "Inactive fluid & air temperatures",
          pointIds: ["L08-AHU.SAT", "CHW.CHWS", "CHW.CHWR"],
          observed: `${inactiveCount} points marked inactive (not applicable while stopped)`,
          expectedOrBasis: "Distinct from missing telemetry during an outage",
          status: "inactive",
          statusText: "INACTIVE · NOT MISSING",
        },
      ],
      equipmentServed: served,
      maintenance: maintenanceFor(["L08-AHU", "L08-AHU-N"], maintenanceRecords),
      links: buildLinks(frame.scenario, frame.minute, "L08-AHU", "cooling", focusZone, "flow"),
    });
  } else {
    // 3. Active operating window: inspect fan proof mismatch, warm CHW, local VAV restriction, lighting relay, and high CO2 load.
    const mismatchedFan = fanProofSummary.find(
      (f) => f.proofStatus === "command-without-proof" || f.proofStatus === "proof-without-command",
    );
    if (mismatchedFan) {
      const affected = [...mismatchedFan.zonesServed];
      const unaffected = ALL_ZONES.filter((z) => !affected.includes(z));
      affectedSet = new Set(affected);
      affectedZoneText = `AFFECTED · Shared ${mismatchedFan.tag} loss`;
      const primaryZone = affected.includes(focusZone) ? focusZone : affected[0];
      const peerAhu = fanProofSummary.find((f) => f.ahuId !== mismatchedFan.ahuId);
      const served: ServedEquipmentLink[] = [
        servedLink(mismatchedFan.ahuId, "cooling", primaryZone, "primary-suspect"),
        ...affected.map((z) => servedLink(`VAV-${z}`, "cooling", z, "affected-downstream")),
        ...affected.map((z) => servedLink(`DIF-${z}`, "cooling", z, "affected-downstream")),
        servedLink("CHW", "cooling", primaryZone, "upstream-context"),
        servedLink("MCC", "power", primaryZone, "upstream-context"),
      ];

      findings.push({
        id: `fan-proof-${mismatchedFan.ahuId}`,
        category: "fan-proof-mismatch",
        scope: "shared-ahu",
        scopeLabel: `Shared AHU (${mismatchedFan.ahuId} → ${affected.join(", ")}; ${unaffected.join(", ")} unaffected)`,
        badgeText: "[SHARED FAULT · PROOF MISMATCH]",
        title: `${mismatchedFan.tag} command echo ON with run proof OFF`,
        summary: `${mismatchedFan.ahuId}.FAN_REQ is ${mismatchedFan.commandEcho} while ${mismatchedFan.ahuId}.FAN_RUN is ${mismatchedFan.runProof} at ${sgt} SGT. Both downstream zones (${affected.join(" & ")}) drop to 0 L/s despite active flow targets, while ${peerAhu?.tag ?? "peer AHU"} (${unaffected.join(" & ")}) remains proven running.`,
        distinction: {
          axis: "fan-proof-vs-echo",
          takeaway:
            "Fan proof vs command echo: FAN_REQ only echoes the request; FAN_RUN = Off proves air delivery stopped across the entire shared AHU branch (not a single zone damper).",
        },
        provenance: "simulated-study",
        liveAlarmState: false,
        independentOfAirflowArrows: true,
        primaryDeviceId: mismatchedFan.ahuId,
        primaryLayer: "cooling",
        affectedZones: affected,
        unaffectedZones: unaffected,
        focusZone,
        trendMetric: "flow",
        evidence: [
          {
            id: "fan-req-vs-run",
            label: `${mismatchedFan.tag} command echo vs run proof`,
            pointIds: [`${mismatchedFan.ahuId}.FAN_REQ`, `${mismatchedFan.ahuId}.FAN_RUN`],
            observed: `FAN_REQ = ${mismatchedFan.commandEcho} · FAN_RUN = ${mismatchedFan.runProof} · SAT = ${mismatchedFan.supplyAirTemp}`,
            expectedOrBasis: "Command echo and run proof must match during operation",
            status: "mismatch",
            statusText: "MISMATCH · PROOF OFF",
          },
          {
            id: "shared-branch-flow",
            label: `Downstream ${affected.join(" & ")} airflow`,
            pointIds: affected.flatMap((z) => [`VAV-${z}.FLOW`, `VAV-${z}.FLOW_SP`]),
            observed: affected
              .map((z) => `${z}: ${display(frame, `VAV-${z}.FLOW`)} vs target ${display(frame, `VAV-${z}.FLOW_SP`)}`)
              .join(" · "),
            expectedOrBasis: "Shared branch loss hits every terminal downstream of the failed AHU",
            status: "mismatch",
            statusText: "MISMATCH · ZERO FLOW",
          },
          {
            id: "peer-ahu-normal",
            label: `Unaffected peer ${peerAhu?.tag ?? "AHU"} (${unaffected.join(" & ")})`,
            pointIds: peerAhu
              ? [`${peerAhu.ahuId}.FAN_REQ`, `${peerAhu.ahuId}.FAN_RUN`, `VAV-${unaffected[0]}.FLOW`]
              : [],
            observed: peerAhu
              ? `${peerAhu.tag} REQ=${peerAhu.commandEcho}, RUN=${peerAhu.runProof} · ${unaffected[0]} ${display(frame, `VAV-${unaffected[0]}.FLOW`)}`
              : "Peer normal",
            expectedOrBasis: "Isolates fault to shared south AHU rather than common CHW or whole floor",
            status: "ok",
            statusText: "OK · PEER UNAFFECTED",
          },
        ],
        equipmentServed: served,
        maintenance: maintenanceFor([mismatchedFan.ahuId, ...affected.map((z) => `VAV-${z}`)], maintenanceRecords),
        links: buildLinks(frame.scenario, frame.minute, mismatchedFan.ahuId, "cooling", primaryZone, "flow"),
      });
    }

    // Common chilled-water supply temperature elevated (>= 10 °C vs 7 °C baseline)
    const chws = numVal(frame, "CHW.CHWS");
    if (chws !== null && chws >= 10) {
      affectedSet = new Set(ALL_ZONES);
      affectedZoneText = "AFFECTED · Common warm CHW";
      const served: ServedEquipmentLink[] = [
        servedLink("CHW", "cooling", focusZone, "primary-suspect"),
        servedLink("HX", "cooling", focusZone, "upstream-context"),
        servedLink("PUMP", "cooling", focusZone, "upstream-context"),
        servedLink("L08-AHU", "cooling", "SE", "affected-downstream"),
        servedLink("L08-AHU-N", "cooling", "NW", "affected-downstream"),
      ];
      findings.push({
        id: "chw-warm-CHW",
        category: "shared-fault",
        scope: "common-plant",
        scopeLabel: "Common L8 plant (CHW riser → both AHUs → all 4 zones)",
        badgeText: "[SHARED FAULT · PLANT]",
        title: "Common chilled-water supply warmer than baseline across both AHUs",
        summary: `CHW.CHWS is ${display(frame, "CHW.CHWS")} at ${sgt} SGT (reference 7.0 °C), lifting supply air temperature on both L08-AHU (${display(frame, "L08-AHU.SAT")}) and L08-AHU-N (${display(frame, "L08-AHU-N.SAT")}) while both fans stay proven running.`,
        distinction: {
          axis: "zone-vs-shared",
          takeaway:
            "Zone vs shared fault: elevated CHW.CHWS impacts BOTH air handlers and all 4 zones together — upstream thermal supply, not a single zone terminal or one AHU fan.",
        },
        provenance: "simulated-study",
        liveAlarmState: false,
        independentOfAirflowArrows: true,
        primaryDeviceId: "CHW",
        primaryLayer: "cooling",
        affectedZones: [...ALL_ZONES],
        unaffectedZones: [],
        focusZone,
        trendMetric: "temp",
        evidence: [
          {
            id: "chw-supply",
            label: "Level 8 chilled-water supply & return",
            pointIds: ["CHW.CHWS", "CHW.CHWR", "CHW.FLOW"],
            observed: `CHWS ${display(frame, "CHW.CHWS")} · CHWR ${display(frame, "CHW.CHWR")} · Flow ${display(frame, "CHW.FLOW")}`,
            expectedOrBasis: "Reference study supply is 7.0 °C during occupied hours",
            status: "elevated",
            statusText: "ELEVATED · WARM WATER",
          },
          {
            id: "both-ahus-warm",
            label: "Both air handler supply temperatures",
            pointIds: ["L08-AHU.SAT", "L08-AHU-N.SAT", "L08-AHU.FAN_RUN", "L08-AHU-N.FAN_RUN"],
            observed: `AHU-S SAT ${display(frame, "L08-AHU.SAT")} (RUN On) · AHU-N SAT ${display(frame, "L08-AHU-N.SAT")} (RUN On)`,
            expectedOrBasis: "Shared impact across both north and south coils confirms common upstream source",
            status: "elevated",
            statusText: "ELEVATED · BOTH AHUS",
          },
        ],
        equipmentServed: served,
        maintenance: maintenanceFor(["CHW", "L08-AHU", "L08-AHU-N"], maintenanceRecords),
        links: buildLinks(frame.scenario, frame.minute, "CHW", "cooling", focusZone, "temp"),
      });
    }

    // Local VAV airflow shortfall where serving AHU is proven running
    const restrictedRooms = rooms.filter((r) => {
      const ahu = fanProofSummary.find((f) => f.ahuId === r.fan.id);
      if (ahu?.proofStatus !== "proven-running") return false;
      const target = numVal(frame, `${r.vav}.FLOW_SP`);
      const flow = numVal(frame, `${r.vav}.FLOW`);
      return target !== null && flow !== null && target >= 300 && target - flow >= 150;
    });
    if (restrictedRooms.length > 0 && findings.length === 0) {
      const r = restrictedRooms[0];
      const peer = rooms.find((p) => p.fan.id === r.fan.id && p.id !== r.id);
      const affected = restrictedRooms.map((x) => x.id);
      const unaffected = ALL_ZONES.filter((z) => !affected.includes(z));
      affectedSet = new Set(affected);
      affectedZoneText = `AFFECTED · Local ${r.vav} restricted`;
      const served: ServedEquipmentLink[] = [
        servedLink(r.vav, "cooling", r.id, "primary-suspect"),
        servedLink(`DIF-${r.id}`, "cooling", r.id, "affected-downstream"),
        servedLink(r.sensor, "bms", r.id, "observer"),
        servedLink(r.fan.id, "cooling", r.id, "upstream-context"),
      ];
      findings.push({
        id: `damper-restricted-${r.vav}`,
        category: "zone-fault",
        scope: "zone",
        scopeLabel: `Zone-local (${r.id} / ${r.vav} only; peer ${peer?.id ?? "zone"} on ${r.fan.tag} unaffected)`,
        badgeText: "[ZONE FAULT · LOCAL TERMINAL]",
        title: `${r.vav} delivered airflow restricted while ${r.fan.tag} stays proven running`,
        summary: `${r.vav}.FLOW is ${display(frame, `${r.vav}.FLOW`)} against target ${display(frame, `${r.vav}.FLOW_SP`)} at ${sgt} SGT (damper ${display(frame, `${r.vav}.DAMPER`)}). ${r.fan.tag} is proven running and peer zone ${peer?.id ?? "SW"} meets its full target (${peer ? display(frame, `${peer.vav}.FLOW`) : "ok"}), isolating the fault to ${r.vav}.`,
        distinction: {
          axis: "zone-vs-shared",
          takeaway:
            "Zone vs shared fault: peer zone on the same AHU meets target airflow and fan run proof is ON, ruling out a shared AHU fan failure.",
        },
        provenance: "simulated-study",
        liveAlarmState: false,
        independentOfAirflowArrows: true,
        primaryDeviceId: r.vav,
        primaryLayer: "cooling",
        affectedZones: affected,
        unaffectedZones: unaffected,
        focusZone,
        trendMetric: "flow",
        evidence: [
          {
            id: "vav-shortfall",
            label: `${r.vav} delivered vs target airflow`,
            pointIds: [`${r.vav}.FLOW`, `${r.vav}.FLOW_SP`, `${r.vav}.DAMPER`],
            observed: `Delivered ${display(frame, `${r.vav}.FLOW`)} vs target ${display(frame, `${r.vav}.FLOW_SP`)} (damper ${display(frame, `${r.vav}.DAMPER`)})`,
            expectedOrBasis: "Delivered airflow should track VAV target when serving AHU is proven running",
            status: "mismatch",
            statusText: "MISMATCH · RESTRICTED",
          },
          {
            id: "peer-zone-ok",
            label: `Peer zone ${peer?.id ?? "SW"} on shared ${r.fan.tag}`,
            pointIds: peer ? [`${peer.vav}.FLOW`, `${peer.vav}.FLOW_SP`, `${r.fan.id}.FAN_RUN`] : [],
            observed: peer
              ? `${peer.vav} ${display(frame, `${peer.vav}.FLOW`)} / target ${display(frame, `${peer.vav}.FLOW_SP`)} · ${r.fan.tag} RUN On`
              : "Peer normal",
            expectedOrBasis: "Normal peer delivery confirms upstream AHU and chilled water are healthy",
            status: "ok",
            statusText: "OK · PEER NORMAL",
          },
        ],
        equipmentServed: served,
        maintenance: maintenanceFor([r.vav, r.fan.id], maintenanceRecords),
        links: buildLinks(frame.scenario, frame.minute, r.vav, "cooling", r.id, "flow"),
      });
    }

    // Isolated lighting relay open while peer relays are closed
    const closedRelays = rooms.filter((r) => strVal(frame, `${r.relay}.FB`) === "Closed");
    const openRelays = rooms.filter((r) => strVal(frame, `${r.relay}.FB`) === "Open");
    if (closedRelays.length > 0 && openRelays.length > 0 && findings.length === 0) {
      const r = openRelays[0];
      const affected = openRelays.map((x) => x.id);
      const unaffected = ALL_ZONES.filter((z) => !affected.includes(z));
      affectedSet = new Set(affected);
      affectedZoneText = `AFFECTED · ${r.relay} open`;
      const served: ServedEquipmentLink[] = [
        servedLink(r.relay, "power", r.id, "primary-suspect"),
        servedLink(`LT-${r.id}`, "power", r.id, "affected-downstream"),
        servedLink("L08-DB", "power", r.id, "upstream-context"),
        servedLink("MTR", "power", r.id, "observer"),
      ];
      findings.push({
        id: `lights-open-${r.relay}`,
        category: "zone-fault",
        scope: "zone",
        scopeLabel: `Zone-local electrical (${r.id} / ${r.relay}; sockets & mechanical feeder unaffected)`,
        badgeText: "[ZONE FAULT · LIGHTING BRANCH]",
        title: `${r.relay} open during occupied lighting hours`,
        summary: `${r.relay}.FB is Open at ${sgt} SGT while peer lighting relays (${closedRelays.map((x) => x.id).join(", ")}) remain Closed. Tenant demand drops on MTR.KW (${display(frame, "MTR.KW")}) while sockets and the separate landlord mechanical feeder keep AHUs running.`,
        distinction: {
          axis: "zone-vs-shared",
          takeaway:
            "Zone vs shared fault: only one tenant lighting branch opened; peer lighting relays and the independent landlord mechanical feeder remain energised.",
        },
        provenance: "simulated-study",
        liveAlarmState: false,
        independentOfAirflowArrows: true,
        primaryDeviceId: r.relay,
        primaryLayer: "power",
        affectedZones: affected,
        unaffectedZones: unaffected,
        focusZone,
        trendMetric: "power",
        evidence: [
          {
            id: "relay-open",
            label: `${r.id} lighting relay feedback vs peers`,
            pointIds: rooms.map((x) => `${x.relay}.FB`),
            observed: `${r.relay} = Open · Peers (${closedRelays.map((x) => x.id).join(", ")}) = Closed`,
            expectedOrBasis: "Single-zone branch open while peer office lighting remains closed",
            status: "mismatch",
            statusText: "MISMATCH · RELAY OPEN",
          },
          {
            id: "mech-feeder-independent",
            label: "Mechanical feeder independence",
            pointIds: ["L08-AHU.FAN_RUN", "L08-AHU-N.FAN_RUN", "MTR.KW"],
            observed: `AHU-S On · AHU-N On · Tenant MTR.KW ${display(frame, "MTR.KW")}`,
            expectedOrBasis: "Tenant lighting loss does not interrupt landlord AHU supply",
            status: "ok",
            statusText: "OK · FANS INDEPENDENT",
          },
        ],
        equipmentServed: served,
        maintenance: maintenanceFor([r.relay, "MTR"], maintenanceRecords),
        links: buildLinks(frame.scenario, frame.minute, r.relay, "power", r.id, "power"),
      });
    }

    // Elevated zone CO2 demand spike vs deterministic reference day (when no mechanical fault exists)
    if (findings.length === 0) {
      const refFrames = dayFor("reference");
      const refIdx = Math.round((frame.minute - start) / step);
      const refFrame = refFrames[refIdx];
      if (refFrame) {
        const elevatedRooms = rooms.filter((r) => {
          const cur = numVal(frame, `${r.sensor}.CO2`);
          const base = numVal(refFrame, `${r.sensor}.CO2`);
          return cur !== null && base !== null && cur - base >= 80;
        });
        if (elevatedRooms.length > 0) {
          const r = elevatedRooms[0];
          const curCo2 = numVal(frame, `${r.sensor}.CO2`) ?? 0;
          const baseCo2 = numVal(refFrame, `${r.sensor}.CO2`) ?? 0;
          const affected = elevatedRooms.map((x) => x.id);
          const unaffected = ALL_ZONES.filter((z) => !affected.includes(z));
          affectedSet = new Set(affected);
          affectedZoneText = "ELEVATED · High occupancy load";
          const served: ServedEquipmentLink[] = [
            servedLink(r.sensor, "bms", r.id, "primary-suspect"),
            servedLink(r.vav, "cooling", r.id, "affected-downstream"),
            servedLink(r.fan.id, "cooling", r.id, "upstream-context"),
          ];
          findings.push({
            id: `meeting-load-${r.id}`,
            category: "zone-load",
            scope: "zone",
            scopeLabel: `Zone occupancy demand (${r.id} load spike · mechanical delivery tracking target)`,
            badgeText: "[DEMAND · HIGH ZONE LOAD]",
            title: `${r.id} elevated CO₂ demand — not a mechanical failure`,
            summary: `${r.sensor}.CO2 is ${Math.round(curCo2)} ppm (+${Math.round(curCo2 - baseCo2)} ppm vs reference day) at ${sgt} SGT while ${r.fan.tag} is proven running and ${r.vav}.FLOW (${display(frame, `${r.vav}.FLOW`)}) tracks its raised target (${display(frame, `${r.vav}.FLOW_SP`)}).`,
            distinction: {
              axis: "demand-vs-fault",
              takeaway:
                "Demand vs equipment fault: airflow delivery matches the increased VAV target and fan run proof is ON, distinguishing high occupancy load from damper restriction or fan failure.",
            },
            provenance: "simulated-study",
            liveAlarmState: false,
            independentOfAirflowArrows: true,
            primaryDeviceId: r.sensor,
            primaryLayer: "bms",
            affectedZones: affected,
            unaffectedZones: unaffected,
            focusZone,
            trendMetric: "co2",
            evidence: [
              {
                id: "co2-elevated",
                label: `${r.id} CO₂ vs reference baseline`,
                pointIds: [`${r.sensor}.CO2`],
                observed: `${Math.round(curCo2)} ppm (reference ${Math.round(baseCo2)} ppm at ${sgt} SGT)`,
                expectedOrBasis: "Transient occupancy increase above reference day schedule",
                status: "elevated",
                statusText: "ELEVATED · DEMAND SPIKE",
              },
              {
                id: "vav-tracking",
                label: `${r.vav} & ${r.fan.tag} delivery verification`,
                pointIds: [`${r.vav}.FLOW`, `${r.vav}.FLOW_SP`, `${r.fan.id}.FAN_RUN`],
                observed: `Flow ${display(frame, `${r.vav}.FLOW`)} / target ${display(frame, `${r.vav}.FLOW_SP`)} · ${r.fan.tag} RUN On`,
                expectedOrBasis: "Tracking target rules out stuck damper or failed fan",
                status: "ok",
                statusText: "OK · MECHANICAL TRACKING",
              },
            ],
            equipmentServed: served,
            maintenance: maintenanceFor([r.sensor, r.vav], maintenanceRecords),
            links: buildLinks(frame.scenario, frame.minute, r.sensor, "bms", r.id, "co2"),
          });
        }
      }
    }

    // Baseline occupied normal state
    if (findings.length === 0) {
      const focusRoom = rooms.find((r) => r.id === focusZone) ?? rooms[3];
      const served: ServedEquipmentLink[] = [
        servedLink(focusRoom.fan.id, "cooling", focusRoom.id, "upstream-context"),
        servedLink(focusRoom.vav, "cooling", focusRoom.id, "affected-downstream"),
        servedLink(focusRoom.sensor, "bms", focusRoom.id, "observer"),
      ];
      findings.push({
        id: "clear-L08",
        category: "clear",
        scope: "none",
        scopeLabel: "Occupied study baseline (no simulated exception active)",
        badgeText: "[NO SIMULATED EXCEPTION]",
        title: `No simulated exception active at ${sgt} SGT`,
        summary: `Both AHUs show command echo ON matching run proof ON, DDC.COMMS is Available, CHW.CHWS is ${display(frame, "CHW.CHWS")}, and all four VAV terminals track their targets. Study model only — does not verify real building status.`,
        distinction: {
          axis: "baseline",
          takeaway:
            "Baseline reference: fan echo matches run proof, observations are complete, and peer zones track targets. Select a preset or fault scenario to exercise diagnostic separation.",
        },
        provenance: "simulated-study",
        liveAlarmState: false,
        independentOfAirflowArrows: true,
        primaryDeviceId: focusRoom.fan.id,
        primaryLayer: "cooling",
        affectedZones: [],
        unaffectedZones: [...ALL_ZONES],
        focusZone,
        trendMetric: "flow",
        evidence: [
          {
            id: "baseline-fans",
            label: "Fan command echo vs run proof",
            pointIds: ["L08-AHU.FAN_REQ", "L08-AHU.FAN_RUN", "L08-AHU-N.FAN_REQ", "L08-AHU-N.FAN_RUN"],
            observed: "AHU-S: REQ On / RUN On · AHU-N: REQ On / RUN On",
            expectedOrBasis: "Command echoes and run proofs agree",
            status: "ok",
            statusText: "OK · ALIGNED",
          },
          {
            id: "baseline-comms",
            label: "Controller comms & chilled water",
            pointIds: ["DDC.COMMS", "CHW.CHWS"],
            observed: `DDC ${ddcComms} · CHWS ${display(frame, "CHW.CHWS")}`,
            expectedOrBasis: "Complete simulated observation set at reference supply temperature",
            status: "ok",
            statusText: "OK · COMPLETE",
          },
        ],
        equipmentServed: served,
        maintenance: maintenanceFor([focusRoom.fan.id, focusRoom.vav, focusRoom.sensor], maintenanceRecords),
        links: buildLinks(frame.scenario, frame.minute, focusRoom.fan.id, "cooling", focusRoom.id, "flow"),
      });
    }
  }

  const outageVsInactivity: OutageVsInactivitySummary =
    mode === "outage"
      ? {
          state: "outage",
          label: "OUTAGE · Observation path lost",
          ddcComms,
          missingCount,
          inactiveCount,
          upstreamObservable,
          explanation:
            "Floor telemetry is missing because DDC.COMMS is Lost, while upstream plant sensors remain observable. Missing is never zero or plant-off.",
        }
      : mode === "inactive"
        ? {
            state: "inactive",
            label: "INACTIVE · Scheduled unoccupied plant",
            ddcComms,
            missingCount,
            inactiveCount,
            upstreamObservable,
            explanation:
              "DDC.COMMS is Available and plant is commanded Off on schedule. Inactive fluid/air temperatures are not an outage.",
          }
        : findings[0]?.category === "clear"
          ? {
              state: "active-normal",
              label: "ACTIVE · Complete study observations",
              ddcComms,
              missingCount,
              inactiveCount,
              upstreamObservable,
              explanation:
                "DDC.COMMS is Available during occupied hours with zero missing points and no simulated fault active.",
            }
          : {
              state: "active-exception",
              label: "ACTIVE · Simulated exception in occupied window",
              ddcComms,
              missingCount,
              inactiveCount,
              upstreamObservable,
              explanation:
                "DDC.COMMS is Available during occupied hours; observations are complete enough to separate equipment fault scope.",
            };

  const primaryFinding = findings[0];
  const zoneComparison = buildZoneComparison(frame, mode, affectedSet, affectedZoneText);

  return {
    schema: INVESTIGATION_SCHEMA,
    provenance: "simulated-study",
    liveAlarmState: false,
    autoDispatch: false,
    acknowledgementEnabled: false,
    scenario: frame.scenario,
    scenarioName: cases[frame.scenario].name,
    minute: frame.minute,
    sgt,
    utc: frame.utc,
    focusZone,
    focusZoneAffected: primaryFinding ? primaryFinding.affectedZones.includes(focusZone) : false,
    fanProofSummary,
    outageVsInactivity,
    zoneComparison,
    findings,
  };
}

export function clampStudyMinute(minute: number): number {
  if (!Number.isFinite(minute)) return 660;
  const snapped = Math.round(minute / step) * step;
  return Math.max(start, Math.min(end, snapped));
}

export function investigateScenario(
  scenario: Scenario,
  minute: number,
  focusZone: Zone["id"] = "SE",
  maintenanceRecords: readonly SyntheticMaintenanceRecord[] = defaultMaintenanceHistory,
): InvestigationReport {
  const safeMinute = clampStudyMinute(minute);
  const frames = dayFor(scenario);
  const idx = Math.round((safeMinute - start) / step);
  const frame = frames[idx] ?? frames[0];
  return investigateFrame(frame, focusZone, maintenanceRecords);
}

export function resolveInvestigationSelection(
  rawScenario?: string,
  rawZone?: string,
  rawMinute?: string,
): { scenario: Scenario; zone: Zone["id"]; minute: number } {
  const scenario: Scenario =
    rawScenario && Object.hasOwn(cases, rawScenario) ? (rawScenario as Scenario) : "fan";
  const zoneMatch = rooms.find((r) => r.id === rawZone);
  const zone: Zone["id"] = zoneMatch ? zoneMatch.id : "SE";
  const minute =
    rawMinute && /^\d{3,4}$/.test(rawMinute) ? clampStudyMinute(Number(rawMinute)) : 660;
  return { scenario, zone, minute };
}

export function validateInvestigationReport(report: InvestigationReport): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!report || typeof report !== "object" || Array.isArray(report)) {
    return { valid: false, errors: ["Investigation report payload must be an object"] };
  }
  if (report.schema !== INVESTIGATION_SCHEMA) {
    errors.push(`Unexpected investigation schema "${String(report.schema)}"`);
  }
  if (report.provenance !== "simulated-study") {
    errors.push(`Investigation provenance must stay "simulated-study"`);
  }
  if (report.liveAlarmState !== false) {
    errors.push("Investigation report must keep liveAlarmState=false");
  }
  if (report.autoDispatch !== false) {
    errors.push("Investigation report must keep autoDispatch=false");
  }
  if (report.acknowledgementEnabled !== false) {
    errors.push("Investigation report must keep acknowledgementEnabled=false");
  }
  if (!Object.hasOwn(cases, report.scenario)) {
    errors.push(`Unknown investigation scenario "${String(report.scenario)}"`);
  }
  if (!rooms.some((r) => r.id === report.focusZone)) {
    errors.push(`Unknown investigation focusZone "${String(report.focusZone)}"`);
  }
  const validMinute =
    typeof report.minute === "number" &&
    Number.isInteger(report.minute) &&
    report.minute >= start &&
    report.minute <= end;
  if (!validMinute) {
    errors.push(`Out-of-range investigation minute "${String(report.minute)}"`);
  } else if (report.sgt !== clock(report.minute)) {
    errors.push(
      `Investigation SGT clock "${String(report.sgt)}" does not match minute ${report.minute}`,
    );
  }
  if (parseCanonicalUtc(report.utc) === undefined) {
    errors.push(`Non-canonical investigation UTC timestamp "${String(report.utc)}"`);
  }
  if (!Array.isArray(report.findings) || report.findings.length === 0) {
    errors.push("Investigation report must include at least one finding");
  } else {
    for (let i = 0; i < report.findings.length; i += 1) {
      const finding = report.findings[i];
      if (!finding || typeof finding !== "object" || Array.isArray(finding)) {
        errors.push(`Investigation finding at index ${i} must be an object`);
        continue;
      }
      if (finding.provenance !== "simulated-study") {
        errors.push(`Finding "${String(finding.id)}" must keep provenance="simulated-study"`);
      }
      if (
        typeof finding.title !== "string" ||
        finding.title.trim().length === 0 ||
        typeof finding.summary !== "string" ||
        finding.summary.trim().length === 0 ||
        typeof finding.badgeText !== "string" ||
        finding.badgeText.trim().length === 0
      ) {
        errors.push(`Finding "${String(finding.id)}" must carry non-empty title, summary and badgeText`);
      }
      if (typeof finding.primaryDeviceId !== "string" || !featureById.has(finding.primaryDeviceId)) {
        errors.push(
          `Finding "${String(finding.id)}" references unknown primaryDeviceId "${String(finding.primaryDeviceId)}"`,
        );
      }
      if (
        !Array.isArray(finding.affectedZones) ||
        !finding.affectedZones.every((z: unknown) => rooms.some((r) => r.id === z))
      ) {
        errors.push(`Finding "${String(finding.id)}" carries invalid affectedZones`);
      }
      if (finding.liveAlarmState !== false) {
        errors.push(`Finding "${String(finding.id)}" must keep liveAlarmState=false`);
      }
      if (finding.independentOfAirflowArrows !== true) {
        errors.push(
          `Finding "${String(finding.id)}" must stay independent of directional airflow arrows`,
        );
      }
      const maintCheck = validateMaintenanceHistory(finding.maintenance);
      if (!maintCheck.valid) {
        errors.push(...maintCheck.errors);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}
