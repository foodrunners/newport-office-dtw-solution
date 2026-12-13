import district from "../../01_evidence/output/district.json" with { type: "json" };
import { assets } from "./assets.ts";
import type { Kit } from "./model.ts";
import { plate, soften, roofBase, type Ring } from "./plans.ts";
import { curtainWall, guard, stone, bronze, frame, water } from "./facade.ts";

const { shaft } = district;

// Separate platforms actually occupy the end of the preceding storey's wing.
// Control vertices are approximate, not the extents of leasable space.
export const terraces: Record<number, Ring> = {
  4: [
    [38, -24],
    [40, -27.3],
    [58.6, -27.7],
    [56, -20],
    [49, -13.3],
  ],
  5: [
    [30.5, -16.4],
    [38, -24.5],
    [50, -14.4],
    [42.5, -6],
  ],
  6: [
    [23, -8],
    [31, -16.9],
    [43, -6.9],
    [35, 1.5],
  ],
  7: [
    [15.5, 0],
    [24, -8.7],
    [35.8, 0.8],
    [27.5, 10],
  ],
  8: [
    [3.5, 5.4],
    [16, -0.6],
    [28, 9.2],
    [21.5, 15.5],
    [14, 20.8],
  ],
  9: [
    [-1.2, 7.3],
    [3.7, 5.1],
    [15, 20.3],
    [8, 23.3],
    [-0.5, 24.4],
  ],
};

function terrace(k: Kit, n: number, y: number) {
  const p = soften(terraces[n], n === 4 ? 4 : 1.2);
  const [x, z] = p.reduce(([a, b], [u, v]) => [a + u / p.length, b + v / p.length], [0, 0]);
  k.slab(p, y - 0.49, 0.5, stone, `terrace-${n}`);
  k.edge(p, y - 0.33, 0.13, 0.17, bronze);
  k.slab(k.scaled(p, 0.95, x, z), y + 0.01, 0.19, 0x779554);
  k.slab(k.scaled(p, 0.72, x, z), y + 0.2, 0.11, 0xd2b999);
  guard(k, p, y);
  // Keep a clear path from the office; denser planting at the outer parapet.
  k.along(k.scaled(p, 0.86, x, z), 1.45, (u, v) => {
    if (u < x - 2 && v > z - 1) return;
    k.tree(u, y + 0.18, v, k.random() < 0.19 ? 1.15 + k.random() * 0.55 : 0.32 + k.random() * 0.27);
  });
  k.box(x + 0.7, y + 0.36, z, 3.9, 0.15, 1.65, water, -0.71);
  for (const dz of [-1.25, 1.25]) k.box(x - 1.8, y + 0.57, z + dz, 1.8, 0.48, 0.57, 0x956a46, -0.71);
}

function canopy(k: Kit, y: number) {
  const pane = [
    [-12, -9.7],
    [8, -9.7],
    [8, 5],
    [-12, 5],
  ];
  const mesh = k.slab(pane, y - 0.15, 0.14, 0x599cad, "canopy");
  mesh.material.transparent = true;
  mesh.material.opacity = 0.73;
  k.edge(pane, y, 0.45, 0.38, frame);
  for (let x = -12; x <= 8; x += 2) k.box(x, y + 0.04, -2.35, 0.095, 0.16, 14.7, 0xe6f0eb);
  for (let i = 1; i < 8; i++) k.box(-2, y + 0.06, -9.7 + (i * 14.7) / 8, 20, 0.12, 0.1, 0xe6f0eb);
  for (let x = -12; x <= 8; x += 4) k.box(x, y - 0.32, -2.35, 0.2, 0.37, 14.7, frame);
}

function plaza(k: Kit) {
  // Leave a sheltered public court between the two glazed pavilions.
  for (const shape of [
    [
      [-51, 22],
      [-43, -19],
      [16, -22],
      [16, -13],
      [-15, -10],
      [-31, 11],
      [-27, 23],
    ],
    [
      [-19, 22],
      [-18, 15],
      [10, 10],
      [41, -24],
      [54, -24],
      [22, 12],
      [6, 21],
    ],
  ]) {
    const p = soften(shape, 3.5);
    curtainWall(k, p, 0.12, 6.88, "lobby", "glass-1");
    k.edge(p, 4.5, 0.37, 1.5, bronze);
  }
  k.along(plate(2), 7.5, (x, z, a, i, len) => {
    if (!i && len < 2.1) return;
    k.box(x * 0.96, 3.55, z * 0.96, 0.63, 6.9, 0.88, stone, a);
  });
  const court = soften(
    [
      [-18, 7],
      [-4, -8],
      [14, -8],
      [0, 8],
    ],
    4,
  );
  k.slab(court, 0.11, 0.12, 0xbba88f);
  for (let r = 5; r >= 2; r--) {
    const disc = Array.from({ length: 36 }, (_, i) => [
      -1 + Math.cos((i * Math.PI) / 18) * r,
      Math.sin((i * Math.PI) / 18) * r,
    ]);
    k.slab(disc, 0.24 + (5 - r) * 0.1, 0.11, r === 2 ? water : stone);
  }
  // Bernam arrival canopy and shaded colonnade.
  k.box(-11, 4.9, -25, 26, 0.36, 6.7, bronze, 0.043);
  for (let i = -23; i <= 1; i += 2) k.box(i, 5.11, -25, 0.11, 0.1, 6.7, stone, 0.043);
  for (const x of [-23, -15, -7, 1]) k.box(x, 2.4, -27, 0.3, 4.8, 0.3, frame);
}

