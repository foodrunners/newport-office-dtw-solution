import * as THREE from "three";
import district from "../../01_evidence/output/district.json" with { type: "json" };
import { equipment } from "./assets.ts";

type Ring = number[][];
const { podium, shaft } = district;
const trim = (poly: Ring, edge: number) => {
  const out: Ring = [];
  poly.forEach(([x, z], i) => {
    const [b, c] = poly[(i + 1) % poly.length];
    if (x <= edge) out.push([x, z]);
    if ((x < edge && b > edge) || (x > edge && b < edge))
      out.push([edge, z + ((c - z) * (edge - x)) / (b - x)]);
  });
  return out;
};
function scaled(poly: Ring, factor: number, cx = -26, cz = 0) {
  return poly.map(([x, z]) => [cx + (x - cx) * factor, cz + (z - cz) * factor]);
}
// Surface distances in local metres, x east, y up, z south. Only the overall height is published.
export function top(n: number) {
  return n === 0
    ? 0
    : n <= 9
      ? 7 + (n - 1) * 5.5
      : n <= 22
        ? 51 + (n - 9) * 4.5
        : 109.5 + ((n - 22) * (215 - 109.5)) / 23;
}
export function plate(level: number) {
  return trim(podium, [58.3, 55, 49, 42, 35, 29, 22, 14, 7][level - 1]);
}
export function buildModel(level: number) {
  const root = new THREE.Group();
  let seed = 409;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const boxes: THREE.Matrix4[] = [];
  const colors: THREE.Color[] = [];
  const leaves: THREE.Matrix4[] = [];
  const tints: THREE.Color[] = [];
  const pose = new THREE.Object3D();
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    turn = 0,
    leaf = false,
  ) {
    pose.position.set(x, y, z);
    pose.rotation.set(0, turn, 0);
    pose.scale.set(w, h, d);
    pose.updateMatrix();
    (leaf ? leaves : boxes).push(pose.matrix.clone());
    (leaf ? tints : colors).push(new THREE.Color(color));
  }
  function slab(poly: Ring, y: number, h: number, c: number) {
    const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: c }));
    mesh.position.y = y;
    root.add(mesh);
  }
  function strip(a: number[], b: number[], y: number, h: number, w: number, c: number) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1];
    box(a[0] + dx / 2, y, a[1] + dz / 2, Math.hypot(dx, dz) + 0.02, h, w, c, -Math.atan2(dz, dx));
  }
  function edge(p: Ring, y: number, h: number, w: number, c: number) {
    p.forEach((a, i) => {
      strip(a, p[(i + 1) % p.length], y, h, w, c);
    });
  }
  function along(
    p: Ring,
    dist: number,
    draw: (x: number, z: number, rotation: number, i: number, len: number) => void,
  ) {
    p.forEach(([x, z], i) => {
      const b = p[(i + 1) % p.length],
        dx = b[0] - x,
        dz = b[1] - z,
        l = Math.hypot(dx, dz),
        n = Math.max(1, Math.round(l / dist));
      for (let j = 0; j < n; j++)
        draw(x + (dx * j) / n, z + (dz * j) / n, -Math.atan2(dz, dx), j, l / n);
    });
  }
  function tree(x: number, y: number, z: number, r: number) {
    box(x, y + r * 0.51, z, r * 0.12, r * 1.15, r * 0.12, 0x685c46);
    const palette = [0x518452, 0x789b51, 0x327c59, 0x92ad60, 0x47825a];
    for (let j = 0; j < 4; j++)
      box(
        x + (random() - 0.5) * r,
        y + r * (1.2 + random() * 0.6),
        z + (random() - 0.5) * r,
        r * 0.68,
        r * (0.64 + random() * 0.54),
        r * 0.7,
        palette[Math.floor(random() * palette.length)],
        random() * 3,
        true,
      );
  }
  function garden(p: Ring, y: number, size: number, spacing: number) {
    along(p, spacing, (x, z) => tree(x, y, z, size * (0.48 + random() * 0.66)));
  }
  function city() {
    // Shallow context relief, not neighbouring building heights.
    for (const p of district.buildings) {
      if (!p.some(([x, z]) => Math.hypot(x, z) < 440)) continue;
      const h = 2 + random() * 6;
      slab(p, -0.65, h, 0xf1f6f7);
      edge(p, h - 0.6, 0.16, 0.26, 0xd1dcde);
    }
    for (const r of district.roads) {
      for (let i = 1; i < r.p.length; i++) strip(r.p[i - 1], r.p[i], -0.76, 0.06, r.width, 0xffffff);
    }
    slab(scaled(podium, 1.13, 0), -0.7, 0.5, 0xb4c6c5);
    slab(scaled(podium, 1.09, 0), -0.2, 0.3, 0xe5dfcf);
    garden(scaled(podium, 1.06, 0), 0.1, 2.5, 6.5);
  }
  function tower() {
    city();
    for (let n = 1; n <= 45; n++) {
      const base = top(n - 1),
        h = top(n) - base,
        office = n <= 9,
        home = n >= 23;
      const sky = [10, 22, 34, 45].includes(n),
        focus = n === 8 || n === 9;
      const outline = office ? plate(n) : shaft;
      const glass = scaled(outline, sky ? 0.77 : home ? 0.91 : n === 1 ? 0.87 : 0.978);
      const rim = focus ? 0x05d6c2 : 0xf6ebd4;
      slab(outline, base, 0.48, rim);
      slab(
        glass,
        base + 0.48,
        h - 0.48,
        sky ? 0x26404b : office ? 0x427187 : home ? 0x446476 : 0x365e73,
      );
      edge(outline, base + 0.43, 0.12, 0.16, focus ? 0x9cfff2 : 0xfffbec);
      edge(glass, base + h - 0.4, 0.65, 0.15, focus ? 0x0da899 : 0x254252);
      along(glass, home ? 2.9 : 2.25, (x, z, a, j, len) => {
        const c = sky ? 0xdbceaf : home ? 0xeddcbc : 0x99adb1;
        box(x, base + h / 2, z, home ? 0.28 : 0.105, h, 0.24, c, a);
        const tone = focus
          ? 0x0dbaa9
          : [0x507c8d, 0x7093a0, 0x294e64, 0x58869a, 0x91a9ae, 0x3a657c][Math.floor(random() * 6)];
        if (!sky)
          box(
            x + len * 0.5 * Math.cos(a),
            base + h * 0.55,
            z - len * 0.5 * Math.sin(a),
            len * 0.88,
            h * (j % 3 === 0 ? 0.63 : 0.7),
            0.08,
            tone,
            a,
          );
      });
      if (home || sky) {
        edge(outline, base + 0.74, 0.5, 0.13, 0x73959d);
        edge(outline, base + 1.31, 0.095, 0.115, 0xf9f6ea);
      }
      if (sky) garden(scaled(outline, 0.88), base + 0.45, 1.55, 3.7);
      if (office) {
        const x = Math.max(...outline.map((x) => x[0]));
        const zMax = Math.max(...outline.filter((p) => p[0] > x - 1).map((p) => p[1]));
        const zMin = Math.min(...outline.filter((p) => p[0] > x - 1).map((p) => p[1]));
        const w = n === 9 ? 6 : Math.min(4, x - Math.max(...plate(n + 1).map((p) => p[0])) - 0.25);
        if (w > 0 && zMax - zMin > 6) {
          box(x - w * 0.55, base + h + 0.02, (zMax + zMin) / 2, w, 0.28, zMax - zMin, 0x92ac76);
          for (let z = zMin + 1; z < zMax; z += 2.1)
            tree(x - w * 0.51 + random() * 1.2, base + h, z, 1.1 + random() * 0.9);
        }
        if (n === 9) {
          garden(scaled(outline, 0.96), base + h, 1.43, 3.2);
          box(-3, base + h + 0.13, 7, 6, 0.25, 18, 0x64c2c5, -0.68);
        }
      }
    }
    slab(shaft, 214.45, 0.55, 0xf8f0dc);
    slab(scaled(shaft, 0.91), 215, 0.08, 0xbac5bd);
    garden(scaled(shaft, 0.84), 215.08, 1, 3.5);
    box(-30, 215.16, -4, 14, 0.15, 7, 0x68bdc1, 0.76);
  }
  function floor() {
    const outline = plate(level);
    const east = level === 9 ? 7 : 14;
    slab(outline, -1, 0.78, 0x6c929c);
    slab(outline, -0.22, 0.22, 0xe9e3d5);
    edge(outline, 0.44, 0.88, 0.2, 0x8cafbb);
    edge(outline, 0.91, 0.09, 0.31, 0xf9faf9);
    along(scaled(outline, 0.955), 7.3, (x, z) => box(x, 0.98, z, 0.55, 1.96, 0.55, 0xb9c7c7));
    const terrace = [
      [east - 7, 7],
      [east + 3, 7],
      [east + 11, 16],
      [east + 9, 20],
      [east + 5, 23],
      [east - 6, 25],
    ];
    slab(terrace, -0.58, 0.68, 0x8ea978);
    slab(scaled(terrace, 0.74, east, 16), 0.1, 0.09, 0xe0d2b8);
    garden(scaled(terrace, 0.89, east, 16), 0.2, 1.2, 3.6);
    const atrium = [
      [-23, 10],
      [-7, -8],
      [east, -8],
      [east, 7],
      [-5, 11],
    ];
    slab(atrium, 0, 0.09, 0x80adba);
    edge(atrium, 0.2, 0.35, 0.35, 0x506e7a);
    for (let j = -6; j < east; j += 1.55) box(j, 0.13, 0.15, 0.11, 0.12, 14, 0xfafcfc);
    for (let j = -6; j < 8; j += 2) box((east - 6) / 2, 0.14, j, east + 6, 0.12, 0.14, 0xeaf7f7);
    // Rotation of the lift bank follows the diagonal in the published bare plate, not a surveyed grid.
    const a = 0.79;
    function block(dx: number, dz: number, w: number, d: number, h: number, color: number) {
      box(
        -29 + dx * Math.cos(a) + dz * Math.sin(a),
        h / 2,
        -2 - dx * Math.sin(a) + dz * Math.cos(a),
        w,
        h,
        d,
        color,
        a,
      );
    }
    block(0, 0, 30, 14, 0.16, 0x94a5aa);
    block(0, 0, 29, 4, 0.17, 0xe9f2f3);
    for (const side of [-1, 1])
      for (let i = 0; i < 7; i++) {
        block(i * 4 - 12, side * 4.85, 3.85, 4.5, 2.8, 0x667f8a);
        block(i * 4 - 12, side * 4.85, 3.38, 4.08, 2.84, 0xcbd8da);
        block(i * 4 - 12, side * 2.56, 2, 0.17, 2.35, 0xd9dedb);
      }
    for (const z of [-18, 16]) {
      box(-31, 0.23, z, 32, 0.22, 0.45, 0x4b9b9d);
      for (let i = -45; i < -15; i += 5) box(i, 0.23, z + Math.sign(z) * 2, 0.35, 0.21, 4, 0x4b9b9d);
    }
    for (const e of equipment) {
      const w = e.tag === "AHU" ? 5 : 2;
      box(e.x, 2.04, e.z, w, 2.1, 2.3, e.color);
      for (let i = 0; i < 5; i++) box(e.x + w * (i - 2) * 0.16, 3.14, e.z, 0.12, 0.1, 1.75, 0xecffff);
    }
  }
  if (level) floor();
  else tower();
  function instances(g: THREE.BufferGeometry, mats: THREE.Matrix4[], cs: THREE.Color[]) {
    const m = new THREE.InstancedMesh(g, material, mats.length);
    mats.forEach((mat, i) => {
      m.setMatrixAt(i, mat);
      m.setColorAt(i, cs[i]);
    });
    root.add(m);
  }
  instances(new THREE.BoxGeometry(), boxes, colors);
  instances(new THREE.IcosahedronGeometry(1, 0), leaves, tints);
  return root;
}
