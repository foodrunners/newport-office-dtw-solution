import { pointList, trace, zones, type Zone } from "./services.ts";

// Synthetic inputs only. See 01_evidence/output/simulation.md for boundaries.
export const source = "simulation.newport.l08.v1";
export const seed = 8045;
export const start = 360,
  end = 1320,
  step = 5;
export const schedule = pointList();
export const onset = 600,
  release = 690;
export const cases = {
  reference: {
    name: "Reference office day",
    note: "Follow the morning start, lunch break and evening shutdown.",
  },
  meeting: {
    name: "SE meeting",
    note: "24 extra people in SE. Compare CO₂, airflow demand and tenant power.",
  },
  damper: {
    name: "SE damper restricted",
    note: "SE delivery is capped at 180 L/s. Check the target and compare SW on the same fan.",
  },
  fan: {
    name: "South fan failure",
    note: "The fan request stays on but run proof is off. SE and SW both lose airflow.",
  },
  water: {
    name: "Warmer chilled water",
    note: "The supply rises from 7 to 12 °C. Both air handlers receive warmer water.",
  },
  lights: {
    name: "SE lighting relay open",
    note: "SE loses 1.4 kW of lighting. Sockets and the separate mechanical feeder stay on.",
  },
  outage: {
    name: "Controller outage",
    note: "Floor readings are missing. The model keeps running and upstream observations remain visible.",
  },
};
export type Scenario = keyof typeof cases;
type Sample =
  { value: number | string; quality: "simulated" } | { value: null; quality: "inactive" | "missing" };
export type Frame = {
  minute: number;
  utc: string;
  scenario: Scenario;
  people: Record<Zone["id"], number>;
  points: Record<string, Sample>;
};
export const rooms = zones.map((zone) => {
  const fan = trace(zone, "cooling").steps.find((device) => device.tag.startsWith("AHU"));
  if (!fan) throw new Error(`Missing air handler for ${zone.id}`);
  const sensor = trace(zone, "bms").steps[0].id;
  return { ...zone, fan, sensor, vav: `VAV-${zone.id}`, relay: `RLY-${zone.id}` };
});
export type Room = (typeof rooms)[number];
const fans = [...new Set(rooms.map((z) => z.fan.id))];
const dt = step / 60;
const epoch = Date.parse("2000-01-03T00:00:00+08:00");
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));
const capacity = { NW: 32, NE: 38, SW: 34, SE: 42 };

export function clock(minute: number) {
  const safe = Number.isFinite(minute) ? Math.max(0, Math.round(minute)) : 0;
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}
function presence(hour: number) {
  if (hour < 8 || hour >= 19) return 0;
  if (hour < 9) return hour - 8;
  if (hour >= 12 && hour < 13) return 0.38;
  return Math.min(1, (19 - hour) / 2);
}

