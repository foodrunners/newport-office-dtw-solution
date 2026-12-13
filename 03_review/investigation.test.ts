import assert from "node:assert/strict";
import { test } from "node:test";
import { register } from "../02_build/output/register.ts";

test("fan proof vs command echo classifies shared L08-AHU failure without blaming unaffected north zones", async () => {
  const { investigateScenario } = await import("../02_build/output/investigation.ts");

  const se = investigateScenario("fan", 660, "SE");
  assert.equal(se.schema, "newport.investigation.v1");
  assert.equal(se.provenance, "simulated-study");
  assert.equal(se.liveAlarmState, false);
  assert.equal(se.autoDispatch, false);
  assert.equal(se.acknowledgementEnabled, false);
  assert.equal(se.focusZoneAffected, true);

  const southFan = se.fanProofSummary.find((f) => f.ahuId === "L08-AHU");
  const northFan = se.fanProofSummary.find((f) => f.ahuId === "L08-AHU-N");
  assert.ok(southFan && northFan);
  assert.equal(southFan.commandEcho, "On");
  assert.equal(southFan.runProof, "Off");
  assert.equal(southFan.proofStatus, "command-without-proof");
  assert.match(southFan.statusText, /MISMATCH/i);
  assert.equal(northFan.commandEcho, "On");
  assert.equal(northFan.runProof, "On");
  assert.equal(northFan.proofStatus, "proven-running");

  const finding = se.findings[0];
  assert.ok(finding);
  assert.equal(finding.category, "fan-proof-mismatch");
  assert.equal(finding.scope, "shared-ahu");
  assert.equal(finding.primaryDeviceId, "L08-AHU");
  assert.equal(finding.liveAlarmState, false);
  assert.equal(finding.independentOfAirflowArrows, true);
  assert.deepEqual([...finding.affectedZones].sort(), ["SE", "SW"]);
  assert.deepEqual([...finding.unaffectedZones].sort(), ["NE", "NW"]);
  assert.match(finding.badgeText, /SHARED FAULT/i);
  assert.ok(finding.evidence.some((e) => e.status === "mismatch" && /MISMATCH/i.test(e.statusText)));
  assert.ok(finding.equipmentServed.some((eq) => eq.deviceId === "L08-AHU"));
  assert.ok(finding.equipmentServed.some((eq) => eq.deviceId === "VAV-SE"));
  assert.ok(finding.equipmentServed.some((eq) => eq.deviceId === "VAV-SW"));
  assert.ok(finding.links.building3d.startsWith("#building/8/cooling/"));
  assert.ok(finding.links.serviceRegister.startsWith("#review/assets/L08-AHU"));
  assert.ok(finding.links.simulationTrend.startsWith("#simulation/fan/"));
  assert.ok(finding.links.drilldown.startsWith("#review/investigation/fan/"));
  assert.ok(finding.maintenance.some((m) => m.deviceId === "L08-AHU"));

  // Inspecting an unaffected north zone keeps the shared south fault clear without false blame.
  const nw = investigateScenario("fan", 660, "NW");
  assert.equal(nw.focusZone, "NW");
  assert.equal(nw.focusZoneAffected, false);
  assert.equal(nw.findings[0].primaryDeviceId, "L08-AHU");
});

test("zone vs shared fault separates local VAV restriction, common warm water, lighting relay and meeting load", async () => {
  const { investigateScenario } = await import("../02_build/output/investigation.ts");

  // Local zone fault: SE damper restricted, peer SW on same L08-AHU stays normal, both fans proven.
  const damper = investigateScenario("damper", 660, "SE");
  assert.equal(damper.findings[0].category, "zone-fault");
  assert.equal(damper.findings[0].scope, "zone");
  assert.equal(damper.findings[0].primaryDeviceId, "VAV-SE");
  assert.deepEqual(damper.findings[0].affectedZones, ["SE"]);
  assert.deepEqual([...damper.findings[0].unaffectedZones].sort(), ["NE", "NW", "SW"]);
  assert.ok(damper.fanProofSummary.every((f) => f.proofStatus === "proven-running"));
  const swZone = damper.zoneComparison.find((z) => z.zoneId === "SW");
  const seZone = damper.zoneComparison.find((z) => z.zoneId === "SE");
  assert.equal(swZone?.status, "normal");
  assert.equal(seZone?.status, "affected");
  assert.match(damper.findings[0].badgeText, /ZONE FAULT/i);
  assert.ok(damper.findings[0].links.historian?.includes("VAV-SE.FLOW"));

  // Common plant shared fault: warmer chilled water hits all 4 zones & both AHUs.
  const water = investigateScenario("water", 660, "SE");
  assert.equal(water.findings[0].category, "shared-fault");
  assert.equal(water.findings[0].scope, "common-plant");
  assert.equal(water.findings[0].primaryDeviceId, "CHW");
  assert.deepEqual([...water.findings[0].affectedZones].sort(), ["NE", "NW", "SE", "SW"]);
  assert.deepEqual(water.findings[0].unaffectedZones, []);

  // Zone electrical fault: SE lighting relay open, mechanical fans & peer relays stay active.
  const lights = investigateScenario("lights", 660, "SE");
  assert.equal(lights.findings[0].category, "zone-fault");
  assert.equal(lights.findings[0].scope, "zone");
  assert.equal(lights.findings[0].primaryDeviceId, "RLY-SE");
  assert.equal(lights.findings[0].primaryLayer, "power");
  assert.deepEqual(lights.findings[0].affectedZones, ["SE"]);

  // High occupancy load in SE: distinguished from mechanical fault because fan proof & damper track demand.
  const meeting = investigateScenario("meeting", 660, "SE");
  assert.equal(meeting.findings[0].category, "zone-load");
  assert.equal(meeting.findings[0].scope, "zone");
  assert.equal(meeting.findings[0].primaryDeviceId, "L08-IAQ");
  assert.deepEqual(meeting.findings[0].affectedZones, ["SE"]);
});

