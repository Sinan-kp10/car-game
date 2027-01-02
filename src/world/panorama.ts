import type { VegetationAssets } from "../rendering/vegetation";
import * as T from "three";
import { random, clamp } from "./map.ts";
import { highlandSummit } from "./network.ts";

// Fast deterministic 2D value noise + ridged FBM for natural Western Ghats escarpments.
function hash2(ix: number, iz: number) {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function noise2(x: number, z: number) {
  const ix = Math.floor(x),
    iz = Math.floor(z);
  const fx = x - ix,
    fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx),
    uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz),
    b = hash2(ix + 1, iz),
    c = hash2(ix, iz + 1),
    d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
function fbm(x: number, z: number, octaves = 4) {
  let v = 0,
    amp = 0.5,
    freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise2(x * freq, z * freq);
    freq *= 2.07;
    amp *= 0.48;
  }
  return v;
}
function ridged(x: number, z: number) {
  const n = fbm(x, z, 4) * 2 - 1;
  return 1 - Math.abs(n);
}

// Shared height function for the broad scenic valley floor north of Highland Pass
// so village buildings, roads, trees, and lights sit perfectly flush on the ground.
export function valleyFloorY(x: number, z: number) {
  const vx = (x - 180) / 360;
  const vz = (z - (highlandSummit.z - 560)) / 240;
  const basin = clamp(Math.hypot(vx, vz), 0, 1);
  const rolling = (fbm(x * 0.0022, z * 0.0022, 3) - 0.5) * 28;
  return 56 + rolling * (0.28 + 0.72 * basin) + basin * basin * 38;
}

/**
 * Builds the unreachable Western Ghats panoramic landscape & distant valley village.
 * Pure low-poly instanced scenery: ZERO physics colliders, ZERO NPCs, ZERO dynamic lights.
 */
