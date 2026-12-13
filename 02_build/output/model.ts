import * as THREE from "three";
import district from "../../01_evidence/output/district.json" with { type: "json" };
import { drawArchitecture } from "./architecture.ts";
import { roofBase, type Ring } from "./plans.ts";
import {airMarkers, lines, supplyPath, type Trace} from './services.ts';
export { plate } from "./plans.ts";
const { podium } = district;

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
        : n === 45
          ? 215
          : 109.5 + ((n - 22) * (roofBase - 109.5)) / 23;
}

function kit(root: THREE.Group) {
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
  function slab(poly: Ring, y: number, h: number, c: number, name = "", opening?: Ring) {
    const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    if (opening) shape.holes.push(new THREE.Path(opening.map(([x, z]) => new THREE.Vector2(x, -z))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: c }));
    mesh.position.y = y;
    mesh.name = name;
    root.add(mesh);
    return mesh;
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

  function instances(g: THREE.BufferGeometry, mats: THREE.Matrix4[], cs: THREE.Color[]) {
    const m = new THREE.InstancedMesh(g, material, mats.length);
    mats.forEach((mat, i) => {
      m.setMatrixAt(i, mat);
      m.setColorAt(i, cs[i]);
    });
    root.add(m);
  }
  function finish() {
    if (boxes.length) instances(new THREE.BoxGeometry(), boxes, colors);
    if (leaves.length) instances(new THREE.IcosahedronGeometry(1, 1), leaves, tints);
  }
  return { root, box, slab, edge, strip, along, tree, garden, scaled, random, city, finish, top };
}
export type Kit = ReturnType<typeof kit>;

// A directional stencil just above the supply duct and below equipment covers.
export function airOverlay(route: Trace) {
  const path = supplyPath(route);
  if (!path) return;
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.86, -0.76);
  shape.lineTo(1, 0);
  shape.lineTo(-0.86, 0.76);
  shape.lineTo(-0.44, 0);
  shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({color: 0xeafffc, side: THREE.DoubleSide});
  const points = path.points;
  for (const _marker of airMarkers(points, 0)) group.add(new THREE.Mesh(geometry, material));
  function move(phase: number) {
    airMarkers(points, phase).forEach(({x, z, angle}, i) => {
      const arrow = group.children[i];
      arrow.position.set(x, 5.07, z);
      arrow.rotation.y = -angle;
    });
  }
  move(0);
  return { group, move };
}

// A removable exploded overlay. Heights and section sizes separate systems
// visually; they are not clearance, clash detection or fabrication data.
export function serviceGroup(t:Trace,selected:string){
  const group=new THREE.Group();
  const k=kit(group);
  const color=(hex:string)=>Number.parseInt(hex.slice(1),16);
  const accent=t.layer==='cooling'?0x007469:t.layer==='power'?0xae5215:0x6345a7;
  const zone=k.slab(t.zone.area,0.02,0.04,accent,`zone-${t.zone.id}`);
  zone.material.transparent=true;
  zone.material.opacity=0.2;
  k.edge(t.zone.area,0.085,0.05,0.12,accent);
  for(const r of t.runs){
    const branch=new THREE.Group();
    branch.name=`${r.from}/${r.to}`;
    group.add(branch);
    const b=kit(branch),air=r.kind==='air',signal=r.kind==='data'||r.kind==='local';
    const y=air?4.7:signal?5.2:4;
    const dashed=signal || r.kind==='return';
    for(let i=1;i<r.path.length;i++){
      const a=r.path[i-1],end=r.path[i];
      const parts=dashed?Math.ceil(Math.hypot(end[0]-a[0],end[1]-a[1])/(signal?1.2:1.9)):1;
      const at=(j:number)=>a.map((v,index)=>v+(end[index]-v)*j/parts);
      for(let j=0;j<parts;j++)b.strip(at(j),at(j+(dashed?0.64:1)),y,air?0.65:0.3,air?1.1:0.43,color(lines[r.kind][1]));
    }
    b.finish();
  }
  for(const d of [...t.steps,...t.branches]){
    if(!d.location)continue;
    const [x,z]=d.location;
    const ahu=d.tag.startsWith('AHU'), width=ahu?5:2.2,depth=ahu?2.65:1.9;
    const p=[[x-width/2,z-depth/2],[x+width/2,z-depth/2],[x+width/2,z+depth/2],[x-width/2,z+depth/2]];
    k.slab(p,3.45,1.5,d.id===selected?0xf3a839:accent,d.id);
    k.box(x,5.03,z,width-0.2,0.17,depth-0.2,0xf7fbf8);
    for(let i=-2;i<=2;i++)k.box(x+width*i/6,5.15,z,0.13,0.14,depth*0.72,accent);
    if(selected===d.id)k.edge(k.scaled(p,1.35,x,z),4.92,0.14,0.19,0xf3a839);
  }
  k.finish();
  return group;
}

export function buildModel(level: number) {
  const root = new THREE.Group();
  const main = kit(root);
  const overlay = new THREE.Group();
  overlay.name = level ? "equipment" : "crown";
  root.add(overlay);
  const detail = kit(overlay);
  drawArchitecture(level, main, detail);
  main.finish();
  detail.finish();
  return root;
}
