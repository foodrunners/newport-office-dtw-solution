import assert from "node:assert/strict";
import { test } from "node:test";

test("Changi transport catalog separates modalities, defers bus expansion and never claims live ETAs or positions", async () => {
  const {
    CHANGI_SUMMARY_SCHEMA,
    TRANSPORT_MODALITIES,
    changiScenarios,
    changiTransportSummary,
  } = await import("../02_build/output/transport.ts");

  assert.deepEqual(
    TRANSPORT_MODALITIES.map((m) => m.id),
    ["scheduled", "predicted", "observed-position", "illustrative-motion"],
  );
  assert.ok(changiScenarios.length >= 7);

  const summary = changiTransportSummary();
  assert.equal(summary.schema, CHANGI_SUMMARY_SCHEMA);
  assert.equal(summary.liveFeedConnected, false);
  assert.equal(summary.containsRealEta, false);
  assert.equal(summary.containsObservedPositions, false);
  assert.equal(summary.containsLiveTraffic, false);
  assert.equal(summary.throughTrainClaimed, false);
  assert.equal(summary.busExpansionDeferred, true);
  assert.equal(summary.defaultRail.status, "withheld-unconnected");
  assert.equal(summary.defaultRail.liveEtaMinutes, null);
  assert.equal(summary.defaultRail.rehearsalMinutes, null);
  assert.equal(summary.defaultRoad.status, "withheld-unconnected");
  assert.equal(summary.defaultRoad.liveEtaMinutes, null);
  assert.equal(summary.defaultRoad.rehearsalMinutes, null);
});

test("rail cancellation, missing leg, after-midnight boundary and stale update suppress itinerary totals on fictional data", async () => {
  const { evaluateChangiScenario } = await import("../02_build/output/transport.ts");

  // 1. Default unconnected rail baseline
  const unconnected = evaluateChangiScenario("rail", "unconnected", "T3");
  assert.equal(unconnected.status, "withheld-unconnected");
  assert.equal(unconnected.liveEtaMinutes, null);
  assert.equal(unconnected.rehearsalMinutes, null);
  assert.equal(unconnected.isThroughTrain, false);
  assert.equal(unconnected.isRealEta, false);
  assert.equal(unconnected.legs.length, 4);
  assert.ok(unconnected.legs.every((l) => l.status === "unconnected" && l.durationMinutes === null));

  // 2. Cancelled branch leg (EW4 -> CG2) disappears and suppresses total
  const cancelled = evaluateChangiScenario("rail", "rail-cancellation", "T3");
  assert.equal(cancelled.status, "suppressed-cancelled");
  assert.equal(cancelled.liveEtaMinutes, null);
  assert.equal(cancelled.rehearsalMinutes, null);
  assert.match(cancelled.badgeText, /CANCELLED/i);
  const branchLeg = cancelled.legs.find((l) => l.id === "rail-transfer");
  assert.ok(branchLeg);
  assert.equal(branchLeg.status, "cancelled");
  assert.equal(branchLeg.durationMinutes, null);
  assert.ok(cancelled.suppressionReasons.some((r) => /cancel/i.test(r)));

  // 3. Missing leg (Newport exit walk + terminal access missing) suppresses total, never treated as 0
  const missing = evaluateChangiScenario("rail", "rail-missing-leg", "T3");
  assert.equal(missing.status, "suppressed-missing-leg");
  assert.equal(missing.liveEtaMinutes, null);
  assert.equal(missing.rehearsalMinutes, null);
  const walkLeg = missing.legs.find((l) => l.id === "walk-to-station");
  assert.ok(walkLeg);
  assert.equal(walkLeg.status, "missing");
  assert.equal(walkLeg.durationMinutes, null);
  assert.ok(missing.suppressionReasons.some((r) => /missing|incomplete/i.test(r)));

  // 4. After-midnight (00:10 SGT past EW15 23:21 last Changi connection) suppresses total
  const midnight = evaluateChangiScenario("rail", "rail-after-midnight", "T3");
  assert.equal(midnight.status, "suppressed-after-midnight");
  assert.equal(midnight.liveEtaMinutes, null);
  assert.equal(midnight.rehearsalMinutes, null);
  assert.ok(midnight.legs.some((l) => l.status === "out-of-calendar"));
  assert.ok(midnight.suppressionReasons.some((r) => /23:21|midnight|service/i.test(r)));

  // 5. Stale prediction update (observedAt 180s old >= 120s limit, despite recent receivedAt) suppresses total
  const stale = evaluateChangiScenario("rail", "rail-stale-update", "T3");
  assert.equal(stale.status, "suppressed-stale");
  assert.equal(stale.liveEtaMinutes, null);
  assert.equal(stale.rehearsalMinutes, null);
  const staleLeg = stale.legs.find((l) => l.status === "stale");
  assert.ok(staleLeg);
  assert.equal(staleLeg.durationMinutes, null);
  assert.ok(staleLeg.ageSeconds !== null && staleLeg.ageSeconds >= 120);
  assert.ok(stale.suppressionReasons.some((r) => /stale|fresh|expir/i.test(r)));
});

