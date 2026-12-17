import assert from "node:assert/strict";
import { test } from "node:test";
import { checkFixture, replayFixture } from "../02_build/output/observation.ts";
import { pointList } from "../02_build/output/services.ts";
import { simulate, source } from "../02_build/output/simulation.ts";

// Contract fixtures only. No installed tags, real measurements or operating thresholds.
const binding = { source: "fixture-source", tag: "fixture-tag", maxAgeMs: 60_000, maxPpm: 5000 };
const row = {
  schema: "newport.co2-fixture.v1",
  source: binding.source,
  tag: binding.tag,
  observedAt: "2025-01-01T00:00:00.000Z",
  quality: "good",
  value: 700,
  unit: "ppm",
};
const received = Date.parse(row.observedAt) + 5_000;

test("replay selects by observation time and never lets a late value fill a newer gap", async () => {
  const fixture = await import("../02_build/output/observation.ts");
  assert.ok("replayFixture" in fixture, "No ordering check for multiple samples");
  const latest = { raw: row, receivedAt: received };
  const late = {raw: {...row, observedAt: new Date(received - 6000).toISOString(), value: 950}, receivedAt: received + 1};
  const gap = {raw: {...row, value: null, quality: "missing"}, receivedAt: received};
  for (const list of [[latest, late], [late, latest], [latest, latest]]) {
    assert.deepEqual(fixture.replayFixture(list, binding, received + 1), checkFixture(row, binding, received, received));
  }
  assert.deepEqual(fixture.replayFixture([gap, late], binding, received + 1), {state: "missing", value: null});
  assert.deepEqual(fixture.replayFixture([], binding, received), {state: "missing", value: null});
  assert.equal(fixture.replayFixture([], null, received).state, "restricted");
  assert.equal(fixture.replayFixture([latest, {raw: {}, receivedAt: received}], binding, received).state, "invalid");
});

test("conflicting readings or quality block the latest timestamp until a newer sample arrives", () => {
  const a = { raw: row, receivedAt: received };
  const newer = {raw: {...row, observedAt: new Date(received).toISOString(), value: 725}, receivedAt: received};
  for (const change of [{value: 950}, {quality: "missing", value: null}]) {
    const b = {raw: {...row, ...change}, receivedAt: received};
    for (const entries of [[a,b], [b,a], [a,b,a]]) {
      assert.deepEqual(replayFixture(entries, binding, received), {state: "conflict", value: null});
      assert.equal(replayFixture([...entries, newer], binding, received).value, 725);
      assert.equal(replayFixture([newer, ...entries], binding, received).value, 725);
    }
  }
  const repeat = {...a, receivedAt: received + 1000};
  assert.deepEqual(replayFixture([repeat, a], binding, received + 1000), checkFixture(row, binding, received, received));
});

test("newer invalid-quality observation withholds older good value; unequal-receipt conflicts block both orders", () => {
  const olderGood = { raw: row, receivedAt: received };
  const newerTime = new Date(Date.parse(row.observedAt) + 10_000).toISOString();
  for (const quality of ["bad", "uncertain"] as const) {
    const newerInvalid = { raw: { ...row, observedAt: newerTime, quality, value: 710 }, receivedAt: received + 12_000 };
    assert.deepEqual(replayFixture([olderGood, newerInvalid], binding, received + 15_000), { state: "invalid", value: null });
    assert.deepEqual(replayFixture([newerInvalid, olderGood], binding, received + 15_000), { state: "invalid", value: null });
  }
  const earlyReceipt = { raw: row, receivedAt: received };
  const laterReceiptConflict = { raw: { ...row, value: 910 }, receivedAt: received + 4_000 };
  const laterReceiptMissing = { raw: { ...row, quality: "missing", value: null }, receivedAt: received + 4_000 };
  for (const conflicting of [laterReceiptConflict, laterReceiptMissing]) {
    for (const order of [
      [earlyReceipt, conflicting],
      [conflicting, earlyReceipt],
      [earlyReceipt, conflicting, { ...earlyReceipt, receivedAt: received + 8_000 }],
      [conflicting, earlyReceipt, { ...conflicting, receivedAt: received + 8_000 }],
    ]) {
      assert.deepEqual(replayFixture(order, binding, received + 10_000), { state: "conflict", value: null });
    }
  }
});

test("malformed JSON mappings fail closed instead of throwing or coercing", () => {
  for (const change of [{tag: 7}, {tag: "  "}, {source: [binding.source]}, {maxPpm: null},
    {maxPpm: 0}, {maxPpm: Infinity}, {maxPpm: 1_000_001}, {maxAgeMs: "60000"}]) {
    assert.deepEqual(checkFixture(row, {...binding, ...change}, received, received), {
      state: "restricted", value: null,
    });
  }
});

test("a fixture cannot exceed its independently configured sensor range", () => {
  assert.equal(checkFixture({...row, value: 5000}, binding, received, received).value, 5000);
  for (const value of [5000.1, 1_000_000_000]) {
    assert.deepEqual(checkFixture({...row, value}, binding, received, received), {state: "invalid", value: null});
  }
  assert.equal(checkFixture(row, {...binding, maxPpm: 600}, received, received).state, "invalid");
});