test("outage vs scheduled inactivity distinguishes missing DDC telemetry from unoccupied plant schedule", async () => {
  const { investigateScenario } = await import("../02_build/output/investigation.ts");

  // Controller outage at 11:00: missing observations, DDC lost, upstream plant still visible.
  const outage = investigateScenario("outage", 660, "SE");
  assert.equal(outage.outageVsInactivity.state, "outage");
  assert.equal(outage.outageVsInactivity.ddcComms, "Lost");
  assert.ok(outage.outageVsInactivity.missingCount > 0);
  assert.equal(outage.outageVsInactivity.upstreamObservable, true);
  assert.equal(outage.findings[0].category, "observation-outage");
  assert.equal(outage.findings[0].scope, "observation-path");
  assert.equal(outage.findings[0].primaryDeviceId, "DDC");
  assert.match(outage.findings[0].badgeText, /OUTAGE/i);
  assert.ok(outage.fanProofSummary.every((f) => f.proofStatus === "missing"));
  assert.ok(outage.zoneComparison.every((z) => z.status === "missing"));

  // Scheduled inactivity at 06:30 (minute 390) and 20:00 (minute 1200): NOT outage, NOT fault.
  for (const minute of [390, 1200]) {
    const idle = investigateScenario("reference", minute, "SE");
    assert.equal(idle.outageVsInactivity.state, "inactive");
    assert.equal(idle.outageVsInactivity.ddcComms, "Available");
    assert.equal(idle.outageVsInactivity.missingCount, 0);
    assert.ok(idle.outageVsInactivity.inactiveCount > 0);
    assert.equal(idle.findings[0].category, "scheduled-inactivity");
    assert.equal(idle.findings[0].scope, "floor-schedule");
    assert.match(idle.findings[0].badgeText, /INACTIVE/i);
    assert.ok(idle.fanProofSummary.every((f) => f.proofStatus === "scheduled-off"));
    assert.ok(idle.zoneComparison.every((z) => z.status === "inactive"));
  }

  // Occupied reference day at 11:00: clear (no simulated exception).
  const normal = investigateScenario("reference", 660, "SE");
  assert.equal(normal.outageVsInactivity.state, "active-normal");
  assert.equal(normal.findings[0].category, "clear");
  assert.match(normal.findings[0].badgeText, /NO SIMULATED EXCEPTION/i);

  // Before fault onset (09:30) and after outage recovery (12:30): returns clear, never stuck.
  const beforeFan = investigateScenario("fan", 570, "SE");
  assert.equal(beforeFan.findings[0].category, "clear");
  const afterOutage = investigateScenario("outage", 750, "SE");
  assert.equal(afterOutage.outageVsInactivity.state, "active-normal");
  assert.equal(afterOutage.findings[0].category, "clear");
});

test("read-only synthetic maintenance history validates device IDs and blocks dispatch or acknowledgement fields", async () => {
  const {
    defaultMaintenanceHistory,
    maintenanceSummary,
    validateMaintenanceHistory,
  } = await import("../02_build/output/investigation.ts");

  const validIds = new Set(register.features.map((f) => f.id));
  const check = validateMaintenanceHistory(defaultMaintenanceHistory);
  assert.equal(check.valid, true, `Unexpected maintenance errors: ${check.errors.join("; ")}`);
  assert.ok(defaultMaintenanceHistory.length >= 6);
  for (const rec of defaultMaintenanceHistory) {
    assert.ok(validIds.has(rec.deviceId), `Unknown deviceId ${rec.deviceId}`);
    assert.match(rec.recordId, /^SYNTH-WO-/);
    assert.equal(rec.provenance, "synthetic-study");
    assert.equal(rec.status, "study-record");
  }

  const summary = maintenanceSummary();
  assert.equal(summary.schema, "newport.maintenance-log.v1");
  assert.equal(summary.readOnly, true);
  assert.equal(summary.autoDispatch, false);
  assert.equal(summary.acknowledgementEnabled, false);

  // Reject real-looking work order ID, unknown deviceId, wrong provenance, bad UTC, and dispatch/ack fields.
  assert.equal(
    validateMaintenanceHistory([{ ...defaultMaintenanceHistory[0], recordId: "WO-99412" }]).valid,
    false,
  );
  assert.equal(
    validateMaintenanceHistory([{ ...defaultMaintenanceHistory[0], deviceId: "UNKNOWN-DEV" }]).valid,
    false,
  );
  assert.equal(
    validateMaintenanceHistory([{ ...defaultMaintenanceHistory[0], loggedAtUtc: "2026-12-01 09:00" }]).valid,
    false,
  );
  assert.equal(
    validateMaintenanceHistory([
      { ...defaultMaintenanceHistory[0], dispatched: true } as unknown as (typeof defaultMaintenanceHistory)[number],
    ]).valid,
    false,
  );
  assert.equal(
    validateMaintenanceHistory([
      { ...defaultMaintenanceHistory[0], acknowledged: true } as unknown as (typeof defaultMaintenanceHistory)[number],
    ]).valid,
    false,
  );
});
