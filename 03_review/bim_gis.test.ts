import assert from "node:assert/strict";
import { test } from "node:test";
import { register } from "../02_build/output/register.ts";

test("register enforces unified site -> level -> zone -> service -> device -> point vocabulary and function search", async () => {
  const { searchRegister } = await import("../02_build/output/register.ts");
  assert.equal(register.features.length, 41);

  const sensor = register.features.find((f) => f.id === "L08-IAQ");
  assert.ok(sensor);
  assert.equal(sensor.properties.siteId, "SG-NEWPORT-80ANSON");
  assert.equal(sensor.properties.level, "L08");
  assert.deepEqual(sensor.properties.zones, ["SE"]);
  assert.deepEqual(sensor.properties.services, ["BMS"]);
  assert.ok(sensor.properties.deviceFunction.toLowerCase().includes("air quality"));
  assert.deepEqual(sensor.properties.hierarchy, {
    site: "SG-NEWPORT-80ANSON",
    level: "L08",
    zones: ["SE"],
    services: ["BMS"],
    device: "L08-IAQ",
    points: ["L08-IAQ.TEMP", "L08-IAQ.RH", "L08-IAQ.CO2"],
  });

  // Connected service graph edges
  const vavSe = register.features.find((f) => f.id === "VAV-SE");
  assert.ok(vavSe);
  assert.ok(vavSe.properties.upstream.some((e) => e.deviceId === "L08-AHU" && e.layer === "cooling"));
  assert.ok(vavSe.properties.downstream.some((e) => e.deviceId === "DIF-SE" && e.layer === "cooling"));
  assert.ok(vavSe.properties.downstream.some((e) => e.deviceId === "DDC" && e.layer === "bms"));

  // Search by point ID, device tag/ID, and function
  assert.deepEqual(
    searchRegister(register.features, "L08-IAQ.CO2").map((f) => f.id),
    ["L08-IAQ"],
  );
  assert.ok(searchRegister(register.features, "AHU-S").some((f) => f.id === "L08-AHU"));
  const metering = searchRegister(register.features, "metering");
  assert.ok(metering.some((f) => f.id === "MTR"), "Function search 'metering' should match tenant submeter");
  const ventilation = searchRegister(register.features, "airflow terminal");
  assert.deepEqual(
    ventilation.map((f) => f.id).sort(),
    ["VAV-NE", "VAV-NW", "VAV-SE", "VAV-SW"],
  );
});

test("geometry validator verifies bounds, axes, coordinate origin, floor and unmapped geometry, and fails closed on defects", async () => {
  const { validateRegisterGeometry } = await import("../02_build/output/geometry-validation.ts");

  const valid = validateRegisterGeometry(register);
  assert.equal(valid.passed, true, `Expected valid geometry, got issues: ${JSON.stringify(valid.issues)}`);
  assert.equal(valid.mappedCount, 35);
  assert.equal(valid.unmappedCount, 6);
  assert.deepEqual([...valid.unmappedIds].sort(), ["BMS", "DCS", "HX", "IN", "LV", "PUMP"]);
  assert.equal(valid.axes, "+east/+lon, +south/-lat");
  assert.equal(valid.floor, "L08");

  // 1. Wrong coordinate origin fails closed
  const badOrigin = validateRegisterGeometry(register, { origin: [0, 0] });
  assert.equal(badOrigin.passed, false);
  assert.ok(badOrigin.issues.some((i) => i.code === "invalid-origin"));

  // 2. Inverted north/south axis fails closed
  const invertedSouth = structuredClone(register);
  const iaq = invertedSouth.features.find((f) => f.id === "L08-IAQ");
  assert.ok(iaq?.geometry);
  // Flip sign of latitude delta (+south mistakenly adding to lat instead of subtracting)
  iaq.geometry.coordinates = [103.8437516 + -8 / 111290, 1.273177 + 20 / 110575];
  const axisReport = validateRegisterGeometry(invertedSouth);
  assert.equal(axisReport.passed, false);
  assert.ok(axisReport.issues.some((i) => i.code === "axis-mismatch" && i.deviceId === "L08-IAQ"));

  // 3. Out-of-plate coordinate fails closed
  const outOfBounds = structuredClone(register);
  const vav = outOfBounds.features.find((f) => f.id === "VAV-SE");
  assert.ok(vav?.geometry);
  vav.properties.locationMetresEastSouth = [120, 120];
  vav.geometry.coordinates = [103.8437516 + 120 / 111290, 1.273177 - 120 / 110575];
  const boundsReport = validateRegisterGeometry(outOfBounds);
  assert.equal(boundsReport.passed, false);
  assert.ok(boundsReport.issues.some((i) => i.code === "outside-floor-plate" && i.deviceId === "VAV-SE"));

  // 4. Unmapped off-floor device carrying invented coordinates fails closed
  const inventedGeom = structuredClone(register);
  const bms = inventedGeom.features.find((f) => f.id === "BMS");
  assert.ok(bms);
  (bms as { geometry: unknown }).geometry = { type: "Point", coordinates: [103.8437516, 1.273177] };
  const unmappedReport = validateRegisterGeometry(inventedGeom);
  assert.equal(unmappedReport.passed, false);
  assert.ok(unmappedReport.issues.some((i) => i.code === "unmapped-has-geometry" && i.deviceId === "BMS"));

  // 5. Invalid floor tag fails closed
  const badFloor = structuredClone(register);
  const ahu = badFloor.features.find((f) => f.id === "L08-AHU");
  assert.ok(ahu);
  (ahu.properties as { level: string }).level = "L99";
  const floorReport = validateRegisterGeometry(badFloor);
  assert.equal(floorReport.passed, false);
  assert.ok(floorReport.issues.some((i) => i.code === "invalid-floor" && i.deviceId === "L08-AHU"));
});

