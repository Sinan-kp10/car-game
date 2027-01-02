import { inMap, accessible, selectedMap } from "./expeditions.ts";
import { envPbrMaps, materialDetail, surfaceNoise } from "../rendering/surfaces";
import { structures } from "./structures.ts";
import type { Anchor } from "../vehicle/winch.ts";
import * as T from "three";
import R from "@dimforge/rapier3d-compat";
import { ground, random, roads, mudBedAt, technicalBridges, route, mudBeds, pools } from "./map.ts";
import { nearest, highlandTrail, trails, park, bridges, trailBridges } from "./network.ts";
import {
  WATER_Y,
  waterways,
  mirrorLake,
  lakeNorm,
  driveableLakes,
  driveableLakeNorm,
  mainStreamZ,
} from "./water-network.ts";
import type { Drive } from "../vehicle/drive";

export type RockKind = 0 | 1 | 2 | 3 | 4;
export type RockSpec = {
  kind: RockKind;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry: number;
  rx?: number;
  rz?: number;
  solid?: boolean;
};

/**
 * Generates 5 distinct, full-bodied 3D rock geometries (y=0..1).
 * Rounded/angular sloped faces so tires genuinely climb and descend
 * without flat pancake shapes or flat-top tree-stump cylinders.
 */
export function buildRockGeometries() {
  function deform(
    geo: T.BufferGeometry,
    fn: (x: number, y: number, z: number) => [number, number, number],
  ) {
    const pos = geo.attributes.position as T.BufferAttribute;
    let minY = Infinity,
      maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const [nx, ny, nz] = fn(pos.getX(i), pos.getY(i), pos.getZ(i));
      pos.setXYZ(i, nx, ny, nz);
      if (ny < minY) minY = ny;
      if (ny > maxY) maxY = ny;
    }
    const span = Math.max(0.01, maxY - minY);
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, (pos.getY(i) - minY) / span);
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }

  // 0: Full-bodied rounded angular granite boulder (climbable sloped dome)
  const boulder = deform(new T.IcosahedronGeometry(0.68, 2), (x, y, z) => {
    const f =
      1 +
      0.19 * Math.sin(x * 4.8 + z * 3.9) +
      0.14 * Math.cos(y * 5.6 - x * 4.2);
    const ty = y < -0.2 ? -0.28 : y * 0.92;
    return [x * f * 1.12, ty, z * f * 0.96];
  });

  // 1: Thick contoured bedrock hump / slab (NOT a flat pancake!)
  const slab = deform(new T.IcosahedronGeometry(0.86, 2), (x, y, z) => {
    const f =
      1 +
      0.18 * Math.sin(x * 3.4 - z * 4.1) +
      0.12 * Math.cos(z * 5.2 + x * 2.5);
    const ty = y > 0 ? y * 0.62 : Math.max(-0.22, y * 0.48);
    return [x * f * 1.1, ty + 0.05 * Math.sin(x * 3.9 + z * 3.1), z * f * 0.92];
  });

  // 2: Sloped natural angular rock ledge / shelf
  const step = deform(new T.IcosahedronGeometry(0.8, 2), (x, y, z) => {
    const f = 1 + 0.16 * Math.sin(x * 4.6 + z * 2.9);
    const ridge = 0.06 * Math.cos(x * 4.8) + 0.04 * Math.sin(z * 4.1);
    const ty =
      y > 0.14 ? 0.18 + (y - 0.14) * 0.36 : y < -0.18 ? -0.24 : y * 0.85;
    return [x * f * 1.18, ty + ridge, z * f * 0.94];
  });

  // 3: Chunky irregular mountain trail stone (protruding 3D cobble)
  const cobble = deform(new T.IcosahedronGeometry(0.6, 1), (x, y, z) => {
    const f = 1 + 0.22 * Math.sin(x * 5.8 - z * 4.4);
    const ty = y < -0.22 ? -0.26 : y * 0.94;
    return [x * f * 1.08, ty, z * f * 0.92];
  });

  // 4: Wide natural sloped boundary boulder / outcrop
  const outcrop = deform(new T.IcosahedronGeometry(0.88, 2), (x, y, z) => {
    const f =
      1 +
      0.22 * Math.sin(x * 3.8 + y * 4.1) +
      0.16 * Math.cos(z * 4.9 - x * 2.7);
    const taper = y > 0 ? 1 - y * 0.24 : 1.1;
    const ty = y < -0.26 ? -0.32 : y * 0.88;
    return [x * f * taper * 1.15, ty, z * f * taper * 0.94];
  });

  const geos = [boulder, slab, step, cobble, outcrop];

  // Extract deduplicated local hull vertices (quantized to ~5cm) for exact Rapier convex hulls.
  const hullVerts = geos.map((g) => {
    const pos = g.attributes.position as T.BufferAttribute;
    const seen = new Set<string>();
    const out: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      const key = `${Math.round(x * 20)},${Math.round(y * 20)},${Math.round(z * 20)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(x, y, z);
    }
    return new Float32Array(out);
  });

  return { geos, hullVerts };
}

// Faceted mineral colors retain wet darkening without PBR texture sampling.
export function createRockMaterial(wetUniform: { value: number }) {
  const mat = new T.MeshStandardMaterial({
    color: selectedMap?.biome.rockHex ?? 0x878a82,
    roughness: 0.88,
    metalness: 0.02,
    flatShading: false,
  });
  const albedo = envPbrMaps["rock-Diffuse"];
  const rough = envPbrMaps["rock-Rough"];
  const ao = envPbrMaps["rock-AO"];
  const norm = envPbrMaps["rock-nor_gl"];
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      rockWet: wetUniform,
      rockDetail: materialDetail,
      rockAlbedo: { value: albedo ?? null },
      rockRough: { value: rough ?? null },
      rockAO: { value: ao ?? null },
      rockNorm: { value: norm ?? null },
      hasRockPbr: { value: albedo ? 1 : 0 },
    });
    shader.vertexShader =
      "varying vec3 rWorldPos; varying vec3 rWorldNorm;\n" +
      shader.vertexShader.replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vec4 rwp=vec4(transformed,1.);
        #ifdef USE_INSTANCING
        rwp=instanceMatrix*rwp;
        #endif
        rWorldPos=(modelMatrix*rwp).xyz;
        vec3 rwn=objectNormal;
        #ifdef USE_INSTANCING
        rwn=mat3(instanceMatrix)*rwn;
        #endif
        rWorldNorm=normalize(mat3(modelMatrix)*rwn);`,
      );
    shader.fragmentShader =
      surfaceNoise +
      `varying vec3 rWorldPos; varying vec3 rWorldNorm;
      uniform float rockWet,rockDetail,hasRockPbr;
      uniform sampler2D rockAlbedo,rockRough,rockAO,rockNorm;\n` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          vec3 rtw=pow(abs(rWorldNorm),vec3(4.));
          rtw/=max(rtw.x+rtw.y+rtw.z,.0001);
          if(hasRockPbr>.5){
            vec3 ral=texture2D(rockAlbedo,rWorldPos.zy*.32).rgb*rtw.x+
              texture2D(rockAlbedo,rWorldPos.xz*.32).rgb*rtw.y+
              texture2D(rockAlbedo,rWorldPos.xy*.32).rgb*rtw.z;
            float rao=texture2D(rockAO,rWorldPos.xz*.32).r*rtw.y+
              texture2D(rockAO,rWorldPos.zy*.32).r*rtw.x+
              texture2D(rockAO,rWorldPos.xy*.32).r*rtw.z;
            float strata=.86+.18*surfaceNoise(vec2(rWorldPos.x*.09+rWorldPos.z*.07,rWorldPos.y*.95));
            diffuseColor.rgb*=mix(vec3(1.),clamp(ral*1.95,vec3(.28),vec3(1.38)),.78)*mix(1.,rao,.45)*strata;
          }
          diffuseColor.rgb*=1.-rockWet*.28;`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          if(hasRockPbr>.5){
            float rr=texture2D(rockRough,rWorldPos.xz*.32).g*rtw.y+
              texture2D(rockRough,rWorldPos.zy*.32).g*rtw.x+
              texture2D(rockRough,rWorldPos.xy*.32).g*rtw.z;
            roughnessFactor=mix(.84,clamp(rr,.48,.97),.72);
          }
          roughnessFactor*=1.-rockWet*.36;`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          if(hasRockPbr>.5 && rockDetail>.25){
            vec3 rn=texture2D(rockNorm,rWorldPos.xz*.32).xyz*2.-1.;
            vec3 rnv=normalize(mat3(viewMatrix)*vec3(rn.x,0.,rn.y));
            normal=normalize(normal+rnv*.22*rockDetail);
          }`,
        );
  };
  mat.customProgramCacheKey = () => "realistic-triplanar-rock-v1";
  return mat;
}

/**
 * Generates three complementary off-road rock experiences:
 * 1) Easy Rocky Track (retained flatter stone track at x=224)
 * 2) Dense Rough Rock Trails (tightly packed 0.18-0.38m protruding rocks for continuous suspension work)
 * 3) Aggressive Rock Garden, Technical Boulders (+3.6m climb) & Cross-Axle Articulation Bump Course
 * Vehicle tire diameter = 0.966m (radius = 0.483m).
 */
export function generateRockSpecs(): {
  physical: RockSpec[];
  scatter: RockSpec[];
  waterRocks: { x: number; z: number; r: number; flow: number }[];
} {
  const physical: RockSpec[] = [];
  const scatter: RockSpec[] = [];
  const rng = random(94817);

  const place = (
    kind: RockKind,
    x: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    ry = rng() * Math.PI * 2,
    sink = 0.08,
    rx = 0,
    rz = 0,
    solid = true,
  ) => {
    if (!inMap(x,z,112)) return;
    solid = solid && accessible(x,z,8);
    const y = ground(x, z) - sink;
    const spec: RockSpec = { kind, x, y, z, sx, sy, sz, ry, rx, rz, solid };
    if (solid) physical.push(spec);
    else scatter.push(spec);
  };

  // --- A. EXPANDED ROCK CRAWLING ANNEX (x=156..236, z=204..298) ---

  // Course A (x=224): Easy Rocky Track (preserved relatively flat stone-lined track)
  for (let z = 284; z >= 216; z -= 2.3) {
    for (const off of [-1.2, 0, 1.2]) {
      const h = 0.14 + rng() * 0.1;
      place(
        1,
        224 + off + (rng() - 0.5) * 0.35,
        z + (rng() - 0.5) * 0.6,
        0.72 + rng() * 0.35,
        h,
        0.72 + rng() * 0.32,
        rng() * Math.PI * 2,
        h * 0.3,
      );
    }
  }

  // Course B (x=209): DENSE ROUGH ROCK TRAIL (protruding 0.16..0.38m, full width, non-stop flex!)
  for (let z = 286; z >= 212; z -= 1.65) {
    const slots = [-1.85, -0.78, 0.25, 1.3];
    for (let s = 0; s < slots.length; s++) {
      const x = 209 + slots[s] + (rng() - 0.5) * 0.42;
      const zz = z + (rng() - 0.5) * 0.62;
      // Deliberately mix small (15-22%) and raised medium (25-40%) 3D rocks
      const raised = (Math.floor(z) + s) % 2 === 0;
      const protrude = raised ? 0.24 + rng() * 0.18 : 0.14 + rng() * 0.12;
      const sy = protrude / 0.72; // bury ~28% into dirt so base never floats
      const w = raised ? 0.78 + rng() * 0.42 : 0.58 + rng() * 0.34;
      place(
        raised ? (rng() < 0.5 ? 0 : 3) : 3,
        x,
        zz,
        w,
        sy,
        w * (0.8 + rng() * 0.34),
        rng() * Math.PI * 2,
        sy * 0.28,
        (rng() - 0.5) * 0.24,
        (rng() - 0.5) * 0.24,
      );
    }
    for (let p = 0; p < 4; p++) {
      place(
        3,
        209 + (rng() - 0.5) * 6.8,
        z + (rng() - 0.5) * 1.6,
        0.2 + rng() * 0.28,
        0.07 + rng() * 0.09,
        0.18 + rng() * 0.25,
        rng() * Math.PI * 2,
        0.03,
        0,
        0,
        false,
      );
    }
  }

  // Course C (x=193): AGGRESSIVE ROCK GARDEN + TECHNICAL BOULDERS + +3.6m CLIMB/DESCENT
  for (let z = 286; z >= 216; z -= 2.15) {
    const dy = ground(193, z + 0.9) - ground(193, z - 0.9);
    const pitch = Math.atan2(dy, 1.8);
    const side = Math.floor(z) % 2 === 0 ? 1 : -1;
    // Primary raised climbable boulder (0.30..0.52m protruding -> 31-54% of tire dia!)
    const proA = 0.3 + rng() * 0.22;
    const syA = proA / 0.7;
    place(
      rng() < 0.55 ? 0 : 2,
      193 + side * (0.72 + rng() * 0.45),
      z,
      1.18 + rng() * 0.42,
      syA,
      1.16 + rng() * 0.38,
      rng() * Math.PI * 2,
      syA * 0.3,
      pitch * 0.65 + (rng() - 0.5) * 0.16,
      (rng() - 0.5) * 0.18,
    );
    // Secondary offset rock on opposite tire track (creates strong left/right contrast!)
    const proB = 0.16 + rng() * 0.18;
    const syB = proB / 0.7;
    place(
      rng() < 0.5 ? 1 : 3,
      193 - side * (0.85 + rng() * 0.4),
      z + 0.65,
      0.95 + rng() * 0.38,
      syB,
      0.92 + rng() * 0.36,
      rng() * Math.PI * 2,
      syB * 0.3,
      pitch * 0.65,
    );
  }
  // Natural sloped boulder squeeze near north end of Course C (clear gap ~3.1m)
  place(4, 193 - 3.1, 274, 1.45, 1.45, 1.7, rng() * Math.PI, 0.35);
  place(4, 193 + 3.1, 274, 1.45, 1.5, 1.7, rng() * Math.PI, 0.35);

  // Course D (x=176): CROSS-AXLE ARTICULATION HUMPS + MIXED BUMP COURSE
  // Sculpted ±0.55m rollers in map.ts reinforced with protruding boulders on crests!
  for (let z = 282; z >= 216; z -= 2.6) {
    const crestSide = Math.sin((z - 212) * 0.44) >= 0 ? 1 : -1;
    const pro = 0.14 + rng() * 0.16;
    const sy = pro / 0.7;
    place(
      rng() < 0.5 ? 0 : 1,
      176 + crestSide * (0.95 + (rng() - 0.5) * 0.3),
      z,
      1.2 + rng() * 0.35,
      sy,
      1.15 + rng() * 0.35,
      rng() * Math.PI,
      sy * 0.3,
    );
    // Scattered medium cobbles in opposing troughs
    if (rng() < 0.75) {
      const sy2 = (0.14 + rng() * 0.12) / 0.72;
      place(
        3,
        176 - crestSide * (0.9 + (rng() - 0.5) * 0.35),
        z + 0.85,
        0.72,
        sy2,
        0.68,
        rng() * Math.PI,
        sy2 * 0.28,
      );
    }
  }

  // Natural perimeter boundary boulders (clear of Test Yard west apron & Depot Road south apron)
  for (let z = 210; z <= 292; z += 9.5) {
    place(4, 159.5, z, 1.9, 1.35 + rng() * 0.7, 1.95, rng() * Math.PI, 0.45);
    if (z < 240 || z > 272) {
      place(4, 234, z, 1.75, 1.2 + rng() * 0.65, 1.85, rng() * Math.PI, 0.42);
    }
  }
  for (let x = 166; x <= 230; x += 9) {
    place(4, x, 206.5, 2.0, 1.15 + rng() * 0.55, 1.85, rng() * Math.PI, 0.38);
  }
  // Abundant visual-only gravel/stone scatter
  for (let i = 0; i < 420; i++) {
    place(
      3,
      161 + rng() * 72,
      208 + rng() * 84,
      0.16 + rng() * 0.34,
      0.06 + rng() * 0.11,
      0.16 + rng() * 0.3,
      rng() * Math.PI * 2,
      0.03,
      0,
      0,
      false,
    );
  }

  // --- B. FIVE DENSE NATURAL WORLD ROCKY ROUTES ---

  // 1. Ridge Rocks (east ridge road z=98..158, protruding rough mountain rocks!)
  for (let z = 98; z <= 158; z += 2.2) {
    const cx = roads(z)[2];
    const sideSign = Math.sin(z * 0.58) > 0 ? 1 : -1;
    const syA = (0.2 + rng() * 0.22) / 0.7;
    place(
      rng() < 0.5 ? 0 : 1,
      cx + sideSign * (0.62 + rng() * 0.65),
      z,
      1.05 + rng() * 0.5,
      syA,
      1.05 + rng() * 0.45,
      rng() * Math.PI,
      syA * 0.3,
    );
    const syB = (0.14 + rng() * 0.16) / 0.72;
    place(
      3,
      cx - sideSign * (0.72 + rng() * 0.65),
      z + 0.7,
      0.78 + rng() * 0.35,
      syB,
      0.75 + rng() * 0.32,
      rng() * Math.PI,
      syB * 0.28,
    );
  }

  // 2. Quarry Ledges (x=-274..-230, z=-140..-112)
  for (let i = 0; i < 20; i++) {
    const t = i / 19;
    const x = -272 + t * 40 + (rng() - 0.5) * 2.4;
    const z = -138 + t * 22 + (rng() - 0.5) * 2.4;
    const sy = (0.22 + rng() * 0.24) / 0.7;
    place(
      i % 2 === 0 ? 2 : 0,
      x,
      z,
      1.25 + rng() * 0.6,
      sy,
      1.18 + rng() * 0.5,
      rng() * Math.PI,
      sy * 0.3,
    );
  }

  // 3. Boulder Pass (x=28..80, z=-94..-74, dense uneven boulder garden + squeeze)
  for (let i = 0; i < 22; i++) {
    const t = i / 21;
    const x = 28 + t * 50;
    const z = -88 + Math.sin(t * Math.PI) * 8 + (i % 2 ? 0.85 : -0.85);
    const sy = (0.24 + rng() * 0.22) / 0.7;
    place(
      rng() < 0.6 ? 0 : 2,
      x,
      z,
      1.12 + rng() * 0.5,
      sy,
      1.08 + rng() * 0.48,
      rng() * Math.PI,
      sy * 0.3,
    );
  }
  place(4, 52, -84 - 3.1, 1.5, 1.35, 1.7, rng() * Math.PI, 0.38);
  place(4, 52, -84 + 3.1, 1.5, 1.45, 1.7, rng() * Math.PI, 0.38);

  // 4. Rocky Ford (submerged rough river cobbles & humps across east ford x=110)
  for (let z = -11; z <= 11; z += 1.85) {
    for (let k = 0; k < 2; k++) {
      const sy = (0.18 + rng() * 0.16) / 0.7;
      place(
        rng() < 0.6 ? 1 : 3,
        110 + (k === 0 ? -0.92 : 0.92) + (rng() - 0.5) * 0.85,
        z + (rng() - 0.5) * 0.85,
        1.0 + rng() * 0.5,
        sy,
        0.95 + rng() * 0.45,
        rng() * Math.PI,
        sy * 0.36,
      );
    }
  }

  // 5. Crown Switchbacks exposed protruding rock outcrops
  for (let i = 0; i < 18; i++) {
    const t = i / 17;
    const x = -342 + t * 40 + (rng() - 0.5) * 2.4;
    const z = -222 + t * 34 + (rng() - 0.5) * 2.4;
    const near = nearest(x, z);
    if (near && near.dist > near.road.width + 1.5) continue;
    const sy = (0.22 + rng() * 0.2) / 0.7;
    place(
      i % 3 === 0 ? 2 : 0,
      x,
      z,
      1.28 + rng() * 0.6,
      sy,
      1.2 + rng() * 0.5,
      rng() * Math.PI,
      sy * 0.32,
    );
  }

  // Natural clustered rock distribution across Highland Pass & main world
  // (irregular spacing, varied sizes, half-road dodge boulders, narrow squeezes, & mixed mud+rock).
  const onBridgeClear = (x: number, z: number) =>
    technicalBridges.some(
      (tb) =>
        Math.abs(x - tb.x) < (tb.axis === "x" ? tb.span * 0.65 + 4 : 6) &&
        Math.abs(z - tb.z) < (tb.axis === "z" ? tb.span * 0.65 + 4 : 6),
    );
  const pts = highlandTrail.points;
  const clusters: [number, number, number, number][] = [
    // [startFrac, endFrac, count, maxProtrude]
    [0.04, 0.09, 26, 0.28],
    [0.15, 0.21, 34, 0.36],
    [0.34, 0.425, 52, 0.44],
    [0.46, 0.525, 34, 0.38],
    [0.59, 0.68, 56, 0.48],
    [0.72, 0.785, 34, 0.42],
    [0.86, 0.945, 48, 0.48],
  ];
  for (const [lo, hi, count, maxPro] of clusters) {
    const i0 = Math.floor(pts.length * lo);
    const i1 = Math.floor(pts.length * hi);
    for (let k = 0; k < count; k++) {
      const u = (rng() + rng()) * 0.5;
      const idx = Math.min(i1, i0 + Math.floor(u * (i1 - i0)));
      const p = pts[idx];
      const next = pts[Math.min(pts.length - 1, idx + 1)];
      const tx = next.x - p.x;
      const tz = next.z - p.z;
      const tl = Math.max(0.01, Math.hypot(tx, tz));
      const nx = -tz / tl;
      const nz = tx / tl;
      const lateral = (rng() * 2 - 1) * 2.55;
      const rx = p.x + nx * lateral + (rng() - 0.5) * 0.85;
      const rz = p.z + nz * lateral + (rng() - 0.5) * 0.85;
      if (mudBedAt(rx, rz) || onBridgeClear(rx, rz)) continue;
      const edge = Math.abs(lateral) > 1.8;
      const protrude = edge
        ? maxPro * (0.85 + rng() * 0.95)
        : 0.14 + rng() * (maxPro - 0.1);
      const sy = protrude / 0.7;
      const w = edge ? 1.0 + rng() * 0.72 : 0.6 + rng() * 0.7;
      const kind: RockKind = edge
        ? rng() < 0.5
          ? 4
          : 0
        : ([0, 1, 2, 3] as RockKind[])[Math.floor(rng() * 4)];
      place(
        kind,
        rx,
        rz,
        w,
        sy,
        w * (0.72 + rng() * 0.52),
        rng() * Math.PI * 2,
        sy * 0.3,
        (rng() - 0.5) * 0.28,
        (rng() - 0.5) * 0.28,
      );
      if (k % 2 === 0) {
        for (let s = 0; s < 2; s++) {
          place(
            3,
            rx + (rng() - 0.5) * 2.2,
            rz + (rng() - 0.5) * 2.2,
            0.18 + rng() * 0.26,
            0.06 + rng() * 0.1,
            0.16 + rng() * 0.24,
            rng() * Math.PI * 2,
            0.03,
            0,
            0,
            false,
          );
        }
      }
    }
  }
  // Large half-road dodge boulders placed along trail margins (~3.8m clear passage)
  for (const [bx, bz, side] of [
    [-82, -520, 1],
    [14, -664, -1],
    [-42, -712, 1],
    [-68, -808, -1],
    [82, -808, 1],
    [48, -904, -1],
  ] as const) {
    if (mudBedAt(bx, bz) || onBridgeClear(bx, bz)) continue;
    place(4, bx, bz + side * 2.45, 1.35, 1.45 + rng() * 0.3, 1.25, rng() * Math.PI, 0.38);
  }
  // Three natural narrow rock squeeze passages along Highland Pass (clear gap > 3.2m)
  for (const [sx, sz] of [
    [52, -664],
    [-18, -808],
    [-75, -904],
  ] as const) {
    place(4, sx, sz - 3.25, 1.4, 1.45, 1.55, rng() * Math.PI, 0.38);
    place(4, sx, sz + 3.25, 1.4, 1.55, 1.55, rng() * Math.PI, 0.38);
  }
  // Mixed mud-and-rock challenges inside the 3 Highland deformable MudBeds:
  // - Small/medium partially embedded stones inside the driving lane (no blocking boulders!).
  // - Larger framing boulders placed strictly along the outer mud banks (>= 3.6m clear lane).
  for (const [mx, mz, span, innerCount, edgeCount] of [
    [-25, -616, 46, 12, 6],
    [25, -760, 52, 14, 6],
    [-38, -856, 44, 12, 6],
  ] as const) {
    for (let k = 0; k < innerCount; k++) {
      const rx = mx + (rng() - 0.5) * span;
      const rz = mz + (rng() - 0.5) * 3.8;
      const bed = mudBedAt(rx, rz);
      if (!bed) continue;
      // Low/medium submerged stones sit on the rigid sub-base & poke modestly into soft mud
      const sy = Math.min(bed.depth * 0.85, 0.24 + rng() * 0.22) / 0.72;
      place(
        rng() < 0.6 ? 3 : 1,
        rx,
        rz,
        0.58 + rng() * 0.34,
        sy,
        0.54 + rng() * 0.3,
        rng() * Math.PI * 2,
        sy * 0.32,
      );
    }
    for (let k = 0; k < edgeCount; k++) {
      const side = k % 2 === 0 ? 1 : -1;
      const rx = mx + (rng() - 0.5) * span;
      const rz = mz + side * (2.85 + rng() * 0.85);
      if (onBridgeClear(rx, rz)) continue;
      const bed = mudBedAt(rx, rz);
      const baseH = bed ? bed.depth : 0;
      const sy = (baseH + 0.55 + rng() * 0.45) / 0.72;
      place(
        4,
        rx,
        rz,
        0.95 + rng() * 0.4,
        sy,
        0.9 + rng() * 0.35,
        rng() * Math.PI * 2,
        0.24,
      );
    }
  }
  // Low submerged & partially emerging stones inside Highland water crossings and hairpins
  for (const [wx, wz, cnt] of [
    [0, -568, 4],
    [68, -664, 4],
    [-58, -712, 6],
    [-88, -808, 4],
    [144, -688, 6],
    [144, -784, 6],
  ] as const) {
    for (let k = 0; k < cnt; k++) {
      const rx = wx + (rng() - 0.5) * 4.4;
      const rz = wz + (rng() - 0.5) * 4.6;
      if (onBridgeClear(rx, rz)) continue;
      const sy = (0.14 + rng() * 0.16) / 0.7;
      place(
        rng() < 0.55 ? 1 : 3,
        rx,
        rz,
        0.72 + rng() * 0.38,
        sy,
        0.68 + rng() * 0.36,
        rng() * Math.PI * 2,
        sy * 0.38,
      );
    }
  }
  // Natural river, stream, lake & crossing rocks (clustered boulders, submerged stones & shoreline formations).
  // Decorative small stones use scatter (no Rapier collider); larger rocks get simplified colliders & foam markers.
  const waterRocks: { x: number; z: number; r: number; flow: number }[] = [];
  function clearOfBridge(rx: number, rz: number) {
    if (onBridgeClear(rx, rz)) return true;
    if (Math.abs(rz) < 13 && bridges.some((b) => Math.abs(rx - b.x) < b.width + 6))
      return true;
    for (const tb of trailBridges) {
      const dx = tb.bx - tb.ax,
        dz = tb.bz - tb.az;
      const len2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((rx - tb.ax) * dx + (rz - tb.az) * dz) / len2));
      if (Math.hypot(rx - (tb.ax + dx * t), rz - (tb.az + dz * t)) < tb.width * 0.7 + 4)
        return true;
    }
    return false;
  }
  function addWaterRock(
    rx: number,
    rz: number,
    scale: number,
    emerge: boolean,
    flow: number,
    waterY: number,
  ) {
    if (!inMap(rx,rz,112)) return;
    if (clearOfBridge(rx, rz) || mudBedAt(rx, rz) || park(rx, rz, 2)) return;
    const y = ground(rx, rz);
    if (y > waterY + 0.95) return;
    const pInfo = route(rx, rz, false);
    const onRoute = pInfo.dist < pInfo.width + 1.8;
    // Never place tall blocking boulders inside active driving routes or crossings.
    if (onRoute && emerge) return;
    const kind = emerge
      ? rng() < 0.55
        ? 0
        : 4
      : rng() < 0.45
        ? 1
        : rng() < 0.8
          ? 3
          : 2;
    const sx = scale * (0.85 + rng() * 0.35);
    const sz = scale * (0.8 + rng() * 0.4);
    const sy = emerge
      ? Math.max(0.45, waterY - y + 0.22 + rng() * 0.65) / 0.72
      : (onRoute ? 0.14 + rng() * 0.14 : 0.22 + rng() * 0.26) / 0.7;
    const sink = emerge ? 0.24 : sy * 0.38;
    const ry = rng() * Math.PI * 2;
    const rxTilt = (rng() - 0.5) * 0.16;
    const rzTilt = (rng() - 0.5) * 0.16;
    // Give all exposed boulders AND significant submerged rocks (>=0.45m, including climbable
    // crossing stones) exact convex-hull colliders; tiny decorative pebbles stay non-collidable.
    if (emerge || scale >= 0.45) {
      (accessible(rx,rz,8) ? physical : scatter).push({ kind, x: rx, y: y - sink, z: rz, sx, sy, sz, ry, rx: rxTilt, rz: rzTilt, solid: true });
    } else {
      scatter.push({ kind, x: rx, y: y - sink, z: rz, sx, sy, sz, ry, rx: rxTilt, rz: rzTilt, solid: false });
    }
    if (emerge && y < waterY + 0.15) {
      waterRocks.push({ x: rx, z: rz, r: Math.max(sx, sz) * 0.78 + 0.65, flow });
    }
  }
  // Main River clusters along bends and shorelines (keeping crossings & bridges clear)
  for (let rx = -370; rx <= 370; rx += 9) {
    if (Math.sin(rx * 0.065) < -0.25 && rng() < 0.65) continue;
    const count = 2 + Math.floor(rng() * 4);
    for (let k = 0; k < count; k++) {
      const x = rx + (rng() - 0.5) * 11;
      const z = mainStreamZ(x) + (rng() - 0.5) * 14;
      const shore = Math.abs(z - mainStreamZ(x)) > 4.2;
      const emerge = rng() < (shore ? 0.5 : 0.24);
      addWaterRock(x, z, emerge ? 0.65 + rng() * 1.15 : 0.35 + rng() * 0.65, emerge, 1.0, WATER_Y);
    }
  }
  // Expanded tributary rivers & streams (flowing water foam & turbulence around exposed boulders)
  for (const w of waterways) {
    for (const s of w.segs) {
      const steps = Math.max(2, Math.floor(s.len / 7.5));
      for (let i = 0; i <= steps; i++) {
        if (Math.sin(i * 1.7 + s.phase) < -0.35 && rng() < 0.6) continue;
        const t = i / steps;
        const cx = s.ax + s.dx * t,
          cz = s.az + s.dz * t;
        const hw = s.w0 + (s.w1 - s.w0) * t;
        const count = 1 + Math.floor(rng() * 3);
        for (let k = 0; k < count; k++) {
          const x = cx + (rng() - 0.5) * (hw * 2.3 + 2);
          const z = cz + (rng() - 0.5) * (hw * 2.3 + 2);
          const dist = Math.hypot(x - cx, z - cz);
          const emerge = rng() < (dist > hw * 0.65 ? 0.45 : 0.2);
          const scale = emerge ? 0.55 + rng() * (hw * 0.24) : 0.28 + rng() * 0.55;
          addWaterRock(x, z, scale, emerge, 1.0, WATER_Y);
        }
      }
    }
  }
  // Mirror Lake natural shoreline boulders, emergent rock clusters & submerged stones (calm lake ripples)
  for (let i = 0; i < 48; i++) {
    const a = rng() * Math.PI * 2;
    const rad = i < 28 ? 0.8 + rng() * 0.42 : 0.2 + rng() * 0.65;
    const x = mirrorLake.x + Math.cos(a) * mirrorLake.rx * rad;
    const z = mirrorLake.z + Math.sin(a) * mirrorLake.rz * rad;
    if (x < mirrorLake.x - 10 && rng() < 0.6) continue;
    const emerge = i < 28 ? rng() < 0.62 : rng() < 0.25;
    addWaterRock(x, z, emerge ? 0.7 + rng() * 1.1 : 0.35 + rng() * 0.65, emerge, 0.22, WATER_Y);
  }
  // Elevated driveable lakes: Fernwood Pond & Willow Lake (calm ripples, low crossing stones, clustered shore rocks)
  for (const lk of driveableLakes) {
    for (let i = 0; i < 30; i++) {
      const a = rng() * Math.PI * 2;
      const rad = i < 18 ? 0.84 + rng() * 0.36 : 0.15 + rng() * 0.65;
      const x = lk.x + Math.cos(a) * lk.rx * rad;
      const z = lk.z + Math.sin(a) * lk.rz * rad;
      if (lakeNorm(x, z) < 0) continue;
      const rNorm = driveableLakeNorm(x, z, lk);
      const emerge = rNorm > 0.72 ? rng() < 0.58 : rng() < 0.18;
      addWaterRock(x, z, emerge ? 0.55 + rng() * 0.85 : 0.28 + rng() * 0.55, emerge, 0.2, lk.waterY);
    }
  }
  return { physical, scatter, waterRocks };
}

export function rockSystem(
  scene: T.Scene,
  d: Drive,
  wetUniform: { value: number },
  geosData: ReturnType<typeof buildRockGeometries>,
  sharedMat?: T.MeshStandardMaterial,
) {
  const { geos, hullVerts } = geosData;
  const mat = sharedMat ?? createRockMaterial(wetUniform);
  const ownsMat = !sharedMat;
  const { physical, scatter, waterRocks } = generateRockSpecs();
  // Fill only gaps in recovery coverage, using the same embedded boulder
  // geometry, instancing and collider stream as the existing rock gardens.
  const nearby: Anchor[] = [], candidate = new T.Vector3();
  const recoveryRandom = random(7182);
  let added = 0;
  function recoveryRock(x: number, z: number) {
    if (!accessible(x,z,8)) return;
    if (added >= 240 || Math.abs(x)>410 || z < -1240 || z>410 || park(x,z,0)) return;
    const y=ground(x,z), path=route(x,z,z < -448);
    if (path.dist<path.width+1.4 || y<.3 || pools.some(p=>Math.hypot(x-p[0],z-p[1])<4)) return;
    if (Math.abs(ground(x+1,z)-ground(x-1,z))>1.2 || Math.abs(ground(x,z+1)-ground(x,z-1))>1.2) return;
    candidate.set(x,y+.55,z);
    if(d.winches.nearby(candidate,6,nearby).length || physical.some(r=>r.sx>=1.1 && (r.x-x)**2+(r.z-z)**2<36)) return;
    if(structures.some(b=>b.solid && Math.abs(b.x-x)<Math.max(b.w,b.l)*.5+1.5 && Math.abs(b.z-z)<Math.max(b.w,b.l)*.5+1.5)) return;
    physical.push({kind:0,x,y:y-.24,z,sx:1.4,sy:1.1,sz:1.35,ry:recoveryRandom()*Math.PI*2,solid:true});
    added++;
  }
  for(const trail of [...trails.filter(t=>t.name.startsWith("Highland")), ...trails.filter(t=>!t.name.startsWith("Highland"))]) {
    if(trail.type==='asphalt')continue;
    let spacing=18;
    for(let i=1;i<trail.points.length;i++) {
      const a=trail.points[i-1],b=trail.points[i],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      spacing+=len;
      if(spacing<18 || len<.1)continue;
      spacing=0;
      for(const side of [-1,1]) {
        const offset=side*(trail.width+2.2);
        recoveryRock(b.x-dz/len*offset,b.z+dx/len*offset);
      }
    }
  }
  for(const bed of mudBeds) {
    const across=bed.w>bed.l,length=across?bed.w:bed.l,width=across?bed.l:bed.w;
    for(let along=-length*.5;along<=length*.5;along+=14)
      for(const side of [-1,1]) recoveryRock(bed.x+(across?along:side*(width*.5+1.8)),bed.z+(across?side*(width*.5+1.8):along));
  }
  const stable = new Set(physical.filter(r => Math.max(r.sx,r.sz)>=1.1 && r.sy>=.4));
  for(const geometry of geos) if(!geometry.boundingBox) geometry.computeBoundingBox();
  const anchorPoint = new T.Vector3();

  const meshes: T.InstancedMesh[] = [];
  const dummy = new T.Object3D();
  const color = new T.Color();
  const rng = random(4409);

  // Smaller batches avoid submitting an entire hillside at the edge of the view.
  const renderCells = new Map<string, RockSpec[]>();
  for (const r of [...physical, ...scatter]) {
    const key = [r.kind, Math.floor(r.x / 128), Math.floor(r.z / 128)].join(",");
    if (!renderCells.has(key)) renderCells.set(key, []);
    renderCells.get(key)!.push(r);
  }
  for (const list of renderCells.values()) {
    const k = list[0].kind;
    if (!list.length) continue;
    const im = new T.InstancedMesh(geos[k], mat, list.length);
    list.forEach((r, i) => {
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(r.rx ?? 0, r.ry, r.rz ?? 0, "YXZ");
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      if(stable.has(r)) {
        anchorPoint.set(0,geos[k].boundingBox!.max.y*.75,0).applyMatrix4(dummy.matrix);
        const anchor=d.winches.register("Stable boulder",anchorPoint.x,anchorPoint.y,anchorPoint.z,Math.min(r.sx,r.sz)*.65);
        anchor.visuals.push({object:im,instance:i});
      }
      const shade = 0.72 + rng() * 0.34;
      const warm = 0.94 + rng() * 0.1;
      color.setRGB(shade * warm, shade * 0.96, shade * 0.89);
      im.setColorAt(i, color);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    // Instance transforms are already expressed in world coordinates.
    im.matrixAutoUpdate = im.matrixWorldAutoUpdate = false;
    scene.add(im);
    meshes.push(im);
  }

  // Group static rock colliders into 48m spatial chunks for fast streaming.
  const chunkMap = new Map<
    string,
    { x: number; z: number; descs: R.ColliderDesc[]; live: R.Collider[] }
  >();
  const quat = new T.Quaternion();
  const euler = new T.Euler();
  for (const r of physical) {
    const cx = Math.round(r.x / 48) * 48;
    const cz = Math.round(r.z / 48) * 48;
    const key = `${cx},${cz}`;
    if (!chunkMap.has(key))
      chunkMap.set(key, { x: cx, z: cz, descs: [], live: [] });
    const base = hullVerts[r.kind];
    const scaled = new Float32Array(base.length);
    for (let i = 0; i < base.length; i += 3) {
      scaled[i] = base[i] * r.sx;
      scaled[i + 1] = base[i + 1] * r.sy;
      scaled[i + 2] = base[i + 2] * r.sz;
    }
    const hull = R.ColliderDesc.convexHull(scaled);
    if (!hull) continue;
    euler.set(r.rx ?? 0, r.ry, r.rz ?? 0, "YXZ");
    quat.setFromEuler(euler);
    hull
      .setTranslation(r.x, r.y, r.z)
      .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
      .setFriction(0.95);
    chunkMap.get(key)!.descs.push(hull);
  }
  const chunks = [...chunkMap.values()];
  let lastX = 1e6,
    lastZ = 1e6;

  function sync(p: T.Vector3) {
    if (Math.hypot(p.x - lastX, p.z - lastZ) < 10) return;
    lastX = p.x;
    lastZ = p.z;
    for (const mesh of meshes) {
      const bounds = mesh.boundingSphere!;
      const distance =
        Math.hypot(p.x - bounds.center.x, p.z - bounds.center.z) -
        bounds.radius;
      mesh.visible = distance < 500;
      mesh.castShadow = distance < 90;
    }
    for (const c of chunks) {
      const dist = Math.hypot(p.x - c.x, p.z - c.z);
      if (dist < 105 && !c.live.length) {
        c.live = c.descs.map((desc) => d.world.createCollider(desc));
      } else if (dist > 128 && c.live.length) {
        for (const col of c.live) d.world.removeCollider(col, false);
        c.live = [];
      }
    }
  }

  return {
    count: physical.length,
    waterRocks,
    sync,
    dispose() {
      for (const im of meshes) {
        scene.remove(im);
        im.dispose();
      }
      for (const c of chunks) {
        for (const col of c.live) d.world.removeCollider(col, false);
        c.live = [];
      }
      if (ownsMat) mat.dispose();

    },
  };
}
