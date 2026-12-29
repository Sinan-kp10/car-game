import * as T from "three";
import R from "@dimforge/rapier3d-compat";
import { ground, random, roads } from "./map.ts";
import { nearest } from "./network.ts";
import type { Drive } from "../vehicle/drive";

export const rockMaps: Record<string, T.Texture> = {};

export async function loadRockMaps() {
  const loader = new T.TextureLoader();
  await Promise.all(
    (["Diffuse", "nor_gl", "Rough", "AO", "Displacement"] as const).map(
      async (name) => {
        const tex = await loader.loadAsync(`./assets/pbr/rock/${name}.jpg`);
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        tex.colorSpace =
          name === "Diffuse" ? T.SRGBColorSpace : T.NoColorSpace;
        tex.anisotropy = 4;
        rockMaps[name] = tex;
      },
    ),
  );
}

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
 * Generates 5 distinct, natural, non-spherical, flat-bottomed rock geometries
 * whose bottom rests at y=0 and top reaches y=1 (scaled by sx, sy, sz).
 * No flat-top tree-stump cylinders or sharp vertical blocks.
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
    const uv = geo.attributes.uv as T.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      uv.setXY(i, x * 0.72 + z * 0.48, y * 0.9 + z * 0.36);
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }

  // 0: Rounded angular granite boulder (climbable sloped shoulders)
  const boulder = deform(new T.IcosahedronGeometry(0.68, 2), (x, y, z) => {
    const f =
      1 +
      0.19 * Math.sin(x * 5.2 + z * 3.8) +
      0.14 * Math.cos(y * 6.1 - x * 4.2);
    const ty = y > 0.2 ? 0.2 + (y - 0.2) * 0.46 : y < -0.22 ? -0.26 : y;
    return [x * f * 1.18, ty, z * f * 1.0];
  });

  // 1: Wide flat exposed bedrock slab with gently contoured crest
  const slab = deform(new T.IcosahedronGeometry(0.95, 2), (x, y, z) => {
    const f =
      1 +
      0.18 * Math.sin(x * 3.4 - z * 4.1) +
      0.1 * Math.cos(z * 5.5 + x * 2.2);
    const ty = y > 0 ? y * 0.34 : Math.max(-0.18, y * 0.28);
    return [x * f * 1.12, ty + 0.03 * Math.sin(x * 4.2 + z * 3.1), z * f * 0.92];
  });

  // 2: Sloped natural rock shelf / ledge (angled climb faces, zero vertical walls)
  const step = deform(new T.IcosahedronGeometry(0.84, 2), (x, y, z) => {
    const f = 1 + 0.16 * Math.sin(x * 4.6 + z * 2.9);
    const ridge = 0.04 * Math.cos(x * 5.1) + 0.03 * Math.sin(z * 4.3);
    const ty = y > 0.12 ? 0.16 + (y - 0.12) * 0.22 : y < -0.15 ? -0.2 : y * 0.72;
    return [x * f * 1.24, ty + ridge, z * f * 0.96];
  });

  // 3: Irregular rounded trail stone / cobble
  const cobble = deform(new T.IcosahedronGeometry(0.58, 1), (x, y, z) => {
    const f = 1 + 0.22 * Math.sin(x * 6.4 - z * 4.2);
    const ty = y > 0.16 ? 0.18 + (y - 0.16) * 0.48 : y < -0.2 ? -0.22 : y;
    return [x * f * 1.16, ty, z * f * 0.9];
  });

  // 4: Wide natural boundary boulder / sloped outcrop (NO tree-stump cylinders!)
  const outcrop = deform(new T.IcosahedronGeometry(0.88, 2), (x, y, z) => {
    const f =
      1 +
      0.22 * Math.sin(x * 3.8 + y * 4.1) +
      0.16 * Math.cos(z * 4.9 - x * 2.7);
    const taper = y > 0 ? 1 - y * 0.26 : 1.08;
    const ty = y < -0.26 ? -0.32 : y * 0.86;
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

export function createRockMaterial(wetUniform: { value: number }) {
  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: rockMaps.Diffuse,
    normalMap: rockMaps.nor_gl,
    normalScale: new T.Vector2(1.05, 1.05),
    roughnessMap: rockMaps.Rough,
    roughness: 0.9,
    aoMap: rockMaps.AO,
    aoMapIntensity: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.45,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.rockWet = wetUniform;
    shader.vertexShader =
      `varying vec3 vRockWorld;
       varying float vRockH;
       varying vec3 vRockN;\n` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         vRockH = clamp(position.y, 0.0, 1.0);
         vRockN = normalize(normal);
         vec4 rw = modelMatrix * vec4(position, 1.0);
         #ifdef USE_INSTANCING
           rw = modelMatrix * instanceMatrix * vec4(position, 1.0);
           vRockN = normalize(mat3(instanceMatrix) * normal);
         #endif
         vRockWorld = rw.xyz;`,
      );
    shader.fragmentShader =
      `varying vec3 vRockWorld;
       varying float vRockH;
       varying vec3 vRockN;
       uniform float rockWet;\n` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
           // Rich natural dark granite/earth stone tone (never chalky white)
           float macro = 0.78 + 0.22 * sin(vRockWorld.x * 0.39 + cos(vRockWorld.z * 0.34) * 1.5);
           float strata = 0.88 + 0.12 * sin(vRockWorld.y * 9.2 + vRockWorld.x * 0.75);
           vec3 stoneTone = vec3(0.49, 0.44, 0.38);
           vec3 soilBase = vec3(0.29, 0.24, 0.19);
           float dirtBlend = 1.0 - smoothstep(0.06, 0.44, vRockH);
           float mossPatch = smoothstep(0.55, 0.92, vRockN.y) * smoothstep(0.2, 0.75, sin(vRockWorld.x * 0.9 + vRockWorld.z * 1.1));
           vec3 col = diffuseColor.rgb * stoneTone * macro * strata;
           col = mix(col, col * 0.78 + soilBase * 0.35, dirtBlend * 0.72);
           col = mix(col, vec3(0.22, 0.27, 0.16), mossPatch * 0.26);
           diffuseColor.rgb = mix(col, col * 0.62, rockWet * 0.85);`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
           float wetGloss = rockWet * smoothstep(0.18, 0.88, vRockH) * 0.56;
           roughnessFactor = mix(clamp(roughnessFactor, 0.68, 0.98), 0.32, wetGloss);`,
        );
  };
  mat.customProgramCacheKey = () => "crawl-rock-pbr-v2";
  return mat;
}

/**
 * Generates dense, continuous, naturally climbable rock crawling gardens across:
 * 1) Dedicated Rock Crawling Annex (west of Test Yard, x=178..232, z=206..296)
 * 2) Five natural world rocky routes (Ridge Rocks, Quarry Ledges, Boulder Pass, Rocky Ford, Crown Steps)
 * Plus abundant visual-only rubble/gravel scatter for ground integration.
 */
export function generateRockSpecs(): {
  physical: RockSpec[];
  scatter: RockSpec[];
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
    const y = ground(x, z) - sink;
    const spec: RockSpec = { kind, x, y, z, sx, sy, sz, ry, rx, rz, solid };
    if (solid) physical.push(spec);
    else scatter.push(spec);
  };

  // --- A. DENSE ROCK CRAWLING ANNEX (x=178..232, z=206..296, y=23) ---

  // Lane 1 (x=190): Dense small/medium continuous rock carpet (full 5.2m width, zero empty strip!)
  for (let z = 285; z >= 216; z -= 1.85) {
    for (const laneOff of [-1.7, -0.55, 0.55, 1.7]) {
      const h = 0.14 + rng() * 0.15;
      const w = 0.72 + rng() * 0.42;
      place(
        rng() < 0.55 ? 3 : 1,
        190 + laneOff + (rng() - 0.5) * 0.45,
        z + (rng() - 0.5) * 0.7,
        w,
        h,
        w * (0.8 + rng() * 0.35),
        rng() * Math.PI * 2,
        h * 0.25,
      );
    }
    for (let p = 0; p < 5; p++) {
      place(
        3,
        190 + (rng() - 0.5) * 7.2,
        z + (rng() - 0.5) * 2.0,
        0.22 + rng() * 0.26,
        0.06 + rng() * 0.07,
        0.2 + rng() * 0.24,
        rng() * Math.PI * 2,
        0.025,
        0,
        0,
        false,
      );
    }
  }

  // Lane 2 (x=205): Dense alternating left/right articulation moguls + wide natural boulder squeeze
  let side = 1;
  for (let z = 286; z >= 250; z -= 2.3) {
    const h = 0.26 + rng() * 0.14;
    // Tall climbable boulder directly under alternating tire track (+/-0.92m)
    place(
      side > 0 ? 0 : 2,
      205 + side * 0.96,
      z,
      1.28 + rng() * 0.34,
      h,
      1.32 + rng() * 0.32,
      rng() * 0.8 - 0.4,
      h * 0.22,
    );
    // Low contrasting stone on opposite side so wheels drop cleanly between peaks
    place(
      3,
      205 - side * 0.98,
      z + 0.55,
      0.86,
      0.12 + rng() * 0.05,
      0.82,
      rng() * Math.PI,
      0.04,
    );
    // Center spine cobble to eliminate flat empty lane middle
    if (rng() < 0.7) {
      place(
        1,
        205 + (rng() - 0.5) * 0.45,
        z + 1.1,
        0.78,
        0.14 + rng() * 0.06,
        0.74,
        rng() * Math.PI,
        0.045,
      );
    }
    side = -side;
  }
  // Natural sloped boulder squeeze passage (clear width ~2.9m between wide boulders)
  for (const bz of [246, 240.5]) {
    place(4, 205 - 3.05, bz, 1.4, 1.35 + rng() * 0.4, 1.65, rng() * Math.PI, 0.32);
    place(4, 205 + 3.05, bz, 1.4, 1.4 + rng() * 0.4, 1.65, rng() * Math.PI, 0.32);
  }
  // Dense uneven rock garden continuing after squeeze
  for (let z = 236; z >= 216; z -= 2.15) {
    const s = z % 2 === 0 ? -1 : 1;
    const h = 0.24 + rng() * 0.14;
    place(0, 205 + s * 0.88, z, 1.24, h, 1.2, rng() * Math.PI, h * 0.24);
    place(3, 205 - s * 0.92, z + 0.5, 0.92, 0.15, 0.88, rng() * Math.PI, 0.05);
  }

  // Lane 3 (x=220): Dense technical rock steps, continuous boulder garden & +3.2m steep climb
  for (const [sz, sh] of [
    [287, 0.22],
    [283.5, 0.3],
    [279.8, 0.36],
  ] as const) {
    place(2, 220 - 0.9, sz, 2.25, sh, 2.1, 0.08, sh * 0.22);
    place(2, 220 + 0.9, sz + 0.35, 2.25, sh * 0.92, 2.05, -0.08, sh * 0.22);
  }
  // Continuous overlapping rock slabs & boulders straight up and down the steep climb mound
  for (let z = 276; z >= 218; z -= 2.25) {
    const dy = ground(220, z + 0.9) - ground(220, z - 0.9);
    const pitch = Math.atan2(dy, 1.8);
    const s = Math.floor(z) % 2 === 0 ? 1 : -1;
    const hA = 0.22 + rng() * 0.16;
    const hB = 0.18 + rng() * 0.14;
    place(
      rng() < 0.55 ? 0 : 1,
      220 + s * (0.65 + rng() * 0.6),
      z,
      1.3 + rng() * 0.55,
      hA,
      1.3 + rng() * 0.5,
      (rng() - 0.5) * 0.5,
      hA * 0.28,
      pitch * 0.72,
    );
    place(
      rng() < 0.5 ? 2 : 3,
      220 - s * (0.65 + rng() * 0.6),
      z + 0.55,
      1.1 + rng() * 0.45,
      hB,
      1.15 + rng() * 0.4,
      (rng() - 0.5) * 0.6,
      hB * 0.28,
      pitch * 0.72,
    );
  }

  // Natural wide boundary boulders along Annex perimeter (clear of west/south aprons)
  for (let z = 211; z <= 291; z += 8.5) {
    place(4, 179.5, z, 1.8, 1.35 + rng() * 0.75, 1.9, rng() * Math.PI, 0.42);
    if (z < 240 || z > 272) {
      place(4, 231, z, 1.7, 1.2 + rng() * 0.65, 1.8, rng() * Math.PI, 0.42);
    }
  }
  for (let x = 184; x <= 226; x += 8) {
    place(4, x, 207.5, 2.0, 1.15 + rng() * 0.55, 1.8, rng() * Math.PI, 0.38);
  }
  // Abundant visual-only gravel/stone scatter filling ground between boulders
  for (let i = 0; i < 320; i++) {
    place(
      3,
      181 + rng() * 48,
      209 + rng() * 82,
      0.16 + rng() * 0.32,
      0.045 + rng() * 0.08,
      0.16 + rng() * 0.28,
      rng() * Math.PI * 2,
      0.025,
      0,
      0,
      false,
    );
  }

  // --- B. FIVE DENSE NATURAL WORLD ROCKY ROUTES ---

  // 1. Ridge Rocks (east ridge road z=102..156, continuous staggered garden)
  for (let z = 102; z <= 156; z += 2.6) {
    const cx = roads(z)[2];
    const sideSign = Math.sin(z * 0.55) > 0 ? 1 : -1;
    const h = 0.2 + rng() * 0.18;
    place(
      rng() < 0.5 ? 0 : 1,
      cx + sideSign * (0.55 + rng() * 0.75),
      z,
      1.15 + rng() * 0.55,
      h,
      1.1 + rng() * 0.5,
      rng() * Math.PI,
      h * 0.28,
    );
    place(
      3,
      cx - sideSign * (0.75 + rng() * 0.65),
      z + 0.7,
      0.85 + rng() * 0.4,
      0.14 + rng() * 0.1,
      0.8 + rng() * 0.4,
      rng() * Math.PI,
      0.05,
    );
    if (Math.floor(z) % 5 === 0) {
      place(
        4,
        cx - sideSign * (3.3 + rng() * 0.7),
        z + (rng() - 0.5) * 1.4,
        1.5,
        0.9 + rng() * 0.55,
        1.5,
        rng() * Math.PI,
        0.35,
      );
    }
    for (let k = 0; k < 3; k++) {
      place(
        3,
        cx + (rng() - 0.5) * 4.8,
        z + (rng() - 0.5) * 2.4,
        0.2 + rng() * 0.25,
        0.06 + rng() * 0.06,
        0.2 + rng() * 0.22,
        rng() * Math.PI,
        0.02,
        0,
        0,
        false,
      );
    }
  }

  // 2. Quarry Ledges (x=-272..-232, z=-140..-114, dense stepped slabs)
  for (let i = 0; i < 18; i++) {
    const t = i / 17;
    const x = -270 + t * 38 + (rng() - 0.5) * 2.4;
    const z = -138 + t * 20 + (rng() - 0.5) * 2.4;
    const h = 0.18 + rng() * 0.2;
    place(
      i % 2 === 0 ? 2 : 1,
      x,
      z,
      1.35 + rng() * 0.75,
      h,
      1.25 + rng() * 0.6,
      rng() * Math.PI,
      h * 0.3,
    );
  }

  // 3. Boulder Pass (x=30..78, z=-94..-74, dense boulder field + natural squeeze)
  for (let i = 0; i < 20; i++) {
    const t = i / 19;
    const x = 30 + t * 48;
    const z = -88 + Math.sin(t * Math.PI) * 8 + (i % 2 ? 0.85 : -0.85);
    const h = 0.22 + rng() * 0.18;
    place(
      rng() < 0.6 ? 0 : 1,
      x,
      z,
      1.2 + rng() * 0.55,
      h,
      1.15 + rng() * 0.5,
      rng() * Math.PI,
      h * 0.28,
    );
  }
  place(4, 52, -84 - 3.1, 1.5, 1.35, 1.7, rng() * Math.PI, 0.38);
  place(4, 52, -84 + 3.1, 1.5, 1.45, 1.7, rng() * Math.PI, 0.38);

  // 4. Rocky Ford (dense submerged river cobbles & flat slabs across east ford x=110, z=-12..12)
  for (let z = -11; z <= 11; z += 1.9) {
    for (let k = 0; k < 2; k++) {
      const h = 0.16 + rng() * 0.14;
      place(
        rng() < 0.7 ? 1 : 3,
        110 + (k === 0 ? -0.9 : 0.9) + (rng() - 0.5) * 0.9,
        z + (rng() - 0.5) * 0.9,
        1.05 + rng() * 0.6,
        h,
        1.0 + rng() * 0.55,
        rng() * Math.PI,
        h * 0.38,
      );
    }
  }

  // 5. Crown Switchbacks exposed bedrock outcrops (x=-342..-298, z=-222..-186)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const x = -340 + t * 38 + (rng() - 0.5) * 2.4;
    const z = -220 + t * 32 + (rng() - 0.5) * 2.4;
    const near = nearest(x, z);
    if (near && near.dist > near.road.width + 1.5) continue;
    const h = 0.2 + rng() * 0.18;
    place(
      i % 3 === 0 ? 2 : 1,
      x,
      z,
      1.4 + rng() * 0.7,
      h,
      1.3 + rng() * 0.6,
      rng() * Math.PI,
      h * 0.32,
    );
  }

  return { physical, scatter };
}

export function rockSystem(
  scene: T.Scene,
  d: Drive,
  wetUniform: { value: number },
  geosData: ReturnType<typeof buildRockGeometries>,
) {
  const { geos, hullVerts } = geosData;
  const mat = createRockMaterial(wetUniform);
  const { physical, scatter } = generateRockSpecs();

  const meshes: T.InstancedMesh[] = [];
  const dummy = new T.Object3D();
  const color = new T.Color();
  const rng = random(4409);

  for (let k = 0; k < 5; k++) {
    const list = [...physical, ...scatter].filter((r) => r.kind === k);
    if (!list.length) continue;
    const im = new T.InstancedMesh(geos[k], mat, list.length);
    list.forEach((r, i) => {
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(r.rx ?? 0, r.ry, r.rz ?? 0, "YXZ");
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      const shade = 0.72 + rng() * 0.34;
      const warm = 0.94 + rng() * 0.1;
      color.setRGB(shade * warm, shade * 0.96, shade * 0.89);
      im.setColorAt(i, color);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.computeBoundingSphere();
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
      mat.dispose();
      for (const t of Object.values(rockMaps)) t.dispose();
    },
  };
}
