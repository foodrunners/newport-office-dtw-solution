import {
  classifyObservation,
  isCanonicalUtcMs,
  isPointMapping,
  MAX_CANONICAL_UTC_MS,
  parseCanonicalUtc,
  type Arrival,
  type ClassifiedArrival,
  type PointMapping,
  type SchedulePoint,
} from "./observation.ts";
import { pointList } from "./services.ts";

// Versioned read-only synthetic historian using the proposed Level 8 point schedule only.
// No live BMS feed, credentials, control paths, or fabricated building measurements.
export const HISTORIAN_SCHEMA = "newport.historian-read.v1";
export const HISTORIAN_CATALOG_SCHEMA = "newport.historian-catalog.v1";
export const DATASET_REVISION = "synthetic-l08-2026-12-r1";
export const MAPPING_REVISION = "map-2026-12-r1";
export const SYNTHETIC_SOURCE = "fixture-ibms-l08";
export { isCanonicalUtcMs, MAX_CANONICAL_UTC_MS };

const scheduleRows = pointList();
const scheduleIndex = new Map<string, SchedulePoint>(
  scheduleRows.map((p) => [p.id, { id: p.id, unit: p.unit, scope: p.scope }]),
);

export type BucketState = "accepted" | "missing" | "conflict" | "invalid";
export type CurrentState = BucketState | "stale" | "restricted";

export type HistorianBucket = Readonly<{
  observedAt: string;
  receivedAt: number;
  latestReceivedAt: number;
  state: BucketState;
  value: number | null;
  unit: string;
  quality: string;
  revisions: readonly number[];
  arrivalCount: number;
  late: boolean;
  delayMs: number;
  reason: string | null;
}>;

export type HistorianCurrent = Readonly<{
  state: CurrentState;
  provenance: "synthetic-fixture";
  pointId: string;
  unit: string;
  scope: string;
  source: string;
  nativeTag: string;
  mappingRevision: string;
  observedAt: string | null;
  receivedAt: number | null;
  ageMs: number | null;
  maxAgeMs: number;
  value: number | null;
  reason: string | null;
}>;

export type HistorianSummary = Readonly<{
  totalBuckets: number;
  accepted: number;
  missing: number;
  conflict: number;
  invalid: number;
  late: number;
  deduplicated: number;
  quarantined: number;
}>;

export type ArrivalAudit = Readonly<{
  receivedAt: number;
  observedAt: string | null;
  quality: string | null;
  revision: number | null;
  outcome: ClassifiedArrival["kind"];
  reason: string | null;
}>;

export type HistorianRead = Readonly<{
  schema: typeof HISTORIAN_SCHEMA;
  provenance: "synthetic-fixture";
  datasetRevision: string;
  evaluatedAt: number;
  evaluatedAtUtc: string;
  mapping: PointMapping | null;
  current: HistorianCurrent;
  summary: HistorianSummary;
  series: readonly HistorianBucket[];
  arrivals: readonly ArrivalAudit[];
  quarantined: readonly Readonly<{ receivedAt: number; reason: string }>[];
}>;

export type HistorianComparison = Readonly<{
  primaryPointId: string;
  peerPointId: string;
  unit: string | null;
  comparable: boolean;
  delta: number | null;
  reason: string;
}>;

type BucketEntry =
  | Extract<ClassifiedArrival, { kind: "good" }>
  | Extract<ClassifiedArrival, { kind: "missing" }>
  | Extract<ClassifiedArrival, { kind: "invalid-observation" }>;

function restrictedRead(mapping: unknown, now: number, reason: string): HistorianRead {
  const safeNow = isCanonicalUtcMs(now) ? now : 0;
  const fallbackPoint =
    mapping && typeof mapping === "object" && typeof (mapping as Record<string, unknown>).pointId === "string"
      ? String((mapping as Record<string, unknown>).pointId)
      : "unknown";
  return {
    schema: HISTORIAN_SCHEMA,
    provenance: "synthetic-fixture",
    datasetRevision: DATASET_REVISION,
    evaluatedAt: safeNow,
    evaluatedAtUtc: new Date(safeNow).toISOString(),
    mapping: null,
    current: {
      state: "restricted",
      provenance: "synthetic-fixture",
      pointId: fallbackPoint,
      unit: "",
      scope: "",
      source: "",
      nativeTag: "",
      mappingRevision: "",
      observedAt: null,
      receivedAt: null,
      ageMs: null,
      maxAgeMs: 0,
      value: null,
      reason,
    },
    summary: {
      totalBuckets: 0,
      accepted: 0,
      missing: 0,
      conflict: 0,
      invalid: 0,
      late: 0,
      deduplicated: 0,
      quarantined: 0,
    },
    series: [],
    arrivals: [],
    quarantined: [],
  };
}

