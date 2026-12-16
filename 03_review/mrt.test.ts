import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import district from "../01_evidence/output/district.json" with { type: "json" };

test("MRT tracks share Newport's metre frame and stop on the railway, not at entrances", () => {
  const file = "01_evidence/output/rail.json";
  assert.ok(existsSync(file), "Missing nearby rail extract");
  const rail = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(rail.origin, district.origin);
  for (const [code, entrance, x, y] of [
    ["CC32", 13987546455, 389, -5],
    ["EW15", 1839626476, 226, -370],
  ] as const) {
    const entry = district.stops.find((s) => s.id === entrance);
    assert.ok(entry && entry.kind === "MRT");
    const station = rail.stations[code];
    assert.equal(station.entrance, entrance);
    assert.equal(station.tracks.length, 2);
    for (const [i, track] of station.tracks.entries()) {
      const p = track.p[track.at];
      assert.ok(Math.hypot(x - p[0], y - p[1]) < 10);
      assert.ok(Math.hypot(entry.p[0] - p[0], entry.p[1] - p[1]) > 50);
      assert.ok(track.at > 0 && track.at < track.p.length - 1);
      assert.equal(track.p[0][0] > track.p.at(-1)[0], i === 0);
    }
  }
});

async function metro() {
  assert.ok(existsSync("02_build/output/mrt.ts"), "Missing station schedules");
  return import("../02_build/output/mrt.ts");
}

test("Singapore rail dates retain post-midnight last trains and flag holidays and extensions", async () => {
  const { railDay, directions, boundaries, clock } = await metro();
  const late = railDay(Date.parse("2026-12-13T16:03:00Z"));
  assert.equal(late.date, "2026-12-13");
  assert.equal(late.day, "Sunday / PH");
  assert.equal(late.minute, 1443);
  assert.equal(clock(late.minute), "00:03");
  const west = boundaries(directions.EW15[0], late);
  assert.deepEqual([west.first, west.last], [388, 1440]);
  const east = boundaries(directions.EW15[1], late);
  assert.equal(east.last - late.minute, 2);
  assert.equal(railDay(Date.parse("2026-12-13T19:00:00Z")).date, "2026-12-14");
  assert.ok(railDay(Date.parse("2026-12-24T15:10:00Z")).eve);
  assert.equal(railDay(Date.parse("2026-12-25T02:00:00Z")).day, "Sunday / PH");
  const yearEnd = railDay(Date.parse("2027-12-31T14:00:00Z"));
  assert.ok(yearEnd.eve || !yearEnd.inCalendar, "Do not count down across an unverified New Year's Eve");
  assert.ok(!railDay(Date.parse("2028-01-11T03:00:00Z")).inCalendar);
  const normal = railDay(Date.parse("2026-12-14T00:30:00Z"));
  assert.equal(normal.day, "Mon–Fri");
  assert.equal(boundaries(directions.CC32[0], normal).first, 361);
  assert.equal(boundaries(directions.CC32[0], normal).last, 1360);
  assert.deepEqual(
    directions.CC32[0].other.map((r) => r[1]),
    ["22:53", "23:33", "23:55"],
  );
  assert.equal(boundaries(directions.CC32[1], late).first, 379);
  assert.equal(boundaries(directions.EW15[1], normal).first, 356);
});

test("each illustrative train follows its selected way, dwells on its stop and leaves in the right direction", async () => {
  const { codes, stations, trainPose } = await metro();
  for (const c of codes)
    for (const [i, track] of stations[c].tracks.entries()) {
      const [x, y] = track.p[track.at];
      const pose = (t: number) => trainPose(track, t);
      assert.equal(pose(0).phase, "Approaching");
      for (const t of [5, 6, 7]) {
        const a = pose(t);
        assert.ok(Math.abs(a.x - x) + Math.abs(a.y - y) < 0.001);
        assert.equal(a.phase, "At station");
      }
      assert.equal(pose(12).phase, "Departed");
      for (let step = 0; step < 120; step++) {
        const a = pose(step / 10),
          b = pose((step + 1) / 10);
        assert.ok(Number.isFinite(a.angle));
        assert.ok(i === 0 ? b.x <= a.x : b.x >= a.x);
      }
    }
});

test("trainPose, clock and railDay fail closed on NaN or out-of-range inputs", async () => {
  const { trainPose, clock, railDay } = await metro();
  const track = {
    p: [
      [0, 0],
      [100, 0],
      [200, 0],
    ],
    at: 1,
  };
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const pose = trainPose(track, bad);
    assert.equal(Number.isFinite(pose.x), true);
    assert.equal(Number.isFinite(pose.y), true);
    assert.equal(Number.isFinite(pose.angle), true);
    assert.equal(pose.phase, "Approaching");
  }
  const zeroSegPose = trainPose(
    {
      p: [
        [10, 10],
        [10, 10],
        [10, 10],
      ],
      at: 1,
    },
    6,
  );
  assert.equal(Number.isFinite(zeroSegPose.x), true);
  assert.equal(Number.isFinite(zeroSegPose.y), true);

  assert.equal(clock(Number.NaN), "00:00");
  assert.equal(clock(-5), "00:00");

  for (const badNow of [Number.NaN, Number.POSITIVE_INFINITY, 1e20, -1e20]) {
    const out = railDay(badNow);
    assert.equal(out.inCalendar, false);
    assert.match(out.date, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test("trainPose fails closed cleanly on malformed tracks, boundary at-indices, and non-finite coordinates", async () => {
  const { trainPose } = await metro();

  // 1. Null / empty / short tracks never throw TypeError and always return finite coordinates
  for (const badTrack of [
    null,
    { p: [], at: 0 },
    { p: [[10, 20]], at: 0 },
    { p: [[10, 20], [30, 40]], at: 5 },
    { p: [[10, 20], [30, 40]], at: -1 },
  ]) {
    const pose = trainPose(badTrack as unknown as { p: number[][]; at: number }, 2);
    assert.equal(Number.isFinite(pose.x), true);
    assert.equal(Number.isFinite(pose.y), true);
    assert.equal(Number.isFinite(pose.angle), true);
  }

  // 2. Boundary anchor (at === 0 approaching with step=-1, or at === p.length-1 departing with step=+1)
  const startBoundary = trainPose(
    {
      p: [
        [15, 25],
        [45, 25],
      ],
      at: 0,
    },
    1,
  );
  assert.deepEqual(startBoundary, { x: 15, y: 25, angle: 0, phase: "Approaching" });

  const endBoundary = trainPose(
    {
      p: [
        [15, 25],
        [45, 25],
      ],
      at: 1,
    },
    10,
  );
  assert.deepEqual(endBoundary, { x: 45, y: 25, angle: 0, phase: "Departing" });

  // 3. Non-finite coordinates in track points fail closed without emitting NaN
  const nanCoord = trainPose(
    {
      p: [
        [0, 0],
        [10, Number.NaN],
        [20, 0],
      ],
      at: 1,
    },
    2,
  );
  assert.equal(Number.isFinite(nanCoord.x), true);
  assert.equal(Number.isFinite(nanCoord.y), true);
  assert.equal(Number.isFinite(nanCoord.angle), true);
});
