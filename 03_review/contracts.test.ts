import assert from "node:assert/strict";
import { test } from "node:test";

test("isValidHistorianRead fails closed on partial, malformed, mismatched or zero-leaking loopback payloads", async () => {
  const { historianScenarios, isValidHistorianRead, readScenarioHistory } = await import(
    "../02_build/output/historian.ts"
  );
  const recoveredAt = historianScenarios[0].checkpoints.find((c) => c.id === "recovered")?.at;
  const gapRead = readScenarioHistory("recovery", "L08-IAQ.CO2");
  const okRead = readScenarioHistory("recovery", "L08-IAQ.CO2", recoveredAt);

  assert.equal(isValidHistorianRead(gapRead, "L08-IAQ.CO2"), true);
  assert.equal(isValidHistorianRead(okRead, "L08-IAQ.CO2"), true);
  assert.equal(isValidHistorianRead(okRead, "IAQ-NW.CO2"), false);

  // Primitives, null, arrays, empty object
  for (const bad of [null, undefined, "ok", 42, [], {}]) {
    assert.equal(isValidHistorianRead(bad, "L08-IAQ.CO2"), false);
  }

  // Missing nested fields that would crash UI rendering
  const withoutSummary = { ...okRead, summary: undefined };
  const withoutArrivals = { ...okRead, arrivals: undefined };
  assert.equal(isValidHistorianRead(withoutSummary, "L08-IAQ.CO2"), false);
  assert.equal(isValidHistorianRead(withoutArrivals, "L08-IAQ.CO2"), false);

  // Tampered provenance / schema
  assert.equal(isValidHistorianRead({ ...okRead, provenance: "live-bms" }, "L08-IAQ.CO2"), false);
  assert.equal(isValidHistorianRead({ ...okRead, schema: "wrong.v1" }, "L08-IAQ.CO2"), false);

  // Missing/withheld state carrying numeric zero or accepted carrying null MUST fail closed
  assert.equal(
    isValidHistorianRead(
      { ...gapRead, current: { ...gapRead.current, state: "missing", value: 0 } },
      "L08-IAQ.CO2",
    ),
    false,
  );
  assert.equal(
    isValidHistorianRead(
      { ...okRead, current: { ...okRead.current, state: "accepted", value: null } },
      "L08-IAQ.CO2",
    ),
    false,
  );
  assert.equal(
    isValidHistorianRead(
      {
        ...gapRead,
        series: [{ ...gapRead.series[0], state: "missing", value: 0 }],
      },
      "L08-IAQ.CO2",
    ),
    false,
  );
});

test("isValidTransportEvaluation fails closed on malformed, mismatched or fake-ETA loopback payloads", async () => {
  const { evaluateChangiScenario, isValidTransportEvaluation } = await import(
    "../02_build/output/transport.ts"
  );
  const unconnected = evaluateChangiScenario("rail", "unconnected", "T3");
  const rehearsal = evaluateChangiScenario("rail", "fictional-rehearsal-complete", "T4");
  const cancelled = evaluateChangiScenario("rail", "rail-cancellation", "T3");
  const roadMissing = evaluateChangiScenario("road", "road-missing-segment", "T1");

  assert.equal(
    isValidTransportEvaluation(unconnected, { mode: "rail", scenarioId: "unconnected", terminal: "T3" }),
    true,
  );
  assert.equal(
    isValidTransportEvaluation(rehearsal, {
      mode: "rail",
      scenarioId: "fictional-rehearsal-complete",
      terminal: "T4",
    }),
    true,
  );
  assert.equal(
    isValidTransportEvaluation(roadMissing, {
      mode: "road",
      scenarioId: "road-missing-segment",
      terminal: "T1",
    }),
    true,
  );

  // Mismatched request/response identity
  assert.equal(
    isValidTransportEvaluation(unconnected, { mode: "road", scenarioId: "unconnected", terminal: "T3" }),
    false,
  );
  assert.equal(
    isValidTransportEvaluation(rehearsal, {
      mode: "rail",
      scenarioId: "fictional-rehearsal-complete",
      terminal: "T3",
    }),
    false,
  );

  // Missing suppressionReasons or mismatched leg count would crash UI or hide required legs
  assert.equal(isValidTransportEvaluation({ ...cancelled, suppressionReasons: undefined }), false);
  assert.equal(isValidTransportEvaluation({ ...cancelled, legs: cancelled.legs.slice(0, 2) }), false);

  // Honesty & safety guardrails
  assert.equal(isValidTransportEvaluation({ ...unconnected, liveFeedConnected: true }), false);
  assert.equal(isValidTransportEvaluation({ ...unconnected, isRealEta: true }), false);
  assert.equal(isValidTransportEvaluation({ ...unconnected, isObservedPosition: true }), false);
  assert.equal(isValidTransportEvaluation({ ...unconnected, isThroughTrain: true }), false);
  assert.equal(isValidTransportEvaluation({ ...unconnected, qualifiedForOperationalUse: true }), false);
  assert.equal(isValidTransportEvaluation({ ...unconnected, busExpansionDeferred: false }), false);
  assert.equal(isValidTransportEvaluation({ ...rehearsal, liveEtaMinutes: 48 }), false);

  // Suppressed gate leaking rehearsalMinutes or non-null duration on a cancelled leg MUST fail closed
  assert.equal(isValidTransportEvaluation({ ...cancelled, rehearsalMinutes: 45 }), false);
  assert.equal(
    isValidTransportEvaluation({
      ...cancelled,
      legs: cancelled.legs.map((l) => (l.status === "cancelled" ? { ...l, durationMinutes: 0 } : l)),
    }),
    false,
  );
});

test("isValidMaintenancePayload fails closed on non-objects, wrong provenance or write/dispatch flags", async () => {
  const { isValidMaintenancePayload, maintenanceSummary } = await import(
    "../02_build/output/investigation.ts"
  );
  const valid = maintenanceSummary();
  assert.equal(isValidMaintenancePayload(valid), true);

  for (const bad of [null, undefined, "ok", 123, [], {}]) {
    assert.equal(isValidMaintenancePayload(bad), false);
  }
  assert.equal(isValidMaintenancePayload({ ...valid, provenance: "live-cmms" }), false);
  assert.equal(isValidMaintenancePayload({ ...valid, readOnly: false }), false);
  assert.equal(isValidMaintenancePayload({ ...valid, autoDispatch: true }), false);
  assert.equal(isValidMaintenancePayload({ ...valid, acknowledgementEnabled: true }), false);
  assert.equal(
    isValidMaintenancePayload({
      ...valid,
      records: [{ ...valid.records[0], recordId: "WO-LIVE-001" }],
    }),
    false,
  );
});

test("Green Mark and Changi export validators enforce all honesty, boundary, UTC and suppressed-total invariants", async () => {
  const {
    buildGreenMarkExport,
    evaluateGreenMarkEvidence,
    greenMarkIndicators,
    greenMarkProbes,
    validateGreenMarkExport,
  } = await import("../02_build/output/green-mark.ts");
  const {
    buildChangiExport,
    changiScenarios,
    evaluateChangiScenario,
    validateChangiExport,
  } = await import("../02_build/output/transport.ts");

  // Every Green Mark indicator x probe combination builds a valid honest readiness pack
  for (const ind of greenMarkIndicators) {
    for (const probe of greenMarkProbes) {
      const pack = buildGreenMarkExport(evaluateGreenMarkEvidence(ind.id, probe.id));
      const check = validateGreenMarkExport(pack);
      assert.equal(check.valid, true, `${ind.id}/${probe.id} failed: ${check.errors.join("; ")}`);
    }
  }

  const gmPack = buildGreenMarkExport(evaluateGreenMarkEvidence("iaq", "synthetic-rehearsal"));
  assert.equal(
    validateGreenMarkExport({
      ...gmPack,
      scopedCoverage: { ...gmPack.scopedCoverage, wholeBuildingValid: true as unknown as false },
    }).valid,
    false,
  );
  assert.equal(validateGreenMarkExport({ ...gmPack, exportedAtUtc: "2026-12-14 09:00" }).valid, false);
  assert.equal(validateGreenMarkExport({ ...gmPack, metricChecks: [] }).valid, false);
  assert.equal(validateGreenMarkExport({ ...gmPack, rejectionReasons: [] }).valid, false);

  // Every Changi scenario builds a valid honest transport readiness pack
  for (const s of changiScenarios) {
    for (const mode of s.appliesTo) {
      const pack = buildChangiExport(evaluateChangiScenario(mode, s.id, "T4"));
      const check = validateChangiExport(pack);
      assert.equal(check.valid, true, `${mode}/${s.id} failed: ${check.errors.join("; ")}`);
    }
  }

  const cancelledPack = buildChangiExport(evaluateChangiScenario("rail", "rail-cancellation", "T3"));
  assert.equal(
    validateChangiExport({ ...cancelledPack, busExpansionDeferred: false as unknown as true }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...cancelledPack, exportedAtUtc: "not-canonical-utc" }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...cancelledPack, rehearsalMinutes: 42 }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...cancelledPack, legs: cancelledPack.legs.slice(0, 2) }).valid,
    false,
  );
});