// Pure, order-independent point history evaluation reusing observation.ts rules.
export function evaluatePointHistory(
  arrivals: readonly Arrival[],
  mapping: unknown,
  now: number,
): HistorianRead {
  if (!isPointMapping(mapping, scheduleIndex)) {
    return restrictedRead(mapping, now, "invalid-or-unmapped-point");
  }
  if (!Array.isArray(arrivals) || !isCanonicalUtcMs(now)) {
    return {
      schema: HISTORIAN_SCHEMA,
      provenance: "synthetic-fixture",
      datasetRevision: DATASET_REVISION,
      evaluatedAt: 0,
      evaluatedAtUtc: new Date(0).toISOString(),
      mapping,
      current: {
        state: "invalid",
        provenance: "synthetic-fixture",
        pointId: mapping.pointId,
        unit: mapping.unit,
        scope: mapping.scope,
        source: mapping.source,
        nativeTag: mapping.nativeTag,
        mappingRevision: mapping.mappingRevision,
        observedAt: null,
        receivedAt: null,
        ageMs: null,
        maxAgeMs: mapping.maxAgeMs,
        value: null,
        reason: "invalid-clock-or-batch",
      },
      summary: {
        totalBuckets: 0,
        accepted: 0,
        missing: 0,
        conflict: 0,
        invalid: 0,
        late: 0,
        deduplicated: 0,
        quarantined: 0,
      },
      series: [],
      arrivals: [],
      quarantined: [],
    };
  }

  const byTime = new Map<number, BucketEntry[]>();
  const audit: ArrivalAudit[] = [];
  const quarantined: { receivedAt: number; reason: string }[] = [];

  for (const arrival of arrivals) {
    if (!arrival || typeof arrival !== "object") {
      quarantined.push({ receivedAt: 0, reason: "malformed-arrival" });
      audit.push({
        receivedAt: 0,
        observedAt: null,
        quality: null,
        revision: null,
        outcome: "quarantined",
        reason: "malformed-arrival",
      });
      continue;
    }
    const classified = classifyObservation(arrival.raw, mapping, arrival.receivedAt, now);
    if (classified.kind === "quarantined") {
      quarantined.push({ receivedAt: classified.receivedAt, reason: classified.reason });
      audit.push({
        receivedAt: classified.receivedAt,
        observedAt: null,
        quality: null,
        revision: null,
        outcome: "quarantined",
        reason: classified.reason,
      });
      continue;
    }
    const list = byTime.get(classified.time) ?? [];
    list.push(classified);
    byTime.set(classified.time, list);
    audit.push({
      receivedAt: classified.receivedAt,
      observedAt: classified.observedAt,
      quality: classified.quality,
      revision: classified.revision,
      outcome: classified.kind,
      reason: classified.kind === "invalid-observation" ? classified.reason : null,
    });
  }

  const orderedTimes = Array.from(byTime.keys()).sort((a, b) => a - b);
  const earliestReceiptByTime = new Map<number, number>();
  for (const t of orderedTimes) {
    const entries = byTime.get(t) ?? [];
    earliestReceiptByTime.set(
      t,
      entries.reduce((min, e) => Math.min(min, e.receivedAt), Number.POSITIVE_INFINITY),
    );
  }

  // Track the minimum receipt time among all strictly newer observations to detect out-of-order late arrivals.
  const minNewerReceipt = new Map<number, number>();
  let runningMin = Number.POSITIVE_INFINITY;
  for (let i = orderedTimes.length - 1; i >= 0; i -= 1) {
    const t = orderedTimes[i];
    minNewerReceipt.set(t, runningMin);
    const earliest = earliestReceiptByTime.get(t) ?? Number.POSITIVE_INFINITY;
    if (earliest < runningMin) runningMin = earliest;
  }

  let acceptedCount = 0;
  let missingCount = 0;
  let conflictCount = 0;
  let invalidCount = 0;
  let lateCount = 0;
  let deduplicated = 0;

  const series: HistorianBucket[] = orderedTimes.map((t) => {
    const entries = byTime.get(t) ?? [];
    const observedAt = entries[0].observedAt;
    const receivedAt = earliestReceiptByTime.get(t) ?? t;
    const latestReceivedAt = entries.reduce((max, e) => Math.max(max, e.receivedAt), receivedAt);
    const revisions = Array.from(new Set(entries.map((e) => e.revision))).sort((a, b) => a - b);
    const delayMs = receivedAt - t;
    const newerReceipt = minNewerReceipt.get(t) ?? Number.POSITIVE_INFINITY;
    const late = receivedAt > newerReceipt || delayMs >= mapping.maxAgeMs;
    if (late) lateCount += 1;

    const invalidEntries = entries.filter(
      (e): e is Extract<BucketEntry, { kind: "invalid-observation" }> => e.kind === "invalid-observation",
    );
    if (invalidEntries.length > 0) {
      invalidCount += 1;
      const reasons = Array.from(new Set(invalidEntries.map((e) => e.reason))).sort();
      const qualities = Array.from(new Set(invalidEntries.map((e) => e.quality))).sort();
      return {
        observedAt,
        receivedAt,
        latestReceivedAt,
        state: "invalid",
        value: null,
        unit: mapping.unit,
        quality: qualities[0] ?? "invalid",
        revisions,
        arrivalCount: entries.length,
        late,
        delayMs,
        reason: reasons.join(","),
      };
    }

    const validEntries = entries.filter(
      (e): e is Extract<BucketEntry, { kind: "good" | "missing" }> => e.kind !== "invalid-observation",
    );
    const outcomes = new Set(validEntries.map((e) => (e.kind === "missing" ? "missing" : `good:${e.value}`)));
    if (outcomes.size > 1) {
      conflictCount += 1;
      return {
        observedAt,
        receivedAt,
        latestReceivedAt,
        state: "conflict",
        value: null,
        unit: mapping.unit,
        quality: "conflict",
        revisions,
        arrivalCount: validEntries.length,
        late,
        delayMs,
        reason: "conflicting-arrivals",
      };
    }

    if (validEntries.length > 1) {
      deduplicated += validEntries.length - 1;
    }

    const first = validEntries[0];
    if (first.kind === "missing") {
      missingCount += 1;
      return {
        observedAt,
        receivedAt,
        latestReceivedAt,
        state: "missing",
        value: null,
        unit: mapping.unit,
        quality: "missing",
        revisions,
        arrivalCount: validEntries.length,
        late,
        delayMs,
        reason: "explicit-gap",
      };
    }

    acceptedCount += 1;
    return {
      observedAt,
      receivedAt,
      latestReceivedAt,
      state: "accepted",
      value: first.value,
      unit: mapping.unit,
      quality: "good",
      revisions,
      arrivalCount: validEntries.length,
      late,
      delayMs,
      reason: validEntries.length > 1 ? "deduplicated" : late ? "late-arrival" : null,
    };
  });

  const latest = series[series.length - 1];
  let current: HistorianCurrent;
  if (!latest) {
    current = {
      state: "missing",
      provenance: "synthetic-fixture",
      pointId: mapping.pointId,
      unit: mapping.unit,
      scope: mapping.scope,
      source: mapping.source,
      nativeTag: mapping.nativeTag,
      mappingRevision: mapping.mappingRevision,
      observedAt: null,
      receivedAt: null,
      ageMs: null,
      maxAgeMs: mapping.maxAgeMs,
      value: null,
      reason: "no-observations",
    };
  } else {
    const latestMs = Date.parse(latest.observedAt);
    const ageMs = now - latestMs;
    if (latest.state === "accepted" && ageMs >= mapping.maxAgeMs) {
      current = {
        state: "stale",
        provenance: "synthetic-fixture",
        pointId: mapping.pointId,
        unit: mapping.unit,
        scope: mapping.scope,
        source: mapping.source,
        nativeTag: mapping.nativeTag,
        mappingRevision: mapping.mappingRevision,
        observedAt: latest.observedAt,
        receivedAt: latest.receivedAt,
        ageMs,
        maxAgeMs: mapping.maxAgeMs,
        value: null,
        reason: "expired",
      };
    } else {
      current = {
        state: latest.state,
        provenance: "synthetic-fixture",
        pointId: mapping.pointId,
        unit: mapping.unit,
        scope: mapping.scope,
        source: mapping.source,
        nativeTag: mapping.nativeTag,
        mappingRevision: mapping.mappingRevision,
        observedAt: latest.observedAt,
        receivedAt: latest.receivedAt,
        ageMs,
        maxAgeMs: mapping.maxAgeMs,
        value: latest.state === "accepted" ? latest.value : null,
        reason: latest.reason,
      };
    }
  }

  return {
    schema: HISTORIAN_SCHEMA,
    provenance: "synthetic-fixture",
    datasetRevision: DATASET_REVISION,
    evaluatedAt: now,
    evaluatedAtUtc: new Date(now).toISOString(),
    mapping,
    current,
    summary: {
      totalBuckets: series.length,
      accepted: acceptedCount,
      missing: missingCount,
      conflict: conflictCount,
      invalid: invalidCount,
      late: lateCount,
      deduplicated,
      quarantined: quarantined.length,
    },
    series,
    arrivals: audit.sort((a, b) => a.receivedAt - b.receivedAt),
    quarantined,
  };
}

