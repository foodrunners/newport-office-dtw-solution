// Offline contract for proposed L8 points. No configured source or browser adapter.
type Binding = Readonly<{ source: string; tag: string; maxAgeMs: number; maxPpm: number }>;
export type PointMapping = Readonly<{
  mappingRevision: string;
  pointId: string;
  source: string;
  nativeTag: string;
  unit: string;
  minValue: number;
  maxValue: number;
  maxAgeMs: number;
  scope: string;
}>;
export type SchedulePoint = Readonly<{ id: string; unit: string; scope: string }>;

const fields = ["schema", "source", "tag", "observedAt", "quality", "value", "unit"];
const v1Fields = ["schema", "revision", "mappingRevision", "source", "tag", "observedAt", "quality", "value", "unit"];
const invalid = { state: "invalid", value: null } as const;
const missing = { state: "missing", value: null } as const;
const restricted = { state: "restricted", value: null } as const;

export const MAX_CANONICAL_UTC_MS = Date.UTC(9999, 11, 31, 23, 59, 59, 999);

export function isCanonicalUtcMs(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_CANONICAL_UTC_MS
  );
}

const CANONICAL_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function isFixtureSource(source: unknown): source is string {
  return typeof source === "string" && /^fixture-[a-z0-9-]+$/.test(source);
}

// Round trip to reject silent calendar rollovers, negative/extended years and non-UTC variants.
export function parseCanonicalUtc(observedAt: unknown): number | undefined {
  if (typeof observedAt !== "string" || !CANONICAL_UTC_PATTERN.test(observedAt)) return undefined;
  const time = Date.parse(observedAt);
  if (!isCanonicalUtcMs(time) || new Date(time).toISOString() !== observedAt) return undefined;
  return time;
}

function isBinding(input: unknown): input is Binding {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const { source, tag, maxAgeMs, maxPpm } = input as Record<string, unknown>;
  return (
    isFixtureSource(source) &&
    typeof tag === "string" &&
    tag.trim().length > 0 &&
    typeof maxAgeMs === "number" &&
    Number.isSafeInteger(maxAgeMs) &&
    maxAgeMs > 0 &&
    typeof maxPpm === "number" &&
    maxPpm > 0 &&
    maxPpm <= 1_000_000
  );
}

export function isPointMapping(
  input: unknown,
  schedule: ReadonlyMap<string, SchedulePoint>,
): input is PointMapping {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const m = input as Record<string, unknown>;
  if (
    typeof m.mappingRevision !== "string" ||
    !/^[a-z0-9][a-z0-9._-]{1,47}$/i.test(m.mappingRevision) ||
    typeof m.pointId !== "string" ||
    !isFixtureSource(m.source) ||
    typeof m.nativeTag !== "string" ||
    m.nativeTag.trim().length === 0 ||
    typeof m.unit !== "string" ||
    typeof m.scope !== "string" ||
    typeof m.minValue !== "number" ||
    !Number.isFinite(m.minValue) ||
    typeof m.maxValue !== "number" ||
    !Number.isFinite(m.maxValue) ||
    m.maxValue <= m.minValue ||
    typeof m.maxAgeMs !== "number" ||
    !Number.isSafeInteger(m.maxAgeMs) ||
    m.maxAgeMs <= 0
  ) {
    return false;
  }
  const scheduled = schedule.get(m.pointId);
  return Boolean(scheduled && scheduled.unit === m.unit && scheduled.scope === m.scope);
}

export type ClassifiedArrival =
  | Readonly<{
      kind: "good";
      time: number;
      observedAt: string;
      receivedAt: number;
      value: number;
      quality: "good";
      revision: number;
    }>
  | Readonly<{
      kind: "missing";
      time: number;
      observedAt: string;
      receivedAt: number;
      value: null;
      quality: "missing";
      revision: number;
    }>
  | Readonly<{
      kind: "invalid-observation";
      time: number;
      observedAt: string;
      receivedAt: number;
      quality: string;
      revision: number;
      reason: string;
    }>
  | Readonly<{
      kind: "quarantined";
      receivedAt: number;
      reason: string;
    }>;

function hasValidMappingEnvelope(input: unknown): input is PointMapping {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const m = input as Record<string, unknown>;
  return (
    typeof m.mappingRevision === "string" &&
    /^[a-z0-9][a-z0-9._-]{1,47}$/i.test(m.mappingRevision) &&
    typeof m.pointId === "string" &&
    m.pointId.trim().length > 0 &&
    isFixtureSource(m.source) &&
    typeof m.nativeTag === "string" &&
    m.nativeTag.trim().length > 0 &&
    typeof m.unit === "string" &&
    m.unit.trim().length > 0 &&
    typeof m.scope === "string" &&
    m.scope.trim().length > 0 &&
    typeof m.minValue === "number" &&
    Number.isFinite(m.minValue) &&
    typeof m.maxValue === "number" &&
    Number.isFinite(m.maxValue) &&
    m.maxValue > m.minValue &&
    typeof m.maxAgeMs === "number" &&
    Number.isSafeInteger(m.maxAgeMs) &&
    m.maxAgeMs > 0
  );
}