function offices(k: Kit, only = 0) {
  if (only <= 1) plaza(k);
  if (only === 1) return;
  const atrium = soften(
    [
      [-26, 8.6],
      [-13, -8],
      [11, -9],
      [16, -4],
      [8, 4],
      [-6, 7],
    ],
    1.1,
  );
  for (let n = 2; n <= 9; n++) {
    if (only && only !== n) continue;
    const y = k.top(n - 1),
      h = k.top(n) - y,
      p = plate(n);
    const hole = n <= 5 ? atrium : undefined;
    k.slab(p, y, 0.46, stone, `office-${n}`, hole);
    k.edge(p, y + 0.25, 0.52, 0.73, stone);
    k.edge(p, y + 0.08, 0.12, 0.82, bronze);
    curtainWall(k, p, y + 0.46, h - 0.46, "office", `glass-${n}`, hole);
    if (hole) k.edge(hole, y + 0.38, 0.23, 0.45, bronze);
    if (n >= 4) terrace(k, n, y + 0.46);
    if (n === 6 || n === 7) {
      const x = n === 6 ? 12 : 9;
      k.box(x, y + 0.18, -2.5, 2.1, 0.46, 16, 0xbdad97);
      for (const d of [-1, 1]) k.box(x + d, y + 1.35, -2.5, 0.07, 0.12, 16, frame);
    }
    // The progressively recessed Bernam edge carries a narrow planted band.
    const end = [0, 0, 20, 19, 17.6, 15.2, 12.6, 9.7, 6.7, 3.6][n];
    const a = [end + 0.75, -24.7],
      b = [end + 1.3, -10.7];
    k.strip(a, b, y + 0.42, 0.6, 1.6, stone);
    for (let i = 0; i < 14; i++)
      k.tree(end + 0.82 + i * 0.035, y + 0.71, -24 + i, 0.36 + k.random() * 0.28);
    if (n <= 4) {
      const border = k.scaled(p, 1.025, 0);
      k.edge(border, y + 0.38, 0.58, 1.16, stone);
      k.along(border, 1.4, (x, z) => {
        if (x < 17 || z > 0) k.tree(x, y + 0.66, z, 0.32 + k.random() * 0.3);
      });
    }
  }
  if (only) return;
  canopy(k, k.top(7) - 0.65);
  // Transfer deck above the last office. No area is inferred from this slab.
  const y = k.top(9);
  k.slab(plate(9), y, 0.36, stone, "podium-roof");
  const deck = soften(
    [
      [-24, 10],
      [-0.8, 7],
      [0, 24],
      [-32, 25],
    ],
    2.2,
  );
  k.slab(deck, y + 0.37, 0.18, 0xbca27e);
  k.box(-10, y + 0.62, 16.7, 13, 0.16, 4.8, water, 0.045);
  k.garden(k.scaled(deck, 0.92, -14, 17), y + 0.58, 1.3, 2.5);
}