export function compareReads(primary: HistorianRead, peer: HistorianRead): HistorianComparison {
  if (
    !isPlainRecord(primary) ||
    !isPlainRecord(peer) ||
    !isPlainRecord(primary.current) ||
    !isPlainRecord(peer.current) ||
    typeof primary.current.pointId !== "string" ||
    typeof peer.current.pointId !== "string"
  ) {
    return {
      primaryPointId:
        isPlainRecord(primary) && isPlainRecord(primary.current) && typeof primary.current.pointId === "string"
          ? primary.current.pointId
          : "",
      peerPointId:
        isPlainRecord(peer) && isPlainRecord(peer.current) && typeof peer.current.pointId === "string"
          ? peer.current.pointId
          : "",
      unit: null,
      comparable: false,
      delta: null,
      reason: "invalid-read",
    };
  }
  const primaryUnit =
    isPlainRecord(primary.mapping) && typeof primary.mapping.unit === "string"
      ? primary.mapping.unit.trim()
      : "";
  const peerUnit =
    isPlainRecord(peer.mapping) && typeof peer.mapping.unit === "string"
      ? peer.mapping.unit.trim()
      : "";
  if (primary.current.pointId === peer.current.pointId) {
    return {
      primaryPointId: primary.current.pointId,
      peerPointId: peer.current.pointId,
      unit: primaryUnit.length > 0 ? primary.mapping?.unit ?? null : null,
      comparable: false,
      delta: null,
      reason: "same-point",
    };
  }
  const unitMatch =
    primaryUnit.length > 0 && peerUnit.length > 0 && primary.mapping?.unit === peer.mapping?.unit;
  if (!unitMatch) {
    return {
      primaryPointId: primary.current.pointId,
      peerPointId: peer.current.pointId,
      unit: null,
      comparable: false,
      delta: null,
      reason: "incompatible-units",
    };
  }
  if (primary.current.state !== "accepted") {
    return {
      primaryPointId: primary.current.pointId,
      peerPointId: peer.current.pointId,
      unit: primary.current.unit,
      comparable: false,
      delta: null,
      reason: `primary-${primary.current.state}`,
    };
  }
  if (typeof primary.current.value !== "number" || !Number.isFinite(primary.current.value)) {
    return {
      primaryPointId: primary.current.pointId,
      peerPointId: peer.current.pointId,
      unit: primary.current.unit,
      comparable: false,
      delta: null,
      reason: "primary-invalid",
    };
  }
  if (peer.current.state !== "accepted") {
    return {
      primaryPointId: primary.current.pointId,
      peerPointId: peer.current.pointId,
      unit: primary.current.unit,
      comparable: false,
      delta: null,
      reason: `peer-${peer.current.state}`,
    };
  }
  if (typeof peer.current.value !== "number" || !Number.isFinite(peer.current.value)) {
    return {
      primaryPointId: primary.current.pointId,
      peerPointId: peer.current.pointId,
      unit: primary.current.unit,
      comparable: false,
      delta: null,
      reason: "peer-invalid",
    };
  }
  return {
    primaryPointId: primary.current.pointId,
    peerPointId: peer.current.pointId,
    unit: primary.current.unit,
    comparable: true,
    delta: Number((primary.current.value - peer.current.value).toFixed(2)),
    reason: "accepted",
  };
}