// Validate one observation arrival against a versioned point mapping without leaking raw payloads.
export function classifyObservation(
  raw: unknown,
  mapping: PointMapping,
  receivedAt: number,
  now: number,
): ClassifiedArrival {
  if (!isCanonicalUtcMs(receivedAt) || !isCanonicalUtcMs(now) || receivedAt > now) {
    return { kind: "quarantined", receivedAt: isCanonicalUtcMs(receivedAt) ? receivedAt : 0, reason: "clock-reversal" };
  }
  if (!hasValidMappingEnvelope(mapping)) {
    return { kind: "quarantined", receivedAt, reason: "invalid-mapping" };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { kind: "quarantined", receivedAt, reason: "malformed-envelope" };
  }
  const row = raw as Record<string, unknown>;
  const isV1 = row.schema === "newport.observation.v1";
  const isCo2Fixture = row.schema === "newport.co2-fixture.v1" && mapping.pointId === "L08-IAQ.CO2";
  if (!isV1 && !isCo2Fixture) {
    return { kind: "quarantined", receivedAt, reason: "unsupported-schema" };
  }
  const expectedFields = isV1 ? v1Fields : fields;
  if (
    Object.keys(row).length !== expectedFields.length ||
    !expectedFields.every((key) => Object.hasOwn(row, key))
  ) {
    return { kind: "quarantined", receivedAt, reason: "unexpected-fields" };
  }
  if (row.source !== mapping.source || row.tag !== mapping.nativeTag) {
    return { kind: "quarantined", receivedAt, reason: "source-or-tag-mismatch" };
  }
  const revision = isV1 ? row.revision : 1;
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) {
    return { kind: "quarantined", receivedAt, reason: "invalid-revision" };
  }
  const time = parseCanonicalUtc(row.observedAt);
  if (time === undefined || time > receivedAt) {
    return { kind: "quarantined", receivedAt, reason: "invalid-observed-time" };
  }
  const observedAt = row.observedAt as string;
  const quality = typeof row.quality === "string" ? row.quality : "unknown";
  if (isV1 && row.mappingRevision !== mapping.mappingRevision) {
    return {
      kind: "invalid-observation",
      time,
      observedAt,
      receivedAt,
      quality,
      revision,
      reason: "mapping-revision-mismatch",
    };
  }
  if (row.unit !== mapping.unit) {
    return {
      kind: "invalid-observation",
      time,
      observedAt,
      receivedAt,
      quality,
      revision,
      reason: "unit-mismatch",
    };
  }
  if (row.quality === "missing") {
    if (row.value !== null) {
      return {
        kind: "invalid-observation",
        time,
        observedAt,
        receivedAt,
        quality,
        revision,
        reason: "missing-with-value",
      };
    }
    return { kind: "missing", time, observedAt, receivedAt, value: null, quality: "missing", revision };
  }
  if (row.quality !== "good") {
    return {
      kind: "invalid-observation",
      time,
      observedAt,
      receivedAt,
      quality,
      revision,
      reason: "invalid-quality",
    };
  }
  if (
    typeof row.value !== "number" ||
    !Number.isFinite(row.value) ||
    row.value < mapping.minValue ||
    row.value > mapping.maxValue
  ) {
    return {
      kind: "invalid-observation",
      time,
      observedAt,
      receivedAt,
      quality,
      revision,
      reason: "out-of-range",
    };
  }
  return { kind: "good", time, observedAt, receivedAt, value: row.value, quality: "good", revision };
}

