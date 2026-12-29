import { Quaternion, Euler } from "three";
import { bridges, trails, highlandSummit } from "./network.ts";
import { ground } from "./map.ts";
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
  for (let z = -16; z <= 16; z += 4)
    part(
      "wood",
      highlandSummit.x + side * 20,
      highlandSummit.y + 0.8,
      highlandSummit.z + z,
      0.3,
      1.9,
      0.3,
    );
  for (const h of [0.5, 1.3])
    part(
      "wood",
      highlandSummit.x + side * 20,
      highlandSummit.y + h,
      highlandSummit.z,
      0.22,
      0.2,
      34,
    );
}
for (let x = -20; x <= 20; x += 4)
  part(
    "wood",
    highlandSummit.x + x,
    highlandSummit.y + 0.8,
    highlandSummit.z - 17,
    0.3,
    1.9,
    0.3,
  );
for (const h of [0.5, 1.3])
  part(
    "wood",
    highlandSummit.x,
    highlandSummit.y + h,
    highlandSummit.z - 17,
    40,
    0.2,
    0.22,
  );
for (const side of [-1, 1])
  for (const h of [0.5, 1.3])
    part(
      "wood",
      highlandSummit.x + side * 15,
      highlandSummit.y + h,
      highlandSummit.z + 17,
      10,
      0.2,
      0.22,
    );
