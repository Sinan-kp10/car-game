import { Vector3 } from "three";
import {
  axes,
  blocks,
  pass,
  bends,
  bendNames,
  bays,
  townY,
  country,
  paved,
  valleyHeight,
} from "./valley.ts";
const { sin, cos, PI, abs } = Math;
type Piece = {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  l: number;
  angle: number;
  color: number;
  solid: boolean;
  pitch: number;
  kind: number;
};
export const pieces: Piece[] = [],
  boards: {
    x: number;
    y: number;
    z: number;
    angle: number;
    text: string;
    width: number;
    height: number;
    color: string;
  }[] = [];
const concrete = 0xaca89c,
  iron = 0x424648,
  glass = 0x263c42,
  white = 0xe9e6d8,
  amber = 0xffaa22;
function box(
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  l: number,
  color: number,
  angle = 0,
  solid = false,
  pitch = 0,
  kind = 0,
) {
  pieces.push({ x, y, z, w, h, l, color, angle, solid, pitch, kind });
}
function board(
  text: string,
  x: number,
  y: number,
  z: number,
  angle: number,
  width: number,
  height: number,
  color = "#115453",
) {
  boards.push({ text, x, y, z, angle, width, height, color });
}
export function frame(pts: Vector3[], i: number, offset = 0) {
  const a = pts[Math.max(0, i - 1)],
    b = pts[Math.min(i + 1, pts.length - 1)],
    p = pts[i],
    angle = Math.atan2(a.x - b.x, a.z - b.z);
  return {
    x: p.x + offset * cos(angle),
    y: p.y,
    z: p.z - offset * sin(angle),
    angle,
  };
}
const brands = [
  "MICA   •   COFFEE",
  "SOUTH MILL",
  "PALM HOTEL",
  "NOVA   MARKET",
  "TANDOOR",
  "CEDAR  PHARMACY",
  "KITE   BAKES",
  "WHEELWORKS",
  "ORBIT   OUTDOORS",
  "MOSS  &  CO.",
  "VALE   DINER",
  "FIELD  SUPPLY",
];
let sequence = 0;
function building(
  x: number,
  y: number,
  z: number,
  angle: number,
  w: number,
  floors: number,
  shop: boolean,
  name?: string,
) {
  let low = Infinity,
    high = -Infinity;
  for (let u = -w / 2; u <= w / 2 + 0.01; u += w / 4)
    for (let v = -5; v <= 6; v += 1) {
      const h = valleyHeight(
        x + u * cos(angle) + v * sin(angle),
        z - u * sin(angle) + v * cos(angle),
      );
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
  y = Math.max(y, high + 0.04);
  if (y - low > 0.08)
    box(
      x,
      (y + low) / 2 - 0.12,
      z,
      w,
      y - low + 0.24,
      12,
      concrete,
      angle,
      true,
    );
  const n = sequence++,
    wall = [0xefdba7, 0xcf8862, 0xbac9bd, 0xd9d2c2, 0x8ba9a6, 0xe5be80][n % 6],
    roof = n % 2 ? 0x975141 : 0x3f5555;
  const put = (
    u: number,
    v: number,
    t: number,
    a: number,
    b: number,
    c: number,
    k: number,
    solid = false,
    tilt = 0,
    kind = 0,
  ) =>
    box(
      x + u * cos(angle) + t * sin(angle),
      y + v,
      z - u * sin(angle) + t * cos(angle),
      a,
      b,
      c,
      k,
      angle,
      solid,
      tilt,
      kind,
    );
  const h = floors * 3.6;
  put(0, h / 2 - 0.14, 0, w, h + 0.28, 10, wall, true);
  put(0, 0.22, 4.98, w + 0.2, 0.44, 1.66, concrete);
  put(0, 0.1, 5.86, w * 0.63, 0.2, 0.55, concrete);
  put(0, h, 0, w + 0.68, 0.32, 10.96, white);
  if (!shop)
    for (const s of [-1, 1])
      put(0, h + 0.68, s * 2.7, w + 1, 0.24, 5.93, roof, false, s * 0.24);
  else {
    put(-w * 0.28, h + 0.86, -2, 2.3, 1.55, 2.3, iron, false, 0, 1);
    put(0, h + 0.38, 5, w, 0.63, 0.2, wall);
  }
  for (let i = 0; i < floors; i++) {
    for (let j = -1; j <= 1; j++) {
      const a = w * j * 0.3;
      if (!i && shop) {
        put(a, 1.51, 5.03, w * 0.28, 2.46, 0.18, glass);
        for (let k = -1; k <= 1; k++)
          put(a + k * w * 0.136, 1.56, 5.145, 0.074, 2.45, 0.08, iron);
        put(a, 2.34, 5.175, w * 0.275, 0.058, 0.045, white);
        if (n % 4 === 1 && j === 1)
          for (let k = 0; k < 12; k++)
            put(a, 0.47 + k * 0.19, 5.18, w * 0.27, 0.171, 0.11, concrete);
      } else {
        put(a, i * 3.6 + 1.85, 5.04, 2, 1.71, 0.18, white);
        put(
          a,
          i * 3.6 + 1.85,
          5.16,
          1.81,
          1.52,
          0.1,
          n % 3 === 1 && j !== 0 ? 0xc2934f : glass,
          false,
          0,
          n % 3 === 1 && j !== 0 ? 2 : 0,
        );
        put(a, i * 3.6 + 1.85, 5.23, 0.09, 1.55, 0.06, white);
      }
    }
    for (const s of [-1, 1])
      for (let k = -1; k <= 1; k++)
        put(s * w * 0.5, i * 3.6 + 1.87, k * 3, 0.12, 1.57, 1.86, glass);
    if (i) {
      put(0, i * 3.6, 5.57, w * 0.81, 0.18, 1.53, concrete);
      put(0, i * 3.6 + 0.87, 6.25, w * 0.81, 0.084, 0.08, iron);
      for (let k = -5; k <= 5; k++)
        put(k * w * 0.08, i * 3.6 + 0.43, 6.25, 0.06, 0.87, 0.06, iron);
    }
  }
  if (shop) {
    put(0, 2.82, 5.89, w * 0.97, 0.11, 1.88, roof, false, 0.14);
    board(
      name ?? brands[n % brands.length],
      x + 5.23 * sin(angle),
      y + 3.24,
      z + 5.23 * cos(angle),
      angle,
      w * 0.95,
      0.9,
      ["#194846", "#973e26", "#344159", "#b6761c"][n % 4],
    );
  } else put(0, 1.45, 5.29, 1.56, 2.48, 0.13, 0x604435);
  put(w * 0.45, h * 0.5, 5.19, 0.121, h, 0.12, iron);
  put(-w * 0.46, 2.47, 5.32, 0.83, 0.51, 0.48, white);
}
for (const x of axes)
  for (const z of blocks.slice(0, -1)) {
    for (const s of [-1, 1]) {
      const a = (-s * PI) / 2;
      for (const dz of [24, 47, 70, 94]) {
        if (
          (x === 0 && s === -1 && z === 2200 && dz !== 94) ||
          (x === 0 && s === 1 && z === 2080 && dz !== 24)
        )
          continue;
        if (abs(x) > 120 && dz === 47) continue;
        building(
          x + s * (abs(x) > 120 ? 23 : 19),
          townY,
          z + dz,
          a,
          12 + (sequence % 4) * 1.5,
          1 + (sequence % (abs(x) > 120 ? 2 : 3)),
          abs(x) < 240,
        );
      }
      if (!(x === 0 && ((s === 1 && z === 2080) || (s === -1 && z === 2200)))) {
        box(
          x + s * 7.9,
          townY + 0.075,
          z + 60,
          3.3,
          0.15,
          103,
          concrete,
          0,
          true,
        );
        box(x + s * 6.18, townY + 0.074, z + 60, 0.24, 0.16, 103, white);
      }
      for (let j = 0; j < 3; j++) {
        const u = x + s * 8.8,
          v = z + 14 + j * 39;
        box(u, townY + 3.85, v, 0.18, 7.7, 0.18, iron, 0, true);
        box(u - s * 1.13, townY + 7.53, v, 2.39, 0.109, 0.17, iron);
        box(
          u - s * 2.21,
          townY + 7.45,
          v,
          1.14,
          0.15,
          0.47,
          0xffe4a8,
          0,
          false,
          0,
          2,
        );
        for (const side of [-1, 1])
          box(u + side * 0.17, townY + 7.1, v + 19.5, 0.034, 0.034, 39, iron);
      }
    }
  }
for (const z of blocks)
  for (const x of axes.slice(0, -1))
    for (const s of [-1, 1]) {
      box(
        x + 60,
        townY + 0.072,
        z + s * 7.9,
        103,
        0.144,
        3.3,
        concrete,
        0,
        true,
      );
      for (let j = 0; j < 3; j++)
        building(
          x + 39 + j * 21,
          townY,
          z + s * 19,
          s > 0 ? PI : 0,
          15,
          1 + (sequence % 2),
          z === 2080 || z === 1960,
        );
    }
// Station forecourt, repair bays and roadside shelter.
building(-27, townY, 2260, PI / 2, 24, 1, true, "TRAILFORGE    /    GARAGE");
for (const u of [-1, 1])
  for (const v of [-1, 1]) {
    box(
      20 + u * 4,
      townY + 2.52,
      2140 + v * 7,
      0.47,
      5.04,
      0.47,
      white,
      0,
      true,
    );
    box(20 + u * 4, townY + 1, 2140 + v * 7, 1.1, 2, 1.32, 0xd75332, 0, true);
    box(20 + u * 4, townY + 1.55, 2140 + v * 7, 0.98, 0.53, 1.37, glass);
    for (let i = 0; i < 4; i++)
      box(
        -18 + u,
        townY + 0.14 + i * 0.28,
        2260 + v * 9,
        0.86,
        0.262,
        0.86,
        0x242426,
        0,
        false,
        0,
        1,
      );
  }
box(20, townY + 5.27, 2140, 15, 0.68, 21, 0xcc4b28);
box(-16, townY + 0.011, 2260, 20, 0.036, 42, 0x837f73);
box(16, townY + 0.011, 2140, 20, 0.036, 42, 0x837f73);
for (const s of [-1, 1])
  for (let j = 0; j < 4; j++)
    box(
      s * 14,
      townY + 0.041,
      (s < 0 ? 2252 : 2132) + j * 5,
      6,
      0.017,
      0.12,
      white,
    );
board("EMBER    FUEL", 12.44, townY + 5.32, 2140, -PI / 2, 10, 0.89, "#c34b25");
board("FUEL", 20, townY + 5.34, 2150.6, 0, 7, 0.89, "#c34b25");
box(-11, townY + 1.45, 2121, 0.22, 2.9, 8, glass, 0, true);
box(-10, townY + 2.96, 2121, 3.3, 0.16, 8.22, 0x397470);
box(-10, townY + 0.53, 2121, 0.67, 0.22, 6, 0x774126);
board("CEDAR  •  BUS", -8.28, townY + 2.65, 2121, PI / 2, 5, 0.69);
for (const z of [1960, 2080, 2200])
  for (const s of [-1, 1]) {
    for (let i = -5; i <= 5; i++) {
      box(i * 0.91, townY + 0.069, z + s * 8, 0.48, 0.016, 2.84, white);
      box(s * 8, townY + 0.071, z + i * 0.91, 2.84, 0.016, 0.48, white);
    }
    box(s * 2.6, townY + 0.066, z + s * 10.3, 5, 0.02, 0.28, white);
    box(s * 10.3, townY + 0.066, z - s * 2.5, 0.28, 0.02, 4.6, white);
  }
export const parked = [
  [-15, 2273, Math.PI / 2, 4],
  [13, 2127, -Math.PI / 2, 0],
  [-12, 2164, 0, 2],
  [14, 2156, -PI / 2, 5],
  [-132, 2000, 0, 0],
];
for (const [step, offset, kind] of [
  [-6, 12, 2],
  [-3, 12, 2],
  [5, 13, 0],
]) {
  const p = frame(pass, bays[0] + step, offset);
  parked.push([p.x, p.z, p.angle + Math.PI / 2, kind]);
}
for (const [x, z, a, k] of parked)
  box(
    x,
    valleyHeight(x, z) + 0.75,
    z,
    k === 2 ? 0.68 : 1.77,
    1.5,
    k === 2 ? 2 : 4.1,
    0x292827,
    a,
    true,
    0,
    7,
  );

for (let i = 20; i < 251; i += 34) {
  if (Math.abs(i - 135) < 16) continue;
  const s = i % 4 ? 1 : -1,
    p = frame(country, i, s * 16);
  building(
    p.x,
    valleyHeight(p.x, p.z) - 0.18,
    p.z,
    p.angle - (s * PI) / 2,
    11,
    1,
    i === 88,
    "ORCHARD   TEA",
  );
}
function sign(i: number, s: number, label: string, w = 3.85, h = 1.62) {
  const p = frame(pass, i, s * 7.61);
  box(p.x, p.y + 1.66, p.z, 0.135, 3.9, 0.135, iron, p.angle, true);
  board(label, p.x, p.y + 2.98, p.z, p.angle + (s > 0 ? PI : 0), w, h);
}
for (const [b, k] of bends.entries()) {
  const label =
    "HAIRPIN BEND|0" + (b + 1) + "  /  05|" + bendNames[b].toUpperCase();
  sign(k.start - 13, -1, label);
  sign(k.end + 13, 1, label);
  for (let i = k.start + 5; i <= k.end; i += 10) {
    const p = frame(pass, i, (b % 2 ? -1 : 1) * 7.15);
    box(p.x, p.y + 1, p.z, 0.12, 2.24, 0.12, iron);
    for (const s of [-1, 1])
      board(
        (b % 2 ? 1 : -1) * s > 0 ? "❯" : "❮",
        p.x,
        p.y + 2,
        p.z,
        p.angle + (s < 0 ? PI : 0) + s * 0.39,
        1.1,
        1.22,
        "#bf6908",
      );
  }
}
for (let j = 0; j < pass.length - 4; j += 3) {
  const on = bays.some((i) => abs(i - j) < 16);
  if (on || pass[j].z < 495) continue;
  for (const s of [-1, 1]) {
    const a = frame(pass, j, s * 6.87),
      b = frame(pass, j + 3, s * 6.87),
      l = Math.hypot(a.x - b.x, a.z - b.z),
      yaw = Math.atan2(a.x - b.x, a.z - b.z);
    const wall =
      s * sin(yaw) > 0.62 &&
      (j < bends[2].end || (j > bends[3].start && j < bends[3].end));
    const h = wall ? 1.84 : 0.42;
    box(
      (a.x + b.x) / 2,
      (a.y + b.y) / 2 + (wall ? 0.4 : 0.73),
      (a.z + b.z) / 2,
      wall ? 0.51 : 0.21,
      h,
      l + 0.1,
      wall ? 0x807c6f : 0xa2aaa6,
      yaw,
      true,
      -Math.atan2(a.y - b.y, l),
    );
    box(a.x, a.y + 0.4, a.z, 0.17, 1.23, 0.19, iron, yaw);
    box(a.x, a.y + 1, a.z, 0.19, 0.16, 0.22, j % 2 ? amber : white, yaw);
  }
}
for (const [n, i] of bays.entries()) {
  const p = frame(pass, i, 11);
  if (n === 0) {
    const shop = frame(pass, i, 23),
      angle = shop.angle - PI / 2;
    const put = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      l: number,
      color: number,
      solid = false,
      pitch = 0,
      kind = 0,
    ) =>
      box(
        shop.x + x * cos(angle) + z * sin(angle),
        shop.y + y,
        shop.z - x * sin(angle) + z * cos(angle),
        w,
        h,
        l,
        color,
        angle,
        solid,
        pitch,
        kind,
      );
    put(0, 0.04, 0, 9, 0.08, 7, 0xa6a295);
    put(0, 1.45, -2.5, 7, 2.9, 0.2, 0x888573, true);
    for (const x of [-3.4, 3.4]) {
      put(x, 1.45, 0, 0.15, 2.9, 5, 0x655843, true);
      put(x, 1.5, 2.6, 0.13, 3, 0.13, 0x4c4c40, true);
    }
    put(0, 3.07, 0, 8, 0.13, 6.4, 0x536765, false, 0.12);
    put(0, 1.08, 1.4, 5, 0.16, 0.85, 0x836043, true);
    put(0, 0.55, 1.4, 4.8, 1, 0.15, 0x7e7760);
    for (const x of [-2, -1.3, -0.6, 0.1, 0.8])
      put(x, 1.23, 1.4, 0.1, 0.16, 0.1, 0xa8c4be, false, 0, 1);
    put(1.7, 1.38, 1.4, 0.38, 0.43, 0.38, 0x929b98, false, 0, 1);
    put(1.7, 1.62, 1.4, 0.3, 0.06, 0.3, 0x3a4240);
    put(1.95, 1.4, 1.4, 0.18, 0.08, 0.1, 0x929b98);
    for (const x of [-2.7, 2.7]) {
      put(x, 0.49, 4.2, 1.6, 0.14, 0.55, 0x70543a, true);
      for (const u of [-0.6, 0.6])
        put(x + u, 0.23, 4.2, 0.12, 0.46, 0.4, 0x3d4039);
    }
    for (const x of [-1, 1]) put(x, 0.35, 3.6, 0.4, 0.7, 0.4, 0x69513a, true);
    put(0, 2.7, 1.6, 1.1, 0.07, 0.24, 0xf1d59b, false, 0, 2);
    board(
      "FERN & KETTLE  |  TEA TERRACE",
      shop.x + 2.6 * sin(angle),
      shop.y + 2.53,
      shop.z + 2.6 * cos(angle),
      angle,
      6.4,
      0.58,
      "#31514a",
    );
  } else if (n === 3)
    building(
      p.x,
      p.y,
      p.z,
      p.angle - PI / 2,
      9,
      1,
      true,
      n ? "RIDGE STOP" : "PASS   TEA",
    );
  else box(p.x, p.y + 0.41, p.z, 1.1, 0.81, 6, 0x79533a, p.angle, true);
  sign(
    i - 17,
    -1,
    ["TEA TERRACE", "WET ROCK", "VALLEY   VIEW", "CANOPY STOP"][n],
  );
  if (n === 2)
    for (let j = i - 15; j < i + 15; j += 3) {
      const a = frame(pass, j, 29.3),
        b = frame(pass, j + 3, 29.3);
      const length = Math.hypot(a.x - b.x, a.z - b.z),
        yaw = Math.atan2(a.x - b.x, a.z - b.z);
      box(
        (a.x + b.x) / 2,
        (a.y + b.y) / 2 + 0.82,
        (a.z + b.z) / 2,
        0.18,
        0.35,
        length + 0.1,
        0xa2aaa6,
        yaw,
        true,
        -Math.atan2(a.y - b.y, length),
      );
      box(a.x, a.y + 0.48, a.z, 0.16, 0.96, 0.16, iron, yaw, true);
    }
}
for (const s of [-1, 1])
  box(s * 7, townY + 11, 1300, 0.72, 6, 0.72, 0x77614e, 0, true);
