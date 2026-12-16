import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";

// Deliberately fictional GTFS for parser tests, never shipped as service information.
const files: Record<string, string> = {
  agency: "agency_timezone,agency_name\nAsia/Singapore,Fixture",
  routes: "route_id,route_type\ncc,1\new,1\nbus,3",
  stops: `stop_id,stop_name,parent_station
cc,Prince Edward Road,
p,"Platform, 1",cc
w,CC31 Cantonment MRT Station,
e,Marina Bay,
t,EW15,
r,Raffles Place,
o,Outram Park,`,
  calendar: `service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date
regular,1,1,1,1,1,0,0,20261201,20261231`,
  calendar_dates: `service_id,date,exception_type
regular,20261214,2
extra,20261214,1`,
  trips: `route_id,trip_id,service_id,trip_headsign
cc,one,regular,"Loop, clockwise"
cc,two,extra,Special
cc,back,regular,Return
ew,late,regular,Eastbound`,
  stop_times: `trip_id,stop_id,stop_sequence,departure_time,pickup_type,timepoint
one,w,15,09:08:00,,1
one,p,10,09:06:00,,1
two,p,3,9:12:00,,1
two,w,4,09:15:00,,1
back,p,1,09:00:00,,1
back,e,2,09:05:00,,1
late,t,1,24:03:00,,1
late,r,2,24:05:00,,1`,
};
function zip(data = files) {
  return zipSync(
    Object.fromEntries(
      Object.entries(data).map(([k, v]) => [`${k}.txt`, strToU8(`\ufeff${v.replaceAll("\n", "\r\n")}`)]),
    ),
  );
}
async function reader() {
  assert.ok(existsSync("02_build/output/gtfs.ts"), "Missing GTFS reader");
  return import("../02_build/output/gtfs.ts");
}

test("fixed GTFS departures resolve station parents, adjacent stops, exception days and past midnight", async () => {
  const { parseSchedule, upcoming } = await reader();
  const feed = parseSchedule(zip());
  const query = (time: string, station: "CC32" | "EW15", direction: 0 | 1) =>
    upcoming(feed, Date.parse(`${time}+08:00`), station, direction);
  assert.deepEqual(
    query("2026-12-14T09:00:00", "CC32", 0).map((v) => v.time),
    ["09:12"],
  );
  assert.deepEqual(
    query("2026-12-15T08:59:00", "CC32", 0).map((v) => v.time),
    ["09:06"],
  );
  assert.deepEqual(
    query("2026-12-15T08:59:00", "CC32", 1).map((v) => v.time),
    ["09:00"],
  );
  assert.equal(query("2026-12-16T00:02:10", "EW15", 1)[0].wait, 1);
  assert.equal(query("2026-12-16T00:04:00", "EW15", 1).length, 0);
  assert.equal(query("2027-01-05T09:00:00", "CC32", 0).length, 0);
});

test("templates, approximate calls and unavailable boarding are never announced as departures", async () => {
  const { parseSchedule, upcoming } = await reader();
  const at = Date.parse("2026-12-15T08:59:00+08:00");
  for (const change of [
    { frequencies: "trip_id,start_time,end_time,headway_secs\none,07:00:00,10:00:00,240" },
    { stop_times: files.stop_times.replace("09:06:00,,1", "09:06:00,,0") },
    { stop_times: files.stop_times.replace("09:06:00,,1", "09:06:00,1,1") },
    { feed_info: "feed_publisher_name,feed_end_date\nTest,20261214" },
    { stop_times: `${files.stop_times}\none,unknown,12,09:07:00,,1` },
  ] as Record<string, string>[])
    assert.equal(upcoming(parseSchedule(zip({ ...files, ...change })), at, "CC32", 0).length, 0);
});

test("invalid GTFS data fails closed rather than inferring service", async () => {
  const { parseSchedule } = await reader();
  for (const change of [
    { calendar: files.calendar.replace("20261201", "bogus") },
    { agency: files.agency.replace("Asia/Singapore", "Europe/Paris") },
    { stop_times: files.stop_times.replace("09:06:00", "09:65:00") },
    { stop_times: files.stop_times.replace("one,w,15", "one,w,10") },
    { routes: "route_id,route_type\ncc,3\new,3" },
  ] as Record<string, string>[])
    assert.throws(() => parseSchedule(zip({ ...files, ...change })));
  assert.throws(() => parseSchedule(new Uint8Array([1, 2, 3])));
});

test("plain adjacent names and upstream Singapore MRT labels resolve to codes, not raw names", async () => {
  const { parseSchedule } = await reader();
  const feed = parseSchedule(
    zip({ ...files, stops: files.stops.replace("CC31 Cantonment MRT Station", "Cantonment") }),
  );
  assert.equal(feed.entries.filter((e) => e.next === "CC31").length, 2);
});

test("departure ordering uses exact seconds across midnight, not rounded minute counts", async () => {
  const { parseSchedule, upcoming } = await reader();
  const feed = parseSchedule(
    zip({
      ...files,
      trips: `${files.trips}\new,early,regular,Eastbound`,
      stop_times: `${files.stop_times.replace("24:03:00", "24:00:10")}\nearly,t,1,23:59:55,,1\nearly,r,2,24:02:00,,1`,
    }),
  );
  const trips = upcoming(feed, Date.parse("2026-12-15T23:59:50+08:00"), "EW15", 1);
  assert.deepEqual(
    trips.map((t) => [t.time, t.nextDay]),
    [
      ["23:59", false],
      ["00:00", true],
    ],
  );
});

