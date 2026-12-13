const equipment = [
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
// Preserve the draft keys. The original generic L8 AHU now represents the
// south study branch. These are diagram anchors, not commissioned asset tags.
const [ahu,board,iaq]=equipment;
const eighth=[
  {...ahu,x:-26,z:11.6},
  {...ahu,tag:'AHU-N',name:'Air handling unit · North', x:-12,z:-12},
  {...board,x:-34,z:-10},
  {...iaq,x:-8,z:20},
];
export const assets = floors.flatMap((level) =>
  (level===8?eighth:equipment).map((e) => ({ ...e, level, id: `L0${level}-${e.tag}`,label:level===8&&e.tag==='AHU'?'AHU-S':e.tag })),
);
