// Diagram coordinates in local metres. See 01_evidence/output/architecture.md.
export type Ring = number[][];
// Allow for a screened roof garden within the published overall height.
export const roofBase = 209;

// Trim each adjoining straight before inserting a quadratic corner. Capping the
// trim at half the shorter edge also works at the re-entrant Bernam notch.
export function soften(vertices: Ring, radius: number) {
  const arc: Ring = [];
  vertices.forEach(([x, z], i) => {
    const [a, b] = vertices[(i + vertices.length - 1) % vertices.length];
    const [c, d] = vertices[(i + 1) % vertices.length];
    const before = Math.hypot(a - x, b - z),
      after = Math.hypot(c - x, d - z);
    const r = Math.min(radius, 0.48 * before, 0.48 * after);
    if (r < 0.01) return;
    const steps = Math.max(2, Math.ceil(r / 1.3));
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        u = ((1 - t) ** 2 * r) / before,
        v = (t * t * r) / after;
      arc.push([x + (a - x) * u + (c - x) * v, z + (b - z) * u + (d - z) * v]);
    }
  });
  return arc;
}

// North wing tip, Anson finger and return to the Keppel curve. Outline of
// enclosed space; terrace, canopy and the lower atrium are separate parts.
const east: Record<number, Ring> = {
  2: [
    [20, -25.7],
    [20.8, -15.5],
    [26, -11],
    [41, -27.4],
    [60, -28],
    [55, -17],
    [29, 10],
    [16, 20],
  ],
  3: [
    [19, -25.5],
    [19.6, -14],
    [25.5, -10.4],
    [40, -27.2],
    [59, -27.8],
    [54.5, -17],
    [28.8, 10],
    [16, 20],
  ],
  4: [
    [17.6, -25.4],
    [18, -12.6],
    [24, -8.6],
    [38.2, -24.5],
    [50, -14.4],
    [28.3, 10],
    [16, 20],
  ],
  5: [
    [15.2, -25.2],
    [15.6, -10],
    [21, -5.4],
    [31, -16.9],
    [43, -6.9],
    [27, 10.6],
    [16, 20],
  ],
  6: [
    [12.6, -25],
    [13.2, -10.3],
    [-13.6, -9.2],
    [-29, 10],
    [-5.4, 8.9],
    [10.7, 4.2],
    [24, -8.7],
    [35.8, 0.8],
    [24, 13.7],
    [15, 20],
  ],
  7: [
    [9.7, -24.9],
    [10.2, -10],
    [-13.6, -9.2],
    [-29, 10],
    [-5.4, 8.9],
    [6.9, 5.4],
    [16.2, -0.6],
    [28, 9.2],
    [22, 15],
    [14.5, 20],
  ],
  8: [
    [6.7, -24.6],
    [7.3, -9.9],
    [-13.6, -9.2],
    [-29, 10],
    [-5.4, 8.9],
    [3.7, 5.1],
    [15, 20.3],
    [7.3, 23.3],
  ],
  9: [
    [3.6, -24.5],
    [4.2, -9.8],
    [-13.6, -9.2],
    [-29, 10],
    [-5.4, 8.9],
    [-1, 7.1],
    [-0.3, 24.3],
  ],
};
export function plate(n: number) {
  const dx = [0, 0, 0, 0.5, 0.9, 1.4, 1.8, 2.3, 2.7, 3.2][n];
  const wing = east[n];
  if (!wing) throw new RangeError("Office plans are L2–9");
  // Smooth the large western corners separately from the small east chamfers.
  const west = [
    [-44 + dx, 26.8],
    [-51.8 + dx, 26.1],
    [-57.2 + dx, 19.7],
    [-48.7 + dx, -20],
    [-42 + dx, -22.5],
  ];
  const south = n === 9 ? [] : [[0, 24.6]];
  return soften([...west, ...wing, ...south], n < 6 ? 4.2 : 1.5);
}
