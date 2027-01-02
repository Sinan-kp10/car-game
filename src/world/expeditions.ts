export type MapBiome = {
  soil: [number, number, number];
  sand: [number, number, number];
  meadow: [number, number, number];
  mud: [number, number, number];
  stone: [number, number, number];
  rockHex: number;
  foliageTint: [number, number, number];
  sunTint: number;
  skyTop: number;
  fogHex: [number, number, number, number];
  fogScale: number;
};
export type RouteMap = {
  id: string; name: string; description: string; difficulty: string; tags: string[];
  bounds: [number, number, number, number];
  routes: number[]; spawn: { x: number; z: number; yaw: number };
  checkpoints: [number, number][];
  clearings?: [number, number, number, number][];
  biome: MapBiome;
};
export const routeMaps: RouteMap[] = [
  { id: "timber", name: "Timber Circuit", difficulty: "Mixed trails",
    tags: ["Forest Trails", "Mud Pits", "Quarry Climbs"],
    description: "Logging loops, wooded ridges, quarry climbs and a muddy river shortcut.",
    bounds: [-402, 76, -386, 370], routes: [0, 1, 3, 4, 5, 6, 7, 8, 9, 10],
    spawn: { x: 0, z: 334, yaw: 0 },
    checkpoints: [[3, .48], [4, .7], [5, .22], [6, .8], [7, .92], [8, .8], [9, .15], [10, .75]],
    clearings: [[-155, 196, 22, 34]],
    biome: {
      soil: [0.24, 0.16, 0.098],
      sand: [0.43, 0.36, 0.23],
      meadow: [0.19, 0.25, 0.105],
      mud: [0.115, 0.078, 0.048],
      stone: [0.34, 0.35, 0.32],
      rockHex: 0x979a90,
      foliageTint: [1.08, 1.12, 1.00],
      sunTint: 0xfff5e4,
      skyTop: 0x1e5399,
      fogHex: [0xd3dee5, 0xb2bec6, 0x7e8a92, 0xc7d0cf],
      fogScale: 1.05,
    },
  },
  { id: "waterlands", name: "Waterlands Loop", difficulty: "Water & traction",
    tags: ["Rivers & Lakes", "Rock Crawling", "Test Yard"],
    description: "Lake shores, river fords, rocky alternatives and a recovery practice yard.",
    bounds: [-64, 408, -384, 350], routes: [0, 2, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21],
    spawn: { x: 0, z: 328, yaw: 0 },
    checkpoints: [[19, .75], [11, .42], [12, .82], [13, .2], [14, .25], [16, .5], [15, .45], [17, .82]],
    clearings: [[278, 256, 44, 64], [349, 256, 28, 62], [196, 251, 46, 55]],
    biome: {
      soil: [0.29, 0.215, 0.13],
      sand: [0.52, 0.43, 0.27],
      meadow: [0.21, 0.26, 0.112],
      mud: [0.125, 0.086, 0.052],
      stone: [0.33, 0.345, 0.32],
      rockHex: 0x8e9288,
      foliageTint: [1.10, 1.14, 0.98],
      sunTint: 0xffefd6,
      skyTop: 0x2462a2,
      fogHex: [0xcddbe0, 0xadbcc2, 0x7a8a92, 0xc2cece],
      fogScale: 1.18,
    },
  },
  { id: "highland", name: "Highland Ascent", difficulty: "Technical climbs",
    tags: ["Switchbacks", "Steep Rock", "Summit View"],
    description: "Long switchbacks, ridge bypasses, deep mud and an elevated summit finish.",
    bounds: [-316, 236, -1010, -330], routes: [22, 23, 24, 25, 26],
    spawn: { x: -270, z: -470, yaw: -1.06 },
    checkpoints: [[22, .88], [23, .17], [23, .36], [23, .57], [23, .78], [24, .88], [25, .5], [26, .5]],
    clearings: [[170, -960, 24, 22]],
    biome: {
      soil: [0.27, 0.165, 0.096],
      sand: [0.46, 0.35, 0.22],
      meadow: [0.20, 0.24, 0.108],
      mud: [0.125, 0.078, 0.048],
      stone: [0.36, 0.33, 0.295],
      rockHex: 0x998e82,
      foliageTint: [1.06, 1.10, 0.98],
      sunTint: 0xfff8ed,
      skyTop: 0x18488c,
      fogHex: [0xd2dfec, 0xb2c0cd, 0x7c8a96, 0xc7d2d6],
      fogScale: 0.78,
    },
  },
];

