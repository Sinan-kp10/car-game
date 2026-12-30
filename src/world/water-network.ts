import { MathUtils } from "three";
const { sin, cos, abs, max, min, hypot } = Math;
const { smoothstep: smooth, clamp } = MathUtils;

export const WATER_Y = 0.084;

// Same curve as legacy main river in map.ts so tributaries join seamlessly.
export function mainStreamZ(x: number) {
  return (
    (5 * sin(x / 21) + 4 * sin(x / 13)) *
    smooth(abs(x), 6, 40) *
    (0.18 + 0.82 * smooth(abs(x - 210), 14, 61) * smooth(abs(x + 226), 12, 49))
  );
}

type Node = [number, number, number, number]; // [x, z, halfWidth, depth]
type Seg = {
  ax: number;
  az: number;
  dx: number;
  dz: number;
  invLen2: number;
  w0: number;
  w1: number;
  d0: number;
  d1: number;
  along0: number;
  len: number;
  phase: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

export type Waterway = {
  name: string;
  nodes: Node[];
  segs: Seg[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

function makeWay(name: string, phase: number, nodes: Node[]): Waterway {
  const segs: Seg[] = [];
  let along = 0;
  let wMinX = Infinity,
    wMaxX = -Infinity,
    wMinZ = Infinity,
    wMaxZ = -Infinity;
  for (let i = 1; i < nodes.length; i++) {
    const [ax, az, w0, d0] = nodes[i - 1];
    const [bx, bz, w1, d1] = nodes[i];
    const dx = bx - ax,
      dz = bz - az,
      len = hypot(dx, dz);
    const pad = max(w0, w1) + 42;
    const minX = min(ax, bx) - pad,
      maxX = max(ax, bx) + pad;
    const minZ = min(az, bz) - pad,
      maxZ = max(az, bz) + pad;
    segs.push({
      ax,
      az,
      dx,
      dz,
      invLen2: 1 / max(len * len, 1e-4),
      w0,
      w1,
      d0,
      d1,
      along0: along,
      len,
      phase,
      minX,
      maxX,
      minZ,
      maxZ,
    });
    wMinX = min(wMinX, minX);
    wMaxX = max(wMaxX, maxX);
    wMinZ = min(wMinZ, minZ);
    wMaxZ = max(wMaxZ, maxZ);
    along += len;
  }
  return { name, nodes, segs, minX: wMinX, maxX: wMaxX, minZ: wMinZ, maxZ: wMaxZ };
}

export const mirrorLake = {
  name: "Mirror Lake",
  x: 152,
  z: 72,
  rx: 26,
  rz: 21,
  depth: 1.0,
};

export type DriveableLake = {
  name: string;
  x: number;
  z: number;
  rx: number;
  rz: number;
  waterY: number;
  maxDepth: number;
  phase: number;
};

// Accessible elevated lakes integrated directly into existing off-road trails.
export const driveableLakes: DriveableLake[] = [
  { name: "Fernwood Pond", x: -42, z: -155, rx: 21, rz: 15, waterY: 33.85, maxDepth: 0.82, phase: 0.6 },
  { name: "Willow Lake", x: 46, z: 141, rx: 17, rz: 13, waterY: 16.72, maxDepth: 0.78, phase: 2.1 },
];

export function driveableLakeNorm(x: number, z: number, l: DriveableLake) {
  const dx = (x - l.x) / l.rx;
  const dz = (z - l.z) / l.rz;
  if (abs(dx) > 2.6 || abs(dz) > 2.6) return 9;
  const a = Math.atan2(dz, dx);
  const shape =
    1 + 0.14 * sin(a * 3 + l.phase) + 0.08 * cos(a * 5 - l.phase * 0.7);
  return hypot(dx, dz) / shape;
}

export function driveableLakeAt(x: number, z: number) {
  for (let i = 0; i < driveableLakes.length; i++) {
    const l = driveableLakes[i];
    if (abs(x - l.x) > l.rx * 1.4 || abs(z - l.z) > l.rz * 1.4) continue;
    if (driveableLakeNorm(x, z, l) < 1) return l;
  }
  return undefined;
}

/** Exact water surface height at (x, z) for wakes, splashes, and surface detection. */
export function waterLevelAt(x: number, z: number) {
  const lake = driveableLakeAt(x, z);
  return lake ? lake.waterY : WATER_Y;
}

/**
 * Authoritative boundary mask for the WATER_Y=0.084 river network & Mirror Lake.
 * Shared by water mesh generation (basinGeometry) and physics surface detection
 * so unrelated low forest hollows never flood or slice off at tile boundaries.
 */
export function inWaterNetworkCorridor(x: number, z: number) {
  if (abs(z - mainStreamZ(x)) < 26) return true;
  if (lakeNorm(x, z) < 1.35) return true;
  const wn = sampleWaterNetwork(x, z);
  return wn.inChannel > 0 || wn.bank > 0;
}

// All tributaries connect cleanly into mainStreamZ() or Mirror Lake at WATER_Y.
// Kept inside the broad forest lowland valley so banks blend naturally and crossings stay drivable.
export const waterways: Waterway[] = [
  makeWay("Pine Creek", 0.4, [
    [-122, -124, 2.5, 0.36],
    [-118, -88, 3.3, 0.48],
    [-142, -52, 3.8, 0.56],
    [-154, -24, 4.2, 0.6],
    [-158, mainStreamZ(-158), 4.6, 0.64],
  ]),
  makeWay("Alder River", 1.7, [
    [152, 72, 5.2, 0.78],
    [164, 38, 4.4, 0.58],
    [156, mainStreamZ(156), 4.8, 0.66],
  ]),
  makeWay("Alder River", 2.3, [
    [156, mainStreamZ(156), 4.5, 0.66],
    [138, -36, 3.8, 0.52],
    [118, -76, 3.3, 0.58],
    [138, -116, 2.5, 0.36],
  ]),
  makeWay("Cedar Fork", 3.1, [
    [-78, 128, 2.6, 0.38],
    [-92, 92, 3.4, 0.46],
    [-116, 62, 3.9, 0.52],
    [-144, 34, 4.2, 0.58],
    [-158, mainStreamZ(-158), 4.6, 0.64],
  ]),
  makeWay("Moss Creek", 4.2, [
    [112, 126, 1.9, 0.28],
    [120, 102, 2.3, 0.34],
    [138, 84, 2.7, 0.42],
  ]),
  makeWay("Fern Brook", 5.0, [
    [58, -118, 1.9, 0.28],
    [44, -84, 2.2, 0.34],
    [62, -48, 2.5, 0.32],
    [46, -22, 2.8, 0.42],
    [46, mainStreamZ(46), 3.2, 0.48],
  ]),
];

// Overall bounding box for instant early-out on every terrain sample outside the basin.
const NET_MIN_X = -275;
const NET_MAX_X = 230;
const NET_MIN_Z = -190;
const NET_MAX_Z = 180;

export function lakeNorm(x: number, z: number) {
  const dx = (x - mirrorLake.x) / mirrorLake.rx;
  const dz = (z - mirrorLake.z) / mirrorLake.rz;
  if (abs(dx) > 3.2 || abs(dz) > 3.2) return 9;
  const a = Math.atan2(dz, dx);
  const shape =
    1 +
    0.16 * sin(a * 3 + 0.7) +
    0.09 * cos(a * 5 - 0.4) +
    0.1 * sin(a * 2 + 1.1);
  return hypot(dx, dz) / shape;
}

export type WaterSample = {
  /** 0 outside any channel/bank, 1 inside the carved water channel. */
  inChannel: number;
  /** 0 outside bank apron, 1 along shore/bank edge (for sand/mud/pebble tinting). */
  bank: number;
  /** Target riverbed elevation relative to world Y=0 (below WATER_Y inside channel). */
  bedY: number;
  /** Blend factor [0..1] indicating how strongly terrain should conform to the channel valley. */
  weight: number;
};

const EMPTY_SAMPLE: WaterSample = { inChannel: 0, bank: 0, bedY: 0, weight: 0 };

/**
 * Evaluates the expanded tributary river, stream, and Mirror Lake basin at (x, z).
 * Returns blended channel depth + wide gentle valley bank profile sharing exact WATER_Y
 * elevation so junctions merge seamlessly and road crossings stay naturally drivable.
 */
export function sampleWaterNetwork(x: number, z: number): WaterSample {
  if (x < NET_MIN_X || x > NET_MAX_X || z < NET_MIN_Z || z > NET_MAX_Z)
    return EMPTY_SAMPLE;

  let bestWeight = 0;
  let bestInChannel = 0;
  let bestBank = 0;
  let bestBedY = 100;

  // Mirror Lake (broad gradual shoreline shelf, shallower along west access beach)
  const lr = lakeNorm(x, z);
  if (lr < 3.4) {
    const inside = 1 - smooth(lr, 0.85, 1.05);
    const valley = 1 - smooth(lr, 1.0, 3.4);
    const westShelf = x < mirrorLake.x ? smooth(mirrorLake.x - x, 6, 22) * 0.58 : 0;
    const depth =
      mirrorLake.depth *
      (1 - westShelf) *
      (1 - 0.72 * clamp(lr * lr, 0, 1)) *
      (0.92 + 0.08 * sin(x * 0.23 + z * 0.19));
    const bed =
      lr < 1
        ? WATER_Y - depth * (1 - smooth(lr, 0.56, 1.0)) + 0.18 * smooth(lr, 0.82, 1.0)
        : WATER_Y + 0.18 + (lr - 1) * 4.2;
    bestWeight = valley;
    bestInChannel = inside;
    bestBank = smooth(lr, 0.62, 0.98) * (1 - smooth(lr, 1.08, 1.55));
    bestBedY = bed;
  }

  for (let wi = 0; wi < waterways.length; wi++) {
    const w = waterways[wi];
    if (x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ) continue;
    let dBest = Infinity;
    let hwBest = 1;
    let depBest = 0;
    for (let si = 0; si < w.segs.length; si++) {
      const s = w.segs[si];
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      const u = x - s.ax,
        v = z - s.az;
      const t = clamp((u * s.dx + v * s.dz) * s.invLen2, 0, 1);
      const px = s.ax + s.dx * t,
        pz = s.az + s.dz * t;
      const dist = hypot(x - px, z - pz);
      if (dist < dBest) {
        dBest = dist;
        const along = s.along0 + t * s.len;
        hwBest =
          (s.w0 + (s.w1 - s.w0) * t) *
          (0.86 + 0.22 * sin(along * 0.09 + s.phase));
        depBest =
          (s.d0 + (s.d1 - s.d0) * t) *
          (0.78 + 0.26 * cos(along * 0.07 + s.phase * 1.7));
      }
    }
    const edgeDist = max(0, dBest - hwBest);
    if (edgeDist >= 40) continue;
    const ratio = dBest / max(hwBest, 0.5);
    const valley = 1 - smooth(edgeDist, 0, 40);
    const inside = 1 - smooth(ratio, 0.72, 1.05);
    const bank = smooth(ratio, 0.65, 1.02) * (1 - smooth(ratio, 1.15, 1.85));
    const bed =
      ratio < 1
        ? WATER_Y - depBest * (1 - ratio * ratio * 0.86)
        : WATER_Y + 0.14 + edgeDist * 0.22;
    if (valley > bestWeight || (valley > 0.05 && bed < bestBedY)) {
      bestWeight = max(bestWeight, valley);
      bestInChannel = max(bestInChannel, inside);
      bestBank = max(bestBank, bank);
      bestBedY = min(bestBedY, bed);
    }
  }

  if (bestWeight <= 0) return EMPTY_SAMPLE;
  return {
    inChannel: bestInChannel,
    bank: bestBank,
    bedY: bestBedY,
    weight: bestWeight,
  };
}
