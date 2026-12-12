import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

test("the office and residential outlines share a metre frame with the bus and rail layer", () => {
  const path = "01_evidence/output/district.json";
  assert.ok(existsSync(path), "Missing GIS extract");
  const data = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(data.origin, [103.8437516, 1.273177]);
  for (const ring of [data.podium, data.shaft]) {
    assert.ok(ring.length > 12);
    assert.ok(ring.every(([x, z]: number[]) => Math.abs(x) < 65 && Math.abs(z) < 35));
  }
  assert.ok(data.roads.some((r: { name: string }) => r.name === "Anson Road"));
  assert.ok(data.stops.find((s: { ref: string }) => s.ref === "05651").p[0] < 0);
  assert.ok(data.stops.find((s: { id: number }) => s.id === 13987546455).p[0] > 0);
});
