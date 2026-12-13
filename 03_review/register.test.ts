import assert from "node:assert/strict";
import test from "node:test";
import { register } from "../02_build/output/register.ts";
import { pointList } from "../02_build/output/services.ts";

test("one spatial feature per service device; shared zones without duplicated points", () => {
  const { features } = register;
  assert.equal(register.type, "FeatureCollection");
  assert.equal(features.length, new Set(features.map((f) => f.id)).size);
  const south = features.find((f) => f.id === "L08-AHU");
  assert.ok(south);
  assert.deepEqual(south.properties.zones, ["SW", "SE"]);
  assert.equal(south.properties.tag, "AHU-S");
  assert.deepEqual(features.find((f) => f.id === "L08-AHU-N")?.properties.zones, ["NW", "NE"]);
  assert.equal(features.find((f) => f.id === "BMS")?.geometry, null);
  assert.deepEqual(features.flatMap((f) => f.properties.points.map((p) => p.id)).sort(), pointList().map((p) => p.id).sort());
  const sensor = features.find((f) => f.id === "L08-IAQ");
  assert.ok(sensor?.geometry);
  assert.deepEqual(sensor.properties.zones, ["SE"]);
  assert.deepEqual(sensor.properties.layers, ["bms"]);
  assert.equal(sensor.properties.confidence, "proposed");
  const [lon, lat] = sensor.geometry.coordinates;
  assert.ok(Math.abs((lon - 103.8437516) * 111290 + 8) < 0.01);
  assert.ok(Math.abs((1.273177 - lat) * 110575 - 20) < 0.01);
});
