// Offline contract for a single proposed SE point. No configured source or browser adapter.
type Binding = Readonly<{ source: string; tag: string; maxAgeMs: number; maxPpm: number }>;
const fields = ["schema", "source", "tag", "observedAt", "quality", "value", "unit"];
const invalid = { state: "invalid", value: null } as const;
const missing = { state: "missing", value: null } as const;

const restricted = { state: "restricted", value: null } as const;

function isBinding(input: unknown): input is Binding {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const { source, tag, maxAgeMs, maxPpm } = input as Record<string, unknown>;
  return typeof source === "string" && /^fixture-[a-z0-9-]+$/.test(source) &&
    typeof tag === "string" && tag.trim().length > 0 &&
    typeof maxAgeMs === "number" && Number.isSafeInteger(maxAgeMs) && maxAgeMs > 0 &&
    typeof maxPpm === "number" && maxPpm > 0 && maxPpm <= 1_000_000;
}

function sample(raw: unknown, binding: Binding, receivedAt: number, now: number) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const row = raw as Record<string, unknown>;
  if (
    Object.keys(row).length !== fields.length ||
    !fields.every((key) => Object.hasOwn(row, key)) ||
    row.schema !== "newport.co2-fixture.v1" ||
    row.source !== binding.source ||
    row.tag !== binding.tag ||
    row.unit !== "ppm" ||
    typeof row.observedAt !== "string" ||
    !Number.isSafeInteger(receivedAt) ||
    !Number.isSafeInteger(now) ||
    receivedAt > now
  ) {
    return;
  }
  const time = Date.parse(row.observedAt);
  // Round trip to reject silent calendar rollovers and non-UTC timestamp variants.
  if (!Number.isFinite(time) || new Date(time).toISOString() !== row.observedAt || time > receivedAt) {
    return;
  }
  const stamp = {time, observedAt: row.observedAt, receivedAt};
  if (row.quality === "missing" && row.value === null) return {...stamp, value: null};
  if (
    row.quality !== "good" ||
    typeof row.value !== "number" ||
    !Number.isFinite(row.value) ||
    row.value < 0 || row.value > binding.maxPpm
  ) {
    return;
  }
  return {...stamp, value: row.value};
}

type Arrival = { raw: unknown; receivedAt: number };

// Replay one fixed mapping from scratch, not a persistent latest-value cache.
export function replayFixture(batch: readonly Arrival[], binding: unknown, now: number) {
  if (!isBinding(binding)) return restricted;
  if (!Array.isArray(batch) || !Number.isSafeInteger(now)) return invalid;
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
  return replayFixture(raw === null ? [] : [{raw, receivedAt}], binding, now);
}