// Proposed Level 8 synthetic point mappings (derived strictly from services.ts pointList()).
function buildMapping(
  pointId: string,
  nativeTag: string,
  minValue: number,
  maxValue: number,
  maxAgeMs = 60_000,
): PointMapping {
  const scheduled = scheduleIndex.get(pointId);
  if (!scheduled) throw new Error(`Unknown proposed point in historian mapping: ${pointId}`);
  const mapping: PointMapping = {
    mappingRevision: MAPPING_REVISION,
    pointId,
    source: SYNTHETIC_SOURCE,
    nativeTag,
    unit: scheduled.unit,
    minValue,
    maxValue,
    maxAgeMs,
    scope: scheduled.scope,
  };
  if (!isPointMapping(mapping, scheduleIndex)) {
    throw new Error(`Invalid historian mapping for ${pointId}`);
  }
  return mapping;
}

export const historianMappings: readonly PointMapping[] = [
  buildMapping("L08-IAQ.CO2", "BMS_L08_SE_CO2", 0, 5000, 60_000),
  buildMapping("IAQ-NW.CO2", "BMS_L08_NW_CO2", 0, 5000, 60_000),
  buildMapping("IAQ-NE.CO2", "BMS_L08_NE_CO2", 0, 5000, 60_000),
  buildMapping("IAQ-SW.CO2", "BMS_L08_SW_CO2", 0, 5000, 60_000),
  buildMapping("L08-IAQ.TEMP", "BMS_L08_SE_TEMP", 0, 50, 60_000),
  buildMapping("VAV-SE.FLOW", "BMS_L08_SE_VAV_FLOW", 0, 2000, 60_000),
];

export const mappingByPoint = new Map(historianMappings.map((m) => [m.pointId, m]));

export const zonePrimaryPoint: Record<"NW" | "NE" | "SW" | "SE", string> = {
  NW: "IAQ-NW.CO2",
  NE: "IAQ-NE.CO2",
  SW: "IAQ-SW.CO2",
  SE: "L08-IAQ.CO2",
};

export const zonePeerPoint: Record<"NW" | "NE" | "SW" | "SE", string> = {
  NW: "L08-IAQ.CO2",
  NE: "IAQ-NW.CO2",
  SW: "L08-IAQ.CO2",
  SE: "IAQ-NW.CO2",
};

export type HistorianCheckpoint = Readonly<{
  id: string;
  label: string;
  at: number;
  atUtc: string;
  note: string;
}>;

export type HistorianScenarioId = "recovery" | "conflict" | "invalid-quality" | "expiry";

export type HistorianScenarioMeta = Readonly<{
  id: HistorianScenarioId;
  name: string;
  summary: string;
  defaultAt: number;
  checkpoints: readonly HistorianCheckpoint[];
}>;

export type StoredScenarioArrival = Readonly<{
  scenario: HistorianScenarioId;
  pointId: string;
  receivedAt: number;
  raw: Record<string, unknown>;
}>;

// Deterministic synthetic base clock: 2026-12-13 09:00:00 SGT (01:00:00.000Z).
export const SCENARIO_BASE_MS = Date.parse("2026-12-13T01:00:00.000Z");
const atOffset = (sec: number) => SCENARIO_BASE_MS + sec * 1000;

function makeRecord(
  scenario: HistorianScenarioId,
  pointId: string,
  observedSec: number,
  receivedSec: number,
  value: number | null,
  quality = "good",
  revision = 1,
): StoredScenarioArrival {
  const m = mappingByPoint.get(pointId);
  if (!m) throw new Error(`Unknown mapping ${pointId}`);
  return {
    scenario,
    pointId,
    receivedAt: atOffset(receivedSec),
    raw: {
      schema: "newport.observation.v1",
      revision,
      mappingRevision: m.mappingRevision,
      source: m.source,
      tag: m.nativeTag,
      observedAt: new Date(atOffset(observedSec)).toISOString(),
      quality,
      value,
      unit: m.unit,
    },
  };
}

function peerSteady(scenario: HistorianScenarioId, pointId: string, base: number, stepVal: number) {
  return [
    makeRecord(scenario, pointId, 0, 3, base),
    makeRecord(scenario, pointId, 60, 63, base + stepVal),
    makeRecord(scenario, pointId, 120, 123, base + stepVal * 2),
    makeRecord(scenario, pointId, 180, 183, base + stepVal * 3),
    makeRecord(scenario, pointId, 240, 243, base + stepVal * 2),
  ];
}

