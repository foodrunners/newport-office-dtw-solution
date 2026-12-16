import { unzipSync } from "fflate";
import { type Code, clock, codes, dayMs, directions, stations } from "./mrt.ts";
const names = [
  "agency",
  "routes",
  "stops",
  "trips",
  "stop_times",
  "calendar",
  "calendar_dates",
  "frequencies",
  "feed_info",
];
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
type Service = { start: string; end: string; days: boolean[]; exceptions: Map<string, boolean> };
type Entry = { id: number; station: Code; next: string; seconds: number; service: string };
export type Schedule = { services: Map<string, Service>; entries: Entry[]; from: string; until: string };
export const maxZip = 16 * 1024 * 1024;
export const maxUnzipped = 64 * 1024 * 1024;
export type ParseLimits = { maxZipBytes?: number; maxUnzippedBytes?: number };

function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw Error(reason);
}
// GTFS fields cannot contain newlines. Respect quoted commas and doubled quotes.
function columns(line: string) {
  if (!line.includes('"')) return line.split(",");
  const result: string[] = [];
  let field = "",
    quoted = false,
    atStart = true,
    closed = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        field += c;
      }
    } else if (c === ",") {
      result.push(field);
      field = "";
      atStart = true;
      closed = false;
    } else if (c === '"') {
      check(atStart, "Invalid GTFS quotation.");
      quoted = true;
      atStart = false;
    } else {
      check(!closed, "Invalid GTFS quotation.");
      field += c;
      atStart = false;
    }
  }
  check(!quoted, "Invalid GTFS quotation.");
  return [...result, field];
}
function archive(zip: Uint8Array, limits?: ParseLimits) {
  check(zip instanceof Uint8Array, "Invalid GTFS archive.");
  if (limits !== undefined) {
    check(
      typeof limits === "object" && limits !== null && !Array.isArray(limits),
      "Invalid GTFS size limit.",
    );
  }
  const zipLimit = limits?.maxZipBytes ?? maxZip;
  const unzippedLimit = limits?.maxUnzippedBytes ?? maxUnzipped;
  check(
    Number.isSafeInteger(zipLimit) &&
      zipLimit >= 1 &&
      Number.isSafeInteger(unzippedLimit) &&
      unzippedLimit >= 1,
    "Invalid GTFS size limit.",
  );
  check(zip.length > 0, "Empty GTFS archive.");
  check(zip.length <= zipLimit, "Use a GTFS ZIP up to 16 MiB.");
  let bytes = 0;
  const seen = new Set<string>();
  const files = unzipSync(zip, {
    filter: (f) => {
      if (!names.some((n) => f.name === `${n}.txt`)) return false;
      check(!seen.has(f.name), "Duplicate GTFS file.");
      seen.add(f.name);
      bytes += f.originalSize;
      check(bytes <= unzippedLimit, "Selected tables exceed 64 MiB.");
      return true;
    },
  });
  let actualBytes = 0;
  for (const raw of Object.values(files)) {
    actualBytes += raw.byteLength;
    check(actualBytes <= unzippedLimit, "Selected tables exceed 64 MiB.");
  }
  return function rows(
    name: string,
    required: string,
    callback: (get: (key: string) => string) => void,
    optional = false,
  ) {
    const raw = files[`${name}.txt`];
    if (!raw && optional) return;
    check(raw, `Missing ${name}.txt at ZIP root.`);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(raw);
    check(!text.includes("\0"), `Invalid NUL byte in ${name}.txt.`);
    const lines = text.split(/\r?\n/);
    check(lines.length <= 1500000, "Too many GTFS rows.");
    const head = columns(lines[0]).map((k) => k.trim());
    const index = new Map(head.map((k, i) => [k, i]));
    check(
      index.size === head.length && required.split(" ").every((k) => index.has(k)),
      `Check columns in ${name}.txt.`,
    );
    for (let i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const cells = columns(lines[i]);
      check(cells.length === head.length, `Invalid row in ${name}.txt.`);
      callback((k) => cells[index.get(k) ?? -1]?.trim() ?? "");
    }
  };
}
const aliases = new Map<string, string>();
for (const code of codes) {
  aliases.set(code, code);
  aliases.set(stations[code].name.toUpperCase(), code);
  for (const d of directions[code]) {
    aliases.set(d.nextCode, d.nextCode);
    aliases.set(d.next.toUpperCase(), d.nextCode);
  }
}
function identify(name: string) {
  const upper = name.toUpperCase().replace(/\s+/g, " ").trim();
  const key = upper.split(/[^A-Z0-9]+/).find((k) => aliases.get(k) === k);
  return key ?? aliases.get(upper.replace(/ MRT( STATION)?$/, ""));
}
function validDate(key: string) {
  const d = new Date(`${key.slice(0, 4)}-${key.slice(4, 6)}-${key.slice(6)}T00:00:00Z`);
  check(
    /^\d{8}$/.test(key) &&
      Number.isFinite(d.getTime()) &&
      d.toISOString().slice(0, 10).replaceAll("-", "") === key,
    "Invalid GTFS date.",
  );
  return key;
}
export function parseSchedule(zip: Uint8Array, limits?: ParseLimits): Schedule {
  const rows = archive(zip, limits);
  const services = new Map<string, Service>();
  const entries: Entry[] = [];
  let singapore = false,
    seenFeedInfo = false,
    from = "",
    until = "";
  rows("agency", "agency_timezone", (get) => {
    check(get("agency_timezone") === "Asia/Singapore", "Expected a Singapore agency.");
    singapore = true;
  });
  check(singapore, "No Singapore agency.");
  rows(
    "feed_info",
    "feed_publisher_name",
    (get) => {
      check(!seenFeedInfo, "Expected a single feed_info row.");
      seenFeedInfo = true;
      from = get("feed_start_date");
      until = get("feed_end_date");
      if (from) validDate(from);
      if (until) validDate(until);
      if (from && until) check(from <= until, "Invalid feed_info date range.");
    },
    true,
  );
  rows(
    "calendar",
    `service_id start_date end_date ${weekdays.join(" ")}`,
    (get) => {
      check(
        get("service_id") &&
          !services.has(get("service_id")) &&
          get("start_date") <= get("end_date") &&
          weekdays.every((k) => ["0", "1"].includes(get(k))),
        "Invalid service calendar.",
      );
      services.set(get("service_id"), {
        start: validDate(get("start_date")),
        end: validDate(get("end_date")),
        days: weekdays.map((day) => get(day) === "1"),
        exceptions: new Map(),
      });
    },
    true,
  );
  rows(
    "calendar_dates",
    "service_id date exception_type",
    (get) => {
      const key = get("service_id");
      const service: Service = services.get(key) ?? {
        start: "",
        end: "",
        days: [],
        exceptions: new Map(),
      };
      check(
        key && !service.exceptions.has(get("date")) && ["1", "2"].includes(get("exception_type")),
        "Invalid calendar exception.",
      );
      service.exceptions.set(validDate(get("date")), get("exception_type") === "1");
      services.set(key, service);
    },
    true,
  );
  check(services.size, "No GTFS service calendar.");
  const rails = new Set<string>();
  rows("routes", "route_id route_type", (get) => {
    if (["1", "2", "400", "401", "402"].includes(get("route_type"))) {
      const routeId = get("route_id");
      check(routeId, "Empty route_id in routes.txt.");
      check(!rails.has(routeId), "Duplicate route_id in routes.txt.");
      rails.add(routeId);
    }
  });
  const stops = new Map<string, string>(),
    seenStops = new Set<string>(),
    parents = new Map<string, string>();
  rows("stops", "stop_id stop_name", (get) => {
    const id = get("stop_id");
    check(id, "Empty stop_id in stops.txt.");
    check(!seenStops.has(id), "Duplicate stop_id in stops.txt.");
    seenStops.add(id);
    const code = identify(get("stop_code")) ?? identify(get("stop_name")) ?? aliases.get(id);
    if (code) stops.set(id, code);
    if (get("parent_station")) parents.set(id, get("parent_station"));
  });
  for (const [id, parent] of parents) {
    const code = stops.get(parent);
    if (code) stops.set(id, code);
  }
  const trips = new Map<
    string,
    { service: string; calls: { stop: string; sequence: number; time: string }[] }
  >();
  rows("trips", "route_id service_id trip_id", (get) => {
    if (rails.has(get("route_id"))) {
      check(
        get("trip_id") && get("service_id") && !trips.has(get("trip_id")),
        "Duplicate or empty trip.",
      );
      trips.set(get("trip_id"), { service: get("service_id"), calls: [] });
    }
  });
  rows(
    "frequencies",
    "trip_id",
    (get) => {
      trips.delete(get("trip_id"));
    },
    true,
  );
  rows("stop_times", "trip_id stop_sequence stop_id departure_time", (get) => {
    const trip = trips.get(get("trip_id"));
    if (!trip) return;
    const stop = stops.get(get("stop_id")) ?? "";
    const sequence = Number(get("stop_sequence"));
    check(
      /^\d+$/.test(get("stop_sequence")) && Number.isSafeInteger(sequence) && sequence >= 0,
      "Invalid stop sequence.",
    );
    const timed = ["", "0"].includes(get("pickup_type")) && ["", "1"].includes(get("timepoint"));
    trip.calls.push({ stop, sequence, time: timed ? get("departure_time") : "" });
  });
  for (const { service, calls } of trips.values()) {
    calls.sort((a, b) => a.sequence - b.sequence);
    for (let i = 0; i < calls.length - 1; i++) {
      check(calls[i].sequence !== calls[i + 1].sequence, "Duplicate trip sequence.");
      const { stop, time } = calls[i],
        next = calls[i + 1].stop;
      if (stop !== "CC32" && stop !== "EW15") continue;
      if (!time || !directions[stop].some((d) => d.nextCode === next)) continue;
      check(/^([0-9]|[0-3]\d|4[0-7]):[0-5]\d:[0-5]\d$/.test(time), "Invalid departure time.");
      const [h, m, s] = time.split(":").map(Number);
      entries.push({ id: entries.length, station: stop, next, service, seconds: h * 3600 + m * 60 + s });
    }
  }
  check(entries.length, "No matching fixed rail departures for CC32 or EW15.");
  return { services, entries, from, until };
}