test("road missing segment, closure and stale observations suppress totals without inventing traffic or ETAs", async () => {
  const { evaluateChangiScenario } = await import("../02_build/output/transport.ts");

  // 1. Masking required ECP corridor segment suppresses unsupported road total
  const missingSeg = evaluateChangiScenario("road", "road-missing-segment", "T1");
  assert.equal(missingSeg.status, "suppressed-missing-leg");
  assert.equal(missingSeg.liveEtaMinutes, null);
  assert.equal(missingSeg.rehearsalMinutes, null);
  const ecp = missingSeg.legs.find((l) => l.id === "road-ecp-corridor");
  assert.ok(ecp);
  assert.equal(ecp.status, "missing");
  assert.equal(ecp.durationMinutes, null);

  // 2. Road closure + stale segment suppresses total and surfaces both gates
  const closure = evaluateChangiScenario("road", "road-closure-stale", "T2");
  assert.equal(closure.status, "suppressed-road-closure");
  assert.equal(closure.liveEtaMinutes, null);
  assert.equal(closure.rehearsalMinutes, null);
  assert.ok(closure.legs.some((l) => l.status === "closed"));
  assert.ok(closure.legs.some((l) => l.status === "stale"));
});

test("freshness boundary, through-train prohibition, illustrative-motion exclusion and reversed clocks fail closed", async () => {
  const { evaluateTransportItinerary, buildFictionalScenarioInput } = await import(
    "../02_build/output/transport.ts"
  );

  // Exact expiry boundary on prediction: 119s is fresh in fictional rehearsal, 120s is stale
  const base = buildFictionalScenarioInput("rail", "fictional-rehearsal-complete", "T3");
  const at119 = evaluateTransportItinerary({
    ...base,
    evaluatedAtUtc: "2026-12-13T01:01:59.000Z", // 119s after 01:00:00Z
  });
  assert.equal(at119.status, "fictional-rehearsal-pass");
  assert.equal(at119.liveEtaMinutes, null);
  assert.ok(typeof at119.rehearsalMinutes === "number" && at119.rehearsalMinutes > 0);

  const at120 = evaluateTransportItinerary({
    ...base,
    evaluatedAtUtc: "2026-12-13T01:02:00.000Z", // exactly 120s -> expired
  });
  assert.equal(at120.status, "suppressed-stale");
  assert.equal(at120.rehearsalMinutes, null);

  // Delayed receipt cannot freshen an old observation; reversed clock (receivedAt < observedAt) fails closed
  const reversed = evaluateTransportItinerary({
    ...base,
    legs: base.legs.map((leg, i) =>
      i === 1
        ? {
            ...leg,
            observedAtUtc: "2026-12-13T01:00:30.000Z",
            receivedAtUtc: "2026-12-13T01:00:05.000Z",
          }
        : leg,
    ),
  });
  assert.equal(reversed.status, "rejected-invalid");
  assert.equal(reversed.rehearsalMinutes, null);

  // Reject any rail input claiming EW15 -> Changi is a through train
  const throughTrain = evaluateTransportItinerary({
    ...base,
    legs: base.legs.map((leg, i) => (i === 2 ? { ...leg, throughTrainClaimed: true } : leg)),
  });
  assert.equal(throughTrain.status, "rejected-invalid");
  assert.equal(throughTrain.isThroughTrain, false);
  assert.equal(throughTrain.rehearsalMinutes, null);
  assert.ok(throughTrain.suppressionReasons.some((r) => /through train|connection/i.test(r)));

  // Reject illustrative-motion or liveClaimed masquerading as travel evidence
  const illustrative = evaluateTransportItinerary({
    ...base,
    legs: base.legs.map((leg, i) =>
      i === 1 ? { ...leg, modality: "illustrative-motion" } : leg,
    ),
  });
  assert.equal(illustrative.status, "rejected-invalid");
  assert.equal(illustrative.rehearsalMinutes, null);

  const liveClaim = evaluateTransportItinerary({
    ...base,
    legs: base.legs.map((leg, i) => (i === 1 ? { ...leg, liveClaimed: true } : leg)),
  });
  assert.equal(liveClaim.status, "rejected-invalid");
  assert.equal(liveClaim.rehearsalMinutes, null);

  // Omitting a required leg from the array fails leg-completeness gate
  const dropped = evaluateTransportItinerary({
    ...base,
    legs: base.legs.slice(0, 3),
  });
  assert.equal(dropped.status, "suppressed-missing-leg");
  assert.equal(dropped.rehearsalMinutes, null);
});

