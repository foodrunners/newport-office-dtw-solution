import { test } from "node:test";
import assert from "node:assert/strict";
import { top, plate } from "../02_build/output/model.ts";
import { assets } from "../02_build/output/assets.ts";

function contains(ring: number[][], x: number, z: number) {
  let inside = false;
  ring.forEach(([x1, z1], i) => {
    const [x2, z2] = ring[(i + 1) % ring.length];
    if (z1 > z !== z2 > z && x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1) inside = !inside;
  });
  return inside;
}

test("Anson finger retreats from L4, leaving two wings and a non-lettable recess", () => {
  const east = (n: number) => Math.max(...plate(n).map(([x]) => x));
  assert.ok(contains(plate(3), 51, -23));
  for (let n = 4; n <= 9; n++) assert.ok(east(n) < east(n - 1));
  for (const n of [8, 9]) {
    assert.ok(contains(plate(n), -7, -16) && contains(plate(n), -7, 17));
    assert.ok(!contains(plate(n), -7, 0), "Canopy should not be office floor");
  }
  assert.ok(contains(plate(8), 5, 16) && !contains(plate(9), 5, 16));
  assert.ok(contains(plate(9), 1, -16) && !contains(plate(9), 1, 16));
});

test("45 storeys reach the published roof; the upper office plates step back", () => {
  assert.equal(top(0), 0);
  assert.equal(top(45), 215);
  for (let n = 1; n <= 45; n++) assert.ok(top(n) > top(n - 1));
  const east = (n: number) => Math.max(...plate(n).map((p) => p[0]));
  assert.ok(east(8) > east(9));
});
test("every illustrative asset anchor lies inside the correct conceptual plate", () => {
  assert.equal(new Set(assets.map((a) => a.id)).size, 6);
  for (const { level, x, z } of assets) {
    assert.ok(contains(plate(level), x, z));
  }
});
