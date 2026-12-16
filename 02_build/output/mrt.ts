import rail from "../../01_evidence/output/rail.json" with { type: "json" };
export const codes = ["CC32", "EW15"] as const;
export type Code = (typeof codes)[number];
export const stations = {
  CC32: {
    ...rail.stations.CC32,
    name: "Prince Edward Road",
    slug: "prince-edward-road",
    line: "Circle Line",
    colour: "#e68b00",
  },
  EW15: {
    ...rail.stations.EW15,
    name: "Tanjong Pagar",
    slug: "tanjong-pagar",
    line: "East West Line",
    colour: "#008552",
  },
};
export type Direction = {
  towards: string;
  next: string;
  nextCode: string;
  label: string;
  scope: string;
  regular: string;
  sunday: string;
  last: string;
  other: [string, string][];
};
// Same order as the mapped tracks: west-going then east-going. See mrt.md for sources.
export const directions: Record<Code, [Direction, Direction]> = {
  CC32: [
    {
      towards: "HarbourFront",
      next: "Cantonment",
      nextCode: "CC31",
      label: "Clockwise",
      scope: "Full loop",
      regular: "06:01",
      sunday: "06:25",
      last: "22:40",
      other: [
        ["Ends at Marina Bay", "22:53"],
        ["Ends at Mountbatten", "23:33"],
        ["Ends at Bartley", "23:55"],
      ],
    },
    {
      towards: "Marina Bay",
      next: "Marina Bay",
      nextCode: "CC33",
      label: "Anticlockwise",
      scope: "Ends at Caldecott",
      regular: "05:54",
      sunday: "06:19",
      last: "23:58",
      other: [],
    },
  ],
  EW15: [
    {
      towards: "Tuas Link",
      next: "Outram Park",
      nextCode: "EW16",
      label: "Westbound",
      scope: "To Tuas Link",
      regular: "06:02",
      sunday: "06:28",
      last: "00:00",
      other: [],
    },
    {
      towards: "Pasir Ris",
      next: "Raffles Place",
      nextCode: "EW14",
      label: "Eastbound",
      scope: "To Pasir Ris",
      regular: "05:56",
      sunday: "06:24",
      last: "00:05",
      other: [["Changi Airport connection", "23:21"]],
    },
  ],
};
export const patterns = ["Mon–Fri", "Saturday", "Sunday / PH"] as const;
export type Pattern = (typeof patterns)[number];
const holidays = new Set([
  "20261225",
  "20270101",
  "20270206",
  "20270207",
  "20270208",
  "20270310",
  "20270326",
  "20270501",
  "20270517",
  "20270520",
  "20270809",
  "20271028",
  "20271225",
]);
export const dayMs = 86400000;
const MIN_RAIL_MS = -62135596800000;
const MAX_RAIL_MS = 253402214400000;

export function railDay(now: number) {
  if (!Number.isFinite(now) || now < MIN_RAIL_MS || now > MAX_RAIL_MS) {
    return {
      date: "1970-01-01",
      day: patterns[0],
      minute: 0,
      eve: false,
      inCalendar: false,
    };
  }
  // Singapore is UTC+08. 03:00 is our display boundary, not an operator rule.
  const sg = now + 8 * 3600000;
  const start = Math.floor((sg - 3 * 3600000) / dayMs) * dayMs;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const date = iso(start),
    weekday = new Date(start).getUTCDay();
  const day: Pattern =
    holidays.has(date.replaceAll("-", "")) || weekday === 0
      ? patterns[2]
      : weekday === 6
        ? patterns[1]
        : patterns[0];
  return {
    date,
    day,
    minute: Math.floor((sg - start) / 60000),
    // Flag New Year's Eve even when the next year's calendar isn't bundled.
    eve: date.endsWith("-12-31") || holidays.has(iso(start + dayMs).replaceAll("-", "")),
    inCalendar: date >= "2026-12-13" && date < "2028-01-01",
  };
}
export function clock(minutes: number) {
  const safe = Number.isFinite(minutes) ? Math.max(0, Math.floor(minutes)) : 0;
  return [Math.floor(safe / 60) % 24, safe % 60].map((n) => String(n).padStart(2, "0")).join(":");
}
export function boundaries(dir: Direction, { day }: { day: Pattern }) {
  const toMinute = (value: string) => {
    const [h, m] = value.split(":").map(Number);
    return 60 * h + m;
  };
  const first = toMinute(day === patterns[2] ? dir.sunday : dir.regular);
  const end = toMinute(dir.last);
  return { first, last: end < first ? end + 1440 : end };
}

// Playback seconds are illustrative. Use arc length, never an entrance point or ETA.
export function trainPose(track: { p: number[][]; at: number }, seconds: number) {
  const safeSeconds = Number.isFinite(seconds) ? seconds : 0;
  const t = Math.max(0, Math.min(12, safeSeconds));
  const phase = t < 5 ? "Approaching" : t <= 7 ? "At station" : t < 12 ? "Departing" : "Departed";
  if (
    !track ||
    !Array.isArray(track.p) ||
    !Number.isInteger(track.at) ||
    track.at < 0 ||
    track.at >= track.p.length
  ) {
    return { x: 0, y: 0, angle: 0, phase };
  }
  const anchor = track.p[track.at];
  if (
    !Array.isArray(anchor) ||
    anchor.length < 2 ||
    !Number.isFinite(anchor[0]) ||
    !Number.isFinite(anchor[1])
  ) {
    return { x: 0, y: 0, angle: 0, phase };
  }
  const step = t < 5 ? -1 : 1;
  let distance = 130 * (Math.max(0, Math.abs(t - 6) - 1) / 5) ** 2;
  for (let i = track.at; ; i += step) {
    const curr = track.p[i];
    const next = track.p[i + step];
    if (
      !Array.isArray(curr) ||
      curr.length < 2 ||
      !Number.isFinite(curr[0]) ||
      !Number.isFinite(curr[1])
    ) {
      return { x: anchor[0], y: anchor[1], angle: 0, phase };
    }
    if (
      !Array.isArray(next) ||
      next.length < 2 ||
      !Number.isFinite(next[0]) ||
      !Number.isFinite(next[1])
    ) {
      return { x: curr[0], y: curr[1], angle: 0, phase };
    }
    const [x, y] = curr;
    const dx = next[0] - x,
      dy = next[1] - y,
      length = Math.hypot(dx, dy);
    if (distance <= length || !track.p[i + 2 * step]) {
      const fraction = length > 0 ? Math.min(distance / length, 1) : 0;
      return {
        x: x + fraction * dx,
        y: y + fraction * dy,
        angle: (Math.atan2(step * dy, step * dx) * 180) / Math.PI,
        phase,
      };
    }
    distance -= length;
  }
}
