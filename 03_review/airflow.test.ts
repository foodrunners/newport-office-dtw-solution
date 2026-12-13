import assert from "node:assert/strict";
import { test } from "node:test";
import { trace, zones } from "../02_build/output/services.ts";
import * as services from "../02_build/output/services.ts";
import * as model from "../02_build/output/model.ts";

test("3D arrows follow the same positions and bearings as the floor plan", () => {
  for (const zone of zones) {
    const route = trace(zone, "cooling");
    const path = services.supplyPath(route);
    const overlay = model.airOverlay(route);
    assert.ok(overlay && path);
    for (const phase of [0, 2.5, 12, 23]) {
      overlay.move(phase);
      const expected = services.airMarkers(path.points, phase);
      assert.equal(overlay.group.children.length, expected.length);
      for (const [i, marker] of expected.entries()) {
        const mesh: import("three").Object3D = overlay.group.children[i];
        assert.equal(mesh.position.x, marker.x);
        assert.equal(mesh.position.z, marker.z);
        assert.equal(mesh.rotation.y, -marker.angle);
      }
    }
    assert.equal(model.airOverlay(trace(zone, "power")), undefined);
    assert.equal(model.airOverlay(trace(zone, "bms")), undefined);
  }
});

test("direction markers travel along the duct, turn at elbows and loop at the diffuser", () => {
  for (const zone of zones) {
    const path = services.supplyPath(trace(zone, "cooling"));
    assert.ok(path);
    const [[x,z], bend, , end] = path.points;
    const turn = Math.abs(bend[1] - z);
    const length = turn + Math.abs(end[0] - x);
    const start = services.airMarkers(path.points, 0);
    assert.ok(start.length >= 3);
    assert.equal(start[0].x, x);
    assert.equal(start[0].z, z);
    assert.equal(start[0].angle, Math.sign(bend[1]-z) * Math.PI/2);
    const after = services.airMarkers(path.points, turn + 1)[0];
    assert.equal(after.x, x + Math.sign(end[0]-x));
    assert.equal(after.z, bend[1]);
    assert.equal(Math.round(Math.cos(after.angle)), Math.sign(end[0]-x));
    assert.deepEqual(services.airMarkers(path.points, length)[0], start[0]);
  }
});

test("airflow follows only the selected AHU → terminal → diffuser, including every bend", () => {
  for (const zone of zones) {
    const route = trace(zone, "cooling");
    const ducts = route.runs.filter((r) => r.kind === "air");
    const path = services.supplyPath(route);
    assert.ok(path);
    assert.equal(path.source, zone.id.startsWith("N") ? "AHU-N" : "AHU-S");
    assert.equal(path.terminal, `VAV-${zone.id}`);
    assert.equal(path.outlet, `DIF-${zone.id}`);
    assert.deepEqual(path.points, [...ducts[0].path, ...ducts[1].path.slice(1)]);
    assert.deepEqual(path.points.at(-2), zone.terminal);
    assert.deepEqual(path.points.at(-1), zone.outlet);
    assert.equal(services.supplyPath(trace(zone, "power")), undefined);
    assert.equal(services.supplyPath(trace(zone, "bms")), undefined);
    assert.equal(services.supplyPath({...route, runs: ducts.slice(1)}), undefined);
  }
});