export const historianScenarios: readonly HistorianScenarioMeta[] = [
  {
    id: "recovery",
    name: "Gap, late arrival & recovery",
    summary: "Explicit gap stays withheld after an older late arrival; strictly newer valid observation recovers.",
    defaultAt: atOffset(140),
    checkpoints: [
      { id: "baseline", label: "09:00:15 · Initial good", at: atOffset(15), atUtc: new Date(atOffset(15)).toISOString(), note: "Valid baseline reading within 60 s freshness window." },
      { id: "gap", label: "09:02:10 · Explicit gap", at: atOffset(130), atUtc: new Date(atOffset(130)).toISOString(), note: "Newer missing record arrives; value withheld as gap (never zero)." },
      { id: "late", label: "09:02:20 · Late arrival", at: atOffset(140), atUtc: new Date(atOffset(140)).toISOString(), note: "Older 09:01 sample arrives late at 09:02:15; stored in history, gap remains current." },
      { id: "recovered", label: "09:03:15 · Recovery", at: atOffset(195), atUtc: new Date(atOffset(195)).toISOString(), note: "Strictly newer valid reading restores current value while preserving the prior gap." },
    ],
  },
  {
    id: "conflict",
    name: "Conflicting duplicates",
    summary: "Two disagreeing values for one observation timestamp with unequal receipt times are withheld in both arrival orders.",
    defaultAt: atOffset(140),
    checkpoints: [
      { id: "baseline", label: "09:00:15 · Initial good", at: atOffset(15), atUtc: new Date(atOffset(15)).toISOString(), note: "Single valid reading with identical retransmission deduplicated." },
      { id: "conflict", label: "09:02:20 · Conflict withheld", at: atOffset(140), atUtc: new Date(atOffset(140)).toISOString(), note: "Two different values at 09:02:00 received 7 s apart; withheld as conflict." },
      { id: "recovered", label: "09:03:15 · Newer recovery", at: atOffset(195), atUtc: new Date(atOffset(195)).toISOString(), note: "Strictly newer valid observation resolves current state; conflict stays audited." },
    ],
  },
  {
    id: "invalid-quality",
    name: "Newer invalid quality",
    summary: "A newer bad-quality sample withholds an older good reading until a strictly newer valid sample arrives.",
    defaultAt: atOffset(135),
    checkpoints: [
      { id: "baseline", label: "09:01:15 · Prior good", at: atOffset(75), atUtc: new Date(atOffset(75)).toISOString(), note: "Good reading active at 09:01:00." },
      { id: "invalid", label: "09:02:15 · Bad quality", at: atOffset(135), atUtc: new Date(atOffset(135)).toISOString(), note: "Newer 09:02:00 bad-quality reading arrives; older good value is withheld." },
      { id: "recovered", label: "09:03:15 · Valid recovery", at: atOffset(195), atUtc: new Date(atOffset(195)).toISOString(), note: "Newer good reading at 09:03:00 recovers current state." },
    ],
  },
  {
    id: "expiry",
    name: "Freshness expiry (60 s)",
    summary: "Expiry is measured from observation UTC, never receipt; a delayed duplicate cannot extend freshness.",
    defaultAt: atOffset(60),
    checkpoints: [
      { id: "fresh59", label: "09:00:59 · Fresh (59 s)", at: atOffset(59), atUtc: new Date(atOffset(59)).toISOString(), note: "59 s after observation (delayed duplicate received at 45 s): still accepted." },
      { id: "stale60", label: "09:01:00 · Stale (60 s)", at: atOffset(60), atUtc: new Date(atOffset(60)).toISOString(), note: "Exactly 60 s after observation: withheld as stale despite recent retransmission." },
      { id: "recovered", label: "09:02:10 · Fresh sample", at: atOffset(130), atUtc: new Date(atOffset(130)).toISOString(), note: "New 09:02:00 observation restores fresh reading." },
    ],
  },
];

export const scenarioById = new Map(historianScenarios.map((s) => [s.id, s]));

