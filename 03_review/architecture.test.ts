import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Raycaster, Vector3, Mesh, type Group, InstancedMesh, Matrix4 } from "three";
import { buildModel, top } from "../02_build/output/model.ts";

const whole = buildModel(0);
whole.updateMatrixWorld(true);
function surface(root: Group, name: string) {
  const part = root.getObjectByName(name);
  assert.ok(part instanceof Mesh, `Missing mesh: ${name}`);
  assert.ok(part.geometry.attributes.position.count > 2);
  return part;
}
function hit(root: Group, name: string, x: number, z: number) {
  const ray = new Raycaster(new Vector3(x, 240, z), new Vector3(0, -1, 0));
  return ray.intersectObject(surface(root, name)).length > 0;
}

test("the public-space void continues up to a separate recessed canopy", () => {
  for (let n = 2; n <= 9; n++) {
    assert.ok(hit(whole, `office-${n}`, -12, -16));
    assert.ok(!hit(whole, `office-${n}`, -5, 0));
    if (n >= 4) surface(whole, `terrace-${n}`);
  }
  assert.ok(hit(whole, "canopy", -5, 0));
  for (const n of [8, 9]) {
    const floor = buildModel(n);
    floor.updateMatrixWorld(true);
    assert.ok(!hit(floor, `office-${n}`, -5, 0));
    assert.ok(new Box3().setFromObject(surface(floor, "canopy")).max.y < 0);
    assert.ok(hit(floor, `terrace-${n}`, n === 8 ? 18 : 6, n === 8 ? 10 : 16));
  }
});

test("residential corners open locally, not on every floor", () => {
  for (const [n, x, z] of [
    [25, -6, -16],
    [29, -40, 19],
    [37, -38, -14],
    [41, -6, -16],
  ]) {
    assert.ok(hit(whole, `garden-${n}`, x, z));
    assert.ok(!hit(whole, `envelope-${n}`, x, z));
    assert.ok(hit(whole, `envelope-${n - 1}`, x, z));
    assert.ok(hit(whole, `envelope-${n}`, -25, -5));
  }
  surface(whole, "garden-34");
});

test("each upper envelope fits above its slab and below the next slab or roof deck", () => {
  for (let n = 10; n <= 45; n++) {
    const bounds = new Box3().setFromObject(surface(whole, `envelope-${n}`));
    const ceiling = surface(whole, n === 45 ? "sky-deck" : `slab-${n + 1}`).position.y;
    assert.ok(
      bounds.min.y > top(n - 1) && bounds.max.y <= ceiling + 0.001,
      `L${n} crosses another floor`,
    );
  }
});

test("crown is removable and the western pool hooks around the southern return within 215 m", () => {
  assert.ok(whole.getObjectByName("crown"));
  assert.ok(hit(whole, "sky-pool", -44, 2) && hit(whole, "sky-pool", -39, 20));
  assert.ok(!hit(whole, "sky-pool", -27, -4));
  const bounds = new Box3().setFromObject(whole, true);
  assert.ok(Math.abs(bounds.max.y - top(45)) < 0.01, `Geometry reaches ${bounds.max.y} m`);
});

test("the screen louvres bear on the crown ring at both ends", () => {
  const bars = whole.getObjectByName("crown")?.children.find((m) => m instanceof InstancedMesh);
  assert.ok(bars instanceof InstancedMesh);
  let checked = 0;
  const matrix = new Matrix4();
  for (let i = 0; i < bars.count; i++) {
    bars.getMatrixAt(i, matrix);
    if (new Vector3().setFromMatrixScale(matrix).y < 0.2) continue;
    for (const sign of [-1, 1]) {
      const p = new Vector3(sign * 0.49, 0, 0).applyMatrix4(matrix);
      assert.ok(hit(whole, "roof-ring", p.x, p.z), `Unsupported end at ${p.x},${p.z}`);
    }
    checked++;
  }
  assert.ok(checked > 0);
});