test("synthetic IFC crosswalk resolves mapped, absent and revision-conflict states and rejects invented GlobalIds", async () => {
  const {
    defaultIfcCrosswalk,
    resolveIfcCrosswalk,
    syntheticConflictEntries,
    validateCrosswalkEntries,
  } = await import("../02_build/output/ifc-crosswalk.ts");

  assert.equal(validateCrosswalkEntries(defaultIfcCrosswalk).valid, true);

  // Mapped synthetic device
  const ahu = resolveIfcCrosswalk("L08-AHU", defaultIfcCrosswalk);
  assert.equal(ahu.status, "mapped");
  assert.equal(ahu.entry?.ifcClass, "IfcUnitaryEquipment");
  assert.match(ahu.entry?.syntheticRef ?? "", /^SYNTHETIC-IFC-/);
  assert.equal(ahu.entry?.approvedPlacement, false);

  // Absent mapping stays explicitly unmapped (no invented GlobalId)
  const bms = resolveIfcCrosswalk("BMS", defaultIfcCrosswalk);
  assert.equal(bms.status, "absent");
  assert.equal(bms.entry, null);
  assert.match(bms.note, /unmapped/i);

  // Revision conflict withheld in BOTH entry orders
  const conflictForward = resolveIfcCrosswalk("VAV-SE", syntheticConflictEntries);
  const conflictReverse = resolveIfcCrosswalk("VAV-SE", [...syntheticConflictEntries].reverse());
  for (const res of [conflictForward, conflictReverse]) {
    assert.equal(res.status, "revision-conflict");
    assert.equal(res.entry, null);
    assert.equal(res.conflicts.length, 2);
  }

  // Guardrail rejects real-looking IFC GlobalIds or approvedPlacement: true
  const fakeGuid = {
    ...defaultIfcCrosswalk[0],
    syntheticRef: "2O2Fr$t4X7Zf8NOew3FLOH",
  };
  assert.equal(validateCrosswalkEntries([fakeGuid]).valid, false);
  const fakeApproved = {
    ...defaultIfcCrosswalk[0],
    approvedPlacement: true as unknown as false,
  };
  assert.equal(validateCrosswalkEntries([fakeApproved]).valid, false);
});