export function simulate(scenario: Scenario): Frame[] {
  let random = seed;
  const state = rooms.map(() => ({ temp: 25.2, co2: 475, rh: 62 }));
  const frames: Frame[] = [];
  let electricity = 0,
    cooling = 0;
  for (let minute = start; minute <= end; minute += step) {
    const hour = minute / 60;
    const event = minute >= onset && minute < release ? scenario : "reference";
    const points: Frame["points"] = {};
    const people: Frame["people"] = { NW: 0, NE: 0, SW: 0, SE: 0 };
    const write = (id: string, value: number | string | null) => {
      points[id] = value === null ? { value, quality: "inactive" } : { value, quality: "simulated" };
    };
    const request = hour >= 7.5 && hour < 19;
    const solar = Math.max(0, Math.sin(((hour - 7) * Math.PI) / 12));
    const outdoor = 27 + 5 * solar;
    const proven = (fan: string) => request && !(event === "fan" && fan === "L08-AHU");
    const water = event === "water" ? 12 : 7;
    const supply = water + 7;
    const loads = new Map(fans.map((fan) => [fan, 0]));
    let power = 0;
    for (const [i, room] of rooms.entries()) {
      const { id, sensor, vav, relay, fan } = room;
      const air = state[i];
      // Draw once per zone per sample, including unoccupied hours. Disturbances
      // must never change the reference attendance in a neighbouring zone.
      random = (random * 16807) % 2147483647;
      const base = Math.round(capacity[id] * presence(hour) * (0.88 + (0.12 * random) / 2147483647));
      const occupants = base + (event === "meeting" && id === "SE" ? 24 : 0);
      people[id] = occupants;
      const lights = hour >= 8 && hour < 19 && !(event === "lights" && id === "SE");
      const tenant = 0.55 + occupants * 0.039 + (lights ? 1.4 : 0);
      power += tenant;
      write(`${relay}.FB`, lights ? "Closed" : "Open");
      const gain = occupants * 0.077 + tenant + 0.5 * (outdoor - air.temp) + 1.8 * solar;
      const target = request ? Math.round(clamp(gain / 0.012 + 310 * (air.temp - 24), 300, 1550)) : 0;
      const opening = event === "damper" && id === "SE" ? Math.min(180, target) : target;
      const flow = proven(fan.id) ? opening : 0;
      const removed = Math.max(0, 0.0012 * flow * (air.temp - supply));
      loads.set(fan.id, (loads.get(fan.id) ?? 0) + removed);
      write(`${vav}.FLOW_SP`, target);
      write(`${vav}.FLOW`, flow);
      write(`${vav}.DAMPER`, (100 * opening) / 1550);
      write(`${sensor}.TEMP`, air.temp);
      write(`${sensor}.RH`, air.rh);
      write(`${sensor}.CO2`, air.co2);

      // Propagate the room to the next sample: 8 kWh/K effective mass,
      // 1,200 m³ mixed volume, 4.2 mL/s CO₂ per occupant and 430 ppm outside.
      air.temp += ((gain - removed) * dt) / 8;
      const fresh = 15 + 0.28 * flow;
      air.co2 += ((occupants * 4200 - fresh * (air.co2 - 430)) * (step * 60)) / 1_200_000;
      const humidityTarget = 65 + occupants * 0.13 - 16 * Math.min(1, removed / 9);
      air.rh += (humidityTarget - air.rh) * dt;
    }
    let thermal = 0;
    for (const [fan, load] of loads) {
      const running = proven(fan);
      write(`${fan}.FAN_REQ`, request ? "On" : "Off");
      write(`${fan}.FAN_RUN`, running ? "On" : "Off");
      write(`${fan}.SAT`, running ? supply : null);
      write(`${fan}.VALVE`, clamp((100 * load) / 36, 0, 100));
      thermal += load;
    }
    // Only the modelled L8 sensible component, not a building billing meter.
    const waterFlow = thermal / (4.186 * 5);
    write("PUMP.RUN", request ? "On" : "Off");
    write("PUMP.DP", request ? 35 + 5 * waterFlow : 0);
    write("CHW.FLOW", waterFlow);
    write("CHW.CHWS", waterFlow ? water : null);
    write("CHW.CHWR", waterFlow ? water + 5 : null);
    write("MTR.KW", power);
    write("MTR.KWH", electricity);
    write("HX.ENERGY", cooling);
    // Mask the observation layer only. The counters and room states continue.
    if (event === "outage") {
      for (const id of Object.keys(points)) {
        if (!/^(HX|PUMP|CHW)\./.test(id)) points[id] = { value: null, quality: "missing" };
      }
    }
    write("DDC.COMMS", event === "outage" ? "Lost" : "Available");
    frames.push({
      minute,
      utc: new Date(epoch + minute * 60000).toISOString(),
      scenario,
      points,
      people,
    });
    electricity += power * dt;
    cooling += thermal * dt;
  }
  return frames;
}

export function formatSimulationDayCsv(day: readonly Frame[]): string {
  const rows = ["source,scenario,seed,utc,sgt,point,role,unit,quality,value"];
  for (const frame of day) {
    for (const { id, role, unit } of schedule) {
      const sample = frame.points[id] ?? { value: null, quality: "missing" as const };
      const { quality, value } = sample;
      const fields = [
        source,
        frame.scenario,
        seed,
        frame.utc,
        clock(frame.minute),
        id,
        role,
        unit,
        quality,
        typeof value === "number" ? Number(value.toFixed(6)) : (value ?? ""),
      ];
      rows.push(fields.map((s) => `"${String(s).replaceAll('"', '""')}"`).join(","));
    }
  }
  return rows.join("\r\n");
}
