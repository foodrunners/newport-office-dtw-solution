import assert from "node:assert/strict";
import { test } from "node:test";
import { pointList } from "../02_build/output/services.ts";

// Helper to build canonical synthetic v1 observation envelopes for tests.
const BASE_MS = Date.parse("2026-12-13T01:00:00.000Z"); // 09:00:00 SGT
const iso = (offsetMs: number) => new Date(BASE_MS + offsetMs).toISOString();

const co2Mapping = {
  mappingRevision: "map-2026-12-r1",
  pointId: "L08-IAQ.CO2",
  source: "fixture-ibms-l08",
  nativeTag: "BMS_L08_SE_CO2",
  unit: "ppm",
  minValue: 0,
  maxValue: 5000,
  maxAgeMs: 60_000,
  scope: "Keppel east",
} as const;

function envelope(
  offsetMs: number,
  overrides: Partial<{
    revision: number;
    quality: string;
    value: number | null;
    unit: string;
    source: string;
    tag: string;
    mappingRevision: string;
    schema: string;
  }> = {},
) {
  return {
    schema: overrides.schema ?? "newport.observation.v1",
    revision: overrides.revision ?? 1,
    mappingRevision: overrides.mappingRevision ?? co2Mapping.mappingRevision,
    source: overrides.source ?? co2Mapping.source,
    tag: overrides.tag ?? co2Mapping.nativeTag,
    observedAt: iso(offsetMs),
    quality: overrides.quality ?? "good",
    value: "value" in overrides ? overrides.value : 620,
    unit: overrides.unit ?? "ppm",
  };
}

test("explicit gap cannot be replaced by an older late arrival, and recovers only on a strictly newer valid sample", async () => {
  const { evaluatePointHistory } = await import("../02_build/output/historian.ts");
  const t0Good = { raw: envelope(0, { value: 620 }), receivedAt: BASE_MS + 4_000 };
  const t2Gap = { raw: envelope(120_000, { quality: "missing", value: null }), receivedAt: BASE_MS + 124_000 };
  const t1Late = { raw: envelope(60_000, { value: 645 }), receivedAt: BASE_MS + 135_000 };
  const t3Recovery = { raw: envelope(180_000, { value: 670 }), receivedAt: BASE_MS + 183_000 };

  // At t2 + 20s: late arrival at t1 has arrived AFTER the t2 gap, but gap MUST stay current!
  const duringGap = evaluatePointHistory([t0Good, t2Gap, t1Late], co2Mapping, BASE_MS + 140_000);
  assert.equal(duringGap.current.state, "missing");
  assert.equal(duringGap.current.value, null);
  assert.equal(duringGap.current.observedAt, iso(120_000));
  assert.equal(duringGap.series.length, 3);
  assert.deepEqual(
    duringGap.series.map((b) => [b.observedAt, b.state, b.value, b.late]),
    [
      [iso(0), "accepted", 620, false],
      [iso(60_000), "accepted", 645, true],
      [iso(120_000), "missing", null, false],
    ],
  );

  // At t3 + 15s: strictly newer valid reading recovers current while preserving history & gap.
  const recovered = evaluatePointHistory([t0Good, t2Gap, t1Late, t3Recovery], co2Mapping, BASE_MS + 195_000);
  assert.equal(recovered.current.state, "accepted");
  assert.equal(recovered.current.value, 670);
  assert.equal(recovered.current.observedAt, iso(180_000));
  assert.equal(recovered.current.receivedAt, BASE_MS + 183_000);
  assert.equal(recovered.current.unit, "ppm");
  assert.equal(recovered.current.mappingRevision, co2Mapping.mappingRevision);
  assert.equal(recovered.series.length, 4);
  assert.equal(recovered.series[2].state, "missing");
  assert.equal(recovered.series[2].value, null);
});

test("newer invalid-quality observation withholds an older good value across the historian read path", async () => {
  const { evaluatePointHistory } = await import("../02_build/output/historian.ts");
  const olderGood = { raw: envelope(0, { value: 615 }), receivedAt: BASE_MS + 3_000 };
  for (const quality of ["bad", "uncertain"] as const) {
    const newerInvalid = { raw: envelope(30_000, { quality, value: 640 }), receivedAt: BASE_MS + 34_000 };
    for (const arrivals of [
      [olderGood, newerInvalid],
      [newerInvalid, olderGood],
    ]) {
      const read = evaluatePointHistory(arrivals, co2Mapping, BASE_MS + 45_000);
      assert.equal(read.current.state, "invalid");
      assert.equal(read.current.value, null);
      assert.equal(read.current.observedAt, iso(30_000));
      assert.equal(read.series.length, 2);
      assert.equal(read.series[0].value, 615);
      assert.equal(read.series[1].state, "invalid");
      assert.equal(read.series[1].value, null);
    }
  }
});