test("geometry validator and IFC crosswalk reject duplicate IDs, non-2D locations, property-set conflicts and stripped summaries", async () => {
  const { validateRegisterGeometry } = await import("../02_build/output/geometry-validation.ts");
  const {
    buildBimGisSummary,
    defaultIfcCrosswalk,
    ifcCrosswalkSummary,
    isValidBimGisSummary,
    resolveIfcCrosswalk,
    validateCrosswalkEntries,
  } = await import("../02_build/output/ifc-crosswalk.ts");

  // 1. Duplicate device IDs fail closed
  const dup = structuredClone(register);
  dup.features.push(structuredClone(dup.features[0]));
  const dupReport = validateRegisterGeometry(dup);
  assert.equal(dupReport.passed, false);
  assert.ok(dupReport.issues.some((i) => i.code === "duplicate-device-id"));

  // 2. Non-2D locationMetresEastSouth fails closed
  const badTuple = structuredClone(register);
  const vav = badTuple.features.find((f) => f.id === "VAV-SE");
  assert.ok(vav);
  (vav.properties as { locationMetresEastSouth: unknown }).locationMetresEastSouth = [-15, 15, 3];
  const tupleReport = validateRegisterGeometry(badTuple);
  assert.equal(tupleReport.passed, false);
  assert.ok(tupleReport.issues.some((i) => i.code === "mapped-missing-geometry" && i.deviceId === "VAV-SE"));

  // 3. Invalid floor is excluded from mappedCount rather than counted as a valid L08 mapped asset
  const badFloor = structuredClone(register);
  const ahu = badFloor.features.find((f) => f.id === "L08-AHU");
  assert.ok(ahu);
  (ahu.properties as { level: string }).level = "L99";
  const floorReport = validateRegisterGeometry(badFloor);
  assert.equal(floorReport.passed, false);
  assert.equal(floorReport.mappedCount, 34);

  // 4. Two IFC entries differing ONLY in expectedProperties must fail closed as revision-conflict
  const vavIfc = defaultIfcCrosswalk.find((e) => e.deviceId === "VAV-SE");
  assert.ok(vavIfc);
  const propConflict = resolveIfcCrosswalk("VAV-SE", [
    ...defaultIfcCrosswalk,
    {
      ...vavIfc,
      expectedProperties: ["NominalAirFlowRate"],
    },
  ]);
  assert.equal(propConflict.status, "revision-conflict");
  assert.equal(propConflict.entry, null);
  assert.equal(propConflict.conflicts.length, 2);

  // 5. validateCrosswalkEntries rejects blank metadata or empty/blank expectedProperties
  assert.equal(
    validateCrosswalkEntries([{ ...defaultIfcCrosswalk[0], ifcClass: "   " }]).valid,
    false,
  );
  assert.equal(
    validateCrosswalkEntries([{ ...defaultIfcCrosswalk[0], modelRevision: "" }]).valid,
    false,
  );
  assert.equal(
    validateCrosswalkEntries([{ ...defaultIfcCrosswalk[0], propertySet: "  " }]).valid,
    false,
  );
  assert.equal(
    validateCrosswalkEntries([{ ...defaultIfcCrosswalk[0], expectedProperties: [] }]).valid,
    false,
  );
  assert.equal(
    validateCrosswalkEntries([{ ...defaultIfcCrosswalk[0], expectedProperties: ["   "] }]).valid,
    false,
  );

  // 6. isValidBimGisSummary rejects tampered empty/stripped crosswalks and whitespace properties
  const stripped = {
    ...buildBimGisSummary(),
    ifcCrosswalk: ifcCrosswalkSummary([]),
  };
  assert.equal(isValidBimGisSummary(stripped), false);

  const blankPropSummary = structuredClone(buildBimGisSummary());
  (blankPropSummary.ifcCrosswalk.entries[0] as { ifcClass: string }).ifcClass = "   ";
  assert.equal(isValidBimGisSummary(blankPropSummary), false);
});

