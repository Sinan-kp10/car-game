import { Quaternion, Euler } from "three";
import { bridges, trailBridges, trails, highlandSummit } from "./network.ts";
import { ground, roads, technicalBridges } from "./map.ts";
type Finish = "wood" | "iron" | "amber" | "cement" | "brick" | "stone";
type Piece = {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  l: number;
  rot: Quaternion;
  solid: boolean;
  log: boolean;
  finish: Finish;
};
export const structures: Piece[] = [];
function part(
  finish: Finish,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  l: number,
  solid = true,
  rx = 0,
  ry = 0,
  rz = 0,
  log = false,
) {
  structures.push({
    finish,
    x,
    y,
    z,
    w,
    h,
    l,
    rot: new Quaternion().setFromEuler(new Euler(rx, ry, rz)),
    solid,
    log,
  });
}
for (const { x, width } of bridges.slice(1)) {
  const iron = x > 0,
    mat = iron ? "iron" : "wood";
  if (iron) part("cement", x, 1.51, 0, 2 * width, 0.32, 18);
  else {
    part("wood", x, 1.494, 0, 2 * width, 0.29, 18);
    for (let i = -22; i <= 22; i++)
      part("wood", x, 1.627, i * 0.4, 2 * width, 0.086, 0.386, false);
  }
  for (const s of [-1, 1]) {
    const X = x + s * (width - 0.1);
    part(mat, X, 1.846, 0, 0.18, 0.364, 18);
    for (let z = -9; z <= 9; z += 3)
      part(mat, X, 1.19, z, 0.205, iron ? 4.5 : 2.68, 0.19);
    part(mat, X, iron ? 3.39 : 2.53, 0, 0.17, 0.14, 18);
    if (iron)
      for (let i = 0; i < 6; i++)
        part(
          mat,
          X,
          2.65,
          -7.5 + i * 3,
          0.16,
          0.16,
          3.38,
          true,
          i % 2 ? 0.46 : -0.46,
        );
  }
}
// Each yard obstacle is drawn and collided from the same dimensions and rotation.
for (let i = 0; i < 7; i++) {
  const side = i % 2 ? 1 : -1;
  part(
    "cement",
    256 + side * 0.94,
    23.07,
    297 - i * 3.7,
    1.13,
    0.19,
    2.35,
    true,
    0.135 * side,
  );
  part(
    "wood",
    300,
    23.014,
    296 - i * 2.75,
    0.24,
    0.24,
    3.95,
    true,
    0,
    side * 0.09,
    Math.PI / 2,
    true,
  );
}
for (let i = 0; i < 9; i++) {
  part(
    "brick",
    256,
    23.043 + Math.min(i, 8 - i) * 0.076,
    264 - i * 1.05,
    4,
    0.12,
    1.045,
  );
  for (const s of [-1, 1])
    part(
      "stone",
      300 + s * 0.925,
      23.024,
      239 - i * 2.42 + s * 0.46,
      1.19,
      0.22,
      1.48,
      true,
      0.1 * Math.sin(i + s),
      s * 0.21,
      0.143 * s,
    );
}
for (const s of [-1, 1]) {
  part("wood", 300 + s * 0.945, 23.061, 260, 0.57, 0.178, 20);
  for (let i = 0; i < 5; i++)
    part(
      "cement",
      256 + s * 0.936,
      23.066,
      244 - i * 3.18 + s * 0.78,
      1.24,
      0.178,
      1.52,
    );
}
for (let i = 0; i < 3; i++)
  for (const side of [-1, 1])
    part(
      "cement",
      256,
      23.081,
      225 - i * 5 + side * 0.606,
      4,
      0.18,
      1.26,
      true,
      side * 0.266,
    );
for (const z of [214, 303])
  for (const x of [256, 278, 300])
    for (const s of [-1, 1]) {
      part("iron", x + s * 3.45, 24, z, 0.133, 2, 0.133);
      part("amber", x + s * 3.45, 24.75, z, 0.16, 0.31, 0.16, false);
    }