// Clip only the affected corner. Inside the half-plane is the garden.
function clip(poly: Ring, distance: (x: number, z: number) => number) {
  const out: Ring = [];
  poly.forEach(([x, z], i) => {
    const [u, v] = poly[(i + 1) % poly.length];
    const a = distance(x, z),
      b = distance(u, v);
    if (a >= 0) out.push([x, z]);
    if (a * b < 0) out.push([x + ((u - x) * a) / (a - b), z + ((v - z) * a) / (a - b)]);
  });
  return out;
}
const corners: Partial<Record<number, (x: number, z: number) => number>> = {
  25: (x) => x + 15,
  29: (_, z) => z - 9,
  37: (x, z) => -x - z - 44,
  41: (x) => x + 15,
};
function upper(k: Kit, only = 0) {
  for (let n = 10; n <= 45; n++) {
    if (only && only !== n) continue;
    const base = k.top(n - 1),
      ceiling = n === 45 ? roofBase : k.top(n),
      h = ceiling - base;
    const home = n >= 23,
      club = n === 34,
      lobby = n === 10;
    const garden = corners[n],
      cut = garden ?? corners[n - 1];
    const within = (x: number, z: number) => (cut ? -cut(x, z) : 1);
    const outline = corners[n - 1] ? clip(shaft, within) : shaft;
    const body = k.scaled(shaft, club || lobby ? 0.68 : home ? 0.897 : 0.957, -26, -3);
    const glass = cut ? clip(body, (x, z) => within(x, z) - 0.45) : body;
    k.slab(outline, base, 0.36, stone, `slab-${n}`);
    k.edge(outline, base + 0.07, 0.12, 0.25, bronze);
    k.edge(outline, base + 0.33, 0.1, 0.28, 0xfff2d2);
    curtainWall(k, glass, base + 0.36, h - 0.36, home ? "home" : "suite", `envelope-${n}`);
    if (home || lobby) guard(k, outline, base + 0.36);
    if (home || lobby) {
      k.along(k.scaled(shaft, 0.982, -26, -3), 4.8, (x, z, angle, i, len) => {
        if ((cut && cut(x, z) > 0) || len < 1.9) return;
        k.box(x, base + h * 0.5, z, 0.21, h, 0.39, stone, angle);
        if (i % 3 === 1 && !club && !lobby) {
          for (let j = 1; j <= 3; j++)
            k.box(
              x + 0.19 * j * Math.cos(angle),
              base + h / 2,
              z - 0.19 * j * Math.sin(angle),
              0.07,
              h,
              0.42,
              bronze,
              angle,
            );
        }
      });
    }
    if (garden) {
      const pocket = clip(shaft, garden);
      const [cx, cz] = pocket.reduce(
        ([a, b], [x, z]) => [a + x / pocket.length, b + z / pocket.length],
        [0, 0],
      );
      k.slab(pocket, base + 0.37, 0.16, 0x73935c, `garden-${n}`);
      k.slab(k.scaled(pocket, 0.64, cx, cz), base + 0.53, 0.16, 0xd4ba96);
      k.garden(k.scaled(pocket, 0.83, cx, cz), base + 0.54, 0.74, 1.35);
      for (const [x, z] of k.scaled(pocket, 0.68, cx, cz).filter((_, i) => i % 4 === 0))
        k.tree(x, base + 0.61, z, 1.85 + k.random() * 0.6);
      k.box(cx, base + 1.02, cz, 3, 0.66, 0.8, stone, 0.8);
    }
    if (club || lobby) {
      k.slab(k.scaled(shaft, 0.98), base + 0.36, 0.12, 0x96ad72, `garden-${n}`);
      k.garden(k.scaled(shaft, 0.87), base + 0.48, 1.4, 2.9);
      k.garden(k.scaled(shaft, 0.948), base + 0.48, 0.51, 1.5);
    }
  }
}

function roof(k: Kit, lid: Kit) {
  const y = roofBase + 0.5;
  k.slab(shaft, y - 0.5, 0.5, stone, "sky-deck");
  k.slab(k.scaled(shaft, 0.97), y, 0.1, 0xb69a75);
  guard(k, shaft, y);
  const pool = soften(
    [
      [-41, -13],
      [-47, 14],
      [-45, 20],
      [-39, 23],
      [-33, 20],
      [-30, 16],
      [-34, 12],
      [-39, 17],
      [-41, 15],
      [-35, -12],
    ],
    3.6,
  );
  k.slab(pool, y + 0.11, 0.18, water, "sky-pool");
  k.edge(pool, y + 0.29, 0.11, 0.26, 0xeae6d7);
  for (let i = 0; i < 5; i++) {
    const x = -34.5 - i * 0.85,
      z = -9 + i * 3.8;
    k.box(x, y + 0.23, z, 2.1, 0.26, 0.86, bronze, -0.2);
    k.box(x, y + 0.42, z, 2, 0.13, 0.82, stone, -0.2);
    k.box(x + 0.74, y + 0.56, z + 0.15, 0.44, 0.16, 0.82, 0xfff9ed, -0.2);
  }
  const club = soften(
    [
      [-32, -18],
      [-13, -19],
      [-13, -13],
      [-28, 3],
      [-34, 2],
    ],
    2,
  );
  curtainWall(k, club, y + 0.1, 3.1, "lobby");
  k.slab(club, y + 3.2, 0.23, stone);
  k.box(-21, y + 0.23, 1, 10, 0.25, 3, water, 0.82);
  for (let i = 0; i < 9; i++) k.box(-28 + i * 0.55, y + 3.18, 6 - i * 0.6, 0.25, 0.19, 4, bronze, 0.82);
  for (const d of [-1, 1]) {
    const start = [-28 + d * 1.17, 6 + d * 1.08],
      end = [start[0] + 4.4, start[1] - 4.8];
    k.strip(start, end, y + 2.98, 0.24, 0.21, frame);
    for (const [x, z] of [start, end]) k.box(x, y + 1.5, z, 0.19, 2.8, 0.19, bronze);
  }
  k.box(-26, y + 0.55, 3.6, 3.6, 0.9, 1.03, 0x916b4f, 0.82);
  for (const side of [-1, 1])
    k.box(-26 + side * 0.79, y + 0.34, 3.6 + side * 0.74, 3.45, 0.48, 0.52, stone, 0.82);
  for (const [x, z] of [
    [-38, -17],
    [-28, -20],
    [-32, 7],
    [-13, -10],
    [-10, -13],
    [-8, -19],
    [-10, -17],
    [-5, -15],
  ])
    k.tree(x, y + 0.11, z, 1.28);
  const rim = k.scaled(shaft, 0.978);
  k.along(rim, 3.3, (x, z, angle) => k.box(x, y + 2.35, z, 0.22, 4.7, 0.34, bronze, angle));
  // A removable ring and louvres, not a solid extra floor above the crown.
  lid.slab(shaft, 214, 1, stone, "roof-ring", k.scaled(shaft, 0.864));
  lid.edge(shaft, 214.22, 0.18, 0.24, bronze);
  const bearing = k.scaled(shaft, 0.964);
  for (let x = -42; x <= -8; x += 2) {
    const ends: number[] = [];
    bearing.forEach(([u, v], i) => {
      const [a, b] = bearing[(i + 1) % bearing.length];
      if (u > x !== a > x) ends.push(v + ((b - v) * (x - u)) / (a - u));
    });
    if (ends.length === 2) lid.strip([x, ends[0]], [x, ends[1]], 214.43, 0.24, 0.41, 0xad9271);
  }
}

