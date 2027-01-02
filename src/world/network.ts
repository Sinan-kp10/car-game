import { registerRoutes, routeEnabled } from "./expeditions.ts";
import { MathUtils, Vector3, CatmullRomCurve3 } from "three";
const { sin, cos, abs } = Math,
  { smoothstep: smooth, clamp } = MathUtils;
export function roads(z: number) {
  const t = clamp((280 - z) / 560, 0, 1),
    fork = t === 0 || t === 1 ? 0 : sin(Math.PI * t);
  return [
    32 *
      sin(z / 47) *
      smooth(abs(z), 12, 70) *
      smooth(260 - z, 0, 80) *
      smooth(z + 280, 0, 60),
    -fork * (198 + 28 * cos(z / 32)),
    fork * (210 + 36 * sin(z / 39)),
  ];
}

export type Ground =
  "asphalt" | "dirt" | "grass" | "rock" | "sand" | "gravel" | "concrete";
export type Point = { x: number; z: number };
type Anchor = [number, number, number];
export type Trail = {
  id: number;
  name: string;
  type: Ground;
  width: number;
  grade: number;
  points: Vector3[];
};
export const trails: Trail[] = [];
export const park = (x: number, z: number, extra: number) =>
  Math.abs(x - 278) <= 35 + extra && Math.abs(z - 256) <= 55 + extra;
export const mudAnnex = (x: number, z: number, extra: number) =>
  Math.abs(x - 349) <= 22 + extra && Math.abs(z - 256) <= 50 + extra;
export const rockAnnex = (x: number, z: number, extra: number) =>
  Math.abs(x - 196) <= 40 + extra && Math.abs(z - 251) <= 47 + extra;
export const bridges = [
  { x: 0, width: 2.65 },
  { x: -318, width: 1.93 },
  { x: 324, width: 2.4 },
];
// Rustic rail-less wooden log/plank bridges reconnecting trails across the expanded river network.
export type TrailBridge = {
  name: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  width: number;
};
export const trailBridges: TrailBridge[] = [
  { name: "West Traverse", ax: -123.28, az: 67.33, bx: -110.52, bz: 58.14, width: 3.9 },
  { name: "Floodplain", ax: 113.59, az: -70.54, bx: 129.12, bz: -77.89, width: 4.0 },
  { name: "Boulder Pass", ax: 38.62, az: -87.58, bx: 49.77, bz: -82.69, width: 3.9 },
];
function trail(
  name: string,
  type: Ground,
  width: number,
  grade: number,
  ...coords: Anchor[]
) {
  const controls = coords.map(([x, z, y]) => new Vector3(x, y, z));
  const curve = new CatmullRomCurve3(controls, false, "catmullrom", 0.34);
  const points = [controls[0]];
  for (let i = 1; i < controls.length; i++) {
    const steps = Math.ceil(controls[i].distanceTo(controls[i - 1]) / 4);
    for (let j = 1; j < steps; j++)
      points.push(curve.getPoint((i - 1 + j / steps) / (controls.length - 1)));
    points.push(controls[i]);
  }
  trails.push({ id: trails.length, name, type, width, grade, points });
}
for (let i = 0; i < 3; i++) {
  const points: Vector3[] = [],
    end = i ? 280 : 346;
  for (let z = end; z >= -end; z--) points.push(new Vector3(roads(z)[i], 0, z));
  trails.push({
    id: i,
    name: ["Forest Loop", "River Bend", "Ridge Climb"][i],
    type: i === 2 ? "rock" : "dirt",
    width: [3.9, 3.2, 2.7][i],
    grade: i,
    points,
  });
}
const joint = (i: number, z: number, y: number): Anchor => [roads(z)[i], z, y];
const mill: Anchor = [-305, 199, 27],
  pit: Anchor = [-318, -102, 31],
  east: Anchor = [324, 128, 38],
  north: Anchor = [324, -125, 34];
const westFord: Anchor = [-103, 55, 15],
  eastFord: Anchor = [107, -65, 18];
