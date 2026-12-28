import { Vector3, MathUtils } from "three";
import type { Trail } from "./network.ts";
const { sin, cos, PI, hypot, abs } = Math;
const { smoothstep: smooth } = MathUtils;
export const south = 2496,
  townY = -296,
  foot = 1300,
  town = 1840,
  startTown = { x: -2.55, z: 2260, yaw: 0 };
export const streets: Trail[] = [];
export const axes = [-240, -120, 0, 120, 240],
  blocks = [1840, 1960, 2080, 2200, 2320];
function register(name: string, width: number, points: Vector3[]) {
  streets.push({
    id: 21 + streets.length,
    name,
    width,
    type: "asphalt",
    grade: 0,
    points,
  });
  return points;
}
export const pass = register("Valley Pass", 5.3, []);
export const bends: {
  start: number;
  mid: number;
  end: number;
  radius: number;
}[] = [];
const heights: number[] = [];
function push(x: number, z: number) {
  const p = pass.at(-1);
  if (p && hypot(x - p.x, z - p.z) < 0.001) return;
  heights.push(p ? heights.at(-1)! + hypot(x - p.x, z - p.z) : 0);
  pass.push(new Vector3(x, 0, z));
}
let z = foot;
for (let i = 0; i <= 32; i++) {
  const a = (i * PI) / 64;
  push(40 - 40 * cos(a), z - 40 * sin(a));
}
z -= 40;
function traverse(x: number, wave: number) {
  const from = pass.at(-1)!.x,
    n = Math.ceil(abs(x - from) / 2);
  for (let j = 1; j <= n; j++) {
    const t = j / n;
    push(
      from + (x - from) * t,
      z + wave * sin(PI * t) ** 2 * cos(PI * t * 1.7),
    );
  }
}
// Authored unequal traverses and elliptical turns keep the existing gates,
// while giving each climb a different approach, radius and valley opening.
const radii = [36, 44, 55, 39, 48];
const depths = [92, 150, 174, 118, 126];
export const bendNames = [
  "Canopy Gate",
  "Rock Cutting",
  "Tea Terrace",
  "Wet Rock",
  "Valley View",
];
for (let b = 0; b < radii.length; b++) {
  const sign = b % 2 ? -1 : 1,
    r = radii[b],
    x = sign * [165, 123, 194, 177, 149][b];
  traverse(x, [12, -21, 26, -16, 19][b]);
  const start = pass.length - 1;
  for (let i = 1; i <= 64; i++) {
    const a = (i * PI) / 64;
    push(x + sign * r * sin(a), z - depths[b] * 0.5 * (1 - cos(a)));
  }
  bends.push({ start, mid: start + 32, end: start + 64, radius: r });
  z -= depths[b];
}
traverse(44, 9);
for (let i = 1; i <= 36; i++) {
  const a = (PI * i) / 72;
  push(44 - 44 * sin(a), z - 44 * (1 - cos(a)));
}
export const summit = pass.length - 1;
export const climb = heights[summit];
const rise = 14 - (townY + 8);
for (let i = 0; i < pass.length; i++)
  pass[i].y = townY + 8 + (rise * heights[i]) / climb;
for (let j = z - 46; j >= 346; j -= 2) pass.push(new Vector3(0, 14, j));
export const country = register("Orchard Road", 4.8, []);
for (let j = 0; j <= 270; j++) {
  const t = j / 270;
  country.push(
    new Vector3(
      47 * sin(PI * t) ** 2 * sin(PI * 3 * t),
      townY + 8 * t * t,
      town - j * 2,
    ),
  );
}
for (const [i, x] of axes.entries()) {
  const pts: Vector3[] = [];
  for (let j = 2320; j >= 1840; j -= 4) pts.push(new Vector3(x, townY, j));
  register(
    ["Palm Row", "Station Lane", "Summit Avenue", "Garden Lane", "East Bank"][
      i
    ],
    x ? 4.5 : 5.3,
    pts,
  );
}
for (const [i, z] of blocks.entries()) {
  const pts: Vector3[] = [];
  for (let j = -240; j <= 240; j += 4) pts.push(new Vector3(j, townY, z));
  register(
    [
      "North Road",
      "Market Street",
      "Central Parade",
      "Mill Road",
      "South Road",
    ][i],
    i === 2 ? 5.2 : 4.5,
    pts,
  );
}
export const bays = [2, 3, 4, 0].map((i) => bends[i].start - 36);
export const concreteBend = (i: number) =>
  i >= bends[2].start - 52 && i <= bends[2].end + 8;
