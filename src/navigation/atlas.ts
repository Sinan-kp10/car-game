import {
  valleyGrid,
  nx,
  nz,
  streets,
  south,
  streamLine,
  concreteBend,
} from "../world/valley.ts";
import { pieces } from "../world/infrastructure.ts";
import { trails, bridges } from "../world/network.ts";
import { size, n, pools, stream, clamp } from "../world/map";
import type { Matrix4 } from "three";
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
  const res = (base.width = base.height = size * 2);
  const c = base.getContext("2d")!;
  const data = c.createImageData(n, n);
  const height = (i: number, j: number) =>
    heights[clamp(i, 16, n - 16) * (n + 1) + clamp(j, 16, n - 16)];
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
        Math.floor(h / 10) !== Math.floor(height(i + 1, j) / 10) ||
        Math.floor(h / 10) !== Math.floor(height(i, j + 1) / 10);
      const k = 4 * (j * n + i),
        v = shade - (contour ? 8 : 0);
      data.data[k] = 58 + v + stone * 12;
      data.data[k + 1] = 78 + v + stone * 13;
      data.data[k + 2] = 58 + v + stone * 10;
      data.data[k + 3] = 255;
    }
  const small = document.createElement("canvas");
  small.width = small.height = n;
  small.getContext("2d")!.putImageData(data, 0, 0);
  c.drawImage(small, 0, 0, res, res);
  c.setTransform(2, 0, 0, 2, size, size);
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
    c.fillStyle = "#71bdc9";
    for (const [x, z] of pools) {
      c.beginPath();
      c.ellipse(x, z, 2, 2.92, 0, 0, Math.PI * 2);
      c.fill();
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
    chart.height = (south + half) * 2;
    const m = chart.getContext("2d")!;
    m.drawImage(base, 0, 0);
    const land = document.createElement("canvas");
    land.width = nx;
    land.height = nz;
    const g = land.getContext("2d")!,
      image = g.createImageData(nx, nz),
      grid = valleyGrid();
    // Cached low-pass relief: don't turn high-frequency rock displacement into
    // repeated diagonal hatching at whole-world scale.
    const temp = new Float32Array(grid.length),
      shaded = new Float32Array(grid.length);
    const sample = (a: Float32Array, x: number, z: number) =>
      a[clamp(x, 0, nx) * (nz + 1) + clamp(z, 0, nz)];
    for (let j = 0; j <= nz; j++) {
      let sum = 0;
      for (let k = -12; k <= 12; k++) sum += sample(grid, k, j);
      for (let i = 0; i <= nx; i++) {
        temp[i * (nz + 1) + j] = sum / 25;
        sum += sample(grid, i + 13, j) - sample(grid, i - 12, j);
      }
    }
    for (let i = 0; i <= nx; i++) {
      let sum = 0;
      for (let k = -12; k <= 12; k++) sum += sample(temp, i, k);
      for (let j = 0; j <= nz; j++) {
        shaded[i * (nz + 1) + j] = sum / 25;
        sum += sample(temp, i, j + 13) - sample(temp, i, j - 12);
      }
    }
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const k = i * (nz + 1) + j,
          h = shaded[k],
          v = 4 * (j * nx + i);
        const grade = shaded[k + nz + 1] - h,
          contour = Math.floor(h / 20) !== Math.floor(shaded[k + 1] / 20);
        const light =
          clamp(5 * grade + 6 * (shaded[k + 1] - h), -24, 26) +
          (contour ? -8 : 0) +
          sinNoise(i, j);
        image.data[v] = 58 + light + Math.min(30, Math.abs(grade) * 6);
        image.data[v + 1] = 78 + light;
        image.data[v + 2] = 58 + light;
        image.data[v + 3] = 255;
      }
    function sinNoise(i: number, j: number) {
      return Math.sin(i * 0.17) * Math.cos(j * 0.13) * 2;
    }
    g.putImageData(image, 0, 0);
    m.drawImage(land, 0, res, res, nz * 4);
    m.setTransform(2, 0, 0, 2, size, size);
    m.fillStyle = "#ada58f";
    for (const a of pieces)
      if (a.solid && a.h > 3 && a.w > 6) {
        m.save();
        m.translate(a.x, a.z);
        m.rotate(-a.angle);
        m.fillRect(-a.w / 2, -a.l / 2, a.w, a.l);
        m.restore();
      }
    m.beginPath();
    for (let x = -440; x < 440; x += 2) m.lineTo(x, streamLine(x));
    m.lineWidth = 6;
    m.strokeStyle = "#64abc3";
    m.stroke();
    m.lineCap = m.lineJoin = "round";
    for (const r of streets) {
      m.beginPath();
      for (const p of r.points) m.lineTo(p.x, p.z);
      m.strokeStyle = "#162229";
      m.lineWidth = r.width * 2 + 3;
      m.stroke();
      m.strokeStyle = r.id === 21 ? "#fff1ba" : "#c9d6d5";
      m.lineWidth = r.width * 2;
      m.stroke();
      if (r.id === 21) {
        m.beginPath();
        for (const [i, p] of r.points.entries())
          if (concreteBend(i)) m.lineTo(p.x, p.z);
        m.strokeStyle = "#e3dfd2";
        m.stroke();
      }
    }
    m.setLineDash([6, 6]);
    m.strokeStyle = "#ece9cc";
    m.lineWidth = 1.9;
    m.strokeRect(-422, -422, 844, south + 398);
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.globalCompositeOperation = "destination-in";
    const fade = m.createLinearGradient(0, 0, chart.width, 0);
    fade.addColorStop(0, "transparent");
    fade.addColorStop(0.045, "black");
    fade.addColorStop(0.955, "black");
    fade.addColorStop(1, "transparent");
    m.fillStyle = fade;
    m.fillRect(0, 0, chart.width, chart.height);
    m.globalCompositeOperation = "source-over";
    return chart;
  }
  return { terrain, finish };
}