function buildScenarioArrivals(): readonly StoredScenarioArrival[] {
  const rows: StoredScenarioArrival[] = [
    // Scenario 1: recovery (explicit gap, late older arrival after gap, deduplicated repeat, valid recovery)
    makeRecord("recovery", "L08-IAQ.CO2", 0, 4, 618, "good", 1),
    makeRecord("recovery", "L08-IAQ.CO2", 0, 9, 618, "good", 2), // identical duplicate
    makeRecord("recovery", "L08-IAQ.CO2", 120, 124, null, "missing", 1), // explicit gap
    makeRecord("recovery", "L08-IAQ.CO2", 60, 135, 646, "good", 1), // late older arrival after gap!
    makeRecord("recovery", "L08-IAQ.CO2", 180, 184, 672, "good", 1), // newer valid recovery
    makeRecord("recovery", "L08-IAQ.TEMP", 0, 4, 24.1, "good", 1),
    makeRecord("recovery", "L08-IAQ.TEMP", 120, 124, null, "missing", 1),
    makeRecord("recovery", "L08-IAQ.TEMP", 60, 136, 24.4, "good", 1),
    makeRecord("recovery", "L08-IAQ.TEMP", 180, 184, 24.6, "good", 1),
    makeRecord("recovery", "VAV-SE.FLOW", 0, 4, 840, "good", 1),
    makeRecord("recovery", "VAV-SE.FLOW", 120, 124, null, "missing", 1),
    makeRecord("recovery", "VAV-SE.FLOW", 60, 136, 865, "good", 1),
    makeRecord("recovery", "VAV-SE.FLOW", 180, 184, 910, "good", 1),
    ...peerSteady("recovery", "IAQ-NW.CO2", 585, 8),
    ...peerSteady("recovery", "IAQ-NE.CO2", 595, 6),
    ...peerSteady("recovery", "IAQ-SW.CO2", 605, 7),

    // Scenario 2: conflict (conflicting values at same observedAt with unequal receipt times)
    makeRecord("conflict", "L08-IAQ.CO2", 0, 3, 635, "good", 1),
    makeRecord("conflict", "L08-IAQ.CO2", 0, 7, 635, "good", 2),
    makeRecord("conflict", "L08-IAQ.CO2", 60, 64, 660, "good", 1),
    makeRecord("conflict", "L08-IAQ.CO2", 120, 123, 685, "good", 1),
    makeRecord("conflict", "L08-IAQ.CO2", 120, 130, 945, "good", 2), // unequal receipt conflict!
    makeRecord("conflict", "L08-IAQ.CO2", 180, 184, 705, "good", 1),
    makeRecord("conflict", "L08-IAQ.TEMP", 0, 3, 24.0, "good", 1),
    makeRecord("conflict", "L08-IAQ.TEMP", 60, 64, 24.2, "good", 1),
    makeRecord("conflict", "L08-IAQ.TEMP", 120, 123, 24.3, "good", 1),
    makeRecord("conflict", "L08-IAQ.TEMP", 120, 130, 27.1, "good", 2),
    makeRecord("conflict", "L08-IAQ.TEMP", 180, 184, 24.5, "good", 1),
    makeRecord("conflict", "VAV-SE.FLOW", 0, 3, 860, "good", 1),
    makeRecord("conflict", "VAV-SE.FLOW", 60, 64, 880, "good", 1),
    makeRecord("conflict", "VAV-SE.FLOW", 120, 123, 895, "good", 1),
    makeRecord("conflict", "VAV-SE.FLOW", 120, 130, 420, "good", 2),
    makeRecord("conflict", "VAV-SE.FLOW", 180, 184, 905, "good", 1),
    ...peerSteady("conflict", "IAQ-NW.CO2", 590, 9),
    ...peerSteady("conflict", "IAQ-NE.CO2", 600, 7),
    ...peerSteady("conflict", "IAQ-SW.CO2", 612, 8),

    // Scenario 3: invalid-quality (newer bad quality withholds older good value)
    makeRecord("invalid-quality", "L08-IAQ.CO2", 0, 3, 610, "good", 1),
    makeRecord("invalid-quality", "L08-IAQ.CO2", 60, 64, 638, "good", 1),
    makeRecord("invalid-quality", "L08-IAQ.CO2", 120, 125, 655, "bad", 1), // bad quality withholds 638!
    makeRecord("invalid-quality", "L08-IAQ.CO2", 180, 184, 668, "good", 1),
    makeRecord("invalid-quality", "L08-IAQ.TEMP", 0, 3, 23.9, "good", 1),
    makeRecord("invalid-quality", "L08-IAQ.TEMP", 60, 64, 24.1, "good", 1),
    makeRecord("invalid-quality", "L08-IAQ.TEMP", 120, 125, 24.2, "uncertain", 1),
    makeRecord("invalid-quality", "L08-IAQ.TEMP", 180, 184, 24.3, "good", 1),
    makeRecord("invalid-quality", "VAV-SE.FLOW", 0, 3, 830, "good", 1),
    makeRecord("invalid-quality", "VAV-SE.FLOW", 60, 64, 855, "good", 1),
    makeRecord("invalid-quality", "VAV-SE.FLOW", 120, 125, 870, "bad", 1),
    makeRecord("invalid-quality", "VAV-SE.FLOW", 180, 184, 880, "good", 1),
    ...peerSteady("invalid-quality", "IAQ-NW.CO2", 580, 7),
    ...peerSteady("invalid-quality", "IAQ-NE.CO2", 592, 5),
    ...peerSteady("invalid-quality", "IAQ-SW.CO2", 602, 6),

    // Scenario 4: expiry (freshness measured from observedAt, delayed duplicate at +45s cannot renew age)
    makeRecord("expiry", "L08-IAQ.CO2", 0, 4, 695, "good", 1),
    makeRecord("expiry", "L08-IAQ.CO2", 0, 45, 695, "good", 2), // delayed duplicate!
    makeRecord("expiry", "L08-IAQ.CO2", 120, 124, 712, "good", 1),
    makeRecord("expiry", "L08-IAQ.TEMP", 0, 4, 24.3, "good", 1),
    makeRecord("expiry", "L08-IAQ.TEMP", 0, 45, 24.3, "good", 2),
    makeRecord("expiry", "L08-IAQ.TEMP", 120, 124, 24.5, "good", 1),
    makeRecord("expiry", "VAV-SE.FLOW", 0, 4, 890, "good", 1),
    makeRecord("expiry", "VAV-SE.FLOW", 0, 45, 890, "good", 2),
    makeRecord("expiry", "VAV-SE.FLOW", 120, 124, 920, "good", 1),
    ...peerSteady("expiry", "IAQ-NW.CO2", 595, 6),
    ...peerSteady("expiry", "IAQ-NE.CO2", 605, 5),
    ...peerSteady("expiry", "IAQ-SW.CO2", 610, 6),
  ];
  return rows;
}

export const syntheticArrivals = buildScenarioArrivals();

export function readArrivalsAt(
  allArrivals: readonly StoredScenarioArrival[],
  scenarioId: HistorianScenarioId,
  pointId: string,
  atMs?: number,
): HistorianRead {
  const meta = scenarioById.get(scenarioId);
  const mapping = mappingByPoint.get(pointId);
  const clock = atMs ?? meta?.defaultAt ?? SCENARIO_BASE_MS;
  if (!Array.isArray(allArrivals)) {
    return restrictedRead({ pointId }, clock, "invalid-arrivals");
  }
  if (!meta || !mapping) {
    return restrictedRead({ pointId }, clock, !meta ? "unknown-scenario" : "unmapped-point");
  }
  const visible = allArrivals
    .filter((a) => a.scenario === scenarioId && a.pointId === pointId && a.receivedAt <= clock)
    .map((a) => ({ raw: a.raw, receivedAt: a.receivedAt }));
  return evaluatePointHistory(visible, mapping, clock);
}

export function readScenarioHistory(
  scenarioId: HistorianScenarioId,
  pointId: string,
  atMs?: number,
): HistorianRead {
  return readArrivalsAt(syntheticArrivals, scenarioId, pointId, atMs);
}

export function historianCatalog(storage: "offline-memory" | "local-ndjson") {
  return {
    schema: HISTORIAN_CATALOG_SCHEMA,
    provenance: "synthetic-fixture" as const,
    datasetRevision: DATASET_REVISION,
    mappingRevision: MAPPING_REVISION,
    source: SYNTHETIC_SOURCE,
    storage,
    scenarios: historianScenarios,
    mappings: historianMappings,
  };
}

// Break SVG paths cleanly on any missing, conflict, or invalid bucket so gaps are never bridged.
export function historianPath(
  series: readonly HistorianBucket[],
  x: (ms: number) => number,
  y: (value: number) => number,
): string {
  if (!Array.isArray(series)) return "";
  let path = "";
  let pen = "M";
  for (const bucket of series) {
    if (
      bucket?.state !== "accepted" ||
      typeof bucket.value !== "number" ||
      !Number.isFinite(bucket.value)
    ) {
      pen = "M";
      continue;
    }
    const ms = Date.parse(bucket.observedAt);
    if (!isCanonicalUtcMs(ms)) {
      pen = "M";
      continue;
    }
    const px = x(ms);
    const py = y(bucket.value);
    if (!Number.isFinite(px) || !Number.isFinite(py)) {
      pen = "M";
      continue;
    }
    path += `${pen}${px.toFixed(2)},${py.toFixed(2)}`;
    pen = "L";
  }
  return path;
}

