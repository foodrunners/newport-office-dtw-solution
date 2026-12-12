import * as T from "three";
import type { Kit } from "./model.ts";
import type { Ring } from "./plans.ts";

export const stone = 0xf6e4c6,
  bronze = 0xba905d,
  frame = 0x274758,
  water = 0x40babb;

export function guard(k: Kit, p: Ring, y: number) {
  k.edge(p, y + 0.49, 0.84, 0.075, 0x7399a3);
  k.edge(p, y + 1.08, 0.075, 0.13, 0xe8dbc1);
  k.along(p, 2.4, (x, z) => k.box(x, y + 0.57, z, 0.075, 1.08, 0.075, frame));
}

// Give each bay a cool daylight gradient and a shaded head. This is baked
// illustration, not a lighting simulation or a photograph of the surroundings.
export function curtainWall(
  k: Kit,
  p: Ring,
  y: number,
  h: number,
  kind: "office" | "suite" | "home" | "lobby",
  name = "",
  hole?: Ring,
) {
  const home = kind === "home",
    office = kind === "office",
    lobby = kind === "lobby";
  k.slab(p, y, h, 0x192f3c, name, hole);
  const pos: number[] = [],
    rgb: number[] = [];
  const head = new T.Color(0x1d3542);
  const tone = new T.Color(home ? 0x81a7b7 : lobby ? 0x44717b : office ? 0x568292 : 0x6993a8);
  k.along(p, home ? 2.46 : office ? 1.61 : 1.91, (x, z, a, j, len) => {
    // Clockwise local outlines: move glass a few centimetres outside the backing.
    const cos = Math.cos(a),
      sin = Math.sin(a);
    const light = 0.72 + 0.3 * Math.cos(a + 0.45) + k.random() * 0.24;
    const sky = tone.clone().multiplyScalar(light);
    if (k.random() < (home ? 0.098 : 0.03)) sky.lerp(new T.Color(0xf3c489), 0.51);
    const lower = sky.clone().multiplyScalar(0.42);
    const point = (s: number, t: number, c: T.Color) => {
      pos.push(x + cos * s - sin * 0.038, y + h * t, z - sin * s - cos * 0.038);
      rgb.push(c.r, c.g, c.b);
    };
    const panel = (t: number, u: number, c: T.Color, d: T.Color) => {
      point(0, t, c);
      point(len, t, c);
      point(0, u, d);
      point(0, u, d);
      point(len, t, c);
      point(len, u, d);
    };
    panel(0.03, 0.72, lower, sky);
    panel(0.72, 0.9, sky, head);
    const fin = home && j % 2 === 1;
    k.box(x, y + h / 2, z, fin ? 0.19 : 0.078, h, fin ? 0.5 : 0.19, fin ? bronze : frame, a);
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  k.root.add(new T.Mesh(geometry, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })));
  k.edge(p, y + h * 0.935, h * 0.13, 0.25, frame);
  k.edge(p, y + h * 0.88, 0.07, 0.28, bronze);
  if (office || lobby) k.edge(p, y + h * 0.28, 0.06, 0.16, 0x203d48);
}