test("Investigation, Cost, Point Schedule CSV, Simulation CSV and GeoJSON export contracts validate edge cases", async () => {
  const { investigateScenario, validateInvestigationReport } = await import(
    "../02_build/output/investigation.ts"
  );
  const { buildCostExport, validateCostExport } = await import("../02_build/output/cost.ts");
  const { formatPointScheduleCsv, pointList } = await import("../02_build/output/services.ts");
  const { cases, formatSimulationDayCsv, schedule, simulate, source } = await import(
    "../02_build/output/simulation.ts"
  );
  const { register } = await import("../02_build/output/register.ts");
  const { validateRegisterGeometry } = await import("../02_build/output/geometry-validation.ts");

  // 1. Investigation report export validation across all 7 simulation scenarios
  for (const scenario of Object.keys(cases) as (keyof typeof cases)[]) {
    const report = investigateScenario(scenario, 660, "SE");
    const check = validateInvestigationReport(report);
    assert.equal(check.valid, true, `${scenario}: ${check.errors.join("; ")}`);
  }
  const fanReport = investigateScenario("fan", 660, "SE");
  assert.equal(
    validateInvestigationReport({ ...fanReport, liveAlarmState: true as unknown as false }).valid,
    false,
  );
  assert.equal(
    validateInvestigationReport({ ...fanReport, autoDispatch: true as unknown as false }).valid,
    false,
  );
  assert.equal(
    validateInvestigationReport({
      ...fanReport,
      acknowledgementEnabled: true as unknown as false,
    }).valid,
    false,
  );
  assert.equal(validateInvestigationReport({ ...fanReport, findings: [] }).valid, false);
  assert.equal(
    validateInvestigationReport({
      ...fanReport,
      findings: [
        { ...fanReport.findings[0], independentOfAirflowArrows: false as unknown as true },
      ],
    }).valid,
    false,
  );

  // 2. Cost draft export preserves schema { currency: "SGD", unit: "cents", status: "draft", rows }
  const sampleRow = {
    id: "draft-1",
    asset: "L08-AHU",
    kind: "OPEX" as const,
    year: 2026,
    cents: 125000,
    description: "Filter inspection allowance",
  };
  const costPack = buildCostExport([sampleRow]);
  assert.deepEqual(costPack, {
    currency: "SGD",
    unit: "cents",
    status: "draft",
    rows: [sampleRow],
  });
  assert.equal(validateCostExport(costPack).valid, true);
  assert.equal(validateCostExport({ ...costPack, status: "approved" as unknown as "draft" }).valid, false);
  assert.equal(validateCostExport({ ...costPack, currency: "USD" as unknown as "SGD" }).valid, false);
  assert.equal(
    validateCostExport({
      ...costPack,
      rows: [{ ...sampleRow, asset: "L99-FAKE" }],
    }).valid,
    false,
  );

  // 3. Proposed Point Schedule CSV matches exact 45-point contract with zero telemetry columns
  const ptCsv = formatPointScheduleCsv();
  const ptLines = ptCsv.split("\r\n");
  assert.equal(ptLines.length, pointList().length + 1);
  assert.equal(ptLines[0], '"id","device","scope","label","role","unit","state"');
  for (const line of ptLines.slice(1)) {
    assert.ok(line.endsWith(',"Proposed"'), `Expected Proposed state in CSV row: ${line}`);
  }

  // 4. Simulation Day CSV exports 193 x 45 rows and never encodes missing/inactive as 0 or null
  const outageDay = simulate("outage");
  const simCsv = formatSimulationDayCsv(outageDay);
  const simLines = simCsv.split("\r\n");
  assert.equal(simLines.length, outageDay.length * schedule.length + 1);
  assert.equal(simLines[0], "source,scenario,seed,utc,sgt,point,role,unit,quality,value");
  let missingRows = 0;
  let inactiveRows = 0;
  for (const line of simLines.slice(1)) {
    assert.ok(line.startsWith(`"${source}","outage",`), `Unexpected prefix: ${line}`);
    if (line.includes(',"missing",')) {
      missingRows += 1;
      assert.ok(line.endsWith(',"missing",""'), `Missing row must serialize blank value: ${line}`);
    }
    if (line.includes(',"inactive",')) {
      inactiveRows += 1;
      assert.ok(line.endsWith(',"inactive",""'), `Inactive row must serialize blank value: ${line}`);
    }
  }
  assert.ok(missingRows > 0, "Outage CSV must contain missing rows");
  assert.ok(inactiveRows > 0, "Outage CSV must contain inactive rows");

  // 5. GeoJSON service register export contract
  assert.equal(register.type, "FeatureCollection");
  assert.equal(register.features.length, 41);
  assert.equal(validateRegisterGeometry(register).passed, true);
});

test("defaultPeerPoint avoids self-comparison and resolveInvestigationSelection normalizes deep-link params", async () => {
  const { defaultPeerPoint } = await import("../02_build/output/historian.ts");
  const { resolveInvestigationSelection } = await import("../02_build/output/investigation.ts");

  assert.equal(defaultPeerPoint("L08-IAQ.CO2"), "IAQ-NW.CO2");
  assert.equal(defaultPeerPoint("IAQ-NW.CO2"), "L08-IAQ.CO2");
  assert.equal(defaultPeerPoint("VAV-SE.FLOW"), "L08-IAQ.CO2");
  assert.notEqual(defaultPeerPoint("L08-IAQ.TEMP"), "L08-IAQ.TEMP");

  assert.deepEqual(resolveInvestigationSelection(undefined, undefined, undefined), {
    scenario: "fan",
    zone: "SE",
    minute: 660,
  });
  assert.deepEqual(resolveInvestigationSelection("outage", "NW", "390"), {
    scenario: "outage",
    zone: "NW",
    minute: 390,
  });
  assert.deepEqual(resolveInvestigationSelection("bogus", "ZZ", "99999"), {
    scenario: "fan",
    zone: "SE",
    minute: 660,
  });
});

test("isValidGreenMarkEvaluation fails closed on malformed, mismatched or certification-claiming loopback payloads", async () => {
  const {
    evaluateGreenMarkEvidence,
    greenMarkIndicators,
    greenMarkProbes,
    isValidGreenMarkEvaluation,
  } = await import("../02_build/output/green-mark.ts");

  for (const ind of greenMarkIndicators) {
    for (const probe of greenMarkProbes) {
      const ev = evaluateGreenMarkEvidence(ind.id, probe.id);
      assert.equal(
        isValidGreenMarkEvaluation(ev, { indicatorId: ind.id, probeId: probe.id }),
        true,
        `${ind.id}/${probe.id} should pass validation`,
      );
    }
  }

  const iaq = evaluateGreenMarkEvidence("iaq", "unconnected");
  const rehearsal = evaluateGreenMarkEvidence("eui", "synthetic-rehearsal");

  for (const bad of [null, undefined, "ok", 42, [], {}]) {
    assert.equal(isValidGreenMarkEvaluation(bad), false);
  }
  assert.equal(isValidGreenMarkEvaluation(iaq, { indicatorId: "eui", probeId: "unconnected" }), false);
  assert.equal(isValidGreenMarkEvaluation(iaq, { indicatorId: "iaq", probeId: "simulated-only" }), false);
  assert.equal(isValidGreenMarkEvaluation({ ...rehearsal, certificationClaim: true }), false);
  assert.equal(isValidGreenMarkEvaluation({ ...rehearsal, qualifiedForVerification: true }), false);
  assert.equal(isValidGreenMarkEvaluation({ ...rehearsal, provenance: "certified-report" }), false);
  assert.equal(
    isValidGreenMarkEvaluation({
      ...rehearsal,
      scopedCoverage: { ...rehearsal.scopedCoverage, wholeBuildingValid: true },
    }),
    false,
  );
  assert.equal(isValidGreenMarkEvaluation({ ...iaq, metricChecks: [] }), false);
  assert.equal(isValidGreenMarkEvaluation({ ...iaq, rejectionReasons: [] }), false);
  assert.equal(
    isValidGreenMarkEvaluation({
      ...iaq,
      metricChecks: [{ ...iaq.metricChecks[0], status: "verified-live" }],
    }),
    false,
  );
});