// Deterministic UTC+08 Singapore clock string, independent of host browser timezone.
export function formatSgt(utcIsoOrMs: string | number): string {
  const ms = typeof utcIsoOrMs === "number" ? utcIsoOrMs : Date.parse(utcIsoOrMs);
  if (!isCanonicalUtcMs(ms)) return "—";
  const sgt = new Date(ms + 8 * 3600_000);
  const hh = String(sgt.getUTCHours()).padStart(2, "0");
  const mm = String(sgt.getUTCMinutes()).padStart(2, "0");
  const ss = String(sgt.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss} SGT`;
}

export function formatValue(value: number, unit: string): string {
  if (!Number.isFinite(value)) return "—";
  const digits = unit === "ppm" || unit === "L/s" ? 0 : unit === "kW" ? 2 : 1;
  return `${value.toFixed(digits)} ${unit}`;
}

export function stateLabel(state: CurrentState): string {
  switch (state) {
    case "accepted":
      return "Accepted";
    case "missing":
      return "Missing (gap)";
    case "conflict":
      return "Conflict";
    case "invalid":
      return "Invalid quality";
    case "stale":
      return "Stale";
    case "restricted":
      return "Restricted";
  }
}

export function pointContext(pointId: string): { deviceId: string; zoneId: "NW" | "NE" | "SW" | "SE"; layer: "bms" | "cooling" } {
  if (typeof pointId !== "string") return { deviceId: "L08-IAQ", zoneId: "SE", layer: "bms" };
  const deviceId = pointId.split(".")[0] ?? "L08-IAQ";
  if (deviceId === "VAV-SE") return { deviceId, zoneId: "SE", layer: "cooling" };
  if (deviceId === "IAQ-NW") return { deviceId, zoneId: "NW", layer: "bms" };
  if (deviceId === "IAQ-NE") return { deviceId, zoneId: "NE", layer: "bms" };
  if (deviceId === "IAQ-SW") return { deviceId, zoneId: "SW", layer: "bms" };
  return { deviceId: "L08-IAQ", zoneId: "SE", layer: "bms" };
}

export function defaultPeerPoint(pointId: string): string {
  return pointId === "L08-IAQ.CO2" ? "IAQ-NW.CO2" : "L08-IAQ.CO2";
}

const VALID_BUCKET_STATES = new Set<string>(["accepted", "missing", "conflict", "invalid"]);
const VALID_ARRIVAL_OUTCOMES = new Set<string>(["good", "missing", "invalid-observation", "quarantined"]);
const VALID_CURRENT_STATES = new Set<string>([
  "accepted",
  "missing",
  "conflict",
  "invalid",
  "stale",
  "restricted",
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function isValidHistorianRead(
  payload: unknown,
  expectedPoint?: string,
  expectedAt?: number,
): payload is HistorianRead {
  if (!isPlainRecord(payload)) return false;
  if (
    payload.schema !== HISTORIAN_SCHEMA ||
    payload.provenance !== "synthetic-fixture" ||
    typeof payload.datasetRevision !== "string" ||
    payload.datasetRevision.length === 0 ||
    !isCanonicalUtcMs(payload.evaluatedAt) ||
    (expectedAt !== undefined && payload.evaluatedAt !== expectedAt) ||
    typeof payload.evaluatedAtUtc !== "string" ||
    payload.evaluatedAtUtc !== new Date(payload.evaluatedAt).toISOString()
  ) {
    return false;
  }

  const current = payload.current;
  if (!isPlainRecord(current)) return false;
  if (
    current.provenance !== "synthetic-fixture" ||
    typeof current.state !== "string" ||
    !VALID_CURRENT_STATES.has(current.state) ||
    typeof current.pointId !== "string" ||
    (expectedPoint !== undefined && current.pointId !== expectedPoint) ||
    typeof current.unit !== "string" ||
    typeof current.scope !== "string" ||
    typeof current.source !== "string" ||
    typeof current.nativeTag !== "string" ||
    typeof current.mappingRevision !== "string" ||
    (current.observedAt !== null &&
      (typeof current.observedAt !== "string" || parseCanonicalUtc(current.observedAt) === undefined)) ||
    (current.receivedAt !== null && !isCanonicalUtcMs(current.receivedAt)) ||
    (current.ageMs !== null &&
      (typeof current.ageMs !== "number" || !Number.isFinite(current.ageMs) || current.ageMs < 0)) ||
    typeof current.maxAgeMs !== "number" ||
    !Number.isFinite(current.maxAgeMs) ||
    current.maxAgeMs <= 0
  ) {
    return false;
  }
  const observedMs =
    current.observedAt !== null ? parseCanonicalUtc(current.observedAt as string) : null;
  if (observedMs !== null) {
    if (
      observedMs === undefined ||
      current.receivedAt === null ||
      observedMs > payload.evaluatedAt ||
      (current.receivedAt as number) < observedMs ||
      (current.receivedAt as number) > payload.evaluatedAt ||
      current.ageMs !== payload.evaluatedAt - observedMs
    ) {
      return false;
    }
  } else if (current.receivedAt !== null || current.ageMs !== null) {
    return false;
  }

  if (current.state === "accepted") {
    if (
      typeof current.value !== "number" ||
      !Number.isFinite(current.value) ||
      observedMs === null ||
      current.ageMs === null ||
      current.ageMs >= current.maxAgeMs
    ) {
      return false;
    }
  } else {
    if (current.value !== null) return false;
    if (
      current.state === "stale" &&
      (observedMs === null || current.ageMs === null || current.ageMs < current.maxAgeMs)
    ) {
      return false;
    }
  }

  if (current.state === "restricted") {
    if (payload.mapping !== null) return false;
  } else {
    const mapping = payload.mapping;
    if (
      !isPlainRecord(mapping) ||
      mapping.pointId !== current.pointId ||
      mapping.unit !== current.unit ||
      mapping.scope !== current.scope ||
      mapping.source !== current.source ||
      mapping.nativeTag !== current.nativeTag ||
      mapping.mappingRevision !== current.mappingRevision ||
      mapping.maxAgeMs !== current.maxAgeMs
    ) {
      return false;
    }
  }

  const summary = payload.summary;
  if (
    !isPlainRecord(summary) ||
    !isNonNegativeInt(summary.totalBuckets) ||
    !isNonNegativeInt(summary.accepted) ||
    !isNonNegativeInt(summary.missing) ||
    !isNonNegativeInt(summary.conflict) ||
    !isNonNegativeInt(summary.invalid) ||
    !isNonNegativeInt(summary.late) ||
    !isNonNegativeInt(summary.deduplicated) ||
    !isNonNegativeInt(summary.quarantined)
  ) {
    return false;
  }

  if (
    !Array.isArray(payload.series) ||
    !Array.isArray(payload.arrivals) ||
    !Array.isArray(payload.quarantined)
  ) {
    return false;
  }
  if (summary.totalBuckets !== payload.series.length) return false;
  if (summary.quarantined !== payload.quarantined.length) return false;
  if ((observedMs === null) !== (payload.series.length === 0)) return false;

  const counts = { accepted: 0, missing: 0, conflict: 0, invalid: 0, late: 0 };
  let prevObservedMs = Number.NEGATIVE_INFINITY;
  for (const bucket of payload.series) {
    if (!isPlainRecord(bucket)) return false;
    const bucketObservedMs =
      typeof bucket.observedAt === "string" ? parseCanonicalUtc(bucket.observedAt) : undefined;
    if (
      bucketObservedMs === undefined ||
      bucketObservedMs <= prevObservedMs ||
      bucketObservedMs > payload.evaluatedAt ||
      !isCanonicalUtcMs(bucket.receivedAt) ||
      bucket.receivedAt < bucketObservedMs ||
      bucket.receivedAt > payload.evaluatedAt ||
      !isCanonicalUtcMs(bucket.latestReceivedAt) ||
      bucket.latestReceivedAt < bucket.receivedAt ||
      bucket.latestReceivedAt > payload.evaluatedAt ||
      typeof bucket.state !== "string" ||
      !VALID_BUCKET_STATES.has(bucket.state) ||
      bucket.unit !== current.unit ||
      typeof bucket.quality !== "string" ||
      typeof bucket.late !== "boolean" ||
      !Array.isArray(bucket.revisions) ||
      bucket.revisions.length === 0 ||
      !bucket.revisions.every((r) => typeof r === "number" && Number.isInteger(r) && r >= 1) ||
      !isNonNegativeInt(bucket.arrivalCount) ||
      bucket.arrivalCount < 1 ||
      typeof bucket.delayMs !== "number" ||
      !Number.isFinite(bucket.delayMs) ||
      bucket.delayMs !== bucket.receivedAt - bucketObservedMs ||
      (bucket.reason !== null && typeof bucket.reason !== "string")
    ) {
      return false;
    }
    prevObservedMs = bucketObservedMs;
    if (bucket.state === "accepted") {
      if (typeof bucket.value !== "number" || !Number.isFinite(bucket.value)) return false;
      counts.accepted += 1;
    } else {
      if (bucket.value !== null) return false;
      if (bucket.state === "missing") counts.missing += 1;
      else if (bucket.state === "conflict") counts.conflict += 1;
      else if (bucket.state === "invalid") counts.invalid += 1;
    }
    if (bucket.late) counts.late += 1;
  }
  if (payload.series.length > 0) {
    const lastBucket = payload.series[payload.series.length - 1] as Record<string, unknown>;
    if (
      current.observedAt !== lastBucket.observedAt ||
      current.receivedAt !== lastBucket.receivedAt
    ) {
      return false;
    }
    if (current.state === "stale") {
      if (lastBucket.state !== "accepted") return false;
    } else if (
      current.state !== lastBucket.state ||
      (current.state === "accepted" && current.value !== lastBucket.value)
    ) {
      return false;
    }
  }
  if (
    summary.accepted !== counts.accepted ||
    summary.missing !== counts.missing ||
    summary.conflict !== counts.conflict ||
    summary.invalid !== counts.invalid ||
    summary.late !== counts.late
  ) {
    return false;
  }
  for (const arrival of payload.arrivals) {
    if (
      !isPlainRecord(arrival) ||
      !isCanonicalUtcMs(arrival.receivedAt) ||
      arrival.receivedAt > payload.evaluatedAt ||
      typeof arrival.outcome !== "string" ||
      !VALID_ARRIVAL_OUTCOMES.has(arrival.outcome) ||
      (arrival.observedAt !== null &&
        (typeof arrival.observedAt !== "string" ||
          parseCanonicalUtc(arrival.observedAt) === undefined)) ||
      (arrival.quality !== null && typeof arrival.quality !== "string") ||
      (arrival.revision !== null &&
        (typeof arrival.revision !== "number" ||
          !Number.isInteger(arrival.revision) ||
          arrival.revision < 1)) ||
      (arrival.reason !== null && typeof arrival.reason !== "string")
    ) {
      return false;
    }
  }
  for (const item of payload.quarantined) {
    if (
      !isPlainRecord(item) ||
      !isCanonicalUtcMs(item.receivedAt) ||
      typeof item.reason !== "string" ||
      item.reason.length === 0
    ) {
      return false;
    }
  }
  return true;
}
