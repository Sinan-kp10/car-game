import { valleyHeight, paved, concreteBend } from "./valley.ts";
import {
  roads,
  nearest,
  park,
  mudAnnex,
  rockAnnex,
  bridges,
  highlandSummit,
} from "./network.ts";
export { roads };
import { MathUtils } from "three";
export const { clamp, smoothstep: smooth } = MathUtils;
const { sin, cos, abs, max, min } = Math;
export const size = 896,
  n = 640,
  step = size / n,
  start = 334;
export const mountainRows = 600;
export const mountainNorth = -size / 2 - mountainRows * step;
function legacy(x: number, z: number) {
  const d = roads(z).map((v) => abs(x - v)),
    r = d.indexOf(min(...d)),
    dist = Math.hypot(d[r], max(0, abs(z) - 346));
  return { r, dist, width: [3.9, 3.2, 2.7][r] };
}
export function stream(x: number) {
  return (
    (5 * sin(x / 21) + 4 * sin(x / 13)) *
    smooth(abs(x), 6, 40) *
    (0.18 + 0.82 * smooth(abs(x - 210), 14, 61) * smooth(abs(x + 226), 12, 49))
  );
}
export const pools = [
  [0, -568, nearest(0, -568)!.y + 0.02],
  [25, -568, nearest(25, -568)!.y + 0.04],
  [-12, -616, nearest(-12, -616)!.y + 0.06],
  [-36, -616, nearest(-36, -616)!.y + 0.05],
  [68, -664, nearest(68, -664)!.y + 0.02],
  [-58, -712, nearest(-58, -712)!.y + 0.05],
  [64, -712, nearest(64, -712)!.y + 0.03],
  [14, -760, nearest(14, -760)!.y + 0.05],
  [42, -760, nearest(42, -760)!.y + 0.06],
  [-88, -808, nearest(-88, -808)!.y + 0.02],
  [-46, -856, nearest(-46, -856)!.y + 0.06],
  [-98, 22, nearest(-98, 22)!.y + 0.05],
  [-95, 36, nearest(-95, 36)!.y + 0.04],
  [110, 26, nearest(110, 26)!.y + 0.05],
  [110, -24, nearest(110, -24)!.y + 0.04],
  [-1.4, 292, 10.63],
  [-244, 176, 20.96],
  [-190, 213, 14.92],
  [-97, 29, 5.92],
  [-10.6, 228, 8.8],
  [-17.4, 173, 14.91],
  [25.3, -193, 41.68],
];
export function poolAt(x: number, z: number) {
  return pools.find(
    ([a, b]) =>
      abs(b - z) < 3.4 && ((x - a) / 2.3) ** 2 + ((z - b) / 3.4) ** 2 < 1,
  );
}
export type MudBedDef = {
  name: string;
  x: number;
  z: number;
  w: number;
  l: number;
  depth: number;
  climb?: number;
};
export const mudBeds: MudBedDef[] = [
  { name: "Highland Fern Bog", x: -25, z: -616, w: 56, l: 8.5, depth: 0.62 },
  { name: "Highland Saddle Mud", x: 25, z: -760, w: 62, l: 8.5, depth: 0.68 },
  { name: "Highland Upper Mire", x: -38, z: -856, w: 54, l: 8.5, depth: 0.72 },
  { name: "Mud Annex Trench", x: 340, z: 256, w: 11, l: 88, depth: 0.86 },
  {
    name: "Mud Annex Climb",
    x: 358,
    z: 256,
    w: 11,
    l: 86,
    depth: 0.58,
    climb: 3.1,
  },
  { name: "Deep Mud Trail", x: -155, z: 196, w: 14, l: 50, depth: 0.68 },
  { name: "Waterlogged Lowland", x: -96, z: 28, w: 20, l: 30, depth: 0.66 },
  { name: "Riverbank Mud Run", x: -34, z: 15, w: 38, l: 14, depth: 0.62 },
];
export function mudMaskAt(x: number, z: number, b: MudBedDef) {
  const noise =
    sin(x * 0.45 + cos(z * 0.37)) * 0.12 + sin(z * 0.82 - x * 0.61) * 0.06;
  const ux = abs(x - b.x) / (b.w * 0.5) + noise * 0.65;
  const uz = abs(z - b.z) / (b.l * 0.5) + noise * 0.45;
  if (ux >= 1 || uz >= 1) return 0;
  return (1 - smooth(ux, 0.58, 1)) * (1 - smooth(uz, 0.88, 1));
}
export function mudBedAt(x: number, z: number) {
  for (const b of mudBeds) {
    const weight = mudMaskAt(x, z, b);
    if (weight <= 0) continue;
    // Mud Annex Trench grades smoothly from shallow (south, ~0.18m) to extreme (north, ~0.72m)
    let localDepth = b.depth;
    if (b.name === "Mud Annex Trench") {
      const t = 1 - clamp((z - (b.z - b.l * 0.5)) / b.l, 0, 1);
      localDepth = 0.18 + t * (b.depth - 0.18);
    }
    return { bed: b, weight, depth: localDepth * weight };
  }
  return undefined;
}
// Technical narrow dual-plank & traditional railed ravine bridges (ditch sculpted beneath each span).
export type TechnicalBridge = {
  x: number;
  z: number;
  span: number;
  depth: number;
  axis: "x" | "z";
  kind?: "dual" | "full";
  width?: number;
};
export const technicalBridges: TechnicalBridge[] = [
  { x: -48, z: -568, span: 9.6, depth: 1.9, axis: "x", kind: "dual" },
  { x: 70, z: -616, span: 15.0, depth: 2.8, axis: "x", kind: "full", width: 3.6 },
  { x: 18, z: -712, span: 10.4, depth: 2.1, axis: "x", kind: "dual" },
  { x: -65, z: -760, span: 14.5, depth: 2.6, axis: "x", kind: "dual" },
  { x: 55, z: -856, span: 9.6, depth: 2.2, axis: "x", kind: "dual" },
  { x: 18, z: -904, span: 11.5, depth: 2.4, axis: "x", kind: "full", width: 2.9 },
];
export const mudZones = mudBeds.map((b) => ({
  name: b.name,
  x: b.x,
  z: b.z,
  rx: b.w * 0.5,
  rz: b.l * 0.5,
  depth: b.depth,
}));
export const rockZones = [
  { name: "Rock Annex", x: 196, z: 251, rx: 40, rz: 47 },
  { name: "Ridge Rocks", x: 222, z: 128, rx: 16, rz: 32 },
  { name: "Quarry Ledges", x: -254, z: -128, rx: 18, rz: 18 },
  { name: "Boulder Pass", x: 52, z: -84, rx: 24, rz: 18 },
  { name: "Rocky Ford", x: 110, z: 0, rx: 12, rz: 16 },
  { name: "Crown Steps", x: -322, z: -206, rx: 18, rz: 24 },
];
// Level foundations also reserve space in the vegetation pass.
export const pads = [
  [highlandSummit.x, highlandSummit.z, highlandSummit.y, 21, 18],
  [-314, 200, 26.8, 5, 5],
  [-247, -361, 97.5, 6, 6],
  [331, -298, 59.5, 6, 6],
  [278, 194, 23, 9, 5],
];
export function surfaceGround(x: number, z: number, near = nearest(x, z)) {
  if (z < -448) {
    const rise = clamp((-z - 500) / 455, 0, 1);
    const summitRise = Math.max(290, highlandSummit.y - 118);
    let h =
      108 +
      rise * summitRise +
      26 * sin(x / 72) * sin(z / 93) +
      11 * sin(x / 23 + z / 39) -
      0.52 * max(0, abs(x) - 168);
    const seam = 1 - smooth(-z, 448, 485);
    if (seam > 0) h += (surfaceGround(x, -448) - h) * seam;
    if (near) {
      const passing = 1.5 * (1 - smooth(abs((near.along % 290) - 145), 9, 22));
      const rough =
        near.road.name === "Highland Pass"
          ? 0.055 * sin(x * 0.8) * sin(z * 0.9)
          : 0.02 * sin(x);
      h +=
        (near.y + rough - h) *
        (1 - smooth(near.dist, near.road.width + passing, 15));
    }
    const pad = max(
      abs(x - highlandSummit.x) - 21,
      abs(z - highlandSummit.z) - 18,
    );
    h += (highlandSummit.y - h) * (1 - smooth(pad, 0, 12));
    // Carve physical ditches/ravines beneath Highland Pass dual-plank technical bridges
    for (const tb of technicalBridges) {
      if (tb.axis !== "x") continue;
      const dx = abs(x - tb.x) / (tb.span * 0.46);
      const dz = abs(z - tb.z) / 5.2;
      if (dx < 1 && dz < 1) {
        h -= tb.depth * (1 - smooth(dx, 0.35, 1)) * (1 - smooth(dz, 0.55, 1));
      }
    }
    for (const [px, pz, py] of pools)
      if (pz < -448) {
        const r = Math.hypot((x - px) / 2.1, (z - pz) / 3.1);
        if (r < 1.6)
          h += (py - 0.135 + 0.245 * r * r - h) * (1 - smooth(r, 0.78, 1.6));
      }
    return h;
  }
  if (z >= 448) return valleyHeight(x, z);
  const { r, dist: d, width: w } = legacy(x, z),
    wild = smooth(d, w, 30),
    a = abs(z - stream(x));
  const difficulty = smooth(abs(x), 48, 195) * (x > 0 ? 1 : 0.6);
  const edge = max(0, max(abs(x), abs(z)) - 365);
  const hills =
    13 +
    0.045 * (300 - z) +
    6 * sin(z / 50) +
    4 * sin(x / 36) +
    difficulty * (17 + 13 * sin(z / 51) + 4 * sin(x / 23)) +
    wild *
      (22 * sin(x / 65) * cos(z / 41) +
        7 * cos(x / 15) * cos(z / 24) +
        2 * sin(x / 6));
  const noise = sin(x * 1.5 + z * 0.9) * cos(z * 1.7) + sin(z * 2 + x * 0.5);
  const rough =
    noise * (0.022 + 0.14 * wild + 0.075 * difficulty) +
    0.094 * sin(z * 0.6) * sin(x * 0.4);
  const bank = min(
    a * 0.22 + max(0, a - 9) * (0.048 + 0.125 * difficulty),
    hills,
  );
  let level =
    14 * smooth(z, 312, 330) * (1 - smooth(abs(x), 7, 26)) +
    (1 - smooth(z, 312, 330) * (1 - smooth(abs(x), 7, 26))) *
      ((-0.34 + bank) * (1 - smooth(a, 14, 171)) +
        hills * smooth(a, 14, 171) +
        rough * smooth(a, 1, 10) +
        edge ** 1.4 * 0.33 -
        (r === 0 && abs(z - 228) < 5
          ? 0.25 * max(0, 1 - abs(z - 228) / 5)
          : 0));
  for (const [X, Z, H] of pools)
    if (abs(z - Z) < 6 && abs(x - X) < 5) {
      const a = Math.hypot((x - X) / 2.1, (z - Z) / 3.1);
      level += (H - 0.135 + 0.245 * a * a - level) * (1 - smooth(a, 0.78, 1.6));
    }
  if (near) {
    const { road, dist, y, along } = near;
    const fade =
      (1 - smooth(dist, road.width + 0.7, 16)) * smooth(d, w + 0.2, 12);
    let relief = 0.035 * noise;
    if (road.type === "rock")
      relief =
        0.14 * noise + 0.105 * sin(along * 1.25) + 0.065 * cos(x * 2 - z);
    if (road.type === "grass") relief += 0.085 * sin(along);
    const graded = y + relief;
    level += (graded - level) * fade;
  }
  if (park(x, z, 17)) {
    const a = max(abs(x - 278) - 35, abs(z - 256) - 55);
    const side = clamp((x - 278) / 2, -1, 1);
    let test = 0;
    if (abs(x - 278) < 3.4) {
      test = 0.46 * side * smooth(z, 215, 226) * (1 - smooth(z, 235, 247));
      test -=
        0.53 *
        (1 - smooth(abs(x - 278), 0, 2.4)) *
        smooth(z, 249, 254) *
        (1 - smooth(z, 268, 273));
      test += max(0, 1 - abs(z - 289) / 8) * 2.85;
    }
    level +=
      (23 + test * (1 - smooth(abs(x - 278), 2.2, 3.4)) - level) *
      (1 - smooth(a, 0, 17));
  }
  if (mudAnnex(x, z, 14)) {
    const a = max(abs(x - 349) - 22, abs(z - 256) - 50);
    let climb = 0;
    if (abs(x - 358) < 4.5 && z >= 214 && z <= 298) {
      const f = 1 - smooth(abs(x - 358), 2.6, 4.5);
      climb = 3.1 * f * smooth(z, 214, 250) * (1 - smooth(z, 250, 294));
    }
    level += (23 + climb - level) * (1 - smooth(a, 0, 14));
  }
  if (rockAnnex(x, z, 18)) {
    const a = max(abs(x - 196) - 40, abs(z - 251) - 47);
    let mod = 0;
    // Course B (x=209): subtle continuous uneven trail bed (+/-0.14m)
    if (abs(x - 209) < 4.2 && z >= 210 && z <= 286) {
      const f = 1 - smooth(abs(x - 209), 2.5, 4.2);
      mod +=
        f * (0.11 * sin(z * 0.95 + x * 0.8) + 0.08 * cos(z * 1.9 - x * 1.2));
    }
    // Course C (x=193): +3.6m steep rocky uphill & downhill mound
    if (abs(x - 193) < 6.0 && z >= 214 && z <= 268) {
      const f = 1 - smooth(abs(x - 193), 3.3, 6.0);
      mod += 3.6 * f * smooth(z, 214, 238) * (1 - smooth(z, 244, 268));
    }
    // Course D (x=176): real sculpted cross-axle articulation humps & depressions (+/-0.55m)
    if (abs(x - 176) < 4.8 && z >= 212 && z <= 286) {
      const f = 1 - smooth(abs(x - 176), 2.8, 4.8);
      const sideBias = clamp((x - 176) / 1.4, -1, 1);
      const rollWave = sin((z - 212) * 0.44) * sideBias * 0.36;
      const whoops = sin((z - 212) * 0.72) * 0.18;
      const env = smooth(z, 212, 222) * (1 - smooth(z, 276, 286));
      mod += f * env * (rollWave + whoops);
    }
    level += (23 + mod - level) * (1 - smooth(a, 0, 18));
  }
  // Flat entry aprons linking Rock Annex directly to Test Yard and Depot Road
  if (x >= 224 && x <= 250 && z >= 240 && z <= 272) {
    const a = max(abs(x - 237) - 9, abs(z - 256) - 10);
    if (a < 8) level += (23 - level) * (1 - smooth(a, 0, 8));
  }
  if (x >= 188 && x <= 244 && z >= 290 && z <= 314) {
    const a = max(abs(x - 216) - 20, abs(z - 302) - 6);
    if (a < 8) level += (23 - level) * (1 - smooth(a, 0, 8));
  }
  for (const [cx, cz, y, w, l] of pads) {
    const d = max(abs(x - cx) - w, abs(z - cz) - l);
    if (d < 8) level += (y - level) * (1 - smooth(d, 0, 8));
  }
  if (z > 345) {
    level += (14 - level) * (1 - smooth(abs(x), 8, 28)) * smooth(z, 345, 362);
    if (z > 420) level += (valleyHeight(x, 448) - level) * smooth(z, 420, 448);
  }
  return level;
}
// Rigid Rapier terrain height lowers beneath deformable mud beds so tires physically sink.
export function ground(x: number, z: number, near = nearest(x, z)) {
  const base = surfaceGround(x, z, near);
  const hit = mudBedAt(x, z);
  return hit ? base - hit.depth : base;
}
export const bridge = (x: number, z: number) =>
  abs(z) < 9 && bridges.some((b) => abs(x - b.x) < b.width);