test("resolveSimulationSelection, clampPlanYear and assetLevelFor normalize deep-link and planner inputs safely", async () => {
  const { resolveSimulationSelection } = await import("../02_build/output/trends.ts");
  const { assetLevelFor, clampPlanYear } = await import("../02_build/output/cost.ts");

  assert.deepEqual(resolveSimulationSelection([]), {
    scenario: "reference",
    zoneId: "SE",
    minute: 660,
    metric: "temp",
  });
  assert.deepEqual(resolveSimulationSelection(["fan", "NW", "750", "flow"]), {
    scenario: "fan",
    zoneId: "NW",
    minute: 750,
    metric: "flow",
  });
  assert.deepEqual(resolveSimulationSelection(["invalid", "unknown", "663", "bogus"]), {
    scenario: "reference",
    zoneId: "SE",
    minute: 660,
    metric: "temp",
  });
  assert.deepEqual(resolveSimulationSelection(["outage", "SW", "1320", "cooling"]), {
    scenario: "outage",
    zoneId: "SW",
    minute: 1320,
    metric: "cooling",
  });

  assert.equal(clampPlanYear(1995), 2000);
  assert.equal(clampPlanYear(2026), 2026);
  assert.equal(clampPlanYear(2150), 2100);
  assert.equal(clampPlanYear(Number.NaN), 2026);

  assert.equal(assetLevelFor("L08-AHU"), 8);
  assert.equal(assetLevelFor("L08-AHU-N"), 8);
  assert.equal(assetLevelFor("L09-IAQ"), 9);
  assert.equal(assetLevelFor("L99-FAKE"), null);
});

test("isValidHistorianRead binds evaluatedAt clock, canonical UTC timestamps and summary/series parity", async () => {
  const { isValidHistorianRead, readScenarioHistory, historianScenarios } = await import(
    "../02_build/output/historian.ts"
  );

  const at = historianScenarios[0].defaultAt;
  const good = readScenarioHistory("recovery", "L08-IAQ.CO2", at);
  assert.equal(isValidHistorianRead(good, "L08-IAQ.CO2", at), true);

  // Wrong requested clock fails closed
  assert.equal(isValidHistorianRead(good, "L08-IAQ.CO2", at + 1000), false);
  // Mismatched evaluatedAtUtc fails closed
  assert.equal(
    isValidHistorianRead({ ...good, evaluatedAtUtc: "2000-01-01T00:00:00.000Z" }, "L08-IAQ.CO2", at),
    false,
  );
  // Negative or post-9999 evaluatedAt fails closed
  assert.equal(
    isValidHistorianRead({ ...good, evaluatedAt: -1000, evaluatedAtUtc: "1969-12-31T23:59:59.000Z" }),
    false,
  );
  // Summary/series count mismatch fails closed
  assert.equal(
    isValidHistorianRead({ ...good, summary: { ...good.summary, totalBuckets: good.series.length + 1 } }),
    false,
  );
  // Non-canonical bucket timestamp or out-of-range arrival receipt fails closed
  assert.equal(
    isValidHistorianRead({
      ...good,
      series: good.series.map((b, i) => (i === 0 ? { ...b, observedAt: "not-a-timestamp" } : b)),
    }),
    false,
  );
  assert.equal(
    isValidHistorianRead({
      ...good,
      arrivals: good.arrivals.map((a, i) => (i === 0 ? { ...a, receivedAt: -5 } : a)),
    }),
    false,
  );
});

test("frameIndexForMinute and safeSeriesBounds prevent out-of-bounds crashes and NaN SVG ranges", async () => {
  const { frameIndexForMinute, safeSeriesBounds } = await import("../02_build/output/trends.ts");

  // 193 frames (06:00..22:00 at 5-minute steps)
  assert.equal(frameIndexForMinute(360, 193), 0);
  assert.equal(frameIndexForMinute(660, 193), 60);
  assert.equal(frameIndexForMinute(1320, 193), 192);
  // Out-of-bounds, non-step and NaN minutes clamp safely
  assert.equal(frameIndexForMinute(0, 193), 0);
  assert.equal(frameIndexForMinute(9999, 193), 192);
  assert.equal(frameIndexForMinute(663, 193), 61);
  assert.equal(frameIndexForMinute(Number.NaN, 193), 0);

  // Empty or non-finite series values return safe finite SVG bounds
  assert.deepEqual(safeSeriesBounds([], 100), { lo: 0, hi: 100 });
  assert.deepEqual(safeSeriesBounds([Number.NaN, Number.POSITIVE_INFINITY], 1), { lo: 0, hi: 1 });
  assert.deepEqual(safeSeriesBounds([520, 740], 100), { lo: 500, hi: 800 });
  assert.deepEqual(safeSeriesBounds([24.2], 1), { lo: 24, hi: 25 });
});

test("buildBimGisSummary and isValidBimGisSummary validate loopback BIM/GIS summary and fail closed on tampering", async () => {
  const { buildBimGisSummary, isValidBimGisSummary } = await import("../02_build/output/ifc-crosswalk.ts");
  const summary = buildBimGisSummary();

  assert.equal(summary.schema, "newport.bim-gis-summary.v1");
  assert.equal(summary.provenance, "synthetic-study");
  assert.equal(isValidBimGisSummary(summary), true);

  for (const bad of [null, undefined, "ok", 123, [], {}]) {
    assert.equal(isValidBimGisSummary(bad), false);
  }
  assert.equal(isValidBimGisSummary({ ...summary, schema: "newport.bim-gis-summary.v2" }), false);
  assert.equal(isValidBimGisSummary({ ...summary, provenance: "surveyed-bim" }), false);
  assert.equal(
    isValidBimGisSummary({
      ...summary,
      geometry: { ...summary.geometry, passed: false },
    }),
    false,
  );
  assert.equal(
    isValidBimGisSummary({
      ...summary,
      geometry: { ...summary.geometry, mappedCount: 41 },
    }),
    false,
  );
  assert.equal(
    isValidBimGisSummary({
      ...summary,
      ifcCrosswalk: { ...summary.ifcCrosswalk, approvedPlacement: true },
    }),
    false,
  );
  assert.equal(
    isValidBimGisSummary({
      ...summary,
      ifcCrosswalk: {
        ...summary.ifcCrosswalk,
        entries: [
          {
            ...summary.ifcCrosswalk.entries[0],
            syntheticRef: "2O2Fr$t4X7Zf8NOew3FLOH",
          },
        ],
      },
    }),
    false,
  );
});

test("parseHashRoute safely decodes percent-encoded deep links and shouldPreserveScroll prevents intra-view jump scrolling", async () => {
  const { parseHashRoute, shouldPreserveScroll } = await import("../02_build/output/route.ts");

  assert.deepEqual(parseHashRoute("#review/assets/VAV%2DSE/SE/cooling"), {
    section: "review",
    floor: 0,
    sub: "assets",
    item: "VAV-SE",
    device: "SE",
    mode: "cooling",
  });
  assert.deepEqual(parseHashRoute("#review/historian/recovery/L08-IAQ%2ECO2/late"), {
    section: "review",
    floor: 0,
    sub: "historian",
    item: "recovery",
    device: "L08-IAQ.CO2",
    mode: "late",
  });
  assert.deepEqual(parseHashRoute("#site/device/L08%2DAHU"), {
    section: "site",
    floor: 0,
    sub: "device",
    item: "L08-AHU",
    device: undefined,
    mode: undefined,
  });
  // Malformed percent-encoding never throws URIError and falls back to raw segment
  const malformed = parseHashRoute("#review/assets/%ZZ/%E0%A4%A");
  assert.equal(malformed.section, "review");
  assert.equal(malformed.sub, "assets");
  assert.equal(malformed.item, "%ZZ");
  assert.equal(malformed.device, "%E0%A4%A");

  // Floor bounds & unknown section normalization
  assert.equal(parseHashRoute("#building/8/cooling/SE/L08-AHU").floor, 8);
  assert.equal(parseHashRoute("#building/45").floor, 45);
  assert.equal(parseHashRoute("#building/46").floor, 0);
  assert.equal(parseHashRoute("#building/0").floor, 0);
  assert.equal(parseHashRoute("#building/08").floor, 0);
  assert.equal(parseHashRoute("#unknown/foo").section, "building");
  assert.equal(parseHashRoute("").section, "building");

  // Scroll preservation rules
  assert.equal(shouldPreserveScroll("", "#building/8"), true);
  assert.equal(shouldPreserveScroll("#building/8", "#building/9"), true);
  assert.equal(shouldPreserveScroll("#site/1839626476/EW14", "#site/1839626476/EW16"), true);
  assert.equal(shouldPreserveScroll("#site", "#site/1839626476"), false);
  assert.equal(shouldPreserveScroll("#green/iaq/unconnected", "#green/eui/partial-coverage"), true);
  assert.equal(shouldPreserveScroll("#review/assets/L08-AHU", "#review/assets/VAV-SE"), true);
  assert.equal(shouldPreserveScroll("#systems/cooling/SE/L08-AHU", "#systems/cooling/NW/VAV-NW"), true);
  assert.equal(shouldPreserveScroll("#review/assets/L08-AHU", "#review/historian/recovery/L08-IAQ.CO2"), false);
  assert.equal(shouldPreserveScroll("#building", "#systems/cooling/SE"), false);
});