export const sites: [number, number, string][] = [
  [0, 2080, "CEDAR VALE"],
  [-19, 2260, "GARAGE"],
  [20, 2138, "FUEL"],
  [-120, 1960, "BUS DEPOT"],
  [0, 1620, "ORCHARD"],
  [0, 1300, "PASS GATE"],
  [0, 550, "SUMMIT"],
  [0, 365, "HIGHLANDS"],
];
bays.forEach((i, j) =>
  sites.push([
    pass[i].x,
    pass[i].z,
    ["TEA TERRACE", "WET ROCK", "VALLEY VIEW", "CANOPY STOP"][j],
  ]),
);
// Exact sample sharing at the town grid, countryside, mountain and forest gates.
export const highway = [
  ...streets[4].points.slice(0, -1),
  ...country.slice(0, -1),
  ...pass,
];
export const highwayStart = highway.length - pass.length;
type Segment = { a: Vector3; b: Vector3; inv: number; road: Trail; i: number };
const cells = new Map<number, Segment[]>();
const index = (x: number, z: number) =>
  Math.floor(x / 16) * 512 + Math.floor(z / 16);
for (const road of streets) {
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1],
      b = road.points[i],
      inv = 1 / ((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
    const seg = { a, b, inv, road, i };
    for (
      let x = Math.floor((a.x - 34) / 16);
      x <= Math.floor((a.x + 34) / 16);
      x++
    )
      for (
        let z = Math.floor((a.z - 34) / 16);
        z <= Math.floor((a.z + 34) / 16);
        z++
      ) {
        const key = x * 512 + z;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key)!.push(seg);
      }
  }
}
export function paved(x: number, z: number) {
  const list = cells.get(index(x, z));
  if (!list) return;
  let best = 900,
    hit: Segment | undefined,
    t = 0;
  for (const e of list) {
    const u = x - e.a.x,
      v = z - e.a.z,
      dx = e.b.x - e.a.x,
      dz = e.b.z - e.a.z;
    const f = Math.min(1, Math.max(0, (dx * u + dz * v) * e.inv));
    const d = (u - dx * f) ** 2 + (v - dz * f) ** 2;
    if (d < best) {
      best = d;
      hit = e;
      t = f;
    }
  }
  if (!hit) return;
  const { a, b, road, i } = hit;
  return {
    road,
    i,
    d: Math.sqrt(best),
    h: a.y + (b.y - a.y) * t,
    width:
      road.width +
      (road.id === 21 && bends.some((k) => i >= k.start - 5 && i <= k.end + 5)
        ? 0.85
        : 0),
  };
}
export const streamLine = (x: number) => 1570 + 7 * sin(x * 0.064);
export function valleyHeight(x: number, z: number) {
  const border = Math.max(abs(x) - 320, z - 2380, 0);
  if (z >= town) return townY + border ** 1.28 * 0.13;
  const e = paved(x, z);
  const wild =
    sin(x * 0.042 + z * 0.031) * cos(z * 0.049) +
    0.42 * sin(0.11 * x - 0.14 * z) +
    0.29 * cos(0.21 * x + 0.061 * z);
  const low =
    townY +
    8 * ((town - z) / 540) ** 2 +
    smooth(town - z, 0, 165) * (6 + wild * 6 + sin(x * 0.018) * 8);
  const slope =
    townY +
    8 +
    302 * MathUtils.clamp((foot - z) / 740, 0, 1) +
    wild * 15 +
    sin(x / 67) * 25 +
    12 * cos(z * 0.047);
  let base =
    low + (slope - low) * smooth(1490 - z, 0, 204) + border ** 1.22 * 0.18;
  if (abs(z - streamLine(x)) < 19) {
    const creek = townY - 1.44 + Math.max(0, abs(z - streamLine(x)) - 3) * 0.89;
    base += (creek - base) * (1 - smooth(abs(z - streamLine(x)), 4, 19));
  }
  if (!e) return base;
  const apron = e.road.id === 21 && bays.some((i) => abs(i - e.i) < 16);
  const width = apron ? 30 : e.width + 3;
  return e.h + (base - e.h) * smooth(e.d, width, apron ? 42 : 29);
}
export const nx = 448,
  nz = 1024;
let grid: Float32Array;
export function valleyGrid() {
  if (grid) return grid;
  grid = new Float32Array((nx + 1) * (nz + 1));
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= nz; j++)
      grid[i * (nz + 1) + j] = valleyHeight(i * 2 - 448, j * 2 + 448);
  return grid;
}
export function region(z: number) {
  return z > 1840
    ? "Cedar Vale"
    : z > 1300
      ? "Orchard Fields"
      : z > 560
        ? "Valley Pass"
        : z > 365
          ? "Summit View"
          : "Highland Forest";
}