function floor(k: Kit, overlay: Kit, n: number) {
  const p = plate(n);
  k.slab(p, -0.78, 0.72, 0x718e96, `office-${n}`);
  k.slab(p, -0.06, 0.06, 0xeee5d2);
  k.edge(p, 0.45, 0.9, 0.17, 0x6e9aa8);
  k.edge(p, 0.95, 0.1, 0.24, frame);
  k.along(p, 7.3, (x, z, a, _, len) => {
    if (len > 2) k.box(x, 1.1, z, 0.54, 2.2, 0.54, 0xa4b7b9, a);
  });
  terrace(k, n, 0);
  canopy(k, n === 8 ? -0.71 : -6.21);
  // Opposing banks across a diagonal lobby; block modules are not a lift count.
  const a = 0.84;
  function block(u: number, v: number, w: number, d: number, h: number, c: number) {
    k.box(
      -28 + u * Math.cos(a) + v * Math.sin(a),
      h / 2,
      -1 - u * Math.sin(a) + v * Math.cos(a),
      w,
      h,
      d,
      c,
      a,
    );
  }
  block(0, 0, 30, 13, 0.12, 0x768992);
  block(0, 0, 30, 4, 0.14, 0xecf0ea);
  for (const side of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      block(i * 3.38, side * 4.13, 3.28, 4.19, 2.66, 0x536d77);
      block(i * 3.38, side * 4.13, 2.86, 3.79, 2.71, 0xc2cfd0);
      block(i * 3.38, side * 2, 1.85, 0.18, 2.17, 0xd8b989);
    }
    block(side * 11.76, 0, 6.2, 12.85, 2.78, 0x627b84);
    block(side * 11.76, 0, 5.68, 12.33, 2.81, 0xb3c4c7);
    for (let i = 0; i < 9; i++) block(side * 11.8, -4.4 + i * 0.48, 4.1, 0.27, 2.87, 0xe4eae6);
  }
  const x = n === 8 ? 0 : -5;
  k.box(x, 1.36, 6.74, 7, 2.72, 3.35, frame, 0.06);
  k.box(x, 2.73, 6.74, 6.5, 0.08, 2.84, 0xc2cfd0, 0.06);
  for (const e of assets.filter(item=>item.level===n)) {
    const w = e.tag.startsWith("AHU") ? 5 : 2;
    overlay.box(e.x, 2.04, e.z, w, 2.1, 2.3, e.color);
    for (let i = 0; i < 5; i++)
      overlay.box(e.x + w * (i - 2) * 0.16, 3.14, e.z, 0.12, 0.1, 1.75, 0xecffff);
  }
}

export function drawArchitecture(level: number, k: Kit, overlay: Kit) {
  if (level === 8 || level === 9) {
    floor(k, overlay, level);
    return;
  }
  if (level) {
    // Reuse the exterior model where we have no interior study.
    k.root.position.y = -k.top(level - 1);
    if (level < 8) offices(k, level);
    else upper(k, level);
    return;
  }
  k.city();
  offices(k);
  upper(k);
  roof(k, overlay);
}
