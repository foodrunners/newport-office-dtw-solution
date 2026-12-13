import * as T from "three";
import district from "../../01_evidence/output/district.json" with { type: "json" };
import { codes, stations, trainPose, type Code } from "./mrt.ts";

export type RailChoice = { code: Code; way: 0 | 1 };
export function exitFor(code: Code) {
  const stop = district.stops.find((s) => s.id === stations[code].entrance);
  if (!stop) throw new Error(`Missing ${code} entrance`);
  return stop;
}

// Lift the railway above the low context blocks for legibility. Heights and
// symbol sizes are diagrammatic. Horizontal coordinates stay in OSM metres.
export function railModel() {
  const group = new T.Group();
  const train = new T.Group();
  train.name = "demo-train";
  group.add(train);
  function block(
    parent: T.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
  ) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color, fog: false }));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  const navy = "#123446";
  for (const code of codes) {
    const { tracks, colour } = stations[code];
    const [east, south] = exitFor(code).p;
    block(group, east, 12, south, 11, 23, 11, navy).name = `exit-${code}`;
    block(group, east, 24, south, 15, 4, 15, colour);
    for (const track of tracks) {
      const [sx, sz] = track.p[track.at];
      const stop = new T.Mesh(
        new T.CylinderGeometry(12, 12, 4, 36),
        new T.MeshBasicMaterial({ color: navy, fog: false }),
      );
      stop.position.set(sx, 13, sz);
      stop.name = `stop-${track.stop}`;
      group.add(stop);
      const centre = new T.Mesh(
        new T.CylinderGeometry(8, 8, 2, 36),
        new T.MeshBasicMaterial({ color: "white", fog: false }),
      );
      centre.position.set(sx, 15, sz);
      group.add(centre);
      for (let i = 1; i < track.p.length; i++) {
        const [x, z] = track.p[i - 1],
          [u, v] = track.p[i];
        const length = Math.hypot(u - x, v - z);
        const strip = block(group, (x + u) / 2, 10, (z + v) / 2, length + 0.6, 2.4, 5.5, colour);
        strip.rotation.y = -Math.atan2(v - z, u - x);
      }
    }
  }
  // One selected service, facing local +X. The yellow cab leads in both directions.
  for (const x of [-21, 0, 21]) {
    block(train, x, 0, 0, 20, 12, 14, navy);
    block(train, x, 0, 0, 19, 6, 14.6, "#a5ebe8");
    block(train, x, 6, 0, 18, 2, 12, "#ffffff");
    block(train, x, 7, 0, 10, 2, 6, navy);
  }
  block(train, 32, 0, 0, 5, 13, 14, "#ffb634");
  function move({ code, way }: RailChoice, seconds: number) {
    const pose = trainPose(stations[code].tracks[way], seconds);
    train.position.set(pose.x, 23, pose.y);
    train.rotation.y = -T.MathUtils.degToRad(pose.angle);
  }
  return { group, move, train };
}