test("a mapped fixture retains its observation time, scope and provenance", () => {
  const point = pointList().find((p) => p.id === "L08-IAQ.CO2");
  assert.ok(point && point.role === "Reading" && point.scope === "Keppel east");
  assert.deepEqual(checkFixture(row, binding, received, received), {
    state: "accepted",
    provenance: "fixture",
    pointId: point.id,
    unit: point.unit,
    observedAt: row.observedAt,
    receivedAt: received,
    source: binding.source,
    value: row.value,
  });
});

test("no binding, wrong tag, wrong units or simulation cannot supply a current value", () => {
  const restricted = { state: "restricted", value: null };
  assert.deepEqual(checkFixture(row, null, received, received), restricted);
  const frame = simulate("reference")[0];
  for (const sample of [
    frame,
    { ...row, ...frame.points["L08-IAQ.CO2"] },
    { ...row, source },
    { ...row, schema: "other" },
    { ...row, tag: "different" },
    { ...row, source: "alternate" },
    { ...row, unit: "%" },
    { ...row, approved: true },
    { ...row, quality: "uncertain" },
    { ...row, quality: "bad" },
    ...[NaN, -1, Infinity, null, "700"].map((value) => ({ ...row, value })),
  ]) {
    assert.deepEqual(checkFixture(sample, binding, received, received), { state: "invalid", value: null });
  }
  assert.deepEqual(checkFixture({ ...row, source }, { ...binding, source }, received, received), restricted);
});

test("missing or lost readings are gaps, not zero or a previous good result", () => {
  const gap = { state: "missing", value: null };
  assert.deepEqual(checkFixture(null, binding, received, received), gap);
  const outage = { ...row, quality: "missing", value: null };
  assert.deepEqual(checkFixture(outage, binding, received, received), gap);
  assert.equal(checkFixture({ ...row, value: 0 }, binding, received, received).value, 0);
  assert.equal(checkFixture({ ...outage, value: 700 }, binding, received, received).state, "invalid");
});

test("a delayed receipt does not reset age; the same sample expires at the boundary", () => {
  const expiry = Date.parse(row.observedAt) + binding.maxAgeMs;
  assert.equal(checkFixture(row, binding, received, expiry - 1).state, "accepted");
  for (const arrival of [received, expiry]) {
    assert.deepEqual(checkFixture(row, binding, arrival, expiry), { state: "stale", value: null });
  }
});

test("reject invalid UTC times, clock reversal and unsafe time policies", () => {
  const invalid = { state: "invalid", value: null };
  for (const observedAt of [
    "2024-12-31T23:59:00",
    "2024-02-30T00:00:00.000Z",
    "2025-01-01T08:00:00.000+08:00",
    new Date(received + 1).toISOString(),
    "",
  ]) {
    assert.deepEqual(checkFixture({ ...row, observedAt }, binding, received, received), invalid);
  }
  assert.deepEqual(checkFixture(row, binding, received, received - 1), invalid);
  assert.deepEqual(checkFixture(row, binding, NaN, received), invalid);
  assert.deepEqual(checkFixture(row, binding, received, Infinity), invalid);
  for (const maxAgeMs of [0, -1, NaN, 0.25, Infinity]) {
    assert.deepEqual(checkFixture(row, { ...binding, maxAgeMs }, received, received), {
      state: "restricted",
      value: null,
    });
  }
});

test("parseCanonicalUtc and observation validator enforce 4-digit canonical UTC bounds (1970..9999)", async () => {
  const { parseCanonicalUtc } = await import("../02_build/output/observation.ts");
  const invalid = { state: "invalid", value: null };
  for (const badIso of [
    "+033658-09-27T01:46:39.999Z",
    "-000001-01-01T00:00:00.000Z",
    "1969-12-31T23:59:59.999Z",
    "10000-01-01T00:00:00.000Z",
  ]) {
    assert.equal(parseCanonicalUtc(badIso), undefined, `Expected rejection for ${badIso}`);
  }
  assert.equal(parseCanonicalUtc("1970-01-01T00:00:00.000Z"), 0);
  assert.equal(parseCanonicalUtc("9999-12-31T23:59:59.999Z"), Date.UTC(9999, 11, 31, 23, 59, 59, 999));

  // Negative or > year-9999 receipt/evaluation clocks fail closed without throwing
  assert.deepEqual(checkFixture(row, binding, -1, received), invalid);
  assert.deepEqual(checkFixture(row, binding, received, -1), invalid);
  assert.deepEqual(checkFixture(row, binding, received, 999_999_999_999_999), invalid);
  assert.deepEqual(replayFixture([{ raw: row, receivedAt: received }], binding, 9_000_000_000_000_000), invalid);
});

