// IDs follow the authored pack. Radii are relative to the normalized height
// and fit the trunk just above its flared base. Understory has no colliders.
export const trunks = [
  0.032, 0.031, 0.034, 0.027, 0.015, 0.023, 0.011, 0.017, 0.021, 0.017, 0.014,
  0.015,
];
export const treeCount = trunks.length;

// Repeated IDs weight a species within a stand. IDs 3, 5 and 8 have authored
// gold foliage. The other stands use the pack's green firs and narrow pines.
const stands = {
  autumn: [3, 5, 5, 8, 8, 8],
  green: [1, 2, 2, 4],
  pine: [0, 6, 6, 10],
  firGrove: [4],
  goldenGrove: [8],
  ridgeGrove: [11],
  loggingMix: [0, 7, 3],
  lakesidePair: [2, 9],
  fernMix: [0, 7, 10],
  mixed: [1, 3, 5, 7, 9, 11],
} as const;

type Stand = keyof typeof stands;
// Centres and falloff scales are in metres. Overlapping stands follow named
// route sections rather than the boundaries of 64 m streaming chunks.
type Zone = readonly [
  x: number,
  z: number,
  spanX: number,
  spanZ: number,
  stand: Stand,
];
const timber: readonly Zone[] = [
  [-22, 234, 110, 105, "autumn"], // South Forest Loop
  [-155, 115, 120, 110, "green"], // West Traverse and swamp edge
  [-302, -284, 120, 92, "pine"], // Crown Switchbacks
  [-73, -152, 84, 86, "firGrove"], // Fern Hollow
  [-263, 280, 118, 115, "loggingMix"], // Logging Road and Mill Track
  [-232, -106, 98, 78, "mixed"], // Quarry Cut
];
const waterlands: readonly Zone[] = [
  [149, 106, 106, 86, "autumn"], // Mirror Lake slopes
  [96, 24, 112, 74, "green"], // Floodplain banks
  [235, -278, 145, 94, "pine"], // Skyline Drive
  [318, -71, 82, 87, "goldenGrove"], // Iron Crossing
  [169, -133, 112, 81, "mixed"], // Boulder Pass and Cliff Track
  [163, 244, 136, 113, "lakesidePair"], // Depot Road and Stone Stair
];
const highland: readonly Zone[] = [
  [-242, -482, 118, 83, "autumn"], // Sheltered approach
  [69, -537, 127, 80, "green"], // Lower switchbacks
  [-91, -693, 124, 87, "pine"], // Ridge Bypass slopes
  [109, -853, 107, 79, "ridgeGrove"], // Upper eastern ridge
  [109, -746, 117, 74, "fernMix"], // Fern Traverse
  [-46, -841, 106, 77, "mixed"], // Upper saddle
];

export function forestSpecies(
  map: string | undefined,
  x: number,
  z: number,
  elevation: number,
  slope: number,
  roll: number,
) {
  const alpine = map === "highland" || (!map && z < -448);
  const zones = alpine ? highland : map === "waterlands" ? waterlands : timber;
  // Continuous offsets break up the borders without a biome grid or any
  // mutable state. Terrain then nudges the boundary toward suitable sites.
  const u = x + 26 * Math.sin(z * 0.018 + x * 0.008) + 9 * Math.sin(z * 0.061);
  const v = z + 24 * Math.sin(x * 0.022 - z * 0.009) + 8 * Math.sin(x * 0.057);
  const relief = Math.max(
    -0.55,
    Math.min(0.72, alpine ? (elevation - 270) / 360 : (elevation - 24) / 80),
  );
  let first: Stand = "mixed",
    second: Stand = "mixed";
  let best = Infinity,
    next = Infinity;
  for (const [cx, cz, spanX, spanZ, stand] of zones) {
    let score = ((u - cx) / spanX) ** 2 + ((v - cz) / spanZ) ** 2;
    if (stand === "pine" || stand === "ridgeGrove")
      score -= 0.4 * relief + 0.24 * slope;
    else if (stand === "green" || stand === "lakesidePair")
      score += 0.34 * relief + 0.18 * slope;
    else if (stand === "autumn" || stand === "goldenGrove")
      score += 0.25 * slope;
    if (score < best) {
      next = best;
      second = first;
      best = score;
      first = stand;
    } else if (score < next) {
      next = score;
      second = stand;
    }
  }
  // At the overlap, each stand becomes less common as the player approaches
  // the other's core. Reuse the placement RNG's one roll for both choices.
  const edge = Math.max(0, 1 - (next - best) / 0.6);
  const blend = 0.5 * edge * edge * (3 - 2 * edge);
  const palette = stands[roll < blend ? second : first];
  const pick = roll < blend ? roll / blend : (roll - blend) / (1 - blend);
  return palette[Math.floor(pick * palette.length)];
}