test("isValidHistorianRead deeply validates ageMs, mapping, quarantined parity, summary totals and bucket/arrival fields", async () => {
  const { isValidHistorianRead, readScenarioHistory, historianScenarios } = await import(
    "../02_build/output/historian.ts"
  );
  const recovery = historianScenarios.find((s) => s.id === "recovery");
  assert.ok(recovery);
  const at = recovery.checkpoints[recovery.checkpoints.length - 1].at;
  const good = readScenarioHistory("recovery", "L08-IAQ.CO2", at);
  assert.equal(isValidHistorianRead(good, "L08-IAQ.CO2", at), true);

  // Empty datasetRevision must fail closed
  assert.equal(isValidHistorianRead({ ...good, datasetRevision: "" }, "L08-IAQ.CO2", at), false);

  // Invalid current.ageMs must fail closed (prevents rendering "NaN s")
  assert.equal(
    isValidHistorianRead(
      { ...good, current: { ...good.current, ageMs: Number.NaN } },
      "L08-IAQ.CO2",
      at,
    ),
    false,
  );
  assert.equal(
    isValidHistorianRead(
      { ...good, current: { ...good.current, ageMs: -500 } },
      "L08-IAQ.CO2",
      at,
    ),
    false,
  );
  assert.equal(
    isValidHistorianRead(
      { ...good, current: { ...good.current, ageMs: "1000" as unknown as number } },
      "L08-IAQ.CO2",
      at,
    ),
    false,
  );

  // Missing or mismatched mapping on non-restricted read must fail closed
  assert.equal(isValidHistorianRead({ ...good, mapping: null }, "L08-IAQ.CO2", at), false);
  assert.equal(
    isValidHistorianRead(
      { ...good, mapping: good.mapping ? { ...good.mapping, unit: "degC" } : null },
      "L08-IAQ.CO2",
      at,
    ),
    false,
  );

  // Quarantined list parity with summary.quarantined must be enforced
  assert.equal(isValidHistorianRead({ ...good, quarantined: "none" }, "L08-IAQ.CO2", at), false);
  assert.equal(
    isValidHistorianRead(
      { ...good, quarantined: [{ receivedAt: at, reason: "tampered" }] },
      "L08-IAQ.CO2",
      at,
    ),
    false,
  );

  // Summary bucket state counts must sum to totalBuckets and match series
  assert.equal(
    isValidHistorianRead(
      { ...good, summary: { ...good.summary, accepted: good.summary.accepted + 1 } },
      "L08-IAQ.CO2",
      at,
    ),
    false,
  );

  // Bucket latestReceivedAt, late boolean, revisions non-empty positive ints must be enforced
  assert.equal(
    isValidHistorianRead(
      {
        ...good,
        series: [{ ...good.series[0], latestReceivedAt: good.series[0].receivedAt - 1 }, ...good.series.slice(1)],
      },
      "L08-IAQ.CO2",
      at,
    ),
    false,
  );
  assert.equal(
    isValidHistorianRead(
      {
        ...good,
        series: [{ ...good.series[0], late: "yes" as unknown as boolean }, ...good.series.slice(1)],
      },
      "L08-IAQ.CO2",
      at,
    ),
    false,
  );
  assert.equal(
    isValidHistorianRead(
      {
        ...good,
        series: [{ ...good.series[0], revisions: [] }, ...good.series.slice(1)],
      },
      "L08-IAQ.CO2",
      at,
    ),
    false,
  );

  // Unknown arrival outcome must fail closed
  assert.equal(
    isValidHistorianRead(
      {
        ...good,
        arrivals: [{ ...good.arrivals[0], outcome: "forged" as "good" }, ...good.arrivals.slice(1)],
      },
      "L08-IAQ.CO2",
      at,
    ),
    false,
  );
});

test("fetchLocalJson enforces Content-Type, redirect/cache flags, timeout abort, external abort and download filename safety", async () => {
  const mod = (await import("../02_build/output/local-fetch.ts")) as typeof import("../02_build/output/local-fetch.ts");
  const { fetchLocalJson, isAllowedJsonContentType, validateDownloadFilename } = mod;

  // Content-Type strict media-type parsing
  assert.equal(isAllowedJsonContentType("application/json"), true);
  assert.equal(isAllowedJsonContentType("application/json; charset=utf-8"), true);
  assert.equal(isAllowedJsonContentType("APPLICATION/JSON; charset=UTF-8"), true);
  assert.equal(isAllowedJsonContentType("application/geo+json; charset=utf-8", ["application/geo+json", "application/json"]), true);
  assert.equal(isAllowedJsonContentType("application/geo+json"), false);
  assert.equal(isAllowedJsonContentType("text/html; charset=utf-8"), false);
  assert.equal(isAllowedJsonContentType("text/plain"), false);
  assert.equal(isAllowedJsonContentType(null), false);

  // Successful JSON fetch passes redirect: "error" and cache: "no-store"
  let seenInit: RequestInit | undefined;
  const okData = await fetchLocalJson("/api/v1/green-mark/summary", {
    fetchFn: async (_input, init) => {
      seenInit = init;
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    },
  });
  assert.deepEqual(okData, { ok: true });
  assert.equal(seenInit?.redirect, "error");
  assert.equal(seenInit?.cache, "no-store");

  // 200 OK with text/html or text/plain (proxy/captive-portal page) MUST fail closed
  await assert.rejects(
    () =>
      fetchLocalJson("/api/v1/green-mark/summary", {
        fetchFn: async () =>
          new Response('{"ok":true}', {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          }),
      }),
    /content-type/i,
  );

  // Non-2xx status fails closed
  await assert.rejects(
    () =>
      fetchLocalJson("/api/v1/green-mark/summary", {
        fetchFn: async () =>
          new Response(JSON.stringify({ error: "not-found" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          }),
      }),
    /404/,
  );

  // Timeout aborts hung loopback fetch cleanly
  await assert.rejects(
    () =>
      fetchLocalJson("/api/v1/green-mark/summary", {
        timeoutMs: 25,
        fetchFn: (_input, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new Error("aborted-by-timeout")));
          }),
      }),
    /aborted-by-timeout/i,
  );

  // External AbortSignal cancels cleanly without leaking timer
  const ext = new AbortController();
  const pending = fetchLocalJson("/api/v1/green-mark/summary", {
    timeoutMs: 5000,
    signal: ext.signal,
    fetchFn: (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted-by-caller")));
      }),
  });
  ext.abort();
  await assert.rejects(() => pending, /aborted-by-caller/i);

  // Download filename validator rejects path traversal, slashes, control chars and blanks
  assert.equal(validateDownloadFilename("newport-l08-proposed.geojson"), true);
  assert.equal(validateDownloadFilename("Newport-L08-proposed-points.csv"), true);
  for (const bad of ["", "   ", "../evil.json", "sub/file.json", "sub\\file.json", "a\x00b.json", "CON.json", "."]) {
    assert.equal(validateDownloadFilename(bad), false, `Expected invalid filename: ${JSON.stringify(bad)}`);
  }
});

