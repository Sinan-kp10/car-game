import { inMap, routeEnabled, boundaryHeight } from "./expeditions.ts";
import { valleyHeight, paved, concreteBend } from "./valley.ts";
import {
  WATER_Y,
  mainStreamZ,
  sampleWaterNetwork,
  driveableLakes,
  driveableLakeNorm,
  driveableLakeAt,
  inWaterNetworkCorridor,
} from "./water-network.ts";
import {
  roads,
  nearest,
  park,
  mudAnnex,
  rockAnnex,
  bridges,
  trailBridges,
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
  const d = roads(z).map((v, i) => routeEnabled(i) ? abs(x - v) : 1e5),
    r = d.indexOf(min(...d)),
    dist = Math.hypot(d[r], max(0, abs(z) - 346));
  return { r, dist, width: [3.9, 3.2, 2.7][r] };
}
export const stream = mainStreamZ;
export const pools = [
  [0, -568, nearest(0, -568)!.y + 0.02],
  [25, -568, nearest(25, -568)!.y + 0.04],
  [68, -664, nearest(68, -664)!.y + 0.02],
  [-58, -712, nearest(-58, -712)!.y + 0.05],
  [64, -712, nearest(64, -712)!.y + 0.03],
  [-88, -808, nearest(-88, -808)!.y + 0.02],
  [110, 26, nearest(110, 26)!.y + 0.05],
  [110, -24, nearest(110, -24)!.y + 0.04],
  [-1.4, 292, 10.63],
  [-244, 176, 20.96],
  [-190, 213, 14.92],
  [-10.6, 228, 8.8],
  [-17.4, 173, 14.91],
  [25.3, -193, 41.68],
];
export function poolAt(x: number, z: number) {
  if (mudBedAt(x, z)) return undefined;
  return pools.find(
    ([a, b]) =>
      abs(b - z) < 4.5 && abs(a - x) < 3.3 && poolRadius(x, z, a, b) < 1,
  );
}
export function poolRadius(x: number, z: number, a: number, b: number) {
  const dx = (x - a) / (2.1 * (.82 + .23 * sin(a) ** 2)),
    dz = (z - b) / (3.1 * (.86 + .22 * cos(b) ** 2));
  const angle = Math.atan2(dz, dx);
  return Math.hypot(dx, dz) / (1 + .13 * sin(angle * 3 + a) + .08 * cos(angle * 5 + b));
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
  { name: "Winch Practice Bog", x: 267, z: 272, w: 6, l: 12, depth: 0.65 },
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
      const shoulder = near.road.width + passing;
      const reach = 25 + 11 * sin(x * .021 + z * .017) ** 2;
      const transition = smooth(near.dist, shoulder, reach);
      // Keep the surveyed driving surface intact, but break the uniform
      // fifteen-metre trench walls into wider, irregular rocky shoulders.
      h = near.y + rough + (h - near.y - rough) * transition;
      h += (2.4 * sin(x * .39 + sin(z * .17)) * cos(z * .31) +
        1.3 * sin(x * .83 - z * .47)) * smooth(near.dist, shoulder + 1.5, shoulder + 6);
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
        const r = poolRadius(x, z, px, pz);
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
      const a = poolRadius(x, z, X, Z);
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
  // Carve interconnected tributary rivers, streams, and Mirror Lake at WATER_Y.
  // Fade carving out around mud beds, annexes, bridges, and spawn so nothing is flooded or trapped.
  if (
    !(park(x, z, 20) || mudAnnex(x, z, 16) || rockAnnex(x, z, 20)) &&
    !(z > 305 && abs(x) < 18) &&
    !mudBedAt(x, z)
  ) {
    const wn = sampleWaterNetwork(x, z);
    if (wn.weight > 0) {
      let protect = 1;
      for (const b of mudBeds) {
        const mx = abs(x - b.x) - b.w * 0.5;
        const mz = abs(z - b.z) - b.l * 0.5;
        const md = max(mx, mz);
        if (md < 6) protect = min(protect, smooth(md, 0.5, 6));
      }
      for (const br of bridges) {
        const bd = max(abs(x - br.x) - 10, abs(z) - 14);
        if (bd < 6) protect = min(protect, smooth(bd, 0, 6));
      }
      // Smooth transition prevents binary vertical cliff walls where riverbanks meet trails.
      const roadFade =
        smooth(d, w + 2, w + 18) *
        (near ? smooth(near.dist, near.road.width + 2, near.road.width + 18) : 1);
      const channelKeep = smooth(wn.inChannel, 0.0, 0.45);
      protect *= channelKeep + (1 - channelKeep) * roadFade;
      if (protect > 0) {
        // Keep road/trail water crossings shallow (0.24–0.38 m) and fully traversable.
        const onRoad =
          d < w + 2.5 || (!!near && near.dist < near.road.width + 2.5);
        const fordFloor = WATER_Y - 0.36;
        const target = onRoad ? max(wn.bedY, fordFloor) : wn.bedY;
        const blend = wn.weight * protect;
        // Blend smoothly down into the valley channel without building dams above surrounding banks.
        if (target < level || wn.inChannel > 0.2)
          level += (target - level) * blend;
      }
    }
  }
  // Carve accessible elevated driveable lakes directly at trail elevation with contained gentle rims.
  for (let li = 0; li < driveableLakes.length; li++) {
    const lk = driveableLakes[li];
    if (abs(x - lk.x) > lk.rx * 2.4 || abs(z - lk.z) > lk.rz * 2.4) continue;
    const r = driveableLakeNorm(x, z, lk);
    if (r >= 2.2) continue;
    // Keep road crossing paths shallow (0.24–0.34 m) and rocky/muddy, deeper off-trail coves up to maxDepth.
    const onTrail =
      (!!near && near.dist < near.road.width + 2.8) || d < w + 2.8;
    const depth = onTrail
      ? min(lk.maxDepth, 0.32)
      : lk.maxDepth * (1 - 0.55 * r * r);
    const rim = 0.38;
    const target =
      r < 1
        ? lk.waterY - depth * (1 - smooth(r, 0.62, 1.0)) + 0.08 * smooth(r, 0.85, 1.0)
        : lk.waterY + rim * smooth(r, 1.0, 1.48);
    const rimFade = r < 1 ? 1 : smooth(d, w + 1.5, w + 10);
    const blend = (1 - smooth(r, 1.48, 2.2)) * rimFade;
    level += (target - level) * blend;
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
  let base = surfaceGround(x, z, near);
  const hit = mudBedAt(x, z);
  if (!hit && z > -320 && z < 310 && abs(z) > 32 && !park(x, z, 17)) {
    const road = legacy(x, z);
    if (road.dist < road.width) {
      const rut = Math.exp(-(((road.dist - .96) / .42) ** 2));
      base -= .075 * rut * (.65 + .35 * sin(z * .27) ** 2);
    }
  }
  if (!hit) for (const [px, pz, py, rural] of pools) {
    if (abs(x - px) > 7 || abs(z - pz) > 9) continue;
    const radius = poolRadius(x, z, px, pz);
    const depth = rural ? .14 + .09 * sin(px + pz) ** 2 : .135;
    // Complete the basin rim after road grading, which previously flattened
    // several pools into open slopes and left floating rectangular water.
    const basin = py - depth + (depth + .12) * Math.min(radius * radius, 1.25);
    base += (basin - base) * (1 - smooth(radius, 1.45, 2.1));
  }
  return (hit ? base - hit.depth : base) + boundaryHeight(x, z);
}
let cachedMain: Float32Array | null = null;
let cachedMtn: Float32Array | null = null;
export function attachHeightfields(main: Float32Array, mtn: Float32Array) {
  cachedMain = main;
  cachedMtn = mtn;
}
function sampleCachedGrid(ix: number, iz: number) {
  if (cachedMain && ix >= 0 && ix <= n && iz >= 0 && iz <= n) {
    return cachedMain[ix * (n + 1) + iz];
  }
  if (cachedMtn && ix >= 0 && ix <= n && iz < 0 && iz >= -mountainRows) {
    return cachedMtn[ix * (mountainRows + 1) + iz + mountainRows];
  }
  return ground(ix * step - size / 2, iz * step - size / 2);
}
// Height on the same triangular grid used by terrain rendering and Rapier.
// Shorelines must intersect these triangles, not the unsampled analytic surface.
export function terrainHeight(x: number, z: number) {
  const ix = Math.floor((x + size / 2) / step), iz = Math.floor((z + size / 2) / step);
  const x0 = ix * step - size / 2, z0 = iz * step - size / 2;
  const fx = (x - x0) / step, fz = (z - z0) / step;
  const a = sampleCachedGrid(ix, iz),
    b = sampleCachedGrid(ix + 1, iz),
    c = sampleCachedGrid(ix, iz + 1);
  if (fx + fz <= 1) return a + (b - a) * fx + (c - a) * fz;
  const d = sampleCachedGrid(ix + 1, iz + 1);
  return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
export const bridge = (x: number, z: number) =>
  abs(z) < 9 && bridges.some((b) => abs(x - b.x) < b.width);
function onTrailBridge(x: number, z: number, y: number) {
  for (const tb of trailBridges) {
    const dx = tb.bx - tb.ax,
      dz = tb.bz - tb.az;
    const len2 = dx * dx + dz * dz;
    const t = ((x - tb.ax) * dx + (z - tb.az) * dz) / len2;
    if (t < -0.18 || t > 1.18) continue;
    const px = tb.ax + dx * clamp(t, 0, 1);
    const pz = tb.az + dz * clamp(t, 0, 1);
    const dist = Math.hypot(x - px, z - pz);
    if (dist <= tb.width * 0.55 && y > 1.5) return true;
  }
  return false;
}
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
  const wn = bed ? undefined : sampleWaterNetwork(x, z);
  const bankFactor = wn ? wn.bank : 0;
  const mainBank =
    !bed && abs(z) < 28
      ? (1 - smooth(abs(z - stream(x)), 6, 15)) * smooth(abs(z - stream(x)), 1.5, 6.5)
      : 0;
  let lakeShore = 0;
  if (!bed) {
    for (let li = 0; li < driveableLakes.length; li++) {
      const lk = driveableLakes[li];
      if (abs(x - lk.x) > lk.rx * 1.8 || abs(z - lk.z) > lk.rz * 1.8) continue;
      const r = driveableLakeNorm(x, z, lk);
      if (r < 1.65)
        lakeShore = max(
          lakeShore,
          smooth(r, 0.5, 0.98) * (1 - smooth(r, 1.08, 1.62)),
        );
    }
  }
  const shore = max(bankFactor, mainBank, lakeShore);
  return {
    grass: bed
      ? 0
      : inRockAnnex
        ? 0.12
        : (kind === "grass" ? 0.62 + 0.38 * grass : grass) * (1 - shore * 0.82),
    mud: bed ? bed.weight : shore * 0.36,
    stone: bed
      ? 0
      : max(
          inRockAnnex
            ? 0.62
            : kind === "rock"
              ? mask
              : kind === "gravel"
                ? 0.55 * mask
                : kind === "concrete"
                  ? 0.85 * mask
                  : stone,
          shore * (0.28 + 0.22 * sin(x * 0.5 + z * 0.4) ** 2),
        ),
    d,
    sand: max(kind === "sand" ? mask : 0, shore * 0.62),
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
  if (onTrailBridge(x, z, y)) return "wood";
  const bed = mudBedAt(x, z);
  if (bed && bed.weight > 0.35) return "deep";
  if (bed) return "mud";
  const elevLake = driveableLakeAt(x, z);
  if (
    (y < 0.1 && inWaterNetworkCorridor(x, z)) ||
    (elevLake && y < elevLake.waterY + 0.02) ||
    (poolAt(x, z) && y < poolAt(x, z)![2])
  )
    return "water";
  if (park(x, z, 0) && y > 23.015)
    return abs(x - 300) < 4 ? "wood" : "concrete";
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
      h[i * (n + 1) + j] = inMap(i * step - size / 2, j * step - size / 2, 168)
        ? ground(i * step - size / 2, j * step - size / 2) : 0;
  return h;
}

export function mountainElevations() {
  const h = new Float32Array((n + 1) * (mountainRows + 1));
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= mountainRows; j++)
      h[i * (mountainRows + 1) + j] = inMap(i * step - size / 2, mountainNorth + j * step, 168) ? ground(
        i * step - size / 2,
        mountainNorth + j * step,
      ) : 0;
  return h;
}

// Permanent shallow wheel-track pools, outside the test yard and mud challenges.
// Heights are surveyed before each basin is carved; physics and visuals share ground().
for (const z of [268, 244, 146, 102, -112, -152, -238, -286]) {
  const x = roads(z)[0] + (sin(z) > 0 ? .95 : -.95);
  if (!mudBedAt(x, z) && !pools.some(([a, b]) => Math.hypot(x - a, z - b) < 12))
    pools.push([x, z, surfaceGround(x, z) + .025, 1]);
}