test("conflicting duplicates with same observation time and unequal receipt times are withheld in both orders", async () => {
  const { evaluatePointHistory } = await import("../02_build/output/historian.ts");
  const first = { raw: envelope(0, { value: 680, revision: 1 }), receivedAt: BASE_MS + 3_000 };
  const conflictValue = { raw: envelope(0, { value: 920, revision: 2 }), receivedAt: BASE_MS + 9_000 };
  const conflictMissing = {
    raw: envelope(0, { quality: "missing", value: null, revision: 2 }),
    receivedAt: BASE_MS + 9_000,
  };
  const identicalRetransmit = { raw: envelope(0, { value: 680, revision: 2 }), receivedAt: BASE_MS + 12_000 };

  for (const conflict of [conflictValue, conflictMissing]) {
    for (const order of [
      [first, conflict],
      [conflict, first],
      [first, conflict, identicalRetransmit],
      [conflict, first, identicalRetransmit],
    ]) {
      const read = evaluatePointHistory(order, co2Mapping, BASE_MS + 20_000);
      assert.equal(read.current.state, "conflict");
      assert.equal(read.current.value, null);
      assert.equal(read.series.length, 1);
      assert.equal(read.series[0].state, "conflict");
      assert.equal(read.series[0].value, null);
      assert.equal(read.series[0].receivedAt, BASE_MS + 3_000);
    }
  }

  // Identical retransmission with later receipt time deduplicates cleanly and preserves earliest receipt.
  const dedup = evaluatePointHistory([identicalRetransmit, first], co2Mapping, BASE_MS + 20_000);
  assert.equal(dedup.current.state, "accepted");
  assert.equal(dedup.current.value, 680);
  assert.equal(dedup.current.receivedAt, BASE_MS + 3_000);
  assert.equal(dedup.summary.deduplicated, 1);
});

test("expiry is measured from observation time, never receipt time, and namespace rejects unmapped points or wrong units", async () => {
  const { evaluatePointHistory } = await import("../02_build/output/historian.ts");
  const sample = { raw: envelope(0, { value: 650 }), receivedAt: BASE_MS + 5_000 };
  const lateCopy = { raw: envelope(0, { value: 650, revision: 2 }), receivedAt: BASE_MS + 45_000 };

  assert.equal(evaluatePointHistory([sample, lateCopy], co2Mapping, BASE_MS + 59_999).current.state, "accepted");
  const expired = evaluatePointHistory([sample, lateCopy], co2Mapping, BASE_MS + 60_000);
  assert.equal(expired.current.state, "stale");
  assert.equal(expired.current.value, null);

  // Namespace validation against proposed pointList()
  assert.ok(pointList().some((p) => p.id === "L08-IAQ.CO2" && p.unit === "ppm"));
  assert.equal(
    evaluatePointHistory([sample], { ...co2Mapping, pointId: "L99-FAKE.CO2" }, BASE_MS + 10_000).current.state,
    "restricted",
  );
  assert.equal(
    evaluatePointHistory([sample], { ...co2Mapping, unit: "ppb" }, BASE_MS + 10_000).current.state,
    "restricted",
  );
  assert.equal(
    evaluatePointHistory([sample], { ...co2Mapping, source: "live-bms" }, BASE_MS + 10_000).current.state,
    "restricted",
  );
});

test("deterministic scenarios exercise gap/late/recovery, conflict, invalid-quality, expiry and safe comparison", async () => {
  const { compareReads, historianScenarios, readScenarioHistory } = await import("../02_build/output/historian.ts");
  const byId = new Map(historianScenarios.map((s) => [s.id, s]));

  // Recovery scenario checkpoints
  const recovery = byId.get("recovery");
  assert.ok(recovery);
  const atLate = recovery.checkpoints.find((c) => c.id === "late");
  const atRecovered = recovery.checkpoints.find((c) => c.id === "recovered");
  assert.ok(atLate && atRecovered);
  const seGap = readScenarioHistory("recovery", "L08-IAQ.CO2", atLate.at);
  const nwSteady = readScenarioHistory("recovery", "IAQ-NW.CO2", atLate.at);
  assert.equal(seGap.current.state, "missing");
  assert.equal(seGap.current.value, null);
  assert.equal(seGap.summary.late, 1);
  assert.equal(nwSteady.current.state, "accepted");
  // Comparison with a missing series MUST withhold delta rather than subtracting zero!
  const withheldCompare = compareReads(seGap, nwSteady);
  assert.equal(withheldCompare.comparable, false);
  assert.equal(withheldCompare.delta, null);
  assert.equal(withheldCompare.reason, "primary-missing");

  const seRecovered = readScenarioHistory("recovery", "L08-IAQ.CO2", atRecovered.at);
  const nwRecovered = readScenarioHistory("recovery", "IAQ-NW.CO2", atRecovered.at);
  assert.equal(seRecovered.current.state, "accepted");
  assert.equal(seRecovered.current.value, 672);
  const okCompare = compareReads(seRecovered, nwRecovered);
  assert.equal(okCompare.comparable, true);
  assert.equal(okCompare.delta, 672 - (nwRecovered.current.value ?? 0));

  // Incompatible units cannot be compared
  const seTemp = readScenarioHistory("recovery", "L08-IAQ.TEMP", atRecovered.at);
  assert.equal(seTemp.current.unit, "°C");
  assert.equal(compareReads(seRecovered, seTemp).reason, "incompatible-units");

  // Conflict, invalid-quality, and expiry scenarios
  const conflictAt = byId.get("conflict")?.checkpoints.find((c) => c.id === "conflict")?.at;
  assert.equal(readScenarioHistory("conflict", "L08-IAQ.CO2", conflictAt).current.state, "conflict");
  const invalidAt = byId.get("invalid-quality")?.checkpoints.find((c) => c.id === "invalid")?.at;
  assert.equal(readScenarioHistory("invalid-quality", "L08-IAQ.CO2", invalidAt).current.state, "invalid");
  const fresh59 = byId.get("expiry")?.checkpoints.find((c) => c.id === "fresh59")?.at;
  const stale60 = byId.get("expiry")?.checkpoints.find((c) => c.id === "stale60")?.at;
  assert.equal(readScenarioHistory("expiry", "L08-IAQ.CO2", fresh59).current.state, "accepted");
  assert.equal(readScenarioHistory("expiry", "L08-IAQ.CO2", stale60).current.state, "stale");
});