test("validateRegisterGeometry fails closed safely on null/non-object register, non-2D origin, and malformed features", async () => {
  const { validateRegisterGeometry } = await import("../02_build/output/geometry-validation.ts");

  for (const bad of [null, undefined, "bad", 42, []]) {
    const report = validateRegisterGeometry(bad as unknown as typeof register);
    assert.equal(report.passed, false);
    assert.ok(report.issues.length > 0);
  }

  // Malformed origin (non-array, wrong length, or null) must fail closed without throwing TypeError
  for (const badOrigin of [null, "bad", [103.8437516], [103.8437516, 1.273177, 0]]) {
    const report = validateRegisterGeometry(register, {
      origin: badOrigin as unknown as readonly [number, number],
    });
    assert.equal(report.passed, false);
    assert.ok(report.issues.some((i) => i.code === "invalid-origin"));
  }

  // Non-array features fails closed without throwing
  const noFeatures = { ...register, features: null } as unknown as typeof register;
  assert.equal(validateRegisterGeometry(noFeatures).passed, false);

  // Null feature or feature with null properties fails closed without throwing
  const malformedFeatures = {
    ...register,
    features: [
      null,
      { id: "L08-AHU", type: "Feature", geometry: null, properties: null },
    ],
  } as unknown as typeof register;
  const malformedReport = validateRegisterGeometry(malformedFeatures);
  assert.equal(malformedReport.passed, false);
  assert.ok(malformedReport.issues.length >= 2);
});

test("searchRegister normalizes Unicode subscript queries like CO₂ and fails safely on malformed inputs", async () => {
  const { searchRegister } = await import("../02_build/output/register.ts");

  assert.deepEqual(
    searchRegister(register.features, "CO₂").map((f) => f.id).sort(),
    ["IAQ-NE", "IAQ-NW", "IAQ-SW", "L08-IAQ"],
  );
  assert.deepEqual(
    searchRegister(register.features, "L08-IAQ.CO₂").map((f) => f.id),
    ["L08-IAQ"],
  );
  assert.equal(
    searchRegister(register.features, null as unknown as string).length,
    register.features.length,
  );
  assert.deepEqual(searchRegister(null as unknown as typeof register.features, "CO2"), []);
});

test("resolveIfcCrosswalk and ifcCrosswalkSummary fail closed on forged GlobalIds, approvedPlacement=true, and malformed entries", async () => {
  const {
    defaultIfcCrosswalk,
    ifcCrosswalkSummary,
    resolveIfcCrosswalk,
  } = await import("../02_build/output/ifc-crosswalk.ts");

  const fakeGuid = {
    ...defaultIfcCrosswalk[0],
    syntheticRef: "2O2Fr$t4X7Zf8NOew3FLOH",
  };
  const fakeApproved = {
    ...defaultIfcCrosswalk[0],
    approvedPlacement: true as unknown as false,
  };
  const fakeProvenance = {
    ...defaultIfcCrosswalk[0],
    provenance: "real-ifc" as unknown as "synthetic-study",
  };

  // Invalid entries for a device must NEVER resolve as mapped (alone or mixed with valid entries)
  for (const candidateEntries of [
    [fakeGuid],
    [fakeApproved],
    [fakeProvenance],
    [defaultIfcCrosswalk[0], fakeGuid],
  ]) {
    const res = resolveIfcCrosswalk("L08-AHU", candidateEntries);
    assert.equal(res.status, "absent", `Expected absent fail-closed resolution, got ${res.status}`);
    assert.equal(res.entry, null);
  }

  // ifcCrosswalkSummary must not count forged/invalid entries as mapped and handles non-array safely
  const badSummary = ifcCrosswalkSummary([fakeGuid, fakeApproved]);
  assert.equal(badSummary.valid, false);
  assert.equal(badSummary.mappedCount, 0);

  const nullSummary = ifcCrosswalkSummary(null as unknown as typeof defaultIfcCrosswalk);
  assert.equal(nullSummary.valid, false);
  assert.equal(nullSummary.mappedCount, 0);
  assert.deepEqual(nullSummary.entries, []);

  // Malformed entries / non-array / non-string deviceId must fail closed without throwing TypeError
  assert.equal(resolveIfcCrosswalk("L08-AHU", null as unknown as typeof defaultIfcCrosswalk).status, "absent");
  assert.equal(
    resolveIfcCrosswalk("L08-AHU", [null as unknown as (typeof defaultIfcCrosswalk)[0]]).status,
    "absent",
  );
  assert.equal(resolveIfcCrosswalk(null as unknown as string, defaultIfcCrosswalk).status, "absent");
});
