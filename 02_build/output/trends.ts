import { schedule, type Frame, type Room } from "./simulation.ts";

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
  const sample = frame.points[id];
  if (sample.value === null) return sample.quality === "missing" ? "Missing" : "Inactive";
  if (typeof sample.value === "string") return sample.value;
  const unit = units.get(id) ?? "";
  return `${sample.value.toFixed(digits(unit))}${compact ? "" : ` ${unit}`}`;
}

export function trendLine(
  data: Frame[],
  id: string,
  x: (t: number) => number,
  y: (v: number) => number,
) {
  let path = "",
    pen = "M";
  for (const f of data) {
    const v = f.points[id].value;
    if (typeof v !== "number") {
      pen = "M";
      continue;
    }
    path += `${pen}${x(f.minute).toFixed(2)},${y(v).toFixed(2)}`;
    pen = "L";
  }
  return path;
}
