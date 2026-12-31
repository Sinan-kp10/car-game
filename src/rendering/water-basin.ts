import * as T from "three";
import { terrainHeight, mudBedAt } from "../world/map.ts";
import { marchBasinWasm } from "../wasm/core.ts";

// Marching triangles produce shoreline vertices, rather than drawing a rectangle
// and hoping its vertex-depth interpolation happens to hide all four edges.
export function basinGeometry(
  x: number,
  z: number,
  level: number,
  width: number,
  length: number,
  spacing: number,
  closed = true,
  mask?: (px: number, pz: number) => boolean,
) {
  // Subtract tiny epsilon so exact multiples like 84 / 1.4 = 60.00000000000001 never bump to 61.
  const nx = Math.max(1, Math.ceil(width / spacing - 1e-6)),
    nz = Math.max(1, Math.ceil(length / spacing - 1e-6));
  const depths = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const px = x - width / 2 + i * width / nx, pz = z - length / 2 + j * length / nz;
    depths[j * (nx + 1) + i] =
      mudBedAt(px, pz) || (mask && !mask(px, pz))
        ? -1
        : level - terrainHeight(px, pz);
  }
  const wasm = marchBasinWasm(depths, nx, nz, width, length, closed);
  if (wasm) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.BufferAttribute(wasm.positions, 3));
    geometry.setAttribute("waterDepth", new T.BufferAttribute(wasm.waterDepth, 1));
    if (wasm.waterDepth.length) {
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    }
    return geometry;
  }
  const connected = new Uint8Array(depths.length);
  if (closed) {
    const start = Math.round(nz / 2) * (nx + 1) + Math.round(nx / 2);
    const queue = [start]; connected[start] = 1;
    for (let at = 0; at < queue.length; at++) {
      const index = queue[at], i = index % (nx + 1), j = Math.floor(index / (nx + 1));
      if (depths[index] <= 0) continue;
      // An uncontained patch is drainage, not a freestanding sheet of water.
      if (i === 0 || i === nx || j === 0 || j === nz) return new T.BufferGeometry();
      for (const next of [index - 1, index + 1, index - nx - 1, index + nx + 1])
        if (!connected[next] && depths[next] > 0) { connected[next] = 1; queue.push(next); }
    }
  }
  type Point = { x: number; z: number; d: number };
  const positions: number[] = [], waterDepth: number[] = [];
  function point(i: number, j: number): Point {
    const index = j * (nx + 1) + i;
    return { x: -width / 2 + i * width / nx, z: -length / 2 + j * length / nz,
      d: closed && !connected[index] && depths[index] > 0 ? -1 : depths[index] };
  }
  function triangle(vertices: Point[]) {
    const polygon: Point[] = [];
    for (let i = 0; i < 3; i++) {
      const a = vertices[i], b = vertices[(i + 1) % 3];
      if (a.d > 0) polygon.push(a);
      if ((a.d > 0) !== (b.d > 0)) {
        const t = a.d / (a.d - b.d);
        polygon.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, d: 0 });
      }
    }
    for (let i = 1; i + 1 < polygon.length; i++)
      for (const p of [polygon[0], polygon[i], polygon[i + 1]]) {
        positions.push(p.x, 0, p.z); waterDepth.push(Math.max(0, p.d));
      }
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = point(i, j), b = point(i + 1, j), c = point(i, j + 1), d = point(i + 1, j + 1);
    triangle([a, c, b]); triangle([b, c, d]);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("waterDepth", new T.Float32BufferAttribute(waterDepth, 1));
  geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  return geometry;
}
