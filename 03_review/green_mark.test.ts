import assert from "node:assert/strict";
import { test } from "node:test";
import { register } from "../02_build/output/register.ts";

test("Green Mark catalog covers all 10 indicators with canonical device/point IDs and never claims certification", async () => {
  const { greenMarkIndicators, greenMarkSummary } = await import("../02_build/output/green-mark.ts");

  assert.equal(greenMarkIndicators.length, 10);
  assert.equal(greenMarkIndicators.filter((i) => i.layer === "Operational").length, 5);
  assert.equal(greenMarkIndicators.filter((i) => i.layer === "Managerial").length, 5);

  const registerDeviceIds = new Set(register.features.map((f) => f.id));
  const registerPointIds = new Set(
    register.features.flatMap((f) => f.properties.points.map((p) => p.id)),
  );

  for (const ind of greenMarkIndicators) {
    assert.ok(ind.requiredMetrics.length >= 1, `${ind.id} missing required metrics`);
    assert.ok(ind.proposedSources.length >= 1, `${ind.id} missing proposed sources`);
    assert.ok(ind.boundary.length > 0, `${ind.id} missing boundary`);
    assert.ok(ind.withholdRule.length > 0, `${ind.id} missing withholdRule`);
    for (const devId of ind.linkedDeviceIds) {
      assert.ok(registerDeviceIds.has(devId), `${ind.id} references unknown device ${devId}`);
    }
    for (const ptId of ind.linkedPointIds) {
      assert.ok(registerPointIds.has(ptId), `${ind.id} references unknown point ${ptId}`);
    }
  }

  const summary = greenMarkSummary();
  assert.equal(summary.schema, "newport.green-mark-summary.v1");
  assert.equal(summary.certificationClaim, false);
  assert.equal(summary.qualifiedForVerification, false);
  assert.equal(summary.indicatorCount, 10);
});

test("Green Mark evidence gate fails closed on unconnected, simulated, partial, incompatible and missing-gap inputs", async () => {
  const { evaluateGreenMarkEvidence } = await import("../02_build/output/green-mark.ts");

  // 1. Default unconnected live status -> withheld, zero coverage
  const unconnected = evaluateGreenMarkEvidence("iaq", "unconnected");
  assert.equal(unconnected.status, "missing-evidence");
  assert.equal(unconnected.qualifiedForVerification, false);
  assert.equal(unconnected.certificationClaim, false);
  assert.equal(unconnected.scopedCoverage.wholeBuildingValid, false);
  assert.equal(unconnected.scopedCoverage.coveredMetrics.length, 0);
  assert.ok(unconnected.scopedCoverage.missingMetrics.length >= 3);
  assert.match(unconnected.badgeText, /WITHHELD/i);
  assert.ok(unconnected.rejectionReasons.length >= 1);

  // 2. Simulated readings from simulation.newport.l08.v1 -> rejected, never evidence
  const simulated = evaluateGreenMarkEvidence("iaq", "simulated-only");
  assert.equal(simulated.status, "rejected-incompatible");
  assert.equal(simulated.qualifiedForVerification, false);
  assert.equal(simulated.certificationClaim, false);
  assert.match(simulated.badgeText, /REJECTED/i);
  assert.ok(simulated.rejectionReasons.some((r) => /simulated/i.test(r)));

  // 3. Partial data (L8 SE CO2 only; missing TEMP, RH, calibration, whole-building coverage)
  const partial = evaluateGreenMarkEvidence("iaq", "partial-coverage");
  assert.equal(partial.status, "rejected-partial");
  assert.equal(partial.qualifiedForVerification, false);
  assert.equal(partial.scopedCoverage.wholeBuildingValid, false);
  assert.ok(partial.scopedCoverage.coveredMetrics.length >= 1);
  assert.ok(partial.scopedCoverage.missingMetrics.length >= 2);
  assert.ok(partial.rejectionReasons.some((r) => /partial|missing|whole/i.test(r)));

  // 4. Incompatible units / boundary (ppb instead of ppm on IAQ; mismatched area/meter on EUI)
  const badIaq = evaluateGreenMarkEvidence("iaq", "incompatible-boundary");
  assert.equal(badIaq.status, "rejected-incompatible");
  assert.equal(badIaq.qualifiedForVerification, false);
  assert.ok(badIaq.rejectionReasons.some((r) => /unit|incompatible|boundary/i.test(r)));

  const badEui = evaluateGreenMarkEvidence("eui", "incompatible-boundary");
  assert.equal(badEui.status, "rejected-incompatible");
  assert.equal(badEui.qualifiedForVerification, false);
  assert.ok(badEui.rejectionReasons.some((r) => /area|meter|boundary|premises/i.test(r)));

  // 5. Missing interval / observation gap -> withheld, never treated as zero
  const gap = evaluateGreenMarkEvidence("iaq", "missing-gap");
  assert.equal(gap.status, "rejected-missing");
  assert.equal(gap.qualifiedForVerification, false);
  assert.ok(gap.rejectionReasons.some((r) => /missing|gap/i.test(r)));

  // 6. Synthetic rehearsal that satisfies schema fields -> STILL not real verification evidence!
  const rehearsal = evaluateGreenMarkEvidence("iaq", "synthetic-rehearsal");
  assert.equal(rehearsal.status, "rehearsal-schema-pass");
  assert.equal(rehearsal.schemaValid, true);
  assert.equal(rehearsal.qualifiedForVerification, false);
  assert.equal(rehearsal.certificationClaim, false);
  assert.match(rehearsal.badgeText, /NOT REAL EVIDENCE/i);
});

test("Green Mark export pack stays honest and validator rejects certification or simulated-as-real claims", async () => {
  const {
    buildGreenMarkExport,
    evaluateGreenMarkEvidence,
    validateGreenMarkExport,
  } = await import("../02_build/output/green-mark.ts");

  const evalSim = evaluateGreenMarkEvidence("iaq", "simulated-only");
  const pack = buildGreenMarkExport(evalSim);
  assert.equal(pack.schema, "newport.green-mark-readiness-export.v1");
  assert.equal(pack.provenance, "study-readiness-pack");
  assert.equal(pack.containsRealEvidence, false);
  assert.equal(pack.qualifiedForVerification, false);
  assert.equal(pack.certificationClaim, false);
  assert.match(pack.notice, /not|excluded|no score|certification/i);
  assert.equal(validateGreenMarkExport(pack).valid, true);

  // Guardrail must reject falsified verification, certification, or real-evidence flags.
  assert.equal(
    validateGreenMarkExport({ ...pack, containsRealEvidence: true as unknown as false }).valid,
    false,
  );
  assert.equal(
    validateGreenMarkExport({ ...pack, qualifiedForVerification: true as unknown as false }).valid,
    false,
  );
  assert.equal(
    validateGreenMarkExport({ ...pack, certificationClaim: true as unknown as false }).valid,
    false,
  );
});