test("parseNoteBlocks parses bundled evidence notes safely, handles malformed tables/duplicate keys, and route normalizes #systems/layer/zone/3d", async () => {
  const { readFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { parseNoteBlocks, clampReplayAge } = (await import(
    "../02_build/output/note.ts"
  )) as typeof import("../02_build/output/note.ts");
  const { parseHashRoute } = await import("../02_build/output/route.ts");

  // 1. All three bundled evidence markdown files parse with zero dropped headers/tables
  for (const [file, expectedTables, expectedRows] of [
    ["01_evidence/output/live-data.md", 0, 0],
    ["01_evidence/output/green-mark-evidence.md", 2, 10],
    ["01_evidence/output/lta-changi.md", 0, 0],
  ] as const) {
    const raw = await readFile(resolve(process.cwd(), file), "utf8");
    const blocks = parseNoteBlocks(raw);
    assert.equal(blocks.some((b) => b.kind === "h1"), true, `${file} must parse at least one h1`);
    assert.equal(blocks.some((b) => b.kind === "h2"), true, `${file} must parse at least one h2`);
    assert.equal(blocks.some((b) => b.kind === "p"), true, `${file} must parse prose paragraphs`);
    const tables = blocks.filter((b) => b.kind === "table");
    assert.equal(tables.length, expectedTables, `${file} expected ${expectedTables} tables`);
    const totalRows = tables.reduce((sum, t) => sum + t.rows.length, 0);
    assert.equal(totalRows, expectedRows, `${file} expected ${expectedRows} table rows`);
    for (const table of tables) {
      assert.ok(table.label.length > 0, `${file} table must have non-empty accessible label`);
      for (const row of table.rows) {
        assert.equal(
          row.cells.length + 1,
          table.headers.length,
          `${file} table row cell count must match headers`,
        );
      }
    }
  }

  // 2. Malformed pipe line, missing trailing pipe, uneven row widths and h3 headings never throw
  const edge = [
    "# Title",
    "",
    "### Sub-heading",
    "",
    "| Not a real table without separator",
    "",
    "## Comparison",
    "",
    "| Metric | Col A | Col B",
    "| --- | --- | ---",
    "| Short row | only-one",
    "| Extra row | one | two | overflow",
    "| Short row | duplicate-label | second",
  ].join("\n");
  const parsedEdge = parseNoteBlocks(edge);
  assert.equal(parsedEdge[0]?.kind, "h1");
  assert.equal(parsedEdge[1]?.kind, "h3");
  assert.equal(parsedEdge[2]?.kind, "p");
  assert.equal(parsedEdge[3]?.kind, "h2");
  assert.equal(parsedEdge[4]?.kind, "table");
  if (parsedEdge[4]?.kind === "table") {
    assert.equal(parsedEdge[4].label, "Comparison");
    assert.deepEqual(
      parsedEdge[4].headers.map((h) => h.label),
      ["Metric", "Col A", "Col B"],
    );
    assert.equal(parsedEdge[4].rows.length, 3);
    assert.equal(parsedEdge[4].rows[0].label, "Short row");
    assert.deepEqual(
      parsedEdge[4].rows[0].cells.map((c) => c.value),
      ["only-one", ""],
    );
    assert.equal(parsedEdge[4].rows[1].label, "Extra row");
    assert.deepEqual(
      parsedEdge[4].rows[1].cells.map((c) => c.value),
      ["one", "two"],
    );
    assert.equal(parsedEdge[4].rows[2].label, "Short row");
    assert.notEqual(parsedEdge[4].rows[0].id, parsedEdge[4].rows[2].id);
    assert.deepEqual(
      parsedEdge[4].rows[2].cells.map((c) => c.value),
      ["duplicate-label", "second"],
    );
  }

  // 3. Replay age clamping fails closed on NaN/Infinity/out-of-range
  assert.equal(clampReplayAge(59), 59);
  assert.equal(clampReplayAge(-10), 0);
  assert.equal(clampReplayAge(999), 120);
  assert.equal(clampReplayAge(Number.NaN), 0);
  assert.equal(clampReplayAge(Number.POSITIVE_INFINITY), 0);

  // 4. Clean 4-segment #systems/<layer>/<zone>/3d normalizes to cutaway mode while preserving legacy //3d
  const clean3d = parseHashRoute("#systems/cooling/SE/3d");
  assert.equal(clean3d.section, "systems");
  assert.equal(clean3d.sub, "cooling");
  assert.equal(clean3d.item, "SE");
  assert.equal(clean3d.device, undefined);
  assert.equal(clean3d.mode, "3d");

  const legacy3d = parseHashRoute("#systems/cooling/SE//3d");
  assert.equal(legacy3d.section, "systems");
  assert.equal(legacy3d.mode, "3d");

  const device3d = parseHashRoute("#systems/cooling/SE/L08-AHU/3d");
  assert.equal(device3d.device, "L08-AHU");
  assert.equal(device3d.mode, "3d");
});

test("Green Mark, Transport and Maintenance validators enforce deep route, schema, breakdown, UTC, count and summary invariants", async () => {
  const {
    buildGreenMarkExport,
    evaluateGreenMarkEvidence,
    isValidGreenMarkEvaluation,
    validateGreenMarkExport,
  } = await import("../02_build/output/green-mark.ts");
  const {
    buildChangiExport,
    evaluateChangiScenario,
    isValidTransportEvaluation,
    validateChangiExport,
  } = await import("../02_build/output/transport.ts");
  const {
    defaultMaintenanceHistory,
    isValidMaintenancePayload,
    maintenanceSummary,
    validateMaintenanceHistory,
  } = await import("../02_build/output/investigation.ts");

  // 1. Green Mark deep validation
  const gmValid = evaluateGreenMarkEvidence("iaq", "unconnected");
  assert.equal(isValidGreenMarkEvaluation(gmValid, { indicatorId: "iaq", probeId: "unconnected" }), true);

  const gmBadLayer = structuredClone(gmValid);
  (gmBadLayer.indicator.primaryRoute as { layer: string }).layer = "javascript:alert(1)";
  assert.equal(isValidGreenMarkEvaluation(gmBadLayer), false);

  const gmBadZone = structuredClone(gmValid);
  (gmBadZone.indicator.primaryRoute as { zone: string }).zone = "XX";
  assert.equal(isValidGreenMarkEvaluation(gmBadZone), false);

  const gmBadDevice = structuredClone(gmValid);
  (gmBadDevice.indicator.primaryRoute as { deviceId: string }).deviceId = "../../etc";
  assert.equal(isValidGreenMarkEvaluation(gmBadDevice), false);

  assert.equal(isValidGreenMarkEvaluation({ ...gmValid, schemaValid: true }), false);
  const gmRehearsal = evaluateGreenMarkEvidence("iaq", "synthetic-rehearsal");
  assert.equal(isValidGreenMarkEvaluation({ ...gmRehearsal, schemaValid: false }), false);
  assert.equal(
    isValidGreenMarkEvaluation({ ...gmValid, metricChecks: gmValid.metricChecks.slice(0, 1) }),
    false,
  );
  const gmBadReqMetrics = structuredClone(gmValid);
  (gmBadReqMetrics.indicator as unknown as { requiredMetrics: unknown[] }).requiredMetrics = [null];
  assert.equal(isValidGreenMarkEvaluation(gmBadReqMetrics), false);

  const gmExport = buildGreenMarkExport(gmValid, "2026-12-15T12:00:00.000Z");
  assert.equal(validateGreenMarkExport(gmExport).valid, true);
  assert.equal(
    validateGreenMarkExport({ ...gmExport, probeId: "unknown" as typeof gmExport.probeId }).valid,
    false,
  );
  assert.equal(
    validateGreenMarkExport({
      ...gmExport,
      evaluationStatus: "certified" as typeof gmExport.evaluationStatus,
    }).valid,
    false,
  );
  assert.equal(validateGreenMarkExport({ ...gmExport, rejectionReasons: ["   "] }).valid, false);
  assert.equal(
    validateGreenMarkExport({
      ...gmExport,
      metricChecks: [null as unknown as (typeof gmExport.metricChecks)[number]],
    }).valid,
    false,
  );

  // 2. Changi Transport deep validation
  const trvValid = evaluateChangiScenario("rail", "fictional-rehearsal-complete", "T3");
  assert.equal(
    isValidTransportEvaluation(trvValid, {
      mode: "rail",
      scenarioId: "fictional-rehearsal-complete",
      terminal: "T3",
    }),
    true,
  );
  assert.equal(isValidTransportEvaluation({ ...trvValid, evaluatedAtUtc: "not-a-timestamp" }), false);
  assert.equal(isValidTransportEvaluation({ ...trvValid, suppressionReasons: [] }), false);
  assert.equal(isValidTransportEvaluation({ ...trvValid, suppressionReasons: ["  "] }), false);
  assert.equal(isValidTransportEvaluation({ ...trvValid, breakdown: {} }), false);
  assert.equal(isValidTransportEvaluation({ ...trvValid, rehearsalMinutes: -5 }), false);
  assert.equal(isValidTransportEvaluation({ ...trvValid, passedLegCount: 1 }), false);

  const trvNegLeg = structuredClone(trvValid);
  (trvNegLeg.legs[0] as { durationMinutes: number }).durationMinutes = -2;
  assert.equal(isValidTransportEvaluation(trvNegLeg), false);

  const trvBadAge = structuredClone(trvValid);
  (trvBadAge.legs[0] as { ageSeconds: number }).ageSeconds = -1;
  assert.equal(isValidTransportEvaluation(trvBadAge), false);

  const trvBadMaxAge = structuredClone(trvValid);
  (trvBadMaxAge.legs[0] as { maxAgeSeconds: number }).maxAgeSeconds = 0;
  assert.equal(isValidTransportEvaluation(trvBadMaxAge), false);

  const trvBadObsUtc = structuredClone(trvValid);
  (trvBadObsUtc.legs[0] as { observedAtUtc: string }).observedAtUtc = "yesterday";
  assert.equal(isValidTransportEvaluation(trvBadObsUtc), false);

  const trvExport = buildChangiExport(trvValid, "2026-12-15T12:00:00.000Z");
  assert.equal(validateChangiExport(trvExport).valid, true);
  assert.equal(
    validateChangiExport({ ...trvExport, mode: "bus" as typeof trvExport.mode }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...trvExport, terminal: "T9" as typeof trvExport.terminal }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...trvExport, status: "live-ok" as typeof trvExport.status }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...trvExport, evaluatedAtUtc: "invalid" }).valid,
    false,
  );

  // 3. Maintenance history summary & payload parity validation
  const badSummaryRec = { ...defaultMaintenanceHistory[0], summary: "   " };
  assert.equal(validateMaintenanceHistory([badSummaryRec]).valid, false);
  const maintPayload = maintenanceSummary();
  assert.equal(isValidMaintenancePayload(maintPayload), true);
  assert.equal(isValidMaintenancePayload({ ...maintPayload, valid: false }), false);
  assert.equal(isValidMaintenancePayload({ ...maintPayload, count: maintPayload.count + 1 }), false);
});