test("disposable local NDJSON store survives restart, clean rebuild, rejects corruption and blocks path escapes", async (t) => {
  const { mkdtemp, readFile, rm, writeFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { openHistorianStore } = await import("../02_build/output/historian-store.ts");
  const { readScenarioHistory, historianScenarios } = await import("../02_build/output/historian.ts");

  const localRoot = resolve(process.cwd(), ".local");
  const dir = await mkdtemp(resolve(localRoot, "historian-test-"));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // Path confinement: refuse writes outside .local/
  await assert.rejects(() => openHistorianStore({ dir: resolve(process.cwd(), "02_build") }), /disposable \.local/i);
  await assert.rejects(() => openHistorianStore({ dir, filename: "../escape.ndjson" }), /filename/i);

  const first = await openHistorianStore({ dir, filename: "synthetic-v1.ndjson" });
  const bytesBefore = await readFile(first.filePath, "utf8");
  const recoveryAt = historianScenarios[0].defaultAt;
  const read1 = first.readPoint("recovery", "L08-IAQ.CO2", recoveryAt);
  assert.deepEqual(read1, readScenarioHistory("recovery", "L08-IAQ.CO2", recoveryAt));

  // Simulated restart: brand new instance reading persisted file from disk
  const restarted = await openHistorianStore({ dir, filename: "synthetic-v1.ndjson" });
  assert.equal(restarted.sha256, first.sha256);
  assert.deepEqual(restarted.readPoint("recovery", "L08-IAQ.CO2", recoveryAt), read1);
  assert.deepEqual(
    restarted.readPoint("conflict", "L08-IAQ.CO2"),
    readScenarioHistory("conflict", "L08-IAQ.CO2"),
  );

  // Tamper / corrupt file must fail closed on open
  await writeFile(first.filePath, `${bytesBefore}\n{"broken":`, "utf8");
  await assert.rejects(() => openHistorianStore({ dir, filename: "synthetic-v1.ndjson" }), /corrupt|invalid/i);

  // Clean rebuild restores byte-identical deterministic dataset
  const rebuilt = await openHistorianStore({ dir, filename: "synthetic-v1.ndjson", rebuild: true });
  assert.equal(rebuilt.sha256, first.sha256);
  assert.equal(await readFile(rebuilt.filePath, "utf8"), bytesBefore);
  assert.deepEqual(rebuilt.readPoint("recovery", "L08-IAQ.CO2", recoveryAt), read1);
});

test("historian chart path breaks across withheld buckets and formats canonical UTC into deterministic SGT", async () => {
  const { formatSgt, historianPath, historianScenarios, readScenarioHistory } = await import(
    "../02_build/output/historian.ts"
  );
  const recoveredAt = historianScenarios[0].checkpoints.find((c) => c.id === "recovered")?.at;
  const read = readScenarioHistory("recovery", "L08-IAQ.CO2", recoveredAt);
  // Series has accepted (0s), accepted late (60s), missing (120s), accepted (180s) -> MUST have two separate M subpaths!
  const d = historianPath(
    read.series,
    (ms) => (ms - Date.parse(read.series[0].observedAt)) / 1000,
    (v) => v,
  );
  assert.equal(d.match(/M/g)?.length, 2, `Expected gap split in SVG path, got: ${d}`);
  assert.equal(formatSgt("2026-12-13T01:02:05.000Z"), "09:02:05 SGT");
  assert.equal(formatSgt(Date.parse("2026-12-13T16:30:00.000Z")), "00:30:00 SGT");
});

test("historian quarantines simulation, reversed clocks and extra fields while accepting v1 CO2 fixtures", async () => {
  const { evaluatePointHistory } = await import("../02_build/output/historian.ts");
  const { simulate, source } = await import("../02_build/output/simulation.ts");
  const simFrame = simulate("reference")[0];
  const simArrival = {
    raw: { ...envelope(0, { source, schema: "simulation.newport.l08.v1" }), ...simFrame.points["L08-IAQ.CO2"] },
    receivedAt: BASE_MS + 3_000,
  };
  const futureObserved = { raw: envelope(10_000, { value: 640 }), receivedAt: BASE_MS + 5_000 };
  const extraField = { raw: { ...envelope(0, { value: 640 }), approved: true }, receivedAt: BASE_MS + 4_000 };
  const v1Co2 = {
    raw: {
      schema: "newport.co2-fixture.v1",
      source: co2Mapping.source,
      tag: co2Mapping.nativeTag,
      observedAt: iso(0),
      quality: "good",
      value: 625,
      unit: "ppm",
    },
    receivedAt: BASE_MS + 4_000,
  };

  // Untrusted arrivals alone produce missing (never a number) and audit every quarantine reason.
  const onlyBad = evaluatePointHistory([simArrival, futureObserved, extraField], co2Mapping, BASE_MS + 20_000);
  assert.equal(onlyBad.current.state, "missing");
  assert.equal(onlyBad.current.value, null);
  assert.equal(onlyBad.summary.quarantined, 3);
  assert.deepEqual(
    onlyBad.quarantined.map((q) => q.reason),
    ["unsupported-schema", "invalid-observed-time", "unexpected-fields"],
  );

  // Valid v1 CO2 fixture still evaluates cleanly alongside quarantined noise.
  const mixed = evaluatePointHistory([simArrival, v1Co2, futureObserved], co2Mapping, BASE_MS + 20_000);
  assert.equal(mixed.current.state, "accepted");
  assert.equal(mixed.current.value, 625);
  assert.equal(mixed.summary.quarantined, 2);
});

test("disposable NDJSON store handles concurrent parallel rebuilds without temp-file collisions or stray .tmp files", async (t) => {
  const { mkdtemp, readdir, rm } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { openHistorianStore } = await import("../02_build/output/historian-store.ts");

  const dir = await mkdtemp(resolve(process.cwd(), ".local", "historian-race-"));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const results = await Promise.all(
    Array.from({ length: 6 }, () =>
      openHistorianStore({ dir, filename: "parallel.ndjson", rebuild: true }),
    ),
  );
  const firstHash = results[0].sha256;
  for (const store of results) {
    assert.equal(store.sha256, firstHash);
  }
  const entries = await readdir(dir);
  assert.deepEqual(entries, ["parallel.ndjson"]);
});

test("evaluatePointHistory and historian store fail closed on out-of-range canonical UTC clocks without throwing", async (t) => {
  const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { evaluatePointHistory, mappingByPoint } = await import("../02_build/output/historian.ts");
  const { openHistorianStore, STORE_SCHEMA } = await import("../02_build/output/historian-store.ts");

  const mapping = mappingByPoint.get("L08-IAQ.CO2");
  assert.ok(mapping);

  // Safe integers beyond JS Date max (8.64e15) or beyond 4-digit ISO year (year 9999) or negative must not throw
  for (const badNow of [-1, 999_999_999_999_999, 9_000_000_000_000_000]) {
    const read = evaluatePointHistory([], mapping, badNow);
    assert.equal(read.current.state, "invalid");
    assert.equal(read.current.value, null);
    assert.equal(read.current.reason, "invalid-clock-or-batch");
    assert.match(read.evaluatedAtUtc, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  }

  // Invalid mapping with out-of-range clock must also not throw RangeError
  const restricted = evaluatePointHistory([], { pointId: "L08-IAQ.CO2" }, 9_000_000_000_000_000);
  assert.equal(restricted.current.state, "restricted");
  assert.match(restricted.evaluatedAtUtc, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

  // Persisted NDJSON store rejects negative or > year-9999 receivedAt timestamps
  const dir = await mkdtemp(resolve(process.cwd(), ".local", "hist-badclock-"));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  const badFile = resolve(dir, "badclock.ndjson");
  const header = JSON.stringify({
    type: "header",
    schema: STORE_SCHEMA,
    provenance: "synthetic-fixture",
    datasetRevision: "synthetic-l08-2026-12-r1",
  });
  const badRow = JSON.stringify({
    type: "arrival",
    scenario: "recovery",
    pointId: "L08-IAQ.CO2",
    receivedAt: -5000,
    raw: {},
  });
  await writeFile(badFile, `${header}\n${badRow}\n`, "utf8");
  await assert.rejects(
    () => openHistorianStore({ dir, filename: "badclock.ndjson" }),
    /Corrupt historian store/,
  );
});

test("historian store rejects Windows reserved names, non-regular targets, oversized files and symlink escapes", async (t) => {
  const { mkdir, mkdtemp, rm, symlink, writeFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { openHistorianStore } = await import("../02_build/output/historian-store.ts");

  const localRoot = resolve(process.cwd(), ".local");
  const dir = await mkdtemp(resolve(localRoot, "hist-hardening-"));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // Windows reserved device names must be rejected even with .ndjson extension
  for (const reserved of ["CON.ndjson", "nul.ndjson", "PRN.ndjson", "AUX.ndjson", "COM1.ndjson", "LPT1.ndjson"]) {
    await assert.rejects(
      () => openHistorianStore({ dir, filename: reserved }),
      /reserved|filename/i,
      `Expected rejection for reserved filename ${reserved}`,
    );
  }

  // Directory occupying the target filename must fail closed (even on rebuild)
  await mkdir(resolve(dir, "occupied.ndjson"));
  await assert.rejects(
    () => openHistorianStore({ dir, filename: "occupied.ndjson" }),
    /regular file|symlink/i,
  );
  await assert.rejects(
    () => openHistorianStore({ dir, filename: "occupied.ndjson", rebuild: true }),
    /regular file|symlink/i,
  );

  // Oversized store file (> 4 MiB) must fail closed before reading
  const hugePath = resolve(dir, "oversized.ndjson");
  await writeFile(hugePath, Buffer.alloc(4 * 1024 * 1024 + 64, 0x20));
  await assert.rejects(
    () => openHistorianStore({ dir, filename: "oversized.ndjson" }),
    /exceeds|oversized|size/i,
  );

  // Directory junction / symlink pointing outside .local/ must fail closed via realpath check
  const escapeLink = resolve(dir, "escape-link");
  await symlink(resolve(process.cwd(), "02_build"), escapeLink, "junction");
  await assert.rejects(
    () => openHistorianStore({ dir: escapeLink, filename: "synthetic-v1.ndjson" }),
    /disposable \.local|symlink/i,
  );
});

test("historian store normalizes lock keys case-insensitively on Windows and serializes case-variant parallel rebuilds", async (t) => {
  const { mkdtemp, readdir, rm } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const mod = (await import("../02_build/output/historian-store.ts")) as Record<string, unknown>;
  assert.equal(typeof mod.storeLockKey, "function", "Expected storeLockKey export");
  const storeLockKey = mod.storeLockKey as (path: string, platform?: string) => string;

  assert.equal(
    storeLockKey("C:\\tmp\\CaseSync.ndjson", "win32"),
    storeLockKey("c:\\tmp\\casesync.ndjson", "win32"),
  );
  assert.notEqual(
    storeLockKey("/tmp/CaseSync.ndjson", "linux"),
    storeLockKey("/tmp/casesync.ndjson", "linux"),
  );

  const openHistorianStore = mod.openHistorianStore as (opts: {
    dir: string;
    filename: string;
    rebuild?: boolean;
  }) => Promise<{ sha256: string }>;
  const dir = await mkdtemp(resolve(process.cwd(), ".local", "hist-case-"));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  const results = await Promise.all([
    openHistorianStore({ dir, filename: "CaseSync.ndjson", rebuild: true }),
    openHistorianStore({ dir, filename: "casesync.ndjson", rebuild: true }),
    openHistorianStore({ dir, filename: "CASESYNC.NDJSON", rebuild: true }),
  ]);
  for (const r of results) {
    assert.equal(r.sha256, results[0].sha256);
  }
  const entries = await readdir(dir);
  assert.equal(entries.filter((name) => name.endsWith(".tmp")).length, 0);
});

test("historian store rejects injected extra keys and truncated NDJSON missing canonical scenarios", async (t) => {
  const { mkdtemp, readFile, rm, writeFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { openHistorianStore } = await import("../02_build/output/historian-store.ts");
  const dir = await mkdtemp(resolve(process.cwd(), ".local", "hist-strict-"));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const baseline = await openHistorianStore({ dir, filename: "baseline.ndjson", rebuild: true });
  const lines = (await readFile(baseline.filePath, "utf8")).trim().split("\n");
  assert.ok(lines.length > 5);

  // 1. Extra unexpected property on header line must fail closed
  const headerObj = JSON.parse(lines[0]) as Record<string, unknown>;
  const extraHeaderPath = resolve(dir, "extra-header.ndjson");
  await writeFile(
    extraHeaderPath,
    `${[JSON.stringify({ ...headerObj, injected: true }), ...lines.slice(1)].join("\n")}\n`,
    "utf8",
  );
  await assert.rejects(
    () => openHistorianStore({ dir, filename: "extra-header.ndjson" }),
    /Corrupt historian store/,
  );

  // 2. Extra unexpected property on arrival row must fail closed
  const rowObj = JSON.parse(lines[1]) as Record<string, unknown>;
  const extraRowPath = resolve(dir, "extra-row.ndjson");
  await writeFile(
    extraRowPath,
    `${[lines[0], JSON.stringify({ ...rowObj, liveTelemetry: true }), ...lines.slice(2)].join("\n")}\n`,
    "utf8",
  );
  await assert.rejects(
    () => openHistorianStore({ dir, filename: "extra-row.ndjson" }),
    /Corrupt historian store/,
  );

  // 3. Truncated NDJSON containing only header + 1 scenario row must fail closed
  const truncatedPath = resolve(dir, "truncated.ndjson");
  await writeFile(truncatedPath, `${lines[0]}\n${lines[1]}\n`, "utf8");
  await assert.rejects(
    () => openHistorianStore({ dir, filename: "truncated.ndjson" }),
    /Corrupt historian store/,
  );
});

test("historian store handles drive-letter case-variant disposable .local paths cleanly on Windows", async (t) => {
  const { randomBytes } = await import("node:crypto");
  const { rm } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { openHistorianStore } = await import("../02_build/output/historian-store.ts");

  const canonicalSubdir = resolve(
    process.cwd(),
    ".local",
    `hist-drive-case-${randomBytes(4).toString("hex")}`,
    "nested",
  );
  const cleanupRoot = resolve(canonicalSubdir, "..");
  t.after(async () => {
    await rm(cleanupRoot, { recursive: true, force: true });
  });

  // Invert Windows drive letter case (e.g. C:\... -> c:\...) when creating a new nested .local subdir
  const variantDir =
    process.platform === "win32" && /^[A-Z]:/.test(canonicalSubdir)
      ? `${canonicalSubdir[0].toLowerCase()}${canonicalSubdir.slice(1)}`
      : canonicalSubdir;

  const store = await openHistorianStore({
    dir: variantDir,
    filename: "case-drive.ndjson",
    rebuild: true,
  });
  assert.ok(store.recordCount > 0);
  assert.equal(store.readPoint("recovery", "L08-IAQ.CO2").current.state, "missing");
});

test("formatSgt, formatValue, isValidHistorianRead and openHistorianStore enforce strict bounds, freshness, series order, arrival fields and reserved dir names", async () => {
  const { resolve } = await import("node:path");
  const { formatSgt, formatValue, isValidHistorianRead, readScenarioHistory } = await import(
    "../02_build/output/historian.ts"
  );
  const { openHistorianStore } = await import("../02_build/output/historian-store.ts");

  // 1. formatSgt fails closed on out-of-range finite ms instead of returning NaN:NaN:NaN SGT
  assert.equal(formatSgt(8_640_000_000_000_000), "—");
  assert.equal(formatSgt(-1), "—");
  assert.equal(formatSgt(0), "08:00:00 SGT");

  // 2. formatValue fails closed on NaN / Infinity
  assert.equal(formatValue(Number.NaN, "ppm"), "—");
  assert.equal(formatValue(Number.POSITIVE_INFINITY, "kW"), "—");
  assert.equal(formatValue(672.4, "ppm"), "672 ppm");

  // 3. isValidHistorianRead rejects expired or dateless "accepted" reads, age mismatch, unsorted/duplicate series, unit mismatch, and malformed arrivals
  const recovered = readScenarioHistory(
    "recovery",
    "L08-IAQ.CO2",
    Date.parse("2026-12-13T01:03:05.000Z"),
  );
  assert.equal(isValidHistorianRead(recovered, "L08-IAQ.CO2"), true);

  assert.equal(
    isValidHistorianRead({
      ...recovered,
      current: { ...recovered.current, ageMs: recovered.current.maxAgeMs },
    }),
    false,
  );

  assert.equal(
    isValidHistorianRead({
      ...recovered,
      current: { ...recovered.current, observedAt: null, receivedAt: null, ageMs: null },
    }),
    false,
  );

  const staleTooFresh = readScenarioHistory(
    "expiry",
    "L08-IAQ.CO2",
    Date.parse("2026-12-13T01:01:00.000Z"),
  );
  assert.equal(isValidHistorianRead(staleTooFresh), true);
  assert.equal(
    isValidHistorianRead({
      ...staleTooFresh,
      current: { ...staleTooFresh.current, ageMs: staleTooFresh.current.maxAgeMs - 1 },
    }),
    false,
  );

  assert.equal(
    isValidHistorianRead({
      ...recovered,
      current: { ...recovered.current, ageMs: (recovered.current.ageMs ?? 0) + 5000 },
    }),
    false,
  );

  const dupBuckets = [recovered.series[0], recovered.series[0], ...recovered.series.slice(2)];
  assert.equal(
    isValidHistorianRead({
      ...recovered,
      series: dupBuckets,
      summary: {
        ...recovered.summary,
        accepted: dupBuckets.filter((b) => b.state === "accepted").length,
        missing: dupBuckets.filter((b) => b.state === "missing").length,
        late: dupBuckets.filter((b) => b.late).length,
      },
    }),
    false,
  );

  assert.equal(
    isValidHistorianRead({
      ...recovered,
      series: [{ ...recovered.series[0], unit: "ppb" }, ...recovered.series.slice(1)],
    }),
    false,
  );

  assert.equal(
    isValidHistorianRead({
      ...recovered,
      arrivals: [{ ...recovered.arrivals[0], revision: 0 }, ...recovered.arrivals.slice(1)],
    }),
    false,
  );

  assert.equal(
    isValidHistorianRead({
      ...recovered,
      arrivals: [
        { ...recovered.arrivals[0], observedAt: "not-a-utc-timestamp" },
        ...recovered.arrivals.slice(1),
      ],
    }),
    false,
  );

  // 4. openHistorianStore rejects Windows reserved device names in .local subdirectory segments
  for (const reserved of ["CON", "NUL", "aux.dir", "COM1"]) {
    await assert.rejects(
      () =>
        openHistorianStore({
          dir: resolve(process.cwd(), ".local", reserved, "nested"),
          filename: "safe.ndjson",
          rebuild: true,
        }),
      /reserved|disposable/i,
    );
  }
});

test("openHistorianStore rejects trailing dots/whitespace, space-padded reserved device names, and control chars in .local directory segments", async () => {
  const { join, resolve } = await import("node:path");
  const { openHistorianStore } = await import("../02_build/output/historian-store.ts");
  const localRoot = resolve(process.cwd(), ".local");

  for (const badSegment of ["CON ", "nul. ", "subdir.", "subdir ", " leading", "bad\tdir", "bad\x00dir"]) {
    await assert.rejects(
      () =>
        openHistorianStore({
          dir: join(localRoot, badSegment, "nested"),
          filename: "safe.ndjson",
          rebuild: true,
        }),
      /reserved|invalid|disposable|segment/i,
      `Expected rejection for unsafe .local subdir segment ${JSON.stringify(badSegment)}`,
    );
  }
});

test("openHistorianStore rejects Windows ADS/wildcard dir chars and isValidHistorianRead enforces clock causality, delayMs, current-vs-series parity, and arrival cutoffs", async () => {
  const { join, resolve } = await import("node:path");
  const { isValidHistorianRead, readScenarioHistory } = await import(
    "../02_build/output/historian.ts"
  );
  const { openHistorianStore } = await import("../02_build/output/historian-store.ts");
  const localRoot = resolve(process.cwd(), ".local");

  // 1. Windows invalid path chars / NTFS Alternate Data Streams must fail closed before mkdir
  for (const badCharSeg of ["hist:ads", "bad<dir>", "bad*dir", "bad|dir", "bad?dir", 'bad"dir']) {
    await assert.rejects(
      () =>
        openHistorianStore({
          dir: join(localRoot, badCharSeg, "nested"),
          filename: "safe.ndjson",
          rebuild: true,
        }),
      /reserved|invalid|disposable|segment/i,
      `Expected rejection for invalid-char .local subdir segment ${JSON.stringify(badCharSeg)}`,
    );
  }

  // 2. isValidHistorianRead clock causality, delayMs, series-to-current parity, and arrival cutoff
  const recovered = readScenarioHistory(
    "recovery",
    "L08-IAQ.CO2",
    Date.parse("2026-12-13T01:03:05.000Z"),
  );
  assert.equal(isValidHistorianRead(recovered, "L08-IAQ.CO2"), true);

  // Bucket with reversed timestamps (receivedAt < observedAt) must fail closed
  const lastIdx = recovered.series.length - 1;
  const lastBucket = recovered.series[lastIdx];
  const lastObsMs = Date.parse(lastBucket.observedAt);
  assert.equal(
    isValidHistorianRead({
      ...recovered,
      series: [
        ...recovered.series.slice(0, lastIdx),
        { ...lastBucket, receivedAt: lastObsMs - 1000, delayMs: -1000 },
      ],
    }),
    false,
  );

  // Bucket with drifted delayMs (!== receivedAt - observedAt) must fail closed
  assert.equal(
    isValidHistorianRead({
      ...recovered,
      series: [
        ...recovered.series.slice(0, lastIdx),
        { ...lastBucket, delayMs: lastBucket.delayMs + 500 },
      ],
    }),
    false,
  );

  // Bucket with future latestReceivedAt > evaluatedAt must fail closed
  assert.equal(
    isValidHistorianRead({
      ...recovered,
      series: [
        ...recovered.series.slice(0, lastIdx),
        { ...lastBucket, latestReceivedAt: recovered.evaluatedAt + 1000 },
      ],
    }),
    false,
  );

  // Current value contradicting the latest series bucket must fail closed
  assert.equal(
    isValidHistorianRead({
      ...recovered,
      current: { ...recovered.current, value: (recovered.current.value ?? 0) + 99 },
    }),
    false,
  );

  // Current observedAt contradicting the latest series bucket must fail closed
  const prevBucket = recovered.series[0];
  assert.equal(
    isValidHistorianRead({
      ...recovered,
      current: {
        ...recovered.current,
        observedAt: prevBucket.observedAt,
        receivedAt: prevBucket.receivedAt,
        ageMs: recovered.evaluatedAt - Date.parse(prevBucket.observedAt),
        value: prevBucket.value,
      },
    }),
    false,
  );

  // Current receivedAt past evaluatedAt must fail closed
  assert.equal(
    isValidHistorianRead({
      ...recovered,
      current: { ...recovered.current, receivedAt: recovered.evaluatedAt + 1 },
    }),
    false,
  );

  // Arrival audit record received after evaluatedAt must fail closed
  assert.equal(
    isValidHistorianRead({
      ...recovered,
      arrivals: [
        ...recovered.arrivals.slice(0, -1),
        { ...recovered.arrivals[recovered.arrivals.length - 1], receivedAt: recovered.evaluatedAt + 1000 },
      ],
    }),
    false,
  );
});

test("openHistorianStore rejects invalid UTF-8 byte sequences and UTF-8 BOM prefixes instead of silently substituting replacement characters", async (t) => {
  const { mkdtemp, readFile, rm, writeFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { openHistorianStore } = await import("../02_build/output/historian-store.ts");

  const dir = await mkdtemp(resolve(process.cwd(), ".local", "hist-utf8-"));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const baseline = await openHistorianStore({ dir, filename: "baseline.ndjson", rebuild: true });
  const rawBytes = await readFile(baseline.filePath);

  // 1. Corrupt invalid UTF-8 bytes embedded inside a JSON string field (raw.source)
  // Without fatal UTF-8 decoding, Node readFile(..., "utf8") silently turns 0xff 0xfe into U+FFFD and parses JSON!
  const needle = Buffer.from('"fixture-ibms-l08"', "utf8");
  const idx = rawBytes.indexOf(needle);
  assert.ok(idx > 0, "Expected fixture-ibms-l08 in baseline NDJSON");
  const badUtf8 = Buffer.concat([
    rawBytes.subarray(0, idx + 1),
    Buffer.from([0x66, 0x69, 0x78, 0xff, 0xfe]),
    rawBytes.subarray(idx + 6),
  ]);
  await writeFile(resolve(dir, "bad-utf8.ndjson"), badUtf8);
  await assert.rejects(
    () => openHistorianStore({ dir, filename: "bad-utf8.ndjson" }),
    /UTF-8|Corrupt historian store/i,
  );

  // 2. UTF-8 BOM prefix on NDJSON must fail closed
  const bomPrefixed = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), rawBytes]);
  await writeFile(resolve(dir, "bom.ndjson"), bomPrefixed);
  await assert.rejects(
    () => openHistorianStore({ dir, filename: "bom.ndjson" }),
    /Corrupt historian store|BOM|UTF-8/i,
  );
});

test("openHistorianStore fails closed on malformed options, double-dot filenames, empty files and NUL-byte payloads", async (t) => {
  const { mkdtemp, readFile, rm, writeFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { openHistorianStore } = await import("../02_build/output/historian-store.ts");

  const dir = await mkdtemp(resolve(process.cwd(), ".local", "hist-guard-"));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // 1. Null / non-object / array options must fail closed with explicit validation error
  for (const badOpts of [null, "bad", 42, []]) {
    await assert.rejects(
      () => openHistorianStore(badOpts as unknown as Record<string, unknown>),
      /Invalid historian store options/i,
    );
  }

  // 2. Non-string / blank / NUL dir and non-string / double-dot filename must fail closed
  for (const badDir of ["", "   ", `${dir}\0bad`, 123]) {
    await assert.rejects(
      () => openHistorianStore({ dir: badDir as unknown as string, filename: "ok.ndjson" }),
      /Historian store|Invalid/i,
    );
  }
  for (const badName of ["bad..ndjson", "a..b.ndjson", 123, null]) {
    await assert.rejects(
      () => openHistorianStore({ dir, filename: badName as unknown as string }),
      /Invalid disposable historian filename/i,
    );
  }

  // 3. Empty (0-byte) NDJSON file fails closed explicitly before parsing
  await writeFile(resolve(dir, "empty.ndjson"), Buffer.alloc(0));
  await assert.rejects(
    () => openHistorianStore({ dir, filename: "empty.ndjson" }),
    /empty|missing header/i,
  );

  // 4. Raw NUL byte inside NDJSON file fails closed explicitly with NUL-byte error
  const baseline = await openHistorianStore({ dir, filename: "clean.ndjson", rebuild: true });
  const rawBytes = await readFile(baseline.filePath);
  const withNul = Buffer.concat([rawBytes.subarray(0, 12), Buffer.from([0x00]), rawBytes.subarray(12)]);
  await writeFile(resolve(dir, "nul-byte.ndjson"), withNul);
  await assert.rejects(
    () => openHistorianStore({ dir, filename: "nul-byte.ndjson" }),
    /NUL byte/i,
  );
});

test("historianPath and readArrivalsAt fail closed on non-array inputs, non-finite values, bad timestamps, and non-finite SVG projectors", async () => {
  const { historianPath, readArrivalsAt } = await import("../02_build/output/historian.ts");

  assert.equal(historianPath(null as unknown as [], (ms) => ms, (v) => v), "");

  const mkBucket = (observedAt: string, value: number) => {
    const rx = Date.parse("2026-12-14T02:00:04.000Z");
    return {
      observedAt,
      receivedAt: rx,
      latestReceivedAt: rx,
      state: "accepted" as const,
      value,
      unit: "ppm",
      quality: "good",
      revisions: [1],
      arrivalCount: 1,
      late: false,
      delayMs: 4000,
      reason: null,
    };
  };
  const badSeries = [
    mkBucket("2026-12-14T02:00:00.000Z", 620),
    mkBucket("2026-12-14T02:01:00.000Z", Number.NaN),
    mkBucket("not-a-timestamp", 640),
    mkBucket("2026-12-14T02:03:00.000Z", 650),
  ];

  const svgPath = historianPath(
    badSeries,
    (ms) => (ms - Date.parse("2026-12-14T02:00:00.000Z")) / 1000,
    (v) => v,
  );
  assert.equal(svgPath.includes("NaN"), false, `SVG path must never contain NaN: ${svgPath}`);
  assert.equal(svgPath, "M0.00,620.00M180.00,650.00");

  // Non-finite projector outputs also break the path cleanly instead of emitting NaN/Infinity
  const badProjPath = historianPath(
    [badSeries[0], badSeries[3]],
    () => Number.POSITIVE_INFINITY,
    (v) => v,
  );
  assert.equal(badProjPath, "");

  // Non-array allArrivals fails closed to restricted instead of throwing TypeError
  const read = readArrivalsAt(
    null as unknown as [],
    "recovery",
    "L08-IAQ.CO2",
  );
  assert.equal(read.current.state, "restricted");
  assert.equal(read.current.value, null);
});

test("compareReads and pointContext fail closed on null reads, self-comparison, blank units, and non-finite values", async () => {
  const { compareReads, pointContext, readScenarioHistory, scenarioById } = await import(
    "../02_build/output/historian.ts"
  );

  const recoveredAt = scenarioById
    .get("recovery")
    ?.checkpoints.find((c) => c.id === "recovered")?.at;
  assert.ok(recoveredAt !== undefined);
  const se = readScenarioHistory("recovery", "L08-IAQ.CO2", recoveredAt);
  const nw = readScenarioHistory("recovery", "IAQ-NW.CO2", recoveredAt);
  assert.equal(se.current.state, "accepted");
  assert.equal(nw.current.state, "accepted");
  assert.equal(compareReads(se, nw).comparable, true);

  // Null / malformed reads fail closed without throwing TypeError
  const nullLeft = compareReads(null as unknown as typeof se, nw);
  assert.equal(nullLeft.comparable, false);
  assert.equal(nullLeft.delta, null);
  assert.equal(nullLeft.reason, "invalid-read");

  const nullRight = compareReads(se, null as unknown as typeof nw);
  assert.equal(nullRight.comparable, false);
  assert.equal(nullRight.delta, null);
  assert.equal(nullRight.reason, "invalid-read");

  // Comparing a point to itself is withheld rather than reporting a spurious 0 delta
  const selfCmp = compareReads(se, se);
  assert.equal(selfCmp.comparable, false);
  assert.equal(selfCmp.delta, null);
  assert.equal(selfCmp.reason, "same-point");

  // Blank units must never match as comparable
  const blankSe = { ...se, mapping: se.mapping ? { ...se.mapping, unit: "   " } : null };
  const blankNw = { ...nw, mapping: nw.mapping ? { ...nw.mapping, unit: "   " } : null };
  const blankCmp = compareReads(blankSe, blankNw);
  assert.equal(blankCmp.comparable, false);
  assert.equal(blankCmp.delta, null);
  assert.equal(blankCmp.reason, "incompatible-units");

  // Non-finite accepted value must never emit delta: NaN
  const nanSe = { ...se, current: { ...se.current, value: Number.NaN } };
  const nanCmp = compareReads(nanSe, nw);
  assert.equal(nanCmp.comparable, false);
  assert.equal(nanCmp.delta, null);
  assert.equal(nanCmp.reason, "primary-invalid");

  const infNw = { ...nw, current: { ...nw.current, value: Number.POSITIVE_INFINITY } };
  const infCmp = compareReads(se, infNw);
  assert.equal(infCmp.comparable, false);
  assert.equal(infCmp.delta, null);
  assert.equal(infCmp.reason, "peer-invalid");

  // Non-string pointContext fails safely without throwing TypeError
  assert.deepEqual(pointContext(null as unknown as string), {
    deviceId: "L08-IAQ",
    zoneId: "SE",
    layer: "bms",
  });
});