export function buildPanorama(scene: T.Scene, vegetation: VegetationAssets) {
  const group = new T.Group();
  const rng = random(71829);
  const resources: (T.BufferGeometry | T.Material)[] = [];

  const ghatsMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    flatShading: false,
  });
  resources.push(ghatsMat);

  // Build layered Western Ghats mountain amphitheater sweeping east -> north -> west
  const sz = highlandSummit.z;
  const layers: {
    w: number;
    d: number;
    segX: number;
    segZ: number;
    cx: number;
    cz: number;
    base: number;
    amp: number;
    scale: number;
    tint: [number, number, number];
    isBasin?: boolean;
  }[] = [
    // Deep valley basin directly below the summit cliff (laps under mountain skirt so zero seam!)
    {
      w: 3600,
      d: 1650,
      segX: 64,
      segZ: 32,
      cx: 180,
      cz: sz - 620,
      base: 46,
      amp: 110,
      scale: 0.0022,
      tint: [0.98, 1.0, 0.94],
      isBasin: true,
    },
    // Mid-distance Western Ghats ridges & spurs (1.3 - 2.3 km out)
    {
      w: 4400,
      d: 1600,
      segX: 72,
      segZ: 28,
      cx: 180,
      cz: sz - 1550,
      base: 75,
      amp: 410,
      scale: 0.0014,
      tint: [0.84, 0.92, 0.88],
    },
    // Far sweeping misty alpine range (2.4 - 3.6 km out)
    {
      w: 6200,
      d: 1800,
      segX: 72,
      segZ: 24,
      cx: 180,
      cz: sz - 2750,
      base: 130,
      amp: 560,
      scale: 0.00095,
      tint: [0.74, 0.85, 0.86],
    },
  ];

  const cForest = new T.Color(0x27442a);
  const cMid = new T.Color(0x375637);
  const cCliff = new T.Color(0x524c42);
  const cRidge = new T.Color(0x4b645c);
  const tmp = new T.Color();

  for (const L of layers) {
    const geo = new T.PlaneGeometry(L.w, L.d, L.segX, L.segZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as T.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i),
        lz = pos.getZ(i);
      const wx = L.cx + lx,
        wz = L.cz + lz;
      let y: number;
      if (L.isBasin) {
        // Keep central valley bowl low & flat for the village, sweep flanks upward into hills
        const sideWall = Math.max(0, Math.abs(wx - 180) - 420) * 0.28;
        y = valleyFloorY(wx, wz) + sideWall * (0.65 + 0.5 * ridged(wx * 0.003, wz * 0.003));
      } else {
        const edgeFade = Math.sin(clamp((lz / L.d + 0.5), 0, 1) * Math.PI);
        const r = ridged(wx * L.scale, wz * L.scale);
        const mesa = clamp(fbm(wx * L.scale * 1.9, wz * L.scale * 1.9, 3), 0, 1);
        y = L.base + (r * r * 0.72 + mesa * 0.28) * L.amp * (0.45 + 0.55 * edgeFade);
        // Natural Western Ghats western/eastern framing flanks
        y += Math.max(0, Math.abs(wx - 180) - 900) * 0.09;
      }
      pos.setY(i, y);
    }

    geo.computeVertexNormals();
    const norm = geo.attributes.normal as T.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = norm.getY(i);
      const hFrac = clamp((y - 60) / 420, 0, 1);
      const cliff = clamp((0.86 - ny) / 0.34, 0, 1);
      tmp.copy(cForest).lerp(cMid, clamp(hFrac * 1.6, 0, 1));
      if (hFrac > 0.55) tmp.lerp(cRidge, (hFrac - 0.55) * 1.3);
      tmp.lerp(cCliff, cliff * 0.85);
      cols[i * 3] = tmp.r * L.tint[0];
      cols[i * 3 + 1] = tmp.g * L.tint[1];
      cols[i * 3 + 2] = tmp.b * L.tint[2];
    }
    geo.setAttribute("color", new T.BufferAttribute(cols, 3));
    const mesh = new T.Mesh(geo, ghatsMat);
    mesh.position.set(L.cx, 0, L.cz);
    group.add(mesh);
    resources.push(geo);
  }

  // --- Scenic Distant Winding Valley Road (scenery ribbon, no collider) ---
  const roadMat = new T.MeshStandardMaterial({
    color: 0x7a6a54,
    roughness: 0.95,
  });
  resources.push(roadMat);
  const roadSegs = 48;
  const roadVerts: number[] = [];
  const roadIdx: number[] = [];
  for (let i = 0; i <= roadSegs; i++) {
    const t = i / roadSegs;
    const rx = -380 + t * 1120;
    const rz = sz - 560 + Math.sin(t * Math.PI * 2.2) * 95 + Math.cos(t * 5) * 28;
    const ry = valleyFloorY(rx, rz) + 1.1;
    const rw = 9.5;
    roadVerts.push(rx, ry, rz - rw, rx, ry, rz + rw);
    if (i < roadSegs) {
      const k = i * 2;
      roadIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const roadGeo = new T.BufferGeometry();
  roadGeo.setAttribute("position", new T.Float32BufferAttribute(roadVerts, 3));
  roadGeo.setIndex(roadIdx);
  roadGeo.computeVertexNormals();
  const roadMesh = new T.Mesh(roadGeo, roadMat);
  group.add(roadMesh);
  resources.push(roadGeo);

  // --- Distant Scenic Valley Village (GPU-instanced, zero physics/NPCs/traffic) ---
  const villageCx = 180;
  const villageCz = sz - 560;
  const buildings: {
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    d: number;
    ry: number;
    civic?: boolean;
  }[] = [];

  for (let i = 0; i < 128; i++) {
    const ring = Math.sqrt(rng()) * 175;
    const ang = rng() * Math.PI * 2;
    const bx = villageCx + Math.cos(ang) * ring * 1.35;
    const bz = villageCz + Math.sin(ang) * ring * 0.85;
    const civic = i < 7;
    const w = civic ? 18 + rng() * 14 : 7.5 + rng() * 6.5;
    const d = civic ? 14 + rng() * 12 : 6.5 + rng() * 5.5;
    const h = civic ? 10 + rng() * 8 : 5 + rng() * 4.5;
    const by = valleyFloorY(bx, bz);
    buildings.push({ x: bx, y: by, z: bz, w, h, d, ry: rng() * Math.PI, civic });
  }
  // Hillside temple/landmark tower overlooking village square
  const towerX = villageCx + 36,
    towerZ = villageCz - 42;
  const towerY = valleyFloorY(towerX, towerZ);

  const wallGeo = new T.BoxGeometry(1, 1, 1);
  const wallMat = new T.MeshStandardMaterial({ roughness: 0.9 });
  const roofGeo = new T.ConeGeometry(0.76, 0.72, 4);
  roofGeo.rotateY(Math.PI / 4);
  const roofMat = new T.MeshStandardMaterial({ roughness: 0.88 });
  const walls = new T.InstancedMesh(wallGeo, wallMat, buildings.length + 1);
  const roofs = new T.InstancedMesh(roofGeo, roofMat, buildings.length + 1);
  const dummy = new T.Object3D();
  const c = new T.Color();
  const wallPalette = [0xdfd5c2, 0xe6d4b3, 0xd4c9b8, 0xcabca6, 0xe8e0d2];
  const roofPalette = [0x9f4931, 0x874331, 0x6f4e3c, 0x4b5358, 0xad5836];

  buildings.forEach((b, i) => {
    dummy.position.set(b.x, b.y + b.h * 0.5, b.z);
    dummy.rotation.set(0, b.ry, 0);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    walls.setMatrixAt(i, dummy.matrix);
    walls.setColorAt(i, c.setHex(wallPalette[i % wallPalette.length]));

    dummy.position.set(b.x, b.y + b.h + b.h * 0.24, b.z);
    dummy.scale.set(b.w * 1.12, b.h * 0.7, b.d * 1.12);
    dummy.updateMatrix();
    roofs.setMatrixAt(i, dummy.matrix);
    roofs.setColorAt(i, c.setHex(roofPalette[i % roofPalette.length]));
  });
  // Village landmark spire/tower
  dummy.position.set(towerX, towerY + 13, towerZ);
  dummy.rotation.set(0, 0.2, 0);
  dummy.scale.set(9, 26, 9);
  dummy.updateMatrix();
  walls.setMatrixAt(buildings.length, dummy.matrix);
  walls.setColorAt(buildings.length, c.setHex(0xe8dec5));
  dummy.position.set(towerX, towerY + 30.5, towerZ);
  dummy.scale.set(11, 12, 11);
  dummy.updateMatrix();
  roofs.setMatrixAt(buildings.length, dummy.matrix);
  roofs.setColorAt(buildings.length, c.setHex(0xb8662e));
  walls.computeBoundingSphere();
  roofs.computeBoundingSphere();
  resources.push(wallGeo, wallMat, roofGeo, roofMat);

  // The unreachable valley reuses the GLB's lowest LOD in spatial batches.
  const treeMaterial = vegetation.createDistantTreeMaterial();
  const forest = new T.Group(), cells = new Map<string, { variant: number; matrices: T.Matrix4[] }>();
  for (let i = 0; i < 260; i++) {
    const r = 45 + rng() * 340, angle = rng() * Math.PI * 2;
    const x = villageCx + Math.cos(angle) * r * 1.5, z = villageCz + Math.sin(angle) * r * .9;
    const variant = 4 + i % 8, key = Math.floor(x / 192) + "/" + Math.floor(z / 192) + "/" + variant;
    if (!cells.has(key)) cells.set(key, { variant, matrices: [] });
    dummy.position.set(x, valleyFloorY(x, z), z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0); dummy.scale.setScalar(10 + rng() * 9);
    dummy.updateMatrix(); cells.get(key)!.matrices.push(dummy.matrix.clone());
  }
  for (const { variant, matrices } of cells.values()) {
    const trees = new T.InstancedMesh(vegetation.trees[variant][2], treeMaterial, matrices.length);
    trees.name = "GLB distant grove";
    matrices.forEach((m, i) => trees.setMatrixAt(i, m));
    trees.computeBoundingSphere(); forest.add(trees);
  }
  resources.push(treeMaterial);

  // Subtle warm emissive village lights for dusk/night (ZERO dynamic point lights!)
  const lightGeo = new T.BoxGeometry(2.6, 2.6, 2.6);
  const lightMat = new T.MeshBasicMaterial({
    color: 0xffc670,
    transparent: true,
    opacity: 0,
    fog: false,
  });
  const lights = new T.InstancedMesh(lightGeo, lightMat, 96);
  for (let i = 0; i < 96; i++) {
    const b = buildings[i % buildings.length];
    dummy.position.set(
      b.x + (rng() - 0.5) * b.w * 0.6,
      b.y + b.h * 0.65 + 1.5,
      b.z + (rng() - 0.5) * b.d * 0.6,
    );
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(0.8 + rng() * 0.85);
    dummy.updateMatrix();
    lights.setMatrixAt(i, dummy.matrix);
  }
  lights.computeBoundingSphere();
  resources.push(lightGeo, lightMat);

  // Group distant village detail for distance-based LOD visibility.
  const villageGroup = new T.Group();
  villageGroup.add(walls, roofs, forest, lights);
  group.add(villageGroup);
  scene.add(group);

  return {
    update(night: number, p?: T.Vector3) {
      // Lightweight distance-based LOD: full panorama activates as player approaches Highland Pass,
      // village meshes engage early before summit so zero pop-in occurs.
      const pz = p ? p.z : highlandSummit.z;
      group.visible = pz < -200;
      villageGroup.visible = pz < -480;
      lightMat.opacity = clamp((night - 0.28) * 1.4, 0, 0.92);
      lights.visible = villageGroup.visible && lightMat.opacity > 0.02;
    },
    dispose() {
      scene.remove(group);
      forest.traverse(o => { if (o instanceof T.InstancedMesh) o.dispose(); });
      for (const r of resources) r.dispose();
    },
  };
}