test("fetchLocalJson enforces same-origin relative URLs and finite timeout bounds, and validateDownloadFilename rejects hidden dotfiles", async () => {
  const { fetchLocalJson, validateDownloadFilename } = await import(
    "../02_build/output/local-fetch.ts"
  );

  // 1. Reject external, protocol-relative, backslash-relative, and blank URLs without invoking fetchFn
  let calls = 0;
  const spyFetch: typeof fetch = async () => {
    calls += 1;
    return new Response("{}", {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  for (const badUrl of [
    "",
    "https://example.com/api/v1/services.geojson",
    "http://127.0.0.1:8080/api/v1/services.geojson",
    "//example.com/api/v1/services.geojson",
    "/\\example.com/api",
    "api/v1/services.geojson",
  ]) {
    await assert.rejects(() => fetchLocalJson(badUrl, { fetchFn: spyFetch }), /same-origin/i);
  }
  assert.equal(calls, 0);

  // 2. Non-finite or non-positive timeoutMs falls back safely instead of aborting immediately
  for (const badTimeout of [Number.NaN, Number.POSITIVE_INFINITY, -100, 0]) {
    const res = await fetchLocalJson("/api/v1/services.geojson", {
      timeoutMs: badTimeout,
      fetchFn: async (_input, init) => {
        await new Promise((r) => setTimeout(r, 15));
        assert.equal(init?.signal?.aborted, false);
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    });
    assert.deepEqual(res, { ok: true });
  }

  // 3. Reject hidden dotfiles in validateDownloadFilename
  for (const hidden of [".env", ".hidden.json", ".bashrc"]) {
    assert.equal(validateDownloadFilename(hidden), false, `Expected hidden dotfile rejected: ${hidden}`);
  }

  // 4. Reject URL fragments, control chars and raw whitespace in fetchLocalJson without invoking fetchFn
  let extraCalls = 0;
  const spyExtra: typeof fetch = async () => {
    extraCalls += 1;
    return new Response("{}", {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  for (const badTarget of [
    "/api/v1/services.geojson#frag",
    "/api/v1/services.geojson\r\nX-Injected: 1",
    "/api/v1/services.geojson\x00",
    "/api/v1/services.geojson?x=a b",
    "/api/v1/services.geojson\t",
  ]) {
    await assert.rejects(
      () => fetchLocalJson(badTarget, { fetchFn: spyExtra }),
      /same-origin|invalid|target/i,
      `Expected fetchLocalJson to reject ${JSON.stringify(badTarget)}`,
    );
  }
  assert.equal(extraCalls, 0);
});

test("Green Mark, Changi Transport and Investigation validators enforce canonical layer/links, cross-mode/provenance/arithmetic parity, and report bounds", async () => {
  const {
    buildGreenMarkExport,
    evaluateGreenMarkEvidence,
    isValidGreenMarkEvaluation,
    validateGreenMarkExport,
  } = await import("../02_build/output/green-mark.ts");
  const {
    buildChangiExport,
    evaluateChangiScenario,
    isValidTransportEvaluation,
    validateChangiExport,
  } = await import("../02_build/output/transport.ts");
  const { investigateScenario, validateInvestigationReport } = await import(
    "../02_build/output/investigation.ts"
  );

  // 1. Green Mark evaluation & export canonical layer, candidateScope, linked IDs and full export parity
  const gmIaq = evaluateGreenMarkEvidence("iaq", "unconnected");
  const gmRenewable = evaluateGreenMarkEvidence("renewable", "unconnected");
  assert.equal(isValidGreenMarkEvaluation(gmIaq), true);
  assert.equal(isValidGreenMarkEvaluation(gmRenewable), true);

  const gmWrongLayer = structuredClone(gmIaq);
  (gmWrongLayer.indicator as { layer: string }).layer = "Managerial";
  assert.equal(isValidGreenMarkEvaluation(gmWrongLayer), false);

  const gmBlankScope = structuredClone(gmIaq);
  (gmBlankScope.indicator as { candidateScope: string }).candidateScope = "   ";
  assert.equal(isValidGreenMarkEvaluation(gmBlankScope), false);

  const gmBadLinkedDev = structuredClone(gmIaq);
  (gmBadLinkedDev.indicator as unknown as { linkedDeviceIds: string[] }).linkedDeviceIds = [
    "UNKNOWN-DEV",
  ];
  assert.equal(isValidGreenMarkEvaluation(gmBadLinkedDev), false);

  const gmEmptyLinkedDev = structuredClone(gmIaq);
  (gmEmptyLinkedDev.indicator as unknown as { linkedDeviceIds: string[] }).linkedDeviceIds = [];
  assert.equal(isValidGreenMarkEvaluation(gmEmptyLinkedDev), false);

  const gmBlankLinkedPt = structuredClone(gmIaq);
  (gmBlankLinkedPt.indicator as unknown as { linkedPointIds: string[] }).linkedPointIds = ["  "];
  assert.equal(isValidGreenMarkEvaluation(gmBlankLinkedPt), false);

  const gmExport = buildGreenMarkExport(gmIaq, "2026-12-16T03:00:00.000Z");
  const gmRenExport = buildGreenMarkExport(gmRenewable, "2026-12-16T03:00:00.000Z");
  assert.equal(validateGreenMarkExport(gmExport).valid, true);
  assert.equal(validateGreenMarkExport(gmRenExport).valid, true);
  assert.equal(validateGreenMarkExport({ ...gmExport, layer: "Managerial" }).valid, false);
  assert.equal(
    validateGreenMarkExport({ ...gmExport, metricChecks: gmExport.metricChecks.slice(0, 1) }).valid,
    false,
  );
  assert.equal(validateGreenMarkExport({ ...gmExport, indicatorName: "  " }).valid, false);
  assert.equal(validateGreenMarkExport({ ...gmExport, proposedSources: [] }).valid, false);
  assert.equal(validateGreenMarkExport({ ...gmExport, linkedDeviceIds: ["FAKE-DEV"] }).valid, false);
  assert.equal(validateGreenMarkExport({ ...gmExport, linkedPointIds: [" "] }).valid, false);

  // 2. Changi Transport evaluation & export cross-mode, provenance, breakdown arithmetic and leg checks
  const trvValid = evaluateChangiScenario("rail", "fictional-rehearsal-complete", "T3");
  assert.equal(isValidTransportEvaluation(trvValid), true);

  const trvCrossMode = evaluateChangiScenario("rail", "rail-cancellation", "T3");
  assert.equal(isValidTransportEvaluation({ ...trvCrossMode, mode: "road" }), false);
  assert.equal(
    isValidTransportEvaluation({ ...trvValid, provenance: "live-lta-datamall" }),
    false,
  );
  assert.equal(isValidTransportEvaluation({ ...trvValid, scenarioLabel: "   " }), false);
  assert.equal(
    isValidTransportEvaluation({
      ...trvValid,
      rehearsalMinutes: (trvValid.rehearsalMinutes ?? 0) + 15,
    }),
    false,
  );
  const trvBadReceived = structuredClone(trvValid);
  (trvBadReceived.legs[0] as { receivedAtUtc: string }).receivedAtUtc = "yesterday";
  assert.equal(isValidTransportEvaluation(trvBadReceived), false);

  const trvExport = buildChangiExport(trvValid, "2026-12-16T03:00:00.000Z");
  assert.equal(validateChangiExport(trvExport).valid, true);
  const trvCancelExport = buildChangiExport(trvCrossMode, "2026-12-16T03:00:00.000Z");
  assert.equal(validateChangiExport({ ...trvCancelExport, mode: "road" }).valid, false);
  assert.equal(validateChangiExport({ ...trvExport, suppressionReasons: ["  "] }).valid, false);
  assert.equal(
    validateChangiExport({
      ...trvExport,
      rehearsalMinutes: (trvExport.rehearsalMinutes ?? 0) + 10,
    }).valid,
    false,
  );
  const trvBadExportLeg = structuredClone(trvExport);
  (trvBadExportLeg.legs[0] as { durationMinutes: number }).durationMinutes = -3;
  assert.equal(validateChangiExport(trvBadExportLeg).valid, false);
  assert.equal(validateChangiExport({ ...trvExport, passedLegCount: 1 }).valid, false);

  // 3. Investigation report scenario, zone, minute and finding field validation
  const invReport = investigateScenario("fan", 660, "SE");
  assert.equal(validateInvestigationReport(invReport).valid, true);
  assert.equal(
    validateInvestigationReport({ ...invReport, scenario: "unknown" as typeof invReport.scenario })
      .valid,
    false,
  );
  assert.equal(
    validateInvestigationReport({ ...invReport, focusZone: "XX" as typeof invReport.focusZone })
      .valid,
    false,
  );
  assert.equal(validateInvestigationReport({ ...invReport, minute: -10 }).valid, false);
  assert.equal(validateInvestigationReport({ ...invReport, minute: 9999 }).valid, false);
  const invBadFinding = structuredClone(invReport);
  (invBadFinding.findings[0] as { provenance: string }).provenance = "live-bms";
  assert.equal(validateInvestigationReport(invBadFinding).valid, false);
  const invBlankTitle = structuredClone(invReport);
  (invBlankTitle.findings[0] as { title: string }).title = "  ";
  assert.equal(validateInvestigationReport(invBlankTitle).valid, false);
});

test("validateCrosswalkEntries and isValidBimGisSummary fail closed on null entries, duplicate cross-device syntheticRef, and tampered crosswalk swaps", async () => {
  const {
    buildBimGisSummary,
    defaultIfcCrosswalk,
    isValidBimGisSummary,
    syntheticConflictEntries,
    validateCrosswalkEntries,
  } = await import("../02_build/output/ifc-crosswalk.ts");

  // Canonical and conflict fixtures remain valid
  assert.equal(validateCrosswalkEntries(defaultIfcCrosswalk).valid, true);
  assert.equal(validateCrosswalkEntries(syntheticConflictEntries).valid, true);

  // Null / non-object / non-array inputs must fail closed without throwing TypeError
  assert.equal(
    validateCrosswalkEntries(null as unknown as typeof defaultIfcCrosswalk).valid,
    false,
  );
  assert.equal(
    validateCrosswalkEntries([null as unknown as (typeof defaultIfcCrosswalk)[number]]).valid,
    false,
  );

  // Duplicate syntheticRef shared across two distinct devices must be rejected
  const dupRefEntries = [
    ...defaultIfcCrosswalk,
    {
      ...defaultIfcCrosswalk[0],
      deviceId: "DIF-SE",
      // intentionally reuses defaultIfcCrosswalk[0].syntheticRef on a different device
    },
  ];
  assert.equal(validateCrosswalkEntries(dupRefEntries).valid, false);

  // isValidBimGisSummary must reject forged device swaps / mutated propertySet / mutated expectedProperties
  const summary = buildBimGisSummary();
  assert.equal(isValidBimGisSummary(summary), true);

  // Swap canonical L08-AHU entry for a fabricated valid entry on DIF-SE (keeps mappedCount=8, absentCount=33!)
  const swapped = {
    ...summary,
    ifcCrosswalk: {
      ...summary.ifcCrosswalk,
      entries: summary.ifcCrosswalk.entries.map((entry, idx) =>
        idx === 0
          ? {
              ...entry,
              deviceId: "DIF-SE",
              syntheticRef: "SYNTHETIC-IFC-L08-DIF-SE-999",
            }
          : entry,
      ),
    },
  };
  assert.equal(isValidBimGisSummary(swapped), false);

  // Mutate propertySet on canonical entry
  const mutatedPset = {
    ...summary,
    ifcCrosswalk: {
      ...summary.ifcCrosswalk,
      entries: summary.ifcCrosswalk.entries.map((entry, idx) =>
        idx === 0 ? { ...entry, propertySet: "Pset_TamperedCommon" } : entry,
      ),
    },
  };
  assert.equal(isValidBimGisSummary(mutatedPset), false);

  // Mutate expectedProperties on canonical entry
  const mutatedProps = {
    ...summary,
    ifcCrosswalk: {
      ...summary.ifcCrosswalk,
      entries: summary.ifcCrosswalk.entries.map((entry, idx) =>
        idx === 0 ? { ...entry, expectedProperties: ["TamperedProperty"] } : entry,
      ),
    },
  };
  assert.equal(isValidBimGisSummary(mutatedProps), false);
});

test("Cost, Green Mark, Changi Transport and Investigation validators fail closed on null/non-object inputs, control chars, and deep coverage/clock/device parity", async () => {
  const { buildCostExport, validateCostExport, validated } = await import(
    "../02_build/output/cost.ts"
  );
  const { buildGreenMarkExport, evaluateGreenMarkEvidence, validateGreenMarkExport } = await import(
    "../02_build/output/green-mark.ts"
  );
  const { buildChangiExport, evaluateChangiScenario, validateChangiExport } = await import(
    "../02_build/output/transport.ts"
  );
  const {
    investigateScenario,
    validateInvestigationReport,
    validateMaintenanceHistory,
  } = await import("../02_build/output/investigation.ts");

  // 1. Cost draft control-char guard & validateCostExport null/extra-key fail-closed safety
  assert.throws(
    () =>
      validated([
        {
          id: "draft-1",
          asset: "L08-AHU",
          description: "Filter\x00replacement",
          cents: 12000,
          year: 2026,
          kind: "OPEX",
        },
      ]),
    /Invalid plan entry/,
  );
  assert.throws(
    () =>
      validated([
        {
          id: "draft\t1",
          asset: "L08-AHU",
          description: "Filter replacement",
          cents: 12000,
          year: 2026,
          kind: "OPEX",
        },
      ]),
    /Invalid plan entry/,
  );
  const goodCost = buildCostExport([
    {
      id: "draft-1",
      asset: "L08-AHU",
      description: "Filter replacement",
      cents: 12000,
      year: 2026,
      kind: "OPEX",
    },
  ]);
  assert.equal(validateCostExport(goodCost).valid, true);
  for (const bad of [null, undefined, "bad", 42, []]) {
    assert.equal(
      validateCostExport(bad as unknown as typeof goodCost).valid,
      false,
    );
  }
  assert.equal(
    validateCostExport({ ...goodCost, approved: true } as unknown as typeof goodCost).valid,
    false,
  );

  // 2. Green Mark export null-safety and deep scopedCoverage parity
  const gmExport = buildGreenMarkExport(
    evaluateGreenMarkEvidence("iaq", "unconnected"),
    "2026-12-16T07:00:00.000Z",
  );
  assert.equal(validateGreenMarkExport(gmExport).valid, true);
  for (const bad of [null, undefined, "bad", []]) {
    assert.equal(
      validateGreenMarkExport(bad as unknown as typeof gmExport).valid,
      false,
    );
  }
  assert.equal(
    validateGreenMarkExport({
      ...gmExport,
      scopedCoverage: { ...gmExport.scopedCoverage, scopeLabel: "   " },
    }).valid,
    false,
  );
  assert.equal(
    validateGreenMarkExport({
      ...gmExport,
      scopedCoverage: { ...gmExport.scopedCoverage, coverageRatio: "" },
    }).valid,
    false,
  );
  assert.equal(
    validateGreenMarkExport({
      ...gmExport,
      scopedCoverage: {
        ...gmExport.scopedCoverage,
        coveredMetrics: [42 as unknown as string],
      },
    }).valid,
    false,
  );

  // 3. Changi Transport export null-safety and badgeText / evaluatedAtSgt / requiredLegCount parity
  const trvExport = buildChangiExport(
    evaluateChangiScenario("rail", "unconnected", "T3"),
    "2026-12-16T07:00:00.000Z",
  );
  assert.equal(validateChangiExport(trvExport).valid, true);
  for (const bad of [null, undefined, "bad", []]) {
    assert.equal(
      validateChangiExport(bad as unknown as typeof trvExport).valid,
      false,
    );
  }
  assert.equal(
    validateChangiExport({ ...trvExport, badgeText: "   " }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...trvExport, evaluatedAtSgt: "" }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...trvExport, requiredLegCount: 0, legs: [] }).valid,
    false,
  );

  // 4. Investigation report & maintenance history null-safety + clock/device/zone parity
  assert.equal(
    validateMaintenanceHistory(null as unknown as []).valid,
    false,
  );
  const invReport = investigateScenario("fan", 660, "SE");
  assert.equal(validateInvestigationReport(invReport).valid, true);
  for (const bad of [null, undefined, "bad", []]) {
    assert.equal(
      validateInvestigationReport(bad as unknown as typeof invReport).valid,
      false,
    );
  }
  assert.equal(
    validateInvestigationReport({ ...invReport, sgt: "23:59" }).valid,
    false,
  );
  const invNullFinding = {
    ...invReport,
    findings: [null as unknown as (typeof invReport.findings)[number]],
  };
  assert.equal(validateInvestigationReport(invNullFinding).valid, false);
  const invBadDevice = {
    ...invReport,
    findings: invReport.findings.map((f, idx) =>
      idx === 0 ? { ...f, primaryDeviceId: "FAKE-DEV" } : f,
    ),
  };
  assert.equal(validateInvestigationReport(invBadDevice).valid, false);
  const invBadZone = {
    ...invReport,
    findings: invReport.findings.map((f, idx) =>
      idx === 0
        ? { ...f, affectedZones: ["ZZ" as (typeof f.affectedZones)[number]] }
        : f,
    ),
  };
  assert.equal(validateInvestigationReport(invBadZone).valid, false);
});

test("fetchLocalJson rejects embedded backslashes in URLs and malformed options objects without calling fetchFn", async () => {
  const { fetchLocalJson } = await import("../02_build/output/local-fetch.ts");
  let called = 0;
  const stubFetch = (async () => {
    called += 1;
    return new Response("{}", { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;

  for (const badUrl of ["/api\\v1/services.geojson", "/api/v1/..\\services.geojson", "/api/v1/services?a=\\b"]) {
    await assert.rejects(
      () => fetchLocalJson(badUrl, { fetchFn: stubFetch }),
      /same-origin relative path/i,
    );
  }
  assert.equal(called, 0);

  for (const badOpts of [null, "bad", 42, []]) {
    await assert.rejects(
      () => fetchLocalJson("/api/v1/services.geojson", badOpts as unknown as Record<string, unknown>),
      /Invalid fetch options/i,
    );
  }
});

test("parseNoteBlocks parses numbered step blocks in live-data.md as semantic ordered lists and handles non-string input safely", async () => {
  const { readFile } = await import("node:fs/promises");
  const { resolve } = await import("node:path");
  const { parseNoteBlocks } = await import("../02_build/output/note.ts");

  const raw = await readFile(resolve(process.cwd(), "01_evidence/output/live-data.md"), "utf8");
  const blocks = parseNoteBlocks(raw);
  const lists = blocks.filter((b) => b.kind === "ol");
  assert.equal(lists.length, 1, "Expected 1 semantic ordered list in live-data.md");
  const ol = lists[0];
  if (ol && ol.kind === "ol") {
    assert.equal(ol.items.length, 5);
    assert.match(ol.items[0].text, /^Owner and BMS operator:/);
    assert.match(ol.items[4].text, /^Building \(future\):/);
    assert.equal(new Set(ol.items.map((i) => i.id)).size, 5);
  }

  // Mixed numbered + unnumbered paragraph remains a plain paragraph rather than dropping lines
  const mixed = parseNoteBlocks("1. First item\nUnnumbered continuation line");
  assert.equal(mixed.length, 1);
  assert.equal(mixed[0]?.kind, "p");

  // Non-string input fails safely to empty array
  assert.deepEqual(parseNoteBlocks(null as unknown as string), []);
  assert.deepEqual(parseNoteBlocks(undefined as unknown as string), []);
});

test("display and trendLine fail closed cleanly on missing points, non-finite values, and non-finite SVG coordinates", async () => {
  const { simulate } = await import("../02_build/output/simulation.ts");
  const { display, trendLine } = await import("../02_build/output/trends.ts");

  const day = simulate("reference");
  const sampleFrame = day[0];
  assert.equal(display(sampleFrame, "UNKNOWN.POINT"), "Missing");

  const nanFrame: typeof sampleFrame = {
    ...sampleFrame,
    points: {
      ...sampleFrame.points,
      "L08-IAQ.CO2": { value: Number.NaN, quality: "simulated" },
    },
  };
  assert.equal(display(nanFrame, "L08-IAQ.CO2"), "Missing");

  const infFrame: typeof sampleFrame = {
    ...sampleFrame,
    points: {
      ...sampleFrame.points,
      "L08-IAQ.CO2": { value: Number.POSITIVE_INFINITY, quality: "simulated" },
    },
  };
  assert.equal(display(infFrame, "L08-IAQ.CO2"), "Missing");

  // trendLine skips missing points & non-finite values/coordinates cleanly without throwing or emitting NaN
  assert.equal(trendLine(null as unknown as typeof day, "L08-IAQ.CO2", (t) => t, (v) => v), "");
  assert.equal(trendLine([sampleFrame], "UNKNOWN.POINT", (t) => t, (v) => v), "");

  const mixedFrames = [sampleFrame, nanFrame, day[2]];
  const path = trendLine(mixedFrames, "L08-IAQ.CO2", (t) => t, (v) => v);
  assert.equal(path.includes("NaN"), false, `trendLine must never emit NaN: ${path}`);
  assert.equal(path.split("M").length - 1, 2, `Expected 2 separate pen-down segments around NaN: ${path}`);

  assert.equal(trendLine([sampleFrame, day[1]], "L08-IAQ.CO2", () => Number.NaN, (v) => v), "");
});

test("cost helpers (parseAmount, totals) and route helpers (decodeHashSegment, parseHashRoute) fail closed on malformed inputs", async () => {
  const { parseAmount, totals } = await import("../02_build/output/cost.ts");
  const { decodeHashSegment, parseHashRoute } = await import("../02_build/output/route.ts");

  // parseAmount returns null on non-string input instead of throwing TypeError
  for (const badInput of [null, undefined, 42, {}, []]) {
    assert.equal(parseAmount(badInput as unknown as string), null);
  }

  // totals handles non-array rows, non-integer year, null rows, unknown kind, and non-finite cents safely
  assert.deepEqual(totals(null as unknown as [], 2026), { OPEX: 0, CAPEX: 0 });
  assert.deepEqual(
    totals(
      [
        null as unknown as never,
        { id: "1", asset: "L08-AHU", description: "Filter", cents: Number.NaN, year: 2026, kind: "OPEX" },
        {
          id: "2",
          asset: "L08-AHU",
          description: "Bad kind",
          cents: 500,
          year: 2026,
          kind: "OTHER" as unknown as "OPEX",
        },
        { id: "3", asset: "L08-AHU", description: "Valid", cents: 2500, year: 2026, kind: "CAPEX" },
      ],
      2026,
    ),
    { OPEX: 0, CAPEX: 2500 },
  );
  assert.deepEqual(
    totals(
      [{ id: "3", asset: "L08-AHU", description: "Valid", cents: 2500, year: 2026, kind: "CAPEX" }],
      Number.NaN,
    ),
    { OPEX: 0, CAPEX: 0 },
  );

  // decodeHashSegment and parseHashRoute never throw on non-string values
  assert.equal(decodeHashSegment(null as unknown as string), undefined);
  assert.equal(decodeHashSegment(42 as unknown as string), undefined);
  assert.deepEqual(parseHashRoute(null as unknown as string), {
    section: "building",
    floor: 0,
    sub: undefined,
    item: undefined,
    device: undefined,
    mode: undefined,
  });
  assert.deepEqual(parseHashRoute(123 as unknown as string), {
    section: "building",
    floor: 0,
    sub: undefined,
    item: undefined,
    device: undefined,
    mode: undefined,
  });
});