// Yard maintenance shed and exposed steel roof trusses.
part("brick", 278, 25.25, 194, 15, 4.5, 8);
part("iron", 278, 27.59, 194, 16, 0.33, 9);
for (let i = -1; i <= 1; i++) {
  part("iron", 278 + i * 4.8, 24.83, 198.1, 4, 3.67, 0.14, false);
  for (let j = 0; j < 8; j++)
    part(
      "cement",
      278 + i * 4.8,
      23.29 + j * 0.41,
      198.19,
      3.98,
      0.024,
      0.09,
      false,
    );
}
for (const [x, z] of [
  [-247, -351],
  [331, -288],
]) {
  const y = ground(x, z - 10);
  for (const s of [-1, 1])
    for (const t of [-1, 1])
      part("wood", x + s * 1.93, y + 2.7, z - 10 + t * 1.93, 0.24, 13, 0.24);
  part("wood", x, y + 6, z - 10, 4.7, 0.4, 4.7);
  part("iron", x, y + 9.22, z - 10, 5, 0.22, 5);
  for (const s of [-1, 1])
    part("wood", x + s * 1.93, y + 7.2, z - 10, 0.16, 0.15, 4.4);
}
for (let stack = 0; stack < 3; stack++)
  for (let i = 0; i < 5 - stack; i++)
    part(
      "wood",
      -315 + (i + stack * 0.5) * 0.72,
      27.14 + stack * 0.62,
      200,
      0.71,
      0.71,
      7,
      true,
      Math.PI / 2,
      0,
      0,
      true,
    );
for (const [id, steps] of [
  [6, 15],
  [17, 12],
]) {
  const points = trails[id].points;
  for (let j = 3; j < points.length - 3; j += 2) {
    const p = points[j],
      next = points[j + 1],
      angle = Math.atan2(next.x - p.x, next.z - p.z);
    for (const sign of [-1, 1]) {
      const x = p.x + Math.cos(angle) * 4.75 * sign,
        z = p.z - Math.sin(angle) * 4.75 * sign,
        h = 1.2 + Math.sin(j) * 0.56;
      part(
        "stone",
        x,
        ground(x, z) + h * 0.2,
        z,
        1.9,
        h,
        steps * 0.24,
        true,
        0.17,
        angle,
        sign * 0.24,
      );
    }
  }
}

for (const id of [4, 6, 7, 9, 13, 19, 20]) {
  const { points, width } = trails[id],
    p = points[2],
    q = points[3];
  const angle = Math.atan2(q.x - p.x, q.z - p.z);
  for (const sign of [-1, 1]) {
    const offset = sign * (width + 0.7),
      x = p.x + Math.cos(angle) * offset,
      z = p.z - Math.sin(angle) * offset,
      y = ground(x, z);
    part("iron", x, y + 1.42, z, 0.07, 3, 0.07, false);
    part(
      "amber",
      x + 0.42 * sign * Math.cos(angle),
      y + 2.58,
      z,
      0.85,
      0.6,
      0.04,
      false,
      0,
      angle,
    );
  }
}

// Three closed sides and a split southern fence leave the summit approach open.
for (const side of [-1, 1]) {
  for (let z = -16; z <= 16; z += 4) {
    const px = highlandSummit.x + side * 20;
    const pz = highlandSummit.z + z;
    const bot = Math.min(highlandSummit.y, ground(px, pz)) - 2.0;
    const top = highlandSummit.y + 1.25;
    part("wood", px, (bot + top) * 0.5, pz, 0.28, top - bot, 0.28);
  }
  for (const h of [0.5, 1.05])
    part(
      "wood",
      highlandSummit.x + side * 20,
      highlandSummit.y + h,
      highlandSummit.z,
      0.22,
      0.18,
      34,
    );
}
// North primary viewing cliff edge: slightly lower rail height for unobstructed panorama.
for (let x = -20; x <= 20; x += 4) {
  const px = highlandSummit.x + x;
  const pz = highlandSummit.z - 17;
  const bot = Math.min(highlandSummit.y, ground(px, pz)) - 2.0;
  const top = highlandSummit.y + 1.05;
  part("wood", px, (bot + top) * 0.5, pz, 0.28, top - bot, 0.28);
}
for (const h of [0.46, 0.92])
  part(
    "wood",
    highlandSummit.x,
    highlandSummit.y + h,
    highlandSummit.z - 17,
    40,
    0.18,
    0.22,
  );
for (const side of [-1, 1]) {
  for (const h of [0.5, 1.05])
    part(
      "wood",
      highlandSummit.x + side * 15,
      highlandSummit.y + h,
      highlandSummit.z + 17,
      10,
      0.18,
      0.22,
    );
}

