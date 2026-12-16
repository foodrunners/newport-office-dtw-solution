import { cases, end, rooms, schedule, start, step, type Frame, type Room, type Scenario } from "./simulation.ts";

export const trends = {
  temp: { label: "Room temperature", id: (r: Room) => `${r.sensor}.TEMP` },
  co2: { label: "Carbon dioxide", id: (r: Room) => `${r.sensor}.CO2` },
  rh: { label: "Relative humidity", id: (r: Room) => `${r.sensor}.RH` },
  flow: { label: "Delivered airflow", id: (r: Room) => `${r.vav}.FLOW` },
  power: { label: "Tenant power", id: () => "MTR.KW" },
  cooling: { label: "Thermal energy", id: () => "HX.ENERGY" },
};
export type Metric = keyof typeof trends;
export const units = new Map(schedule.map((p) => [p.id, p.unit]));
const digits = (unit: string) => (unit === "ppm" || unit === "L/s" ? 0 : unit === "kW" ? 2 : 1);
export function display(frame: Frame, id: string, compact = false) {
  const sample = frame?.points?.[id];
  if (!sample) return "Missing";
  if (sample.value === null) return sample.quality === "missing" ? "Missing" : "Inactive";
  if (typeof sample.value === "string") return sample.value;
  if (!Number.isFinite(sample.value)) return "Missing";
  const unit = units.get(id) ?? "";
  return `${sample.value.toFixed(digits(unit))}${compact ? "" : ` ${unit}`}`;
}

export function trendLine(
  data: Frame[],
  id: string,
  x: (t: number) => number,
  y: (v: number) => number,
) {
  if (!Array.isArray(data)) return "";
  let path = "",
    pen = "M";
  for (const f of data) {
    const v = f?.points?.[id]?.value;
    if (typeof v !== "number" || !Number.isFinite(v)) {
      pen = "M";
      continue;
    }
    const px = x(f.minute);
    const py = y(v);
    if (!Number.isFinite(px) || !Number.isFinite(py)) {
      pen = "M";
      continue;
    }
    path += `${pen}${px.toFixed(2)},${py.toFixed(2)}`;
    pen = "L";
  }
  return path;
}

export function frameIndexForMinute(minute: number, length: number): number {
  if (!Number.isFinite(length) || length <= 1) return 0;
  if (!Number.isFinite(minute)) return 0;
  const raw = Math.round((minute - start) / step);
  return Math.max(0, Math.min(length - 1, raw));
}

export function safeSeriesBounds(
  values: readonly number[],
  tick: number,
): Readonly<{ lo: number; hi: number }> {
  const stepTick = Number.isFinite(tick) && tick > 0 ? tick : 1;
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return { lo: 0, hi: stepTick };
  const lo = Math.floor(Math.min(...finite) / stepTick) * stepTick;
  const hi = Math.max(lo + stepTick, Math.ceil(Math.max(...finite) / stepTick) * stepTick);
  return { lo, hi };
}

export function resolveSimulationSelection(initial: readonly (string | undefined)[]): Readonly<{
  scenario: Scenario;
  zoneId: Room["id"];
  minute: number;
  metric: Metric;
}> {
  const [name, rawZone, rawTime, rawField] = initial;
  const scenario: Scenario =
    name && Object.hasOwn(cases, name) ? (name as Scenario) : "reference";
  const room = rooms.find((r) => r.id === rawZone) ?? rooms[3];
  const parsedTime = typeof rawTime === "string" && /^\d+$/.test(rawTime) ? Number(rawTime) : Number.NaN;
  const minute =
    Number.isInteger(parsedTime) &&
    parsedTime >= start &&
    parsedTime <= end &&
    (parsedTime - start) % step === 0
      ? parsedTime
      : 660;
  const metric: Metric =
    rawField && Object.hasOwn(trends, rawField) ? (rawField as Metric) : "temp";
  return { scenario, zoneId: room.id, minute, metric };
}