// Search actual civil dates, including the tail of yesterday and the start of tomorrow.
export function upcoming(feed: Schedule, now: number, code: Code, direction: 0 | 1) {
  if (
    !feed ||
    typeof feed !== "object" ||
    !(feed.services instanceof Map) ||
    !Array.isArray(feed.entries) ||
    typeof feed.from !== "string" ||
    typeof feed.until !== "string"
  ) {
    return [];
  }
  const targetDir = Object.hasOwn(directions, code) ? directions[code][direction] : undefined;
  if (!targetDir) return [];
  if (!Number.isFinite(now) || now < -62135596800000 || now > 253402214400000) {
    return [];
  }
  const sg = now + 8 * 3600000,
    midnight = Math.floor(sg / dayMs) * dayMs;
  const found: { at: number; id: number; time: string; wait: number; nextDay: boolean }[] = [];
  for (const shift of [-1, 0, 1]) {
    const start = midnight + shift * dayMs,
      date = new Date(start),
      key = date.toISOString().slice(0, 10).replaceAll("-", "");
    if (key < feed.from || (feed.until && key > feed.until)) continue;
    for (const item of feed.entries) {
      if (item.station !== code || item.next !== targetDir.nextCode) continue;
      const calendar = feed.services.get(item.service);
      if (!calendar) continue;
      const active =
        calendar.exceptions.get(key) ??
        (key >= calendar.start && key <= calendar.end && calendar.days[date.getUTCDay()]);
      if (!active) continue;
      const at = start + item.seconds * 1000,
        delta = at - sg;
      if (delta < 0 || delta > 90 * 60000) continue;
      found.push({
        at,
        id: item.id,
        time: clock(Math.floor(item.seconds / 60)),
        wait: Math.ceil(delta / 60000),
        nextDay: at >= midnight + dayMs,
      });
    }
  }
  return found.sort((a, b) => a.at - b.at).slice(0, 3);
}