// Technical dual-plank & traditional railed ravine bridges spanning carved ditches.
for (const tb of technicalBridges) {
  const half = tb.span / 2;
  const x0 = tb.axis === "x" ? tb.x - half : tb.x;
  const x1 = tb.axis === "x" ? tb.x + half : tb.x;
  const z0 = tb.axis === "z" ? tb.z - half : tb.z;
  const z1 = tb.axis === "z" ? tb.z + half : tb.z;
  const y0 = ground(x0, z0);
  const y1 = ground(x1, z1);
  const midY = (y0 + y1) * 0.5;
  const dy = y1 - y0;
  const pitch = Math.atan2(dy, tb.span);
  const deckLen = Math.hypot(tb.span + 1.2, dy);
  const deckThick = 0.24;
  const full = tb.kind === "full";
  const deckW = tb.width ?? 3.4;
  const plankW = 0.72;
  const trackHalf = 0.944;

  if (full) {
    // Full wooden deck with curbs & side railings across mountain ravine
    if (tb.axis === "x") {
      part("wood", tb.x, midY - deckThick * 0.42, tb.z, deckLen, deckThick, deckW, true, 0, 0, pitch);
    } else {
      part("wood", tb.x, midY - deckThick * 0.42, tb.z, deckW, deckThick, deckLen, true, -pitch, 0, 0);
    }
    const railOff = deckW * 0.5 - 0.1;
    for (const s of [-1, 1]) {
      const rx = tb.x + (tb.axis === "z" ? s * railOff : 0);
      const rz = tb.z + (tb.axis === "x" ? s * railOff : 0);
      part(
        "wood",
        rx,
        midY + 0.95,
        rz,
        tb.axis === "x" ? deckLen : 0.16,
        0.16,
        tb.axis === "z" ? deckLen : 0.16,
        true,
        tb.axis === "z" ? -pitch : 0,
        0,
        tb.axis === "x" ? pitch : 0,
      );
      part(
        "wood",
        rx,
        midY + 0.48,
        rz,
        tb.axis === "x" ? deckLen : 0.14,
        0.14,
        tb.axis === "z" ? deckLen : 0.14,
        true,
        tb.axis === "z" ? -pitch : 0,
        0,
        tb.axis === "x" ? pitch : 0,
      );
      const postsCount = Math.max(3, Math.round(tb.span / 3));
      for (let pi = 0; pi <= postsCount; pi++) {
        const f = pi / postsCount - 0.5;
        const px = tb.x + (tb.axis === "x" ? tb.span * f : s * railOff);
        const pz = tb.z + (tb.axis === "z" ? tb.span * f : s * railOff);
        const dyAt = y0 + (y1 - y0) * (f + 0.5);
        part("wood", px, dyAt + 0.5, pz, 0.2, 1.15, 0.2);
      }
    }
  } else {
    // Dual narrow wheel tracks centered at exact vehicle track (+/-0.944m), open center gap, no railings
    for (const s of [-1, 1]) {
      if (tb.axis === "x") {
        part("wood", tb.x, midY - deckThick * 0.42, tb.z + s * trackHalf, deckLen, deckThick, plankW, true, 0, 0, pitch);
      } else {
        part("wood", tb.x + s * trackHalf, midY - deckThick * 0.42, tb.z, plankW, deckThick, deckLen, true, -pitch, 0, 0);
      }
    }
  }

  // Grounded timber abutments & vertical piers extending beneath carved ravine floor
  const pierSteps = tb.span > 12 ? [-0.46, -0.16, 0.16, 0.46] : [-0.46, 0, 0.46];
  for (const f of pierSteps) {
    const px = tb.x + (tb.axis === "x" ? tb.span * f : 0);
    const pz = tb.z + (tb.axis === "z" ? tb.span * f : 0);
    const deckY = y0 + (y1 - y0) * (f + 0.5) - deckThick * 0.9;
    const bedY = ground(px, pz) - 1.2;
    const pierH = Math.max(0.8, deckY - bedY);
    const spanHalf = full ? deckW * 0.4 : trackHalf;
    for (const s of [-1, 1]) {
      const sx = px + (tb.axis === "z" ? s * spanHalf : 0);
      const sz = pz + (tb.axis === "x" ? s * spanHalf : 0);
      part("wood", sx, bedY + pierH * 0.5, sz, 0.28, pierH, 0.28);
    }
    part(
      "wood",
      px,
      deckY - 0.14,
      pz,
      tb.axis === "z" ? (full ? deckW : 2.6) : 0.28,
      0.24,
      tb.axis === "x" ? (full ? deckW : 2.6) : 0.28,
    );
  }
}