// Fixed-layout heightfield/WASM buffers remain compatible. Only the selected
// map is sampled, meshed and given physical terrain; the rest stays empty.
export let selectedMap: RouteMap | undefined;
let surveys: { id: number; points: { x: number; z: number }[] }[] = [];
let distances = new Float32Array(), width = 0, height = 0, left = 0, top = 0;
const cellSize = 4;
export function registerRoutes(routes: typeof surveys) { surveys = routes; }
export function routeEnabled(id: number) { return !selectedMap || selectedMap.routes.includes(id); }
export function inMap(x: number, z: number, margin = 0) {
  if (!selectedMap) return true;
  const [x0, x1, z0, z1] = selectedMap.bounds;
  return x >= x0 - margin && x <= x1 + margin && z >= z0 - margin && z <= z1 + margin;
}
export function selectMap(id: string) {
  selectedMap = routeMaps.find(m => m.id === id);
  if (!selectedMap) throw Error("Unknown route map");
  const [x0, x1, z0, z1] = selectedMap.bounds;
  left = x0 - 160; top = z0 - 160;
  width = Math.ceil((x1 - left + 160) / cellSize) + 1;
  height = Math.ceil((z1 - top + 160) / cellSize) + 1;
  distances = new Float32Array(width * height).fill(10000);
  for (const trail of surveys) if (routeEnabled(trail.id)) for (const p of trail.points) {
    if (!inMap(p.x, p.z, -8)) continue;
    const x = Math.round((p.x - left) / cellSize), z = Math.round((p.z - top) / cellSize);
    distances[z * width + x] = 0;
  }
  for (const [cx, cz, rx, rz] of selectedMap.clearings ?? [])
    for (let z = 0; z < height; z++) for (let x = 0; x < width; x++)
      if (((left + x * cellSize - cx) / rx) ** 2 + ((top + z * cellSize - cz) / rz) ** 2 < 1)
        distances[z * width + x] = 0;
  // Two-pass chamfer distance field: constant-time corridor tests thereafter.
  for (const direction of [1, -1]) {
    for (let z = direction > 0 ? 1 : height - 2; z > 0 && z < height - 1; z += direction)
      for (let x = direction > 0 ? 1 : width - 2; x > 0 && x < width - 1; x += direction) {
        const i = z * width + x, row = i - direction * width;
        distances[i] = Math.min(distances[i], distances[i - direction] + cellSize,
          distances[row] + cellSize, distances[row - 1] + cellSize * Math.SQRT2,
          distances[row + 1] + cellSize * Math.SQRT2);
      }
  }
}
export function routeDistance(x: number, z: number) {
  if (!selectedMap) return 0;
  const u = (x - left) / cellSize, v = (z - top) / cellSize;
  const ix = Math.floor(u), iz = Math.floor(v);
  if (ix < 0 || iz < 0 || ix >= width - 1 || iz >= height - 1) return 10000;
  const i = iz * width + ix, fx = u - ix, fz = v - iz;
  return (distances[i] * (1 - fx) + distances[i + 1] * fx) * (1 - fz) +
    (distances[i + width] * (1 - fx) + distances[i + width + 1] * fx) * fz;
}
export function accessible(x: number, z: number, extra = 0) {
  return inMap(x, z, extra) && routeDistance(x, z) < 34 + extra;
}
export function boundaryHeight(x: number, z: number) {
  if (!selectedMap) return 0;
  const t = Math.max(0, Math.min(1, (routeDistance(x, z) - 30) / 15));
  return t * t * (3 - 2 * t) * (17 + 3 * Math.sin(x * .021 + z * .034));
}
