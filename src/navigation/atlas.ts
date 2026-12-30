import { trails, bridges, trailBridges } from "../world/network.ts";
import {
  size as forestSize,
  n as forestN,
  ground,
  step,
  pools,
  stream,
  clamp,
  mudZones,
  rockZones,
} from "../world/map";
import {
  waterways,
  mirrorLake,
  lakeNorm,
  driveableLakes,
  driveableLakeNorm,
} from "../world/water-network";
import type { Matrix4 } from "three";
export const size = 2688;
const n = 1024;
export type Point = { x: number; z: number };
export const normalized = (x: number) => x / size + 0.5;
export const world = (u: number) => (u - 0.5) * size;
export const half = size / 2;
export function projection(
  center: Point,
  width: number,
  height: number,
  scale: number,
) {
  const extent = size * scale,
    left = width / 2 - normalized(center.x) * extent,
    top = height / 2 - normalized(center.z) * extent;
  return {
    screen: (p: Point) => [
      left + normalized(p.x) * extent,
      top + normalized(p.z) * extent,
    ],
    point: (x: number, y: number) => ({
      x: world((x - left) / extent),
      z: world((y - top) / extent),
    }),
  };
}
// Rapier indexes heights by X first. Screen Y grows south along +Z.
export function relief(heights: Float32Array) {
  const base = document.createElement("canvas");
  const res = (base.width = base.height = 2048);
  const c = base.getContext("2d")!;
  const data = c.createImageData(n, n);
  const sampled = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i / n - 0.5) * size,
        z = (j / n - 0.5) * size;
      sampled[j * n + i] =
        Math.abs(x) <= forestSize / 2 && Math.abs(z) <= forestSize / 2
          ? heights[
              Math.round((x + forestSize / 2) / step) * (forestN + 1) +
                Math.round((z + forestSize / 2) / step)
            ]
          : Math.abs(x) < 448 && z < -448 && z >= -1288
            ? ground(x, z)
            : 0;
    }
  const height = (i: number, j: number) =>
    sampled[clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const h = height(i, j),
        dx = height(i + 2, j) - height(i - 2, j),
        dz = height(i, j + 2) - height(i, j - 2);
      const stone = clamp((Math.hypot(dx, dz) - 3) * 0.22, 0, 1);
      const shade =
        clamp((dx + dz) * 4, -41, 49) +
        Math.min(9, h * 0.12) +
        Math.sin(i * 0.17) * Math.cos(j * 0.13) * 2;
      const contour =
        Math.floor(h / 12) !== Math.floor(height(i + 1, j) / 12) ||
        Math.floor(h / 12) !== Math.floor(height(i, j + 1) / 12);
      const k = 4 * (j * n + i),
        v = shade * 0.78 - (contour ? 10 : 0);
      data.data[k] = clamp(46 + v + stone * 18, 0, 255);
      data.data[k + 1] = clamp(68 + v + stone * 16, 0, 255);
      data.data[k + 2] = clamp(50 + v + stone * 14, 0, 255);
      data.data[k + 3] = 255;
    }
  const small = document.createElement("canvas");
  small.width = small.height = n;
  small.getContext("2d")!.putImageData(data, 0, 0);
  c.drawImage(small, 0, 0, res, res);
  c.setTransform(res / size, 0, 0, res / size, res / 2, res / 2);
  function terrain(lists: Matrix4[][]) {
    for (const kind of [0, 1, 4]) {
      const rocks = kind === 4;
      for (let i = 0; i < lists[kind].length; i += rocks ? 1 : 3) {
        const m = lists[kind][i].elements,
          r = m[5] * (rocks ? 1.16 : 0.41);
        if (r < 1) continue;
        c.fillStyle = rocks ? "#d6bea759" : "#0d302139";
        c.beginPath();
        c.arc(m[12], m[14], r, 0, 2 * Math.PI);
        c.fill();
        if (!rocks) {
          c.fillStyle = "#8bad5a19";
          c.beginPath();
          c.arc(m[12] - 1, m[14] - 1, r * 0.79, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
  }
  function finish() {
    c.lineJoin = c.lineCap = "round";
    const line = (color: string, w: number) => {
      c.lineWidth = w;
      c.strokeStyle = color;
      c.stroke();
    };
    // Blend individual crowns into a continuous canopy before inking the roads.
    const foliage = document.createElement("canvas");
    foliage.width = foliage.height = 384;
    foliage.getContext("2d")!.drawImage(base, 0, 0, 384, 384);
    c.globalAlpha = 0.68;
    c.drawImage(foliage, -half, -half, size, size);
    c.globalAlpha = 1;
    c.fillStyle = "#726e59";
    c.fillRect(243, 201, 70, 110);
    c.fillStyle = "#5c422c";
    c.fillRect(327, 206, 44, 100);
    c.fillStyle = "#626059";
    c.fillRect(156, 204, 80, 94);
    for (const trail of trails) {
      c.beginPath();
      for (const p of trail.points) c.lineTo(p.x, p.z);
      const w = trail.width * 2;
      line("#1d291ff0", w + 2.25);
      line(["#f1d6a1", "#cfa970", "#d67f4c", "#b34e39"][trail.grade], w);
      if (trail.grade === 3) {
        c.setLineDash([3, 5]);
        line("#f8c38b", 1.6);
        c.setLineDash([]);
      }
    }
    c.beginPath();
    for (let x = -445; x <= 445; x++) c.lineTo(x, stream(x));
    line("#224c51", 6);
    line("#5cafba", 4);
    // Paint expanded interconnected rivers, streams, and Mirror Lake on the atlas & minimap.
    for (const w of waterways) {
      const avgW =
        w.nodes.reduce((sum, nd) => sum + nd[2], 0) / w.nodes.length;
      c.beginPath();
      for (let i = 0; i < w.nodes.length; i++) {
        const [wx, wz] = w.nodes[i];
        if (i === 0) c.moveTo(wx, wz);
        else c.lineTo(wx, wz);
      }
      line("#224c51", avgW * 2 + 2.5);
      line("#5cafba", avgW * 2);
    }
    c.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      let r = 1;
      for (let stepR = 0.7; stepR <= 1.5; stepR += 0.02) {
        if (
          lakeNorm(
            mirrorLake.x + Math.cos(a) * mirrorLake.rx * stepR,
            mirrorLake.z + Math.sin(a) * mirrorLake.rz * stepR,
          ) >= 1
        ) {
          r = stepR;
          break;
        }
      }
      const lx = mirrorLake.x + Math.cos(a) * mirrorLake.rx * r;
      const lz = mirrorLake.z + Math.sin(a) * mirrorLake.rz * r;
      if (i === 0) c.moveTo(lx, lz);
      else c.lineTo(lx, lz);
    }
    c.closePath();
    c.fillStyle = "#4fa4b0";
    c.fill();
    line("#224c51", 2.5);
    for (const lk of driveableLakes) {
      c.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        let r = 1;
        for (let sr = 0.7; sr <= 1.5; sr += 0.02) {
          if (
            driveableLakeNorm(
              lk.x + Math.cos(a) * lk.rx * sr,
              lk.z + Math.sin(a) * lk.rz * sr,
              lk,
            ) >= 1
          ) {
            r = sr;
            break;
          }
        }
        const lx = lk.x + Math.cos(a) * lk.rx * r;
        const lz = lk.z + Math.sin(a) * lk.rz * r;
        if (i === 0) c.moveTo(lx, lz);
        else c.lineTo(lx, lz);
      }
      c.closePath();
      c.fillStyle = "#52abb8";
      c.fill();
      line("#224c51", 2);
    }
    c.fillStyle = "#71bdc9";
    for (const [x, z] of pools) {
      c.beginPath();
      c.ellipse(x, z, 2, 2.92, 0, 0, Math.PI * 2);
      c.fill();
    }
    for (const tb of trailBridges) {
      const mx = (tb.ax + tb.bx) * 0.5,
        mz = (tb.az + tb.bz) * 0.5,
        len = Math.hypot(tb.bx - tb.ax, tb.bz - tb.az),
        yaw = Math.atan2(tb.bx - tb.ax, tb.bz - tb.az);
      c.save();
      c.translate(mx, mz);
      c.rotate(-yaw);
      c.fillStyle = "#4d331f";
      c.fillRect(-tb.width * 0.5, -len * 0.5, tb.width, len);
      c.fillStyle = "#d9b487";
      for (let t = -len * 0.45; t < len * 0.45; t += 1.6)
        c.fillRect(-tb.width * 0.42, t, tb.width * 0.84, 0.9);
      c.restore();
    }
    for (const { x } of bridges) {
      c.save();
      c.translate(x, 0);
      c.fillStyle = "#221f18";
      c.fillRect(-4, -9, 8, 18);
      c.fillStyle = "#ffecd2";
      for (let z = -9; z < 9; z += 2) c.fillRect(-3, z, 6, 1.6);
      c.restore();
    }
    c.setLineDash([5, 5]);
    c.lineWidth = 1.6;
    c.strokeStyle = "#e2d7b889";
    const chart = document.createElement("canvas");
    chart.width = res;
    chart.height = res;
    const m = chart.getContext("2d")!;
    m.drawImage(base, 0, 0);
    m.setTransform(res / size, 0, 0, res / size, res / 2, res / 2);
    m.font = '700 10px "Barlow Condensed", sans-serif';
    m.textAlign = "center";
    for (const z of mudZones) {
      m.fillStyle = "rgba(96, 62, 34, 0.6)";
      m.beginPath();
      m.ellipse(z.x, z.z, z.rx, z.rz, 0, 0, Math.PI * 2);
      m.fill();
      m.fillStyle = "#efe3c8";
      m.fillText(z.name.toUpperCase(), z.x, z.z + 3);
    }
    for (const z of rockZones) {
      m.fillStyle = "rgba(130, 128, 120, 0.42)";
      m.beginPath();
      m.ellipse(z.x, z.z, z.rx, z.rz, 0, 0, Math.PI * 2);
      m.fill();
      m.fillStyle = "#e6e2d8";
      m.fillText(z.name.toUpperCase(), z.x, z.z + 3);
    }
    for (const [wx, wz, label] of [
      [-105, 0, "RIVER CROSSING"],
      [266, 260, "WATER TEST"],
      [152, 72, "MIRROR LAKE"],
      [-136, -64, "PINE CREEK"],
      [134, -58, "ALDER RIVER"],
      [-42, -155, "FERNWOOD POND"],
      [46, 141, "WILLOW LAKE"],
      [-104, 78, "CEDAR FORK"],
      [122, 112, "MOSS CREEK"],
      [54, -68, "FERN BROOK"],
    ] as const) {
      m.fillStyle = "#76c9d8";
      m.fillText(label, wx, wz - 6);
    }
    m.lineCap = m.lineJoin = "round";
    m.setLineDash([6, 6]);
    m.strokeStyle = "#ece9ccaa";
    m.lineWidth = 1.9;
    m.strokeRect(-422, -1262, 844, 1684);
    m.setTransform(1, 0, 0, 1, 0, 0);
    return chart;
  }
  return { terrain, finish };
}