trail(
  "Old Logging Road",
  "gravel",
  3.9,
  0,
  [0, 315, 13],
  [-66, 337, 16],
  [-164, 313, 23],
  [-221, 331, 18],
  [-302, 290, 21],
  mill,
);
trail(
  "Mill Track",
  "dirt",
  3.25,
  2,
  mill,
  [-244, 176, 21],
  [-190, 213, 15],
  joint(1, 190, 17),
);
trail(
  "Timber Run",
  "dirt",
  3.05,
  1,
  mill,
  [-342, 143, 32],
  [-294, 92, 25],
  [-318, 35, 8],
  [-318, 15, 3],
  [-318, 9, 1.65],
  [-318, 0, -0.4],
  [-318, -9, 1.65],
  [-318, -15, 3],
  [-318, -46, 12],
  pit,
);
trail(
  "Quarry Cut",
  "rock",
  3.15,
  3,
  pit,
  [-269, -139, 37],
  [-209, -112, 30],
  joint(1, -120, 34),
);
trail(
  "Crown Switchbacks",
  "rock",
  3,
  2,
  pit,
  [-354, -173, 46],
  [-343, -222, 57],
  [-262, -239, 69],
  [-248, -258, 73],
  [-334, -295, 82],
  [-320, -338, 92],
  [-247, -351, 98],
  [-170, -310, 76],
  [-108, -349, 60],
  [0, -320, 40],
);
trail(
  "West Traverse",
  "dirt",
  3.3,
  2,
  joint(1, 90, 36),
  westFord,
  [-53, 76, 19],
  joint(0, 90, 26),
);
trail(
  "Swamp Crossing",
  "dirt",
  3.6,
  2,
  westFord,
  [-97, 29, 6],
  [-105, 9, 0.9],
  [-105, 0, -0.46],
  [-109, -12, 0.86],
  [-100, -38, 8],
  joint(0, -60, 15),
);
trail(
  "Fern Hollow",
  "grass",
  2.85,
  1,
  joint(1, -190, 44),
  [-77, -154, 34],
  joint(0, -160, 35),
);
trail(
  "Sand Flats",
  "sand",
  3.7,
  1,
  joint(0, 160, 18),
  [58, 138, 17],
  joint(2, 160, 24),
);
// Accessible lakeside entry/exit loop linking Floodplain and Sand Flats directly onto Mirror Lake's west beach.
trail(
  "Mirror Lake Track",
  "sand",
  3.6,
  1,
  [108.0, 24.0, 5.0],
  [121, 44, 2.4],
  [126, 62, 0.45],
  [132, 74, -0.16],
  [122, 88, 1.4],
  [100, 104, 6.2],
  [79, 121, 11.4],
  [64.2, 138.8, 17.5],
);
trail(
  "Floodplain",
  "dirt",
  3.4,
  2,
  joint(0, 55, 15),
  [87, 48, 12],
  [108, 24, 5],
  [110, 9, 1.1],
  [110, 0, -0.56],
  [110, -10, 1.3],
  eastFord,
  joint(2, -90, 27),
);
trail(
  "Boulder Pass",
  "rock",
  3.25,
  3,
  joint(0, -120, 26),
  [44, -85, 23],
  eastFord,
);
trail(
  "Skyline Drive",
  "gravel",
  3.4,
  1,
  [0, -320, 40],
  [93, -352, 46],
  [155, -301, 54],
  [242, -325, 66],
  [319, -289, 59],
  [289, -219, 52],
  north,
);
trail(
  "Cliff Track",
  "dirt",
  2.9,
  2,
  joint(2, -190, 48),
  [204, -163, 52],
  [267, -190, 46],
  north,
);
trail(
  "Iron Crossing",
  "gravel",
  3.5,
  1,
  north,
  [350, -69, 19],
  [324, -29, 6],
  [324, -12, 2.3],
  [324, -9, 1.65],
  [324, 0, -0.4],
  [324, 9, 1.65],
  [324, 13, 2.7],
  [324, 48, 14],
  [352, 87, 23],
  east,
);
trail(
  "Stone Stair",
  "rock",
  3.1,
  3,
  joint(2, 110, 49),
  [240, 148, 54],
  [288, 115, 45],
  east,
);
trail(
  "Depot Road",
  "dirt",
  4.4,
  0,
  [0, 315, 13],
  [73, 289, 17],
  [169, 329, 21],
  [228, 306, 23],
  [256, 306, 23],
  [278, 306, 23],
  [300, 306, 23],
  [346, 277, 24],
  [341, 182, 28],
  east,
);
trail(
  "Test Yard",
  "concrete",
  3.3,
  2,
  [256, 306, 23],
  [256, 220, 23],
  [256, 212, 23],
  [262, 206, 23],
  [278, 206, 23],
  [294, 206, 23],
  [300, 212, 23],
  [300, 220, 23],
  [300, 306, 23],
);
trail("Spine Ramp", "concrete", 3.3, 3, [278, 306, 23], [278, 206, 23]);
// Surveyed mountain switchbacks and rising 24m-radius hairpins with varied alpine grades.
const highlandPoints: Vector3[] = [];
let expeditionLength = 0;
let highlandY = 110;
function survey(x: number, z: number, leg: number, inHairpin: boolean) {
  const prev = highlandPoints.at(-1);
  if (prev) {
    const ds = Math.hypot(x - prev.x, z - prev.z);
    expeditionLength += ds;
    // Progressive mountain ascent: gentle foothills, sustained steep climbs (up to ~24%),
    // two short natural ridge dips, and rising hairpins (+3.5% boost).
    const baseGrade =
      leg < 2
        ? 0.105 + leg * 0.018
        : leg < 5
          ? 0.138 + (leg - 2) * 0.014
          : 0.158 + (leg - 5) * 0.01;
    // Three distinct sustained steep technical climbs (Leg 3, post-water Leg 4, & Leg 7)
    const steepBoost =
      (leg === 3 ? Math.exp(-(((x - 10) / 55) ** 2)) * 0.075 : 0) +
      (leg === 4 ? Math.exp(-(((x + 22) / 36) ** 2)) * 0.06 : 0) +
      (leg === 7 ? Math.exp(-(((x - 12) / 52) ** 2)) * 0.068 : 0);
    const undulation = inHairpin
      ? 0.035
      : Math.sin(expeditionLength * 0.017) * 0.028 +
        steepBoost -
        (leg === 2 ? Math.exp(-(((x + 48) / 28) ** 2)) * 0.165 : 0) -
        (leg === 5 ? Math.exp(-(((x - 72) / 26) ** 2)) * 0.185 : 0);
    const grade = clamp(baseGrade + undulation, -0.055, 0.24);
    highlandY += ds * grade;
  }
  highlandPoints.push(new Vector3(x, highlandY, z));
}
for (let leg = 0; leg < 9; leg++) {
  const direction = leg % 2 === 0 ? 1 : -1;
  const z = -520 - leg * 48;
  for (let j = leg ? 1 : 0; j <= 80; j++)
    survey(direction * (-120 + j * 3), z, leg, false);
  if (leg < 8)
    for (let j = 1; j <= 24; j++) {
      const a = (j / 24) * Math.PI;
      survey(
        direction * (120 + 24 * Math.sin(a)),
        z - 24 + 24 * Math.cos(a),
        leg,
        true,
      );
    }
}
export const highlandSummit = {
  x: 170,
  z: -960,
  y: highlandPoints.at(-1)!.y + 10,
};
trail(
  "Highland Approach",
  "dirt",
  4.2,
  1,
  [-247, -351, 98],
  [-280, -410, 102],
  [-270, -470, 106],
  [-180, -520, 108],
  [-120, -520, highlandPoints[0].y],
);
trails.push({
  id: trails.length,
  name: "Highland Pass",
  type: "dirt",
  width: 3.5,
  grade: 2,
  points: highlandPoints,
});
trail(
  "Highland Viewpoint",
  "gravel",
  4.5,
  1,
  [120, -904, highlandPoints.at(-1)!.y],
  [155, -930, highlandSummit.y - 4],
  [highlandSummit.x, highlandSummit.z, highlandSummit.y],
);
export const highlandTrail = trails.find((t) => t.name === "Highland Pass")!;
// Two surveyed alternatives reconnect to exact switchback samples.
for (const [name, a, b, outward] of [["Highland Ridge Bypass", 184, 232, -48], ["Highland Fern Traverse", 496, 544, 48]] as const) {
  const p = highlandPoints[a], q = highlandPoints[b];
  trail(name, "rock", 4.2, 2, [p.x,p.z,p.y],
    [(p.x+q.x)*.5+outward, (p.z+q.z)*.5, (p.y+q.y)*.5], [q.x,q.z,q.y]);
}
registerRoutes(trails);
// Index only additional trails for terrain queries. The original road functions remain analytic.
type Segment = {
  road: Trail;
  a: Vector3;
  dx: number;
  dz: number;
  dy: number;
  len: number;
  along: number;
};
const cells = new Map<string, Segment[]>();
const cell = (v: number) => Math.floor(v / 16) + 32;
for (const road of trails.slice(3)) {
  let along = 0;
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1],
      b = road.points[i],
      dx = b.x - a.x,
      dz = b.z - a.z,
      len = Math.hypot(dx, dz);
    const seg = { road, a, dx, dz, dy: b.y - a.y, len, along };
    for (
      let X = cell(Math.min(a.x, b.x) - 16);
      X <= cell(Math.max(a.x, b.x) + 16);
      X++
    )
      for (
        let Z = cell(Math.min(a.z, b.z) - 16);
        Z <= cell(Math.max(a.z, b.z) + 16);
        Z++
      ) {
        const key = `${X},${Z}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key)!.push(seg);
      }
    along += len;
  }
}
export function nearest(x: number, z: number, includeHighland = true) {
  let best = 256,
    hit: Segment | undefined,
    f = 0;
  const list = cells.get(`${cell(x)},${cell(z)}`);
  if (!list) return;
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (!routeEnabled(s.road.id)) continue;
    if (!includeHighland && s.road.name.startsWith("Highland")) continue;
    const u = x - s.a.x,
      v = z - s.a.z,
      t = clamp((s.dx * u + s.dz * v) / (s.len * s.len), 0, 1);
    const ds = (u - s.dx * t) ** 2 + (v - s.dz * t) ** 2;
    if (ds < best) {
      best = ds;
      hit = s;
      f = t;
    }
  }
  if (hit)
    return {
      road: hit.road,
      dist: Math.sqrt(best),
      y: hit.a.y + f * hit.dy,
      along: hit.along + f * hit.len,
    };
}