export function route(x: number, z: number, includeHighland = true) {
  const old = legacy(x, z),
    extra = nearest(x, z, includeHighland);
  if (extra && extra.dist - extra.road.width < old.dist - old.width)
    return { r: extra.road.id, dist: extra.dist, width: extra.road.width };
  return old;
}
export function materials(x: number, z: number) {
  const { r, dist: d, width: w } = route(x, z);
  const grass = smooth(
    d + 0.43 * sin(z * 1.5 + x * 2) + 0.23 * cos(x * 3),
    w - 1,
    w + 1,
  );
  const bed = mudBedAt(x, z);
  const inRockAnnex = rockAnnex(x, z, 2);
  const stone = r === 2 ? smooth(cos(z * 0.14), 0.1, 0.92) : 0;
  const kind = r >= 3 ? nearest(x, z)?.road.type : undefined;
  const mask = 1 - grass;
  return {
    grass: bed
      ? 0
      : inRockAnnex
        ? 0.12
        : kind === "grass"
          ? 0.62 + 0.38 * grass
          : grass,
    mud: bed ? bed.weight : 0,
    stone: bed
      ? 0
      : inRockAnnex
        ? 0.62
        : kind === "rock"
          ? mask
          : kind === "gravel"
            ? 0.55 * mask
            : kind === "concrete"
              ? 0.85 * mask
              : stone,
    d,
    sand: kind === "sand" ? mask : 0,
  };
}
export function surface(x: number, z: number, y: number) {
  if (z > 346) {
    const e = paved(x, z);
    if (e && e.d <= e.width + 0.5)
      return z < 385
        ? "gravel"
        : e.road.id === 21 && concreteBend(e.i)
          ? "concrete"
          : "asphalt";
    if (z >= 448) return e && e.d < e.width + 2 ? "gravel" : "grass";
  }
  if (bridge(x, z) && y > 1) return x > 300 ? "concrete" : "wood";
  if (y < 0.1 || (poolAt(x, z) && y < poolAt(x, z)![2])) return "water";
  if (park(x, z, 0) && y > 23.015)
    return abs(x - 300) < 4 ? "wood" : "concrete";
  const bed = mudBedAt(x, z);
  if (bed && bed.weight > 0.35) return "deep";
  if (bed) return "mud";
  const near = nearest(x, z);
  if (near && near.dist < near.road.width && legacy(x, z).dist > 3.8)
    return near.road.type;
  if (y > ground(x, z) + 0.08) return "rock";
  const { grass, stone } = materials(x, z);
  return grass > 0.5 ? "grass" : stone > 0.5 ? "rock" : "dirt";
}
export function random(seed = 3245) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
export function elevations() {
  const h = new Float32Array((n + 1) ** 2);
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++)
      h[i * (n + 1) + j] = ground(i * step - size / 2, j * step - size / 2);
  return h;
}

export function mountainElevations() {
  const h = new Float32Array((n + 1) * (mountainRows + 1));
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= mountainRows; j++)
      h[i * (mountainRows + 1) + j] = ground(
        i * step - size / 2,
        mountainNorth + j * step,
      );
  return h;
}