// Larger partially embedded fallen log crossings across Highland Pass & main world trails.
// Exposed heights (~0.24-0.36m) produce noticeable suspension compression & articulation.
const logCrossings: [number, number, "x" | "z", [number, number, number][]][] = [
  [-12, -520, "x", [[-1.9, 0.44, 0.12], [0.8, 0.5, -0.11]]],
  [25, -568, "x", [[-2.4, 0.46, 0.09], [0.2, 0.54, -0.08], [2.9, 0.42, 0.14]]],
  [-55, -664, "x", [[-1.5, 0.52, -0.14], [1.6, 0.46, 0.1]]],
  [62, -712, "x", [[-2.2, 0.48, 0.08], [0.6, 0.56, -0.12]]],
  [45, -808, "x", [[-2.4, 0.5, 0.07], [0.1, 0.58, -0.09], [2.8, 0.46, 0.13]]],
  // Approach log crossing just east of Highland Upper Mire & curve log on Hairpin 2
  [8, -856, "x", [[-1.7, 0.42, 0.11], [1.6, 0.46, -0.12]]],
  [143, -592, "z", [[-1.4, 0.46, 0.15], [1.5, 0.52, -0.1]]],
  // Main world Forest Loop & Timber Run log crossings
  [roads(245)[0], 245, "z", [[-1.8, 0.46, 0.08], [1.7, 0.5, -0.09]]],
  [-305, 118, "z", [[-2.0, 0.48, -0.07], [0.9, 0.52, 0.1]]],
];
for (const [cx, cz, axis, logs] of logCrossings) {
  for (const [off, dia, skew] of logs) {
    const lx = axis === "x" ? cx + off : cx;
    const lz = axis === "z" ? cz + off : cz;
    const ly = ground(lx, lz);
    // Embed ~38% below ground so ~62% diameter (~0.26-0.36m) protrudes cleanly
    const centerY = ly + dia * 0.12;
    const ry = (axis === "x" ? Math.PI / 2 : 0) + skew;
    part("wood", lx, centerY, lz, dia, dia, 5.8, true, 0, ry, Math.PI / 2, true);
  }
}