test("evaluateReplayCase covers all interactive Reading quality lab cases including newer invalid-quality and late-after-gap regressions", async () => {
  const { evaluateReplayCase, REPLAY_CASES } = await import("../02_build/output/observation.ts");
  assert.equal(REPLAY_CASES.length, 12);

  // Fresh boundary: 59 s accepted, 60 s stale
  assert.deepEqual(evaluateReplayCase("fresh", 59).state, "accepted");
  assert.equal(evaluateReplayCase("fresh", 59).value, 700);
  assert.deepEqual(evaluateReplayCase("fresh", 60), { state: "stale", value: null });

  // Both .local/START.md validator regressions exposed in interactive replay
  assert.deepEqual(evaluateReplayCase("bad-quality", 0), { state: "invalid", value: null });
  assert.deepEqual(evaluateReplayCase("bad-quality", 30), { state: "invalid", value: null });
  assert.deepEqual(evaluateReplayCase("late-gap", 0), { state: "missing", value: null });
  assert.deepEqual(evaluateReplayCase("late-gap", 30), { state: "missing", value: null });

  // Existing interactive cases preserved identically
  assert.deepEqual(evaluateReplayCase("conflict", 0), { state: "conflict", value: null });
  assert.deepEqual(evaluateReplayCase("conflict", 5), { state: "conflict", value: null });
  assert.equal(evaluateReplayCase("late", 10).value, 700);
  assert.equal(evaluateReplayCase("duplicate", 10).value, 700);
  assert.deepEqual(evaluateReplayCase("range", 10), { state: "invalid", value: null });
  assert.deepEqual(evaluateReplayCase("missing", 10), { state: "missing", value: null });
  assert.deepEqual(evaluateReplayCase("units", 10), { state: "invalid", value: null });
  assert.deepEqual(evaluateReplayCase("mapping", 10), { state: "restricted", value: null });
  assert.deepEqual(evaluateReplayCase("simulation", 10), { state: "invalid", value: null });
  assert.equal(evaluateReplayCase("zero", 10).value, 0);

  // Non-finite or negative sample age fails closed
  assert.deepEqual(evaluateReplayCase("fresh", -1), { state: "invalid", value: null });
  assert.deepEqual(evaluateReplayCase("fresh", Number.NaN), { state: "invalid", value: null });

  // Unknown replay case IDs fail closed instead of falling through to "fresh" (700 ppm)
  for (const unknownCase of ["", "unknown", "live", null]) {
    assert.deepEqual(
      evaluateReplayCase(unknownCase as unknown as (typeof REPLAY_CASES)[number][0], 10),
      { state: "invalid", value: null },
    );
  }

  // Sub-millisecond fractional age rounds receivedAt to canonical integer ms instead of failing
  assert.equal(evaluateReplayCase("late", 0.0006).state, "accepted");
  assert.equal(evaluateReplayCase("late", 0.0006).value, 700);
});

test("classifyObservation quarantines malformed, NaN-bounded, or non-fixture point mappings instead of throwing or failing open", async () => {
  const { classifyObservation } = await import("../02_build/output/observation.ts");
  const validMapping = {
    mappingRevision: "l08-map-v1",
    pointId: "L08-IAQ.CO2",
    source: "fixture-bms",
    nativeTag: "L08.SE.CO2",
    unit: "ppm",
    minValue: 300,
    maxValue: 5000,
    maxAgeMs: 60_000,
    scope: "Keppel east",
  };
  const validV1Row = {
    schema: "newport.observation.v1",
    revision: 1,
    mappingRevision: "l08-map-v1",
    source: "fixture-bms",
    tag: "L08.SE.CO2",
    observedAt: "2026-12-14T02:00:00.000Z",
    quality: "good",
    value: 99999,
    unit: "ppm",
  };
  const rx = Date.parse("2026-12-14T02:00:05.000Z");

  // Baseline valid mapping rejects out-of-range 99999 ppm
  assert.equal(classifyObservation(validV1Row, validMapping, rx, rx).kind, "invalid-observation");

  // Null / non-object / array mappings must fail closed with quarantined invalid-mapping (no TypeError)
  for (const badMapping of [null, undefined, "bad", 42, []]) {
    const res = classifyObservation(validV1Row, badMapping as unknown as typeof validMapping, rx, rx);
    assert.deepEqual(res, { kind: "quarantined", receivedAt: rx, reason: "invalid-mapping" });
  }

  // NaN / inverted range bounds, non-positive/NaN maxAgeMs, non-fixture source, or blank IDs must NEVER fail open
  const malformedMappings = [
    { ...validMapping, minValue: Number.NaN },
    { ...validMapping, maxValue: Number.NaN },
    { ...validMapping, minValue: 5000, maxValue: 300 },
    { ...validMapping, minValue: 500, maxValue: 500 },
    { ...validMapping, maxAgeMs: Number.NaN },
    { ...validMapping, maxAgeMs: 0 },
    { ...validMapping, source: "live-bms" },
    { ...validMapping, pointId: "   " },
    { ...validMapping, nativeTag: "" },
    { ...validMapping, unit: "  " },
    { ...validMapping, mappingRevision: "" },
  ];
  for (const badMapping of malformedMappings) {
    const res = classifyObservation(validV1Row, badMapping, rx, rx);
    assert.deepEqual(
      res,
      { kind: "quarantined", receivedAt: rx, reason: "invalid-mapping" },
      `Expected quarantine for malformed mapping: ${JSON.stringify(badMapping)}`,
    );
  }
});