test("empty archive, inverted or multi-row feed_info and compressed/inflated ZIP size caps fail closed", async () => {
  const { parseSchedule } = await reader();
  assert.throws(() => parseSchedule(new Uint8Array(0)), /Empty GTFS archive/);
  assert.throws(
    () =>
      parseSchedule(
        zip({
          ...files,
          feed_info: "feed_publisher_name,feed_start_date,feed_end_date\nTest,20261231,20261201",
        }),
      ),
    /feed_info/,
  );
  assert.throws(
    () =>
      parseSchedule(
        zip({
          ...files,
          feed_info:
            "feed_publisher_name,feed_start_date,feed_end_date\nOne,20261201,20261231\nTwo,20261201,20261231",
        }),
      ),
    /feed_info/,
  );

  // Archive exceeding compressed or decompressed byte limits fails closed
  const validZip = zip();
  assert.throws(() => parseSchedule(validZip, { maxZipBytes: validZip.length - 1 }), /GTFS ZIP/);
  assert.throws(() => parseSchedule(validZip, { maxUnzippedBytes: 128 }), /exceed/i);
});

test("upcoming fails closed returning empty list on NaN or out-of-range timestamps", async () => {
  const { parseSchedule, upcoming } = await reader();
  const feed = parseSchedule(zip());
  for (const badNow of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e20, -1e20]) {
    assert.deepEqual(upcoming(feed, badNow, "CC32", 0), []);
  }
});

test("parseSchedule enforces strict CSV quoting, non-empty rail/stop/service IDs, Uint8Array input, and valid limits", async () => {
  const { parseSchedule } = await reader();

  // 1. Valid RFC 4180 doubled quotes inside a quoted field remain accepted
  const escapedFeed = parseSchedule(
    zip({
      ...files,
      stops: files.stops.replace('"Platform, 1"', '"Platform ""1"", main"'),
    }),
  );
  assert.equal(escapedFeed.entries.length > 0, true);

  // 2. Malformed mid-field or trailing unquoted quotes fail closed
  assert.throws(
    () =>
      parseSchedule(
        zip({
          ...files,
          stops: files.stops.replace('"Platform, 1"', '"Platform, 1"extra'),
        }),
      ),
    /Invalid GTFS quotation/,
  );
  assert.throws(
    () =>
      parseSchedule(
        zip({
          ...files,
          stops: files.stops.replace("Marina Bay", 'Marina"Bay'),
        }),
      ),
    /Invalid GTFS quotation/,
  );

  // 3. Empty stop_id, empty rail route_id, and empty rail service_id fail closed instead of poisoning maps
  assert.throws(
    () =>
      parseSchedule(
        zip({
          ...files,
          stops: `${files.stops}\n,Prince Edward Road,`,
        }),
      ),
    /stop_id/i,
  );
  assert.throws(
    () =>
      parseSchedule(
        zip({
          ...files,
          routes: `${files.routes}\n,1`,
        }),
      ),
    /route_id/i,
  );
  assert.throws(
    () =>
      parseSchedule(
        zip({
          ...files,
          trips: `${files.trips}\ncc,orphan,,NoService`,
        }),
      ),
    /Duplicate or empty trip/,
  );

  // 4. Non-Uint8Array input and malformed ParseLimits fail closed
  assert.throws(() => parseSchedule(null as unknown as Uint8Array), /Invalid GTFS archive/);
  assert.throws(() => parseSchedule("not-bytes" as unknown as Uint8Array), /Invalid GTFS archive/);
  const validZip = zip();
  for (const badLimits of [
    { maxZipBytes: 0 },
    { maxZipBytes: -5 },
    { maxZipBytes: Number.NaN },
    { maxZipBytes: 1.5 },
    { maxUnzippedBytes: 0 },
    { maxUnzippedBytes: Number.POSITIVE_INFINITY },
  ]) {
    assert.throws(() => parseSchedule(validZip, badLimits), /limit/i);
  }
});

test("parseSchedule rejects NUL bytes, non-object limits, and duplicate stop/route IDs; upcoming fails closed on malformed feeds", async () => {
  const { parseSchedule, upcoming } = await reader();
  const validZip = zip();

  // 1. Non-object / null / array limits fail closed
  for (const badLimits of [null, "bad", 42, []]) {
    assert.throws(
      () => parseSchedule(validZip, badLimits as unknown as Record<string, unknown>),
      /Invalid GTFS size limit/,
    );
  }

  // 2. Raw NUL byte inside any GTFS .txt table fails closed
  assert.throws(
    () =>
      parseSchedule(
        zip({
          ...files,
          stops: files.stops.replace("Marina Bay", "Marina\0Bay"),
        }),
      ),
    /NUL byte/i,
  );

  // 3. Duplicate stop_id in stops.txt and duplicate rail route_id in routes.txt fail closed
  assert.throws(
    () =>
      parseSchedule(
        zip({
          ...files,
          stops: `${files.stops}\ncc,Duplicate Station,`,
        }),
      ),
    /Duplicate stop_id/i,
  );
  assert.throws(
    () =>
      parseSchedule(
        zip({
          ...files,
          routes: `${files.routes}\ncc,1`,
        }),
      ),
    /Duplicate route_id/i,
  );

  // 4. upcoming() fails closed returning [] on null/malformed feed or unknown station/direction
  const now = Date.parse("2026-12-15T08:59:00+08:00");
  assert.deepEqual(upcoming(null as unknown as ReturnType<typeof parseSchedule>, now, "CC32", 0), []);
  assert.deepEqual(
    upcoming({} as unknown as ReturnType<typeof parseSchedule>, now, "CC32", 0),
    [],
  );
  const feed = parseSchedule(validZip);
  assert.deepEqual(upcoming(feed, now, "INVALID" as "CC32", 0), []);
  assert.deepEqual(upcoming(feed, now, "CC32", 9 as 0), []);
});
