export const equipment = [
  {
    tag: "AHU",
    name: "Air handling unit",
    x: -34,
    z: -5,
    need: "Supply temperature, fan status, airflow and the zone served.",
    color: 0x00857e,
  },
  {
    tag: "DB",
    name: "Distribution board",
    x: -16,
    z: -16,
    need: "Feeder mapping, interval energy and meter multiplier.",
    color: 0xc87335,
  },
  {
    tag: "IAQ",
    name: "Air quality sensor",
    x: -21,
    z: 19,
    need: "Zone, CO₂, temperature, humidity, calibration and approved limits.",
    color: 0x4c639b,
  },
];
export const floors = [9, 8];
export const assets = floors.flatMap((level) =>
  equipment.map((e) => ({ ...e, level, id: `L0${level}-${e.tag}` })),
);