test("fictional complete rehearsal separates components and terminal T4 shuttle while export guardrails reject real-ETA claims", async () => {
  const {
    CHANGI_EXPORT_SCHEMA,
    buildChangiExport,
    evaluateChangiScenario,
    validateChangiExport,
  } = await import("../02_build/output/transport.ts");

  const t3 = evaluateChangiScenario("rail", "fictional-rehearsal-complete", "T3");
  const t4 = evaluateChangiScenario("rail", "fictional-rehearsal-complete", "T4");
  assert.equal(t3.status, "fictional-rehearsal-pass");
  assert.equal(t4.status, "fictional-rehearsal-pass");
  assert.equal(t3.liveEtaMinutes, null);
  assert.equal(t3.isRealEta, false);
  assert.equal(t3.isObservedPosition, false);
  assert.equal(t3.isThroughTrain, false);
  assert.equal(t3.qualifiedForOperationalUse, false);
  assert.match(t3.badgeText, /FICTIONAL REHEARSAL · NOT REAL ETA/i);
  assert.ok(t3.breakdown !== null && t4.breakdown !== null);
  assert.equal(
    t3.rehearsalMinutes,
    t3.breakdown.walkMinutes +
      t3.breakdown.waitMinutes +
      t3.breakdown.transferMinutes +
      t3.breakdown.travelMinutes,
  );
  // T4 requires shuttle transfer from CG2, so transferMinutes is strictly larger than T3
  assert.ok(t4.breakdown.transferMinutes > t3.breakdown.transferMinutes);

  const pack = buildChangiExport(t3, "2026-12-14T00:00:00.000Z");
  assert.equal(pack.schema, CHANGI_EXPORT_SCHEMA);
  assert.equal(pack.provenance, "fictional-study-gate");
  assert.equal(pack.liveFeedConnected, false);
  assert.equal(pack.containsRealEta, false);
  assert.equal(pack.containsObservedPositions, false);
  assert.equal(pack.containsLiveTraffic, false);
  assert.equal(pack.throughTrainClaimed, false);
  assert.equal(pack.qualifiedForOperationalUse, false);
  assert.equal(pack.busExpansionDeferred, true);
  assert.equal(validateChangiExport(pack).valid, true);

  // Tampered guardrails must fail validation
  assert.equal(
    validateChangiExport({ ...pack, liveFeedConnected: true as unknown as false }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...pack, containsRealEta: true as unknown as false }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...pack, containsObservedPositions: true as unknown as false }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...pack, containsLiveTraffic: true as unknown as false }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...pack, throughTrainClaimed: true as unknown as false }).valid,
    false,
  );
  assert.equal(
    validateChangiExport({ ...pack, qualifiedForOperationalUse: true as unknown as false }).valid,
    false,
  );
});

test("resolveTravelSelection normalizes hash deep-links and reconciles incompatible mode/scenario pairs", async () => {
  const { resolveTravelSelection } = await import("../02_build/output/transport.ts");

  assert.deepEqual(resolveTravelSelection(undefined, undefined, undefined), {
    mode: "rail",
    scenarioId: "unconnected",
    terminal: "T3",
  });
  assert.deepEqual(resolveTravelSelection("rail", "rail-cancellation", "T4"), {
    mode: "rail",
    scenarioId: "rail-cancellation",
    terminal: "T4",
  });
  assert.deepEqual(resolveTravelSelection("road", "road-missing-segment", "T1"), {
    mode: "road",
    scenarioId: "road-missing-segment",
    terminal: "T1",
  });
  // Shorthand without explicit mode derives default mode from scenario
  assert.deepEqual(resolveTravelSelection("road-closure-stale", "T2", undefined), {
    mode: "road",
    scenarioId: "road-closure-stale",
    terminal: "T2",
  });
  // Explicit mode mismatched with scenario resets scenario to unconnected rather than breaking gate
  assert.deepEqual(resolveTravelSelection("rail", "road-missing-segment", "T4"), {
    mode: "rail",
    scenarioId: "unconnected",
    terminal: "T4",
  });
});

test("evaluateTransportItinerary fails closed without throwing on null input, non-array legs, or null leg entries", async () => {
  const { evaluateTransportItinerary } = await import("../02_build/output/transport.ts");

  for (const badInput of [null, undefined, "bad", 42, []]) {
    const res = evaluateTransportItinerary(badInput as unknown as Parameters<typeof evaluateTransportItinerary>[0]);
    assert.equal(res.status, "rejected-invalid");
    assert.equal(res.liveEtaMinutes, null);
    assert.equal(res.rehearsalMinutes, null);
    assert.equal(res.isRealEta, false);
    assert.equal(res.qualifiedForOperationalUse, false);
    assert.ok(res.suppressionReasons.length > 0);
  }

  const badLegs = evaluateTransportItinerary({
    mode: "rail",
    scenarioId: "unconnected",
    terminal: "T3",
    evaluatedAtUtc: "2026-12-14T02:00:00.000Z",
    legs: null as unknown as [],
  });
  assert.equal(badLegs.status, "rejected-invalid");
  assert.equal(badLegs.liveEtaMinutes, null);

  const nullLegItem = evaluateTransportItinerary({
    mode: "rail",
    scenarioId: "fictional-rehearsal-complete",
    terminal: "T3",
    evaluatedAtUtc: "2026-12-14T02:00:00.000Z",
    legs: [null as unknown as never],
  });
  assert.equal(nullLegItem.status, "rejected-invalid");
  assert.equal(nullLegItem.liveEtaMinutes, null);
  assert.equal(nullLegItem.rehearsalMinutes, null);
});
