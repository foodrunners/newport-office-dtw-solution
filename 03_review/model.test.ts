import { test } from "node:test";
import assert from "node:assert/strict";
import { top, plate } from "../02_build/output/model.ts";
import { assets } from "../02_build/output/assets.ts";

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
    const ring = plate(level);
    let inside = false;
    ring.forEach(([x1, z1], i) => {
      const [x2, z2] = ring[(i + 1) % ring.length];
      if (z1 > z !== z2 > z && x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1) inside = !inside;
    });
    assert.ok(inside);
  }
});