function sample(raw: unknown, binding: Binding, receivedAt: number, now: number) {
  const mapping: PointMapping = {
    mappingRevision: "co2-fixture-v1",
    pointId: "L08-IAQ.CO2",
    source: binding.source,
    nativeTag: binding.tag,
    unit: "ppm",
    minValue: 0,
    maxValue: binding.maxPpm,
    maxAgeMs: binding.maxAgeMs,
    scope: "Keppel east",
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  if ((raw as Record<string, unknown>).schema !== "newport.co2-fixture.v1") return;
  const result = classifyObservation(raw, mapping, receivedAt, now);
  if (result.kind === "good") {
    return { time: result.time, observedAt: result.observedAt, receivedAt: result.receivedAt, value: result.value };
  }
  if (result.kind === "missing") {
    return { time: result.time, observedAt: result.observedAt, receivedAt: result.receivedAt, value: null };
  }
  return;
}

export type Arrival = Readonly<{ raw: unknown; receivedAt: number }>;

// Replay one fixed mapping from scratch, not a persistent latest-value cache.
export function replayFixture(batch: readonly Arrival[], binding: unknown, now: number) {
  if (!isBinding(binding)) return restricted;
  if (!Array.isArray(batch) || !isCanonicalUtcMs(now)) return invalid;
  let latest: ReturnType<typeof sample>;
  let conflict = false;
  for (const arrival of batch) {
    if (!arrival || typeof arrival !== "object") return invalid;
    const next = sample(arrival.raw, binding, arrival.receivedAt, now);
    if (!next) return invalid;
    if (!latest || next.time > latest.time) {
      latest = next;
      conflict = false;
    } else if (next.time === latest.time) {
      // An identical retransmission cannot resolve disagreement or renew freshness.
      if (next.value !== latest.value) conflict = true;
      if (next.receivedAt < latest.receivedAt) latest = next;
    }
  }
  if (conflict) return { state: "conflict", value: null } as const;
  if (!latest || latest.value === null) return missing;
  if (now - latest.time >= binding.maxAgeMs) return { state: "stale", value: null } as const;
  return {
    state: "accepted",
    provenance: "fixture",
    pointId: "L08-IAQ.CO2",
    unit: "ppm",
    observedAt: latest.observedAt,
    receivedAt: latest.receivedAt,
    source: binding.source,
    value: latest.value,
  } as const;
}

export function checkFixture(raw: unknown, binding: unknown, receivedAt: number, now: number) {
  return replayFixture(raw === null ? [] : [{ raw, receivedAt }], binding, now);
}

export const REPLAY_CASES = [
  ["fresh", "Valid observation"],
  ["conflict", "Two values at one time"],
  ["late", "Older sample arrives last"],
  ["late-gap", "Older sample after newer gap"],
  ["bad-quality", "Newer invalid quality after good"],
  ["duplicate", "Repeated sample"],
  ["range", "Beyond instrument range"],
  ["missing", "Missing reading"],
  ["units", "Wrong units"],
  ["mapping", "Malformed mapping"],
  ["simulation", "Simulation schema"],
  ["zero", "Numeric zero"],
] as const;

export type ReplayCaseId = (typeof REPLAY_CASES)[number][0];

const REPLAY_CASE_IDS = new Set<string>(REPLAY_CASES.map(([id]) => id));

export function evaluateReplayCase(example: ReplayCaseId, ageSeconds: number) {
  if (typeof example !== "string" || !REPLAY_CASE_IDS.has(example)) return invalid;
  if (!Number.isFinite(ageSeconds) || ageSeconds < 0) return invalid;
  const time = Date.UTC(2025, 0, 1);
  const now = time + Math.round(ageSeconds * 1000);
  const delayedOffsetMs = Math.round(Math.min(ageSeconds, 1) * 1000);
  const mapping = { source: "fixture-study", tag: "zone-se", maxAgeMs: 60000, maxPpm: 5000 };
  const row = {
    schema: example === "simulation" ? "simulation.newport.l08.v1" : "newport.co2-fixture.v1",
    source: mapping.source,
    tag: mapping.tag,
    observedAt: new Date(time).toISOString(),
    unit: example === "units" ? "ppb" : "ppm",
    quality: example === "missing" || example === "late-gap" ? "missing" : "good",
    value:
      example === "missing" || example === "late-gap"
        ? null
        : example === "zero"
          ? 0
          : example === "range"
            ? 5001
            : 700,
  };
  let batch: Arrival[];
  if (example === "bad-quality") {
    batch = [
      {
        raw: { ...row, observedAt: new Date(time - 10_000).toISOString(), quality: "good", value: 700 },
        receivedAt: time - 5_000,
      },
      {
        raw: { ...row, quality: "bad", value: 710 },
        receivedAt: time,
      },
    ];
  } else if (example === "late-gap") {
    batch = [
      { raw: row, receivedAt: time },
      {
        raw: { ...row, observedAt: new Date(time - 10_000).toISOString(), quality: "good", value: 700 },
        receivedAt: time + delayedOffsetMs,
      },
    ];
  } else {
    batch = [{ raw: row, receivedAt: time }];
    if (example === "conflict" || example === "duplicate" || example === "late") {
      batch.push({
        raw: {
          ...row,
          value: example === "duplicate" ? 700 : 950,
          observedAt: new Date(time - (example === "late" ? 10_000 : 0)).toISOString(),
        },
        receivedAt: time + delayedOffsetMs,
      });
    }
  }
  return replayFixture(batch, example === "mapping" ? { ...mapping, tag: 42 } : mapping, now);
}