box(0, townY + 14, 1300, 15, 1.5, 0.71, iron);
board("VALLEY   PASS     /     5  BENDS", 0, townY + 14, 1300.37, 0, 14, 1.39);
board("CEDAR  VALE     ↓     1 km", 0, townY + 14, 1299.63, PI, 14, 1.39);
sign(pass.length - 101, -1, "SUMMIT   310 m");
sign(pass.length - 38, -1, "HIGHLAND   FOREST");
for (const z of [1930, 2235, 1530]) {
  const e = country.find((v) => Math.abs(v.z - z) < 1);
  const x = (e?.x ?? 0) - 7,
    y = e?.y ?? townY;
  box(x, y + 1.57, z, 0.11, 3.21, 0.11, iron);
  board("↑   VALLEY   PASS", x, y + 2.86, z, 0, 4.1, 0.91);
}
export function clearSite(x: number, z: number) {
  if (z > 1815) return false;
  if (
    z > 1300 &&
    country.some(
      (p, i) =>
        i >= 20 && (i - 20) % 34 === 0 && Math.hypot(x - p.x, z - p.z) < 27,
    )
  )
    return false;
  const e = paved(x, z);
  // Keep the lookout open; the original dense billboard forest hid the valley.
  if (Math.hypot(x - pass[bays[2]].x, z - pass[bays[2]].z) < 58) return false;
  return !e || (e.d > e.width + 4 && !bays.some((i) => Math.abs(i - e.i) < 14));
}
// Forest threshold: clear driving width and simple static gate posts.
for (const side of [-1, 1])
  box(side * 7, 16.3, 390, 0.55, 4.6, 0.55, 0x66533d, 0, true);
box(0, 18.6, 390, 14.6, 0.6, 0.5, 0x66533d);
board(
  "HIGHLAND FOREST  /  GRAVEL TRAIL",
  0,
  18.6,
  390.3,
  0,
  13,
  0.55,
  "#31514a",
);
