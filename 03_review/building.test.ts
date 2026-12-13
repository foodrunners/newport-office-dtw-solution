import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, Vector3 } from "three";
import { codes, stations } from "../02_build/output/mrt.ts";
import { exitFor, railModel } from "../02_build/output/rail-model.ts";
import { simulate, rooms, start, step } from "../02_build/output/simulation.ts";
import { display, trends, trendLine } from "../02_build/output/trends.ts";
import { buildModel, top } from "../02_build/output/model.ts";

test("each level isolates its own architecture at the local origin without invented equipment", () => {
  for (let n = 1; n <= 45; n++) {
    const root = buildModel(n);
    root.updateMatrixWorld(true);
    // Foliage on the double-height gardens can rise above the storey.
    const facade =
      n === 8 || n === 9 ? root : root.getObjectByName(`${n < 10 ? "glass" : "envelope"}-${n}`);
    assert.ok(facade);
    const bounds = new Box3().setFromObject(facade);
    assert.ok(bounds.min.y <= 0.5 && bounds.max.y <= top(n) - top(n - 1) + 0.001, `L${n} extents`);
    if (n > 1) assert.ok(root.getObjectByName(`${n < 10 ? "office" : "slab"}-${n}`), `L${n}`);
    const equipment = root.getObjectByName("equipment");
    assert.equal(Boolean(equipment?.children.length), n === 8 || n === 9);
    assert.ok(!root.getObjectByName("sky-deck"));
    if (n > 10) assert.ok(!root.getObjectByName(`slab-${n - 1}`));
  }
});
test("3D train cab follows each directed track and dwells on the stop, not the exit", () => {
  const { group, move } = railModel();
  const train = group.getObjectByName("demo-train");
  assert.ok(train);
  for (const code of codes)
    for (const way of [0, 1] as const) {
      const track = stations[code].tracks[way];
      const stop = group.getObjectByName(`stop-${track.stop}`);
      assert.ok(stop);
      move({ code, way }, 0);
      const approach = train.position.clone();
      const forward = new Vector3(1, 0, 0).applyQuaternion(train.quaternion);
      move({ code, way }, 6);
      assert.ok(forward.dot(train.position.clone().sub(approach)) > 0);
      const horizontal: number[] = [train.position.x, train.position.z];
      assert.deepEqual(horizontal, track.p[track.at]);
      assert.notDeepEqual(horizontal, exitFor(code).p);
      assert.deepEqual(horizontal, [stop.position.x, stop.position.z]);
      move({ code, way }, 12);
      assert.ok(train.position.distanceTo(stop.position) > 100);
    }
});

test("all zone plots break for missing samples but retain real simulated zeroes", () => {
  const gap = simulate("outage"),
    fan = simulate("fan");
  for (const room of rooms)
    for (const metric of ["co2", "flow", "temp", "power"] as const) {
      const id = trends[metric].id(room);
      const line = trendLine(
        gap,
        id,
        (t) => t,
        (n) => n,
      );
      assert.equal(line.match(/M/g)?.length, 2);
      assert.ok(line.includes("M690.00,"));
      assert.ok(!line.includes("L660.00,"));
      assert.equal(display(gap[(660 - start) / step], id), "Missing");
    }
  assert.equal(display(fan[(660 - start) / step], "VAV-SE.FLOW"), "0 L/s");
});
