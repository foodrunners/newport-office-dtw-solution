import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { pointList } from "../02_build/output/services.ts";

const engine = async () => {
  assert.ok(existsSync("02_build/output/simulation.ts"), "Missing Level 8 simulator");
  return import("../02_build/output/simulation.ts");
};

test("a repeatable reference day supplies exactly the proposed points at each five-minute instant", async () => {
  const { simulate } = await engine();
  const day = simulate("reference");
  assert.equal(day.length, 193);
  assert.equal(day[0].utc, "2000-01-02T22:00:00.000Z");
  assert.equal(day.at(-1)?.utc, "2000-01-03T14:00:00.000Z");
  assert.deepEqual(day, simulate("reference"));
  const ids = pointList()
    .map((p) => p.id)
    .sort();
  for (const [i, frame] of day.entries()) {
    assert.equal(frame.minute, 360 + i * 5);
    assert.deepEqual(Object.keys(frame.points).sort(), ids);
    for (const { value, quality } of Object.values(frame.points)) {
      assert.equal(value === null, quality !== "simulated");
      if (typeof value === "number") assert.ok(Number.isFinite(value));
    }
  }
  assert.equal(day[0].points["L08-AHU.FAN_RUN"].value, "Off");
  assert.equal(day[0].points["L08-AHU.SAT"].quality, "inactive");
  assert.equal(day[60].points["L08-AHU.FAN_RUN"].value, "On");
  assert.ok(Number(day[60].points["MTR.KW"].value) > Number(day[0].points["MTR.KW"].value));
  assert.equal(day[0].points["MTR.KWH"].value, 0);
  let kwh = 0,
    thermal = 0;
  for (const { points: p } of day) {
    assert.ok(Math.abs(Number(p["MTR.KWH"].value) - kwh) < 0.01);
    assert.ok(Math.abs(Number(p["HX.ENERGY"].value) - thermal) < 0.01);
    kwh += Number(p["MTR.KW"].value) / 12;
    const flow = Number(p["CHW.FLOW"].value);
    if (flow)
      thermal += (4.186 * flow * (Number(p["CHW.CHWR"].value) - Number(p["CHW.CHWS"].value))) / 12;
  }
});

test("local restriction, shared fan failure and common warm water have different footprints", async () => {
  const { simulate } = await engine();
  const ref = simulate("reference"),
    fan = simulate("fan"),
    damper = simulate("damper"),
    water = simulate("water");
  for (const day of [fan, damper, water]) {
    assert.deepEqual(day[47].points, ref[47].points);
    assert.equal(day[60].points["MTR.KW"].value, ref[60].points["MTR.KW"].value);
    assert.equal(day[60].points["MTR.KWH"].value, ref[60].points["MTR.KWH"].value);
    assert.ok(
      Number(day[60].points["L08-IAQ.TEMP"].value) > Number(ref[60].points["L08-IAQ.TEMP"].value),
    );
  }
  assert.equal(fan[48].points["L08-AHU.FAN_REQ"].value, "On");
  assert.equal(fan[48].points["L08-AHU.FAN_RUN"].value, "Off");
  assert.equal(fan[65].points["VAV-SW.FLOW"].value, 0);
  assert.equal(fan[65].points["VAV-SE.FLOW"].value, 0);
  assert.equal(fan[66].points["L08-AHU.FAN_RUN"].value, "On");
  assert.equal(fan[60].points["IAQ-NE.TEMP"].value, ref[60].points["IAQ-NE.TEMP"].value);
  const p = damper[60].points;
  assert.equal(p["L08-AHU.FAN_RUN"].value, "On");
  assert.ok(Number(p["VAV-SE.FLOW"].value) < Number(p["VAV-SE.FLOW_SP"].value));
  assert.deepEqual(p["VAV-SW.FLOW"], ref[60].points["VAV-SW.FLOW"]);
  for (const fanId of ["L08-AHU", "L08-AHU-N"]) {
    assert.ok(
      Number(water[60].points[`${fanId}.SAT`].value) > Number(ref[60].points[`${fanId}.SAT`].value),
    );
  }
});

test("attendance and lighting affect tenant power independently of mechanical demand", async () => {
  const { simulate } = await engine();
  const ref = simulate("reference")[60],
    busy = simulate("meeting")[60],
    dark = simulate("lights")[60];
  assert.ok(busy.people.SE > ref.people.SE);
  for (const id of ["L08-IAQ.CO2", "VAV-SE.FLOW_SP", "MTR.KW", "HX.ENERGY"]) {
    assert.ok(Number(busy.points[id].value) > Number(ref.points[id].value), id);
  }
  assert.equal(dark.points["RLY-SE.FB"].value, "Open");
  assert.equal(dark.points["RLY-SW.FB"].value, "Closed");
  assert.ok(
    Math.abs(Number(ref.points["MTR.KW"].value) - Number(dark.points["MTR.KW"].value) - 1.4) < 1e-8,
  );
});

test("loss of observation is not zero flow or off; recovery preserves physical history", async () => {
  const { simulate } = await engine();
  const ref = simulate("reference"),
    gap = simulate("outage");
  assert.equal(gap[48].points["DDC.COMMS"].value, "Lost");
  for (const id of ["MTR.KWH", "VAV-SE.FLOW", "L08-AHU.FAN_RUN", "IAQ-NW.CO2"]) {
    assert.deepEqual(gap[60].points[id], { value: null, quality: "missing" });
  }
  assert.deepEqual(gap[60].points["HX.ENERGY"], ref[60].points["HX.ENERGY"]);
  assert.deepEqual(gap[66].points, ref[66].points);
});

test("simulation clock and CSV exporter handle non-finite/negative minutes and missing point entries cleanly", async () => {
  const { clock, formatSimulationDayCsv, simulate } = await engine();
  assert.equal(clock(Number.NaN), "00:00");
  assert.equal(clock(Number.POSITIVE_INFINITY), "00:00");
  assert.equal(clock(-5), "00:00");
  assert.equal(clock(660.4), "11:00");
  assert.equal(clock(665), "11:05");

  const partialFrame = structuredClone(simulate("reference")[0]);
  delete partialFrame.points["L08-IAQ.CO2"];
  const csv = formatSimulationDayCsv([partialFrame]);
  const co2Line = csv.split("\r\n").find((line) => line.includes('"L08-IAQ.CO2"'));
  assert.ok(co2Line, "Expected L08-IAQ.CO2 row in CSV");
  assert.ok(co2Line.endsWith(',"missing",""'), `Expected explicit missing row, got: ${co2Line}`);
});