// Rustic rail-less wooden plank & log bridges across expanded river crossings.
// Uses exact YXZ (yaw then pitch) rotation, flush entry/exit ramps, and grounded pilings.
const logAlongZ = new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0));
const logAlongX = new Quaternion().setFromEuler(new Euler(0, 0, Math.PI / 2));
const identityQ = new Quaternion();
function pushPiece(
  finish: Finish,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  l: number,
  rot: Quaternion,
  solid = true,
  log = false,
) {
  structures.push({ finish, x, y, z, w, h, l, rot: rot.clone(), solid, log });
}
for (const tb of trailBridges) {
  const dx = tb.bx - tb.ax,
    dz = tb.bz - tb.az;
  const span = Math.hypot(dx, dz);
  const ux = dx / span,
    uz = dz / span;
  const rx = uz,
    rz = -ux;
  let ay = ground(tb.ax, tb.az),
    by = ground(tb.bx, tb.bz);
  // Guarantee zero terrain clipping anywhere beneath the bridge deck across its full width & span.
  let maxPoke = 0;
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const deckY = ay + (by - ay) * t;
    for (const s of [-0.48, -0.24, 0, 0.24, 0.48]) {
      const gx = tb.ax + dx * t + rx * s * tb.width;
      const gz = tb.az + dz * t + rz * s * tb.width;
      const poke = ground(gx, gz) - deckY;
      if (poke > maxPoke) maxPoke = poke;
    }
  }
  const deckLift = maxPoke + 0.14;
  ay += deckLift;
  by += deckLift;
  const dy = by - ay;
  const midX = (tb.ax + tb.bx) * 0.5,
    midZ = (tb.az + tb.bz) * 0.5,
    midY = (ay + by) * 0.5;
  const yaw = Math.atan2(dx, dz);
  const pitch = Math.atan2(dy, span);
  const deckLen = Math.hypot(span, dy);
  const deckThick = 0.28;
  const deckRot = new Quaternion().setFromEuler(new Euler(-pitch, yaw, 0, "YXZ"));
  const yawRot = new Quaternion().setFromEuler(new Euler(0, yaw, 0));
  const stringerRot = deckRot.clone().multiply(logAlongZ);
  const capRot = yawRot.clone().multiply(logAlongX);

  // Continuous solid deck collider with top surface flush with both dirt banks
  pushPiece(
    "wood",
    midX,
    midY - deckThick * 0.5,
    midZ,
    tb.width,
    deckThick,
    deckLen,
    deckRot,
    true,
    false,
  );
  // Terrain-matched approach/exit ramps flush with the dirt roadbed on both banks
  const rampLen = 4.2;
  for (const side of [-1, 1]) {
    const endX = side < 0 ? tb.ax : tb.bx;
    const endZ = side < 0 ? tb.az : tb.bz;
    const endY = side < 0 ? ay : by;
    const outX = endX + side * ux * rampLen;
    const outZ = endZ + side * uz * rampLen;
    const outY = ground(outX, outZ) - 0.04;
    const rdy = side < 0 ? endY - outY : outY - endY;
    const rampPitch = Math.atan2(rdy, rampLen);
    const rampRot = new Quaternion().setFromEuler(
      new Euler(-rampPitch, yaw, 0, "YXZ"),
    );
    pushPiece(
      "wood",
      (endX + outX) * 0.5,
      (endY + outY) * 0.5 - deckThick * 0.5,
      (endZ + outZ) * 0.5,
      tb.width,
      deckThick,
      Math.hypot(rampLen, rdy) + 0.15,
      rampRot,
      true,
      false,
    );
  }
  // Visual weathered cross-planks (non-solid so suspension glides smoothly on the deck collider)
  const plankCount = Math.max(8, Math.round(span / 0.42));
  for (let i = 0; i <= plankCount; i++) {
    const t = i / plankCount;
    const px = tb.ax + dx * t;
    const pz = tb.az + dz * t;
    const py = ay + dy * t + (Math.sin(i * 2.1) * 0.008 - 0.004);
    pushPiece(
      "wood",
      px,
      py - 0.036,
      pz,
      tb.width + 0.08,
      0.082,
      0.36,
      deckRot,
      false,
      false,
    );
  }
  // Twin heavy longitudinal support logs beneath the wheel tracks
  for (const side of [-1, 1]) {
    const off = side * 1.15;
    pushPiece(
      "wood",
      midX + rx * off,
      midY - deckThick - 0.14,
      midZ + rz * off,
      0.34,
      0.34,
      deckLen - 0.6,
      stringerRot,
      false,
      true,
    );
  }
  // Grounded vertical timber bents extending from deck underside into the riverbed
  const bents = [0.22, 0.5, 0.78];
  for (const t of bents) {
    const bx = tb.ax + dx * t;
    const bz = tb.az + dz * t;
    const topY = ay + dy * t - deckThick - 0.28;
    const bedY = ground(bx, bz) - 1.4;
    if (topY - bedY > 0.6) {
      pushPiece("wood", bx, topY, bz, 0.3, 0.3, tb.width - 0.35, capRot, false, true);
      for (const side of [-1, 1]) {
        const px = bx + rx * side * 1.15;
        const pz = bz + rz * side * 1.15;
        const pBed = ground(px, pz) - 1.4;
        const pH = Math.max(0.8, topY - pBed);
        pushPiece(
          "wood",
          px,
          pBed + pH * 0.5,
          pz,
          0.32,
          0.32,
          pH,
          identityQ,
          false,
          true,
        );
      }
    }
  }
}

// Independent recovery lane in the unused gap between the western and centre lanes of the Test Yard.
export const recoveryPosts = [[267, 23.8, 289], [267, 23.8, 255], [267, 28.3, 232]];
for (const [x,y,z] of recoveryPosts) {
  part("iron", x, y - 0.35, z, 0.6, 1.8, 0.6);
  part("amber", x, y + 0.3, z, 0.66, 0.2, 0.66, false);
}
part("cement", 267, 25.1, 239, 5, 0.4, 12, true, 0.38);
part("cement", 267, 25.2, 227, 5, 4.4, 12);
