import { treeCount } from "./tree-pack";
import { inMap, selectedMap, accessible, routeMaps } from "./expeditions.ts";
import { envPbrMaps, materialDetail, surfaceNoise, texturedDetail } from "../rendering/surfaces";
import { waterSurface, type WaterEnv } from "../rendering/water";
import type { StreamView, WorldStream } from "../rendering/streaming";
import { highlandSummit } from "./network.ts";
import { structures } from "./structures.ts";
import type { buildPanorama as BuildPanoramaFn } from "./panorama";
import { basinGeometry } from "../rendering/water-basin";
import { driveableLakes, inWaterNetworkCorridor } from "./water-network";
import { uploadHeightfieldsWasm, buildTerrainChunkWasm } from "../wasm/core";
import { TerrainWorkerPool } from "../wasm/worker-pool";

import type { VegetationAssets } from "../rendering/vegetation";
import { populate, grassChunk } from "./obstacles.ts";
import * as T from "three";

import {
  pools,
  mountainRows,
  size,
  n,
  step,
  ground,
  materials,
  random,
  route,
  roads,
  smooth,
} from "./map";
import type { Drive } from "../vehicle/drive";
import { batch } from "../vehicle/suv";
const V = T.Vector3;
export function landscape(
  scene: T.Scene,
  d: Drive,
  earth: T.Texture,
  vegetation: VegetationAssets,
  stream: WorldStream,
  rockGeo: T.BufferGeometry,
  rockMat: T.Material,
  buildPanorama?: typeof BuildPanoramaFn,
) {
  function addStatic(object: T.Object3D) {
    scene.add(object);
    object.updateMatrixWorld(true);
    object.traverse(child => {
      child.matrixAutoUpdate = false;
      child.matrixWorldAutoUpdate = false;
    });
  }
  earth.colorSpace = T.SRGBColorSpace;
  const biome = selectedMap?.biome ?? routeMaps[0].biome;
  vegetation.setBiome(biome.foliageTint);
  const rDiff = envPbrMaps["rock-Diffuse"];
  const rNorm = envPbrMaps["rock-nor_gl"];
  const terrainWet = { value: 0 };
  const terrain = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.89,
    metalness: 0.0,
    flatShading: false,
  });
  terrain.onBeforeCompile = (s) => {
    s.uniforms.terrainWet = terrainWet;
    s.uniforms.cliffDetail = materialDetail;
    s.uniforms.atlas = { value: earth };
    s.uniforms.cliffAlbedo = { value: rDiff ?? earth };
    s.uniforms.cliffNormal = { value: rNorm ?? earth };
    s.vertexShader =
      "attribute float sand;varying float sandy;attribute float rut; varying float track; varying vec3 point; varying vec3 vWorldNorm;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n point=position; track=rut;sandy=sand; vWorldNorm=normalize(mat3(modelMatrix)*objectNormal);",
      );
    s.fragmentShader =
      surfaceNoise +
      `uniform sampler2D cliffAlbedo,cliffNormal;
      uniform float cliffDetail;
      vec3 cliffSample(vec2 p, vec2 dx, vec2 dy){
        vec2 warp=vec2(surfaceNoise(p*.13),surfaceNoise(p*.13+27.))*1.7;
        vec3 primary=textureGrad(cliffAlbedo,p+warp,dx,dy).rgb;
        if(cliffDetail<.7) return primary;
        float blend=smoothstep(.2,.8,surfaceNoise(p*.21));
        mat2 rotation=mat2(.8,-.6,.6,.8)*.73;
        return mix(primary,
          textureGrad(cliffAlbedo,rotation*p+warp+13.7,rotation*dx,rotation*dy).rgb,blend);
      }
      uniform float terrainWet; varying float sandy; uniform sampler2D atlas; varying float track; varying vec3 point; varying vec3 vWorldNorm;\n` +
      s.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
 vec2 p=point.xz+point.y*vec2(.19,.31);
 vec2 uv=.012+.476*abs(fract(p*.103)*2.-1.);
 vec2 pr=mat2(.8,-.6,.6,.8)*p*.047+vec2(17.3,9.1);
 vec2 uv2=.012+.476*abs(fract(pr)*2.-1.);
 float bMix=surfaceNoise(p*.062);
 vec3 dirt=mix(texture2D(atlas,uv+vec2(0,.5)).rgb,texture2D(atlas,uv2+vec2(0,.5)).rgb,bMix*.45);
 vec3 moss=mix(texture2D(atlas,uv+.5).rgb,texture2D(atlas,uv2+.5).rgb,bMix*.4)*mix(vec3(.62,.78,.43),vec3(.98,.91,.57),surfaceNoise(p*.018));
 vec3 mud=mix(texture2D(atlas,uv).rgb,texture2D(atlas,uv2).rgb,bMix*.35)*vec3(.74,.62,.52);
 // World-space triplanar rock sampling prevents vertical stretching on steep mountain cliffs.
 vec3 tw=vWorldNorm*vWorldNorm;
 tw*=tw;
 tw/=max(tw.x+tw.y+tw.z,.0001);
 float cliffMask=1.-smoothstep(.48,.82,abs(vWorldNorm.y));
 float rockAmt=clamp(max(vColor.z,cliffMask),0.,1.);
 vec3 rock=vec3(0.);
 vec3 cliffPoint=point*.11, cliffDx=dFdx(cliffPoint), cliffDy=dFdy(cliffPoint);
 if(rockAmt>0.) {
   // Ignore negligible axes and renormalize the remaining projection weights.
   // Explicit gradients keep mip selection stable across the branch boundary.
   vec3 weights=tw*smoothstep(vec3(.003),vec3(.015),tw);
   if(weights.x>0.) rock+=cliffSample(cliffPoint.zy,cliffDx.zy,cliffDy.zy)*weights.x;
   if(weights.y>0.) rock+=cliffSample(cliffPoint.xz,cliffDx.xz,cliffDy.xz)*weights.y;
   if(weights.z>0.) rock+=cliffSample(cliffPoint.xy,cliffDx.xy,cliffDy.xy)*weights.z;
   float strata=surfaceNoise(vec2(point.x*.016+point.z*.012,point.y*.075));
   rock*=mix(vec3(.48,.44,.37),vec3(.85,.80,.70),strata)/max(dot(weights,vec3(1.)),.0001);
 }
 float g=smoothstep(.12,.86,vColor.x+(dirt.r-.25)*.74)*(1.-cliffMask*.85);
 dirt=mix(dirt,dirt*vec3(1.65,2.21,2.41),sandy);
 float stripe=smoothstep(.17,.52,abs(track-.96+.053*sin(point.z*2.))+(dirt.g-.2)*.45);
 dirt*=.68+.46*stripe;
 float mudRough=smoothstep(.25,.85,vColor.y);
 vec3 base=mix(mix(dirt,mud,vColor.y),moss,g);
 // Replace diffuseColor directly: vColor carries RGB splat weights, never albedo.
 diffuseColor.rgb=mix(base,rock,rockAmt)*(.82+.23*surfaceNoise(p*.21));
 diffuseColor.rgb*=mix(1.,.72+.28*sin(p.x*1.9+p.y*2.3),mudRough*.35);
 diffuseColor.rgb*=1.-terrainWet*.22;
 `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          roughnessFactor=mix(mix(.86,.97,g),.62,mudRough)*(1.-terrainWet*.25);
          roughnessFactor=mix(roughnessFactor,.84-terrainWet*.32,rockAmt);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
 vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
 float h=diffuseColor.g*.038;
 normal=normalize(normal+(cross(dy,normal)*dFdx(h)+cross(normal,dx)*dFdy(h))/max(.00001,length(cross(dx,dy))));
 float cliffNormalFade=cliffDetail<.7 ? 1.-smoothstep(70.,145.,length(vViewPosition)) : 1.;
 if(cliffMask>.1 && cliffNormalFade>0.){
   vec3 nx=textureGrad(cliffNormal,cliffPoint.zy,cliffDx.zy,cliffDy.zy).xyz*2.-1.;
   vec3 ny=textureGrad(cliffNormal,cliffPoint.xz,cliffDx.xz,cliffDy.xz).xyz*2.-1.;
   vec3 nz=textureGrad(cliffNormal,cliffPoint.xy,cliffDx.xy,cliffDy.xy).xyz*2.-1.;
   vec3 wn=normalize(vec3(nx.z*sign(vWorldNorm.x),nx.y,nx.x)*tw.x+
     vec3(ny.x,ny.z*sign(vWorldNorm.y),ny.y)*tw.y+
     vec3(nz.x,nz.y,nz.z*sign(vWorldNorm.z))*tw.z);
   normal=normalize(mix(normal,mat3(viewMatrix)*wn,cliffMask*.45*cliffNormalFade));
 }
 `,
        );
  };
  texturedDetail(terrain, "ground", 0.65, 3.2);
  const chunks: T.Mesh[] = [];
  const overview: { id: number; detail?: T.Mesh }[] = [];
  const B = 40;
  const tileIncluded = (x: number, z: number) => inMap((x + B / 2) * step - size / 2, (z + B / 2) * step - size / 2, 128);
  let tileCount = 0;
  for (let x = 0; x < n; x += B)
    for (let z = -mountainRows; z < n; z += B)
      if (tileIncluded(x, z)) tileCount++;
  const farTerrain = new T.BatchedMesh(
    tileCount,
    tileCount * 121,
    tileCount * 600,
    terrain,
  );
  farTerrain.receiveShadow = true;
  addStatic(farTerrain);
  const ids = [1, 2, 4].map((stride) => {
    const a = [];
    for (let i = 0; i < B; i += stride)
      for (let j = 0; j < B; j += stride) {
        const p = i * (B + 1) + j,
          b = p + stride,
          c = p + stride * (B + 1);
        // Use all edge samples where adjacent chunks may choose a different detail level.
        if (
          stride > 1 &&
          (i === 0 || j === 0 || i + stride === B || j + stride === B)
        ) {
          const center = p + ((B + 2) * stride) / 2;
          const edge = (x: number, y: number, outer: boolean) => {
            const count = outer ? stride : 1;
            for (let k = 0; k < count; k++)
              a.push(
                center,
                x + ((y - x) * k) / count,
                x + ((y - x) * (k + 1)) / count,
              );
          };
          edge(p, b, i === 0);
          edge(b, c + stride, j + stride === B);
          edge(c + stride, c, i + stride === B);
          edge(c, p, j === 0);
        } else a.push(p, b, c, b, c + stride, c);
      }
    return new T.Uint16BufferAttribute(a, 1);
  });
  const chunkSide = B + 1;
  const chunkVCount = chunkSide * chunkSide;
  const chunkMats = new Float32Array(chunkVCount * 3);
  function sampleChunkMaterials(
    xOff: number,
    zOff: number,
    mats: Float32Array,
    sand: Float32Array,
    tracks: Float32Array,
  ) {
    let o = 0;
    for (let i = 0; i <= B; i++)
      for (let j = 0; j <= B; j++) {
        const m = materials((xOff + i) * step - size / 2, (zOff + j) * step - size / 2);
        const idx = i * chunkSide + j;
        sand[idx] = m.sand;
        tracks[idx] = m.d;
        mats[o++] = m.grass;
        mats[o++] = m.mud;
        mats[o++] = m.stone;
      }
  }
  uploadHeightfieldsWasm(d.heights, d.mountainHeights, n, mountainRows, size, step);
  const workerPool = new TerrainWorkerPool(
    d.heights,
    d.mountainHeights,
    ids[0].array as Uint16Array,
    n,
    mountainRows,
    size,
    step,
  );
  const terrainJobs: {
    key: string;
    cx: number;
    cz: number;
    X: number;
    Z: number;
    built: boolean;
    bounds: T.Sphere;
  }[] = [];
  for (let X = 0; X < n; X += B)
    for (let Z = -mountainRows; Z < n; Z += B) {
      if (!tileIncluded(X, Z)) continue;
      const sample = (i: number, j: number) =>
        Z < 0
          ? d.mountainHeights[i * (mountainRows + 1) + j + mountainRows]
          : d.heights[i * (n + 1) + j];
      // Permanent coarse coverage prevents empty valleys beyond the detailed stream.
      const coarse = new T.BufferGeometry(),
        cp: number[] = [],
        cc: number[] = [],
        ci: number[] = [],
        ct: number[] = [];
      for (let i = 0; i <= 10; i++)
        for (let j = 0; j <= 10; j++) {
          const x = (X + i * 4) * step - size / 2,
            z = (Z + j * 4) * step - size / 2;
          const h = sample(X + i * 4, Z + j * 4),
            m = materials(x, z);
          cp.push(x, h, z);
          cc.push(
            m.grass * (Z < 0 ? 1 - smooth(h, 240, 390) * 0.65 : 1),
            m.mud,
            Math.max(m.stone, smooth(h, 210, 370) * 0.78 * (Z < 0 ? m.grass : 1)),
          );
          ct.push(m.d);
          if (i < 10 && j < 10) {
            const k = i * 11 + j;
            ci.push(k, k + 1, k + 11, k + 1, k + 12, k + 11);
          }
        }
      coarse.setAttribute("position", new T.Float32BufferAttribute(cp, 3));
      coarse.setAttribute("color", new T.Float32BufferAttribute(cc, 3));
      coarse.setAttribute("rut", new T.Float32BufferAttribute(ct, 1));
      coarse.setAttribute(
        "sand",
        new T.Float32BufferAttribute(new Float32Array(ct.length), 1),
      );
      coarse.setIndex(ci);
      coarse.computeVertexNormals();
      coarse.computeBoundingSphere();
      const distantTile = {
        id: farTerrain.addInstance(farTerrain.addGeometry(coarse)),
        detail: undefined as T.Mesh | undefined,
      };
      coarse.dispose();
      overview.push(distantTile);
      const chunkKey = `${X},${Z}`;
      const chunkCx = (X + B / 2) * step - size / 2;
      const chunkCz = (Z + B / 2) * step - size / 2;
      const bounds = coarse.boundingSphere!.clone();
      const jobEntry = { key: chunkKey, cx: chunkCx, cz: chunkCz, X, Z, built: false, bounds };
      terrainJobs.push(jobEntry);
      stream.add(chunkCx, chunkCz, () => {
          jobEntry.built = true;
          const geo = new T.BufferGeometry();
          const side = B + 1;
          const vcount = side * side;
          const prefetched = workerPool.take(chunkKey);
          let sand: Float32Array;
          let tracks: Float32Array;
          let built: ReturnType<typeof buildTerrainChunkWasm> = prefetched;
          if (prefetched) {
            sand = prefetched.sand;
            tracks = prefetched.tracks;
          } else {
            sand = new Float32Array(vcount);
            tracks = new Float32Array(vcount);
            sampleChunkMaterials(X, Z, chunkMats, sand, tracks);
            built = buildTerrainChunkWasm(
              X,
              Z,
              Z < 0,
              B,
              chunkMats,
              ids[0].array as Uint16Array,
            );
          }
          if (built) {
            geo.setAttribute("sand", new T.BufferAttribute(sand, 1));
            geo.setAttribute("rut", new T.BufferAttribute(tracks, 1));
            geo.setAttribute("position", new T.BufferAttribute(built.positions, 3));
            geo.setAttribute("color", new T.BufferAttribute(built.colors, 3));
            geo.setAttribute("normal", new T.BufferAttribute(built.normals, 3));
            geo.setIndex(ids[0].clone().setUsage(T.DynamicDrawUsage));
            geo.boundingSphere = new T.Sphere(
              new V(built.sphere[0], built.sphere[1], built.sphere[2]),
              built.sphere[3],
            );
          } else {
            const mats = chunkMats;
            const pos = new Float32Array(vcount * 3);
            const colors = new Float32Array(vcount * 3);
            const height = (i: number, j: number) =>
              Z < 0
                ? d.mountainHeights[i * (mountainRows + 1) + j + mountainRows]
                : d.heights[i * (n + 1) + j];
            let k = 0;
            for (let i = 0; i <= B; i++)
              for (let j = 0; j <= B; j++) {
                const x = (X + i) * step - size / 2,
                  z = (Z + j) * step - size / 2,
                  h = height(X + i, Z + j);
                const slope =
                  Math.hypot(
                    height(X + i + (X + i < n ? 1 : -1), Z + j) - h,
                    height(X + i, Z + j + (Z + j < (Z < 0 ? 0 : n) ? 1 : -1)) -
                      h,
                  ) / step;
                pos[k] = x;
                pos[k + 1] = h;
                pos[k + 2] = z;
                const mg = mats[k], mm = mats[k + 1], ms = mats[k + 2];
                colors[k] = mg * (Z < 0 ? 1 - smooth(h, 240, 390) * 0.65 : 1);
                colors[k + 1] = mm;
                colors[k + 2] = Math.max(
                  ms,
                  smooth(slope, 0.36, 0.8),
                  smooth(h, 210, 370) * 0.78 * (Z < 0 ? mg : 1),
                );
                k += 3;
              }
            geo.setAttribute("sand", new T.BufferAttribute(sand, 1));
            geo.setAttribute("rut", new T.BufferAttribute(tracks, 1));
            geo.setAttribute("position", new T.BufferAttribute(pos, 3));
            geo.setAttribute("color", new T.BufferAttribute(colors, 3));
            geo.setIndex(ids[0].clone().setUsage(T.DynamicDrawUsage));
            geo.computeVertexNormals();
            geo.computeBoundingSphere();
          }
          const mesh = new T.Mesh(geo, terrain);
          mesh.userData.waterBank = pools.some(([x,z]) =>
            x > X*step-size/2-5 && x < (X+B)*step-size/2+5 &&
            z > Z*step-size/2-7 && z < (Z+B)*step-size/2+7) ||
            (Z*step-size/2 < 32 && (Z+B)*step-size/2 > -32);
          mesh.receiveShadow = true;
          mesh.userData.lod = mesh.userData.waterBank ? 0 : 2;
          if (mesh.userData.lod === 2) {
            (geo.getIndex()!.array as Uint16Array).set(ids[2].array);
            geo.setDrawRange(0, ids[2].count);
          }
          addStatic(mesh);
          chunks.push(mesh);
          distantTile.detail = mesh;
          return () => {
            jobEntry.built = false;
            scene.remove(mesh);
            const idx = chunks.indexOf(mesh);
            if (idx >= 0) chunks.splice(idx, 1);
            if (distantTile.detail === mesh) distantTile.detail = undefined;
            geo.dispose();
          };
        }, undefined, bounds);
    }
  const seed = random(),
    props = new T.Group();
  const wood = new T.MeshStandardMaterial({ color: 0x75492a }),
    posts = new T.MeshStandardMaterial({ color: 0x473122 });
  function plank(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    m = wood,
  ) {
    const o = new T.Mesh(new T.BoxGeometry(w, h, l), m);
    o.position.set(x, y, z);
    props.add(o);
    return o;
  }
  for (let i = 0; i < 60; i++)
    plank(
      0,
      1.54,
      -8.85 + i * 0.3,
      5.32,
      0.26,
      0.289,
      seed() > 0.28 ? wood : posts,
    );
  for (const s of [-1, 1]) {
    for (let i = -8; i <= 8; i += 2)
      plank(s * 2.54, 1, i, 0.21, 3, 0.21, posts);
    plank(s * 2.54, 2.46, 0, 0.17, 0.12, 18);
  }
  // Natural wooden timber arch spanning Highland Approach entrance (grounded per post).
  {
    const ax = -280,
      az = -410,
      span = 5.4;
    const lx = ax - span,
      rx = ax + span;
    const yL = ground(lx, az),
      yR = ground(rx, az);
    const bot = Math.min(yL, yR) - 3.5;
    const top = Math.max(yL, yR) + 5.1;
    const postH = top - bot;
    plank(lx, (bot + top) * 0.5, az, 0.42, postH, 0.42, posts);
    plank(rx, (bot + top) * 0.5, az, 0.42, postH, 0.42, posts);
    plank(ax, top + 0.25, az, span * 2 + 1.4, 0.52, 0.52, wood);
    // Overhead plaque
    plank(ax, top - 0.55, az, 6.2, 1.38, 0.22, posts);
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#5c3f26";
    ctx.fillRect(0, 0, 1024, 256);
    ctx.strokeStyle = "#704d31";
    for (let i = 0; i < 30; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * 9);
      ctx.lineTo(1024, i * 9 + 3);
      ctx.stroke();
    }
    ctx.textAlign = "center";
    ctx.fillStyle = "#f3e6c2";
    ctx.font = "bold 46px sans-serif";
    ctx.fillText("WELCOME TO HIGHLAND PASS", 512, 108);
    ctx.font = "28px sans-serif";
    ctx.fillText("SUMMIT VIEWPOINT AHEAD", 512, 178);
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    const archLabel = new T.Mesh(
      new T.PlaneGeometry(5.95, 1.24),
      new T.MeshStandardMaterial({
        map: tex,
        roughness: 0.86,
        side: T.DoubleSide,
      }),
    );
    archLabel.position.set(ax, top - 0.55, az + 0.12);
    props.add(archLabel);
    const backLabel = archLabel.clone();
    backLabel.position.z = az - 0.12;
    backLabel.rotation.y = Math.PI;
    props.add(backLabel);
  }
  // Summit viewpoint identification & clean directional marker (zero driving instruction hints).
  for (const [x, z, title, subtitle] of [
    [-187, -526, "HIGHLAND PASS  →", "SUMMIT TRAIL"],
    [
      highlandSummit.x,
      highlandSummit.z - 12,
      "HIGHLAND VIEWPOINT",
      `ELEV. ${Math.round(highlandSummit.y)} m`,
    ],
  ] as const) {
    const yL = ground(x - 2.4, z),
      yR = ground(x + 2.4, z);
    const bot = Math.min(yL, yR) - 2.4;
    const boardY = Math.max(yL, yR) + 2.45;
    const postTop = boardY + 0.72;
    for (const side of [-1, 1])
      plank(
        x + side * 2.4,
        (bot + postTop) * 0.5,
        z,
        0.22,
        postTop - bot,
        0.22,
        posts,
      );
    plank(x, boardY, z, 5.5, 1.35, 0.2);
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#65462c";
    ctx.fillRect(0, 0, 1024, 256);
    ctx.strokeStyle = "#765137";
    for (let i = 0; i < 30; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * 9);
      ctx.lineTo(1024, i * 9 + 3);
      ctx.stroke();
    }
    ctx.textAlign = "center";
    ctx.fillStyle = "#f1e3bc";
    ctx.font = "bold 46px sans-serif";
    ctx.fillText(title, 512, 104);
    ctx.font = "28px sans-serif";
    ctx.fillText(subtitle, 512, 177);
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    const label = new T.Mesh(
      new T.PlaneGeometry(5.3, 1.23),
      new T.MeshStandardMaterial({
        map: tex,
        roughness: 0.85,
        side: T.DoubleSide,
      }),
    );
    label.position.set(x, boardY, z + 0.106);
    props.add(label);
  }
  const labelsCache = new Map<string, T.MeshStandardMaterial>();
  const board = new T.BoxGeometry(2.46, 0.43, 0.102);
  for (const z of [323, -310, 185, 95, -62, -177, 242, -245]) {
    for (const [index, x0] of roads(z).entries()) {
      if (Math.abs(z) > 280 && index !== 0) continue;
      const x = x0 + route(x0, z).width + 0.55,
        y = ground(x, z);
      plank(x, y + 0.98, z, 0.132, 2.5, 0.132, posts);
      const labels =
        z === 323
          ? ["←  LOGGING ROAD", "↑  FOREST LOOP", "TEST YARD  →"]
          : Math.abs(z) > 280
            ? ["←  RIVER BEND", "↑  FOREST LOOP", "RIDGE CLIMB  →"]
            : [["↑  FOREST LOOP", "←  RIVER BEND", "RIDGE CLIMB  →"][index]];
      labels.forEach((name, i) => {
        let material = labelsCache.get(name);
        if (!material) {
          const canvas = document.createElement("canvas");
          canvas.width = 512;
          canvas.height = 90;
          const c = canvas.getContext("2d")!;
          c.fillStyle = "#422d19";
          c.fillRect(0, 0, 512, 90);
          c.fillStyle = ["#e3a744", "#99c85a", "#e26132"][
            name.includes("RIVER") ? 0 : name.includes("LOOP") ? 1 : 2
          ];
          c.fillRect(7, 6, 14, 78);
          c.fillStyle = "#ffedcd";
          c.font = "bold 48px Arial";
          c.textAlign = "center";
          c.fillText(name, 264, 62);
          const map = new T.CanvasTexture(canvas);
          map.colorSpace = T.SRGBColorSpace;
          material = new T.MeshStandardMaterial({ map });
          labelsCache.set(name, material);
        }
        const sign = new T.Mesh(board, material);
        sign.position.set(x, y + 2.16 - i * 0.48, z + 0.11);
        props.add(sign);
      });
    }
    // Mud Annex signs connecting east of Test Yard (x=326..370)
    for (const [lx, lz, title] of [
      [326, 296, "MUD ANNEX  →"],
      [340, 305, "DEEP MUD TRENCH"],
      [358, 305, "MUDDY CLIMB"],
    ] as const) {
      const sy = ground(lx, lz);
      plank(lx, sy + 0.98, lz, 0.132, 2.5, 0.132, posts);
      let material = labelsCache.get(title);
      if (!material) {
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 90;
        const c = canvas.getContext("2d")!;
        c.fillStyle = "#2b241c";
        c.fillRect(0, 0, 512, 90);
        c.fillStyle = "#c97a3d";
        c.fillRect(7, 6, 14, 78);
        c.fillStyle = "#ffedcd";
        c.font = "bold 40px Arial";
        c.textAlign = "center";
        c.fillText(title, 264, 60);
        const map = new T.CanvasTexture(canvas);
        map.colorSpace = T.SRGBColorSpace;
        material = new T.MeshStandardMaterial({ map });
        labelsCache.set(title, material);
      }
      const sign = new T.Mesh(board, material);
      sign.position.set(lx, sy + 2.16, lz + 0.11);
      props.add(sign);
    }
    // Rock Crawling Annex signs west of Test Yard (x=156..236, z=204..298)
    for (const [lx, lz, title] of [
      [241, 256, "←  ROCK ANNEX"],
      [224, 293, "A: EASY ROCKS"],
      [209, 293, "B: DENSE ROUGH TRAIL"],
      [193, 293, "C: BOULDER CLIMB"],
      [176, 293, "D: ARTICULATION BUMPS"],
    ] as const) {
      const sy = ground(lx, lz);
      plank(lx, sy + 0.98, lz, 0.132, 2.5, 0.132, posts);
      let material = labelsCache.get(title);
      if (!material) {
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 90;
        const c = canvas.getContext("2d")!;
        c.fillStyle = "#26282a";
        c.fillRect(0, 0, 512, 90);
        c.fillStyle = "#d9c29c";
        c.fillRect(7, 6, 14, 78);
        c.fillStyle = "#ffedcd";
        c.font = "bold 36px Arial";
        c.textAlign = "center";
        c.fillText(title, 264, 58);
        const map = new T.CanvasTexture(canvas);
        map.colorSpace = T.SRGBColorSpace;
        material = new T.MeshStandardMaterial({ map });
        labelsCache.set(title, material);
      }
      const sign = new T.Mesh(board, material);
      sign.position.set(lx, sy + 2.16, lz + 0.11);
      props.add(sign);
    }
  }
  const removed = props.children.filter(prop => !inMap(prop.position.x, prop.position.z)) as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[];
  for (const mesh of removed) props.remove(mesh);
  const retained = props.children as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[];
  const usedGeometry = new Set(retained.map(mesh => mesh.geometry));
  const usedMaterials = new Set(retained.map(mesh => mesh.material));
  for (const geometry of new Set(removed.map(mesh => mesh.geometry)))
    if (!usedGeometry.has(geometry)) geometry.dispose();
  const labelMaterials = new Set(labelsCache.values());
  for (const material of new Set(removed.map(mesh => mesh.material)))
    if (!usedMaterials.has(material) && !labelMaterials.has(material)) {
      material.map?.dispose();
      material.dispose();
    }

  // Keep text at its authored resolution. A shared atlas lets nearby boards
  // share a draw and lets Three cull them independently of more distant signs.
  const signs = new T.Group();
  const boards = retained.filter(mesh => mesh.geometry === board);
  if (boards.length) {
    const labels = [...new Set(boards.map(mesh => mesh.material))];
    const columns = Math.min(4, labels.length);
    const atlas = document.createElement("canvas");
    atlas.width = 520 * columns;
    atlas.height = 98 * Math.ceil(labels.length / columns);
    const ctx = atlas.getContext("2d")!;
    const offsets = new Map<T.Material, [number, number]>();
    labels.forEach((label, i) => {
      const x = (i % columns) * 520 + 4;
      const y = Math.floor(i / columns) * 98 + 4;
      ctx.drawImage(label.map!.image, x, y);
      offsets.set(label, [x, y]);
    });
    const texture = new T.CanvasTexture(atlas);
    texture.colorSpace = T.SRGBColorSpace;
    const material = new T.MeshStandardMaterial({ map: texture });
    for (const mesh of boards) {
      const [x, y] = offsets.get(mesh.material)!;
      mesh.geometry = board.clone();
      mesh.material = material;
      const uv = mesh.geometry.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * 512) / atlas.width,
        1 - (y + (1 - uv.getY(i)) * 90) / atlas.height);
      signs.add(mesh);
    }
    batch(signs, 224);
    addStatic(signs);
  }
  board.dispose();
  for (const material of labelsCache.values()) {
    material.map?.dispose();
    material.dispose();
  }
  batch(props);
  addStatic(props);
  // Spatially batch compatible props. A single box and one cylinder serve
  // the whole network, and chunk activation stays independent of graphics.
  const boxGeometry = new T.BoxGeometry(),
    cylinder = new T.CylinderGeometry(0.5, 0.5, 1, 16);
  const palette = {
    iron: 0x445158,
    wood: 0x885835,
    cement: 0xbab4a8,
    brick: 0xad5632,
    amber: 0xffad19,
    stone: 0x706d64,
  };
  const compound = new T.MeshStandardMaterial({ roughness: 0.78 });
  texturedDetail(compound, "concrete", 0.35, 2);
  const batchesBySite = new Map<string, typeof structures>();
  for (const b of structures) {
    if (!accessible(b.x,b.z,8)) continue;
    const id = [Math.round(b.x / 72), Math.round(b.z / 72), b.log].join("/");
    if (!batchesBySite.has(id)) batchesBySite.set(id, []);
    batchesBySite.get(id)!.push(b);
  }
  const tmpPos = new V(),
    tmpScale = new V(),
    tmpMat = new T.Matrix4(),
    tmpColor = new T.Color();
  const sites: T.InstancedMesh[] = [];
  for (const list of batchesBySite.values()) {
    const mesh = new T.InstancedMesh(
      list[0].log ? cylinder : boxGeometry,
      compound,
      list.length,
    );
    list.forEach((b, i) => {
      tmpPos.set(b.x, b.y, b.z);
      if (b.log) tmpScale.set(b.w, b.l, b.w);
      else tmpScale.set(b.w, b.h, b.l);
      mesh.setMatrixAt(i, tmpMat.compose(tmpPos, b.rot, tmpScale));
      mesh.setColorAt(
        i,
        tmpColor.setHex(palette[b.finish]).multiplyScalar(0.83 + 0.22 * seed()),
      );
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    addStatic(mesh);
    sites.push(mesh);
  }
  let shadowRevision = 0;
  const groups: {
    x: number; z: number;
    batches: { mesh: T.InstancedMesh; kind: number; variant: number; count: number; lod: number }[];
  }[] = [];
  function instances(list: T.Matrix4[], geometry: T.BufferGeometry, material: T.Material, name: string) {
    const mesh = new T.InstancedMesh(geometry, material, list.length);
    mesh.name = name;
    const tint = new T.Color();
    const tintInstances = material !== vegetation.treeMaterial;
    list.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      if (!tintInstances) return;
      const h = Math.sin(matrix.elements[12] * 12.9898 + matrix.elements[14] * 78.233) * 43758.5453;
      const v = .94 + (h - Math.floor(h)) * .12;
      mesh.setColorAt(i, tint.setRGB(v, v, v * .98));
    });
    mesh.computeBoundingSphere(); mesh.receiveShadow = true;
    addStatic(mesh);
    return mesh;
  }
  function unload(group: typeof groups[number]) {
    for (const { mesh, kind } of group.batches) {
      if (kind === 0 || kind === 4) d.winches.unbindVisual(mesh);
      if (mesh.castShadow) shadowRevision++;
      scene.remove(mesh); mesh.dispose();
    }
    groups.splice(groups.indexOf(group), 1);
  }
  populate(d, (X, Z, build) => {
    stream.add(X + 32, Z + 32, () => {
      const lists = build(), group: typeof groups[number] = { x: X + 32, z: Z + 32, batches: [] };
      for (const [variant, list] of [...lists.trees, [-1, lists.rocks] as const]) {
        if (!list.length) continue;
        const isRock = variant === -1, understory = variant >= treeCount;
        const mesh = instances(list, isRock ? rockGeo : vegetation.trees[variant][0],
          isRock ? rockMat : vegetation.treeMaterial,
          isRock ? "Forest rocks" : understory ? "GLB understory" : "GLB trees");
        if (!isRock) mesh.geometry = vegetation.trees[variant][2];
        if (!understory) list.forEach((m, i) => {
          d.winches.bindVisual(m.elements[12], m.elements[14], mesh, i);
        });
        group.batches.push({ mesh, kind: isRock ? 4 : understory ? 5 : 0, variant, count: list.length, lod: 2 });
      }
      groups.push(group);
      return () => unload(group);
    }, () => vegetation.treeRange.value.y + 46, new T.Sphere(new V(X + 32, ground(X + 32, Z + 32) + 10, Z + 32), 65));
    // Smaller cover cells keep regeneration within the existing frame budget,
    // and unload grass well before the much wider terrain/tree stream.
    for (let dx = 0; dx < 64; dx += 32) for (let dz = 0; dz < 64; dz += 32) {
      stream.add(X + dx + 16, Z + dz + 16, () => {
        const list = grassChunk(X + dx, Z + dz);
        const group: typeof groups[number] = { x: X + dx + 16, z: Z + dz + 16, batches: [] };
        if (list.length) {
          const mesh = instances(list, vegetation.cover[0], vegetation.grassMaterial, "GLB grass");
          mesh.geometry = vegetation.cover[2];
          group.batches.push({ mesh, kind: 3, variant: 0, count: list.length, lod: 2 });
        }
        groups.push(group);
        return () => unload(group);
      }, () => vegetation.grassRange.value.y + 24, new T.Sphere(new V(X + dx + 16, ground(X + dx + 16, Z + dz + 16), Z + dz + 16), 32));
    }
  });

  let siteIndex = 0;
  for (const list of batchesBySite.values()) {
    const mesh = sites[siteIndex++];
    list.forEach((b,i) => d.winches.bindVisual(b.x,b.z,mesh,i));
  }
  const waterMeshes: T.Mesh[] = [];
  const waterFinish = waterSurface();
  const waterMat = waterFinish.material;
  // Seamless frustum-culled marching-triangles tiles sharing exact grid edges & WATER_Y=0.084.
  // Reuses a single material and single planar reflection pass across all rivers, streams & lake.
  // Restrict tiles to the actual river/lake span (z in [-168..168]) and mask to
  // inWaterNetworkCorridor so unrelated low forest hollows never flood or cut off at tile edges.
  const tileW = 112,
    tileL = 84;
  for (let tx = -448; tx < 448; tx += tileW) {
    for (let tz = -168; tz < 168; tz += tileL) {
      if (!inMap(tx+tileW/2,tz+tileL/2,80)) continue;
      const cx = tx + tileW * 0.5,
        cz = tz + tileL * 0.5;
      const geometry = basinGeometry(
        cx,
        cz,
        0.084,
        tileW,
        tileL,
        1.4,
        false,
        inWaterNetworkCorridor,
      );
      if (!geometry.getAttribute("position")?.count) {
        geometry.dispose();
        continue;
      }
      const tile = new T.Mesh(geometry, waterMat);
      tile.position.set(cx, 0.084, cz);
      waterFinish.depth(tile, 0.1);
      addStatic(tile);
      waterMeshes.push(tile);
    }
  }
  for (const lk of driveableLakes) {
    if (!inMap(lk.x,lk.z,48)) continue;
    const geometry = basinGeometry(
      lk.x,
      lk.z,
      lk.waterY,
      lk.rx * 3.1,
      lk.rz * 3.1,
      0.85,
      true,
    );
    if (!geometry.getAttribute("position")?.count) {
      geometry.dispose();
      continue;
    }
    const mesh = new T.Mesh(geometry, waterMat);
    mesh.position.set(lk.x, lk.waterY, lk.z);
    waterFinish.depth(mesh, 0.22);
    addStatic(mesh);
    waterMeshes.push(mesh);
  }
  for (const [x, z, h] of pools) {
    if (!inMap(x,z)) continue;
    const geometry = basinGeometry(x, z, h, 10, 14, .32);
    if (!geometry.getAttribute("position")?.count) { geometry.dispose(); continue; }
    const pool = new T.Mesh(geometry, waterMat);
    pool.position.set(x, h, z);
    waterFinish.depth(pool, 0.28);
    addStatic(pool);
    waterMeshes.push(pool);
  }
  // Western Ghats layered panorama + distant valley village (lazy-loaded only on Highland!)
  const panorama =
    buildPanorama && (!selectedMap || selectedMap.id === "highland")
      ? buildPanorama(scene, vegetation)
      : undefined;
  const last = new V();
  const lastCamera = new V(Infinity, 0, 0), lastDirection = new V();
  let lastPrefetch = -Infinity;
  let lodPending = false;
  let lastQ = -1,
    revision = -1;
  function prefetch(p: T.Vector3, view: StreamView, vx: number, vz: number, chunkDist: number, time: number) {
    if (time > 1.5 || Math.abs(d.speed) > .5) workerPool.start();
    if (!workerPool.activeWorkers) return;
    const radius = chunkDist + 140;
    workerPool.prune(p.x, p.z, radius + 90);
    const lead = Math.min(2.8, 90 / (Math.hypot(vx, vz) || 1));
    const aheadX = p.x + vx * lead, aheadZ = p.z + vz * lead;
    let chosen: typeof terrainJobs[number] | undefined, best = Infinity;
    for (const job of terrainJobs) {
      if (job.built || workerPool.has(job.key)) continue;
      const distSq = (job.cx - p.x) ** 2 + (job.cz - p.z) ** 2;
      if (distSq > radius ** 2) continue;
      const score = (.6 * distSq + .4 * ((job.cx - aheadX) ** 2 + (job.cz - aheadZ) ** 2)) *
        view.priority(job.cx, job.cz, distSq, job.bounds);
      if (score >= best || !workerPool.accepts(job.key, score)) continue;
      best = score;
      chosen = job;
    }
    if (!chosen) return;
    const mats = new Float32Array(chunkVCount * 3);
    const sand = new Float32Array(chunkVCount), tracks = new Float32Array(chunkVCount);
    sampleChunkMaterials(chosen.X, chosen.Z, mats, sand, tracks);
    workerPool.prefetch(chosen.key, chosen.cx, chosen.cz, chosen.X, chosen.Z, chosen.Z < 0, B, mats, sand, tracks, best);
  }
  const update = (
    p: T.Vector3,
    q: number,
    wet: number,
    t: number,
    night: number,
    waterEnv: WaterEnv | undefined,
    view: StreamView,
    vx: number,
    vz: number,
  ) => {
    panorama?.update(night, p);
    waterFinish.update(t, wet, q, d.wheels, d.speed, d.raining, waterEnv);

    if (waterEnv) vegetation.setSun(waterEnv.sunDir, waterEnv.sunColor, night, waterEnv.cloud);
    terrainWet.value = wet;
    terrain.roughness = 0.94 - wet * 0.27;
    terrain.color.setScalar(1 - wet * 0.16);
    // Worker prefetch runs independently of camera-driven LOD updates.
    const qi = Math.max(0, Math.min(2, q));
    const chunkDist = [195, 295, 435][qi];
    if (t - lastPrefetch >= .085) {
      lastPrefetch = t;
      prefetch(p, view, vx, vz, chunkDist, t);
    }
    if (
      !lodPending && q === lastQ &&
      last.distanceToSquared(p) < 4 &&
      lastCamera.distanceToSquared(view.position) < 4 &&
      lastDirection.dot(view.direction) > .995 &&
      revision === stream.revision
    )
      return;
    revision = stream.revision;
    last.copy(p);
    lastCamera.copy(view.position);
    lastDirection.copy(view.direction);
    lastQ = q;
    const shadowDist = [32, 60, 96][qi];
    const treeShadowDist = [32, 52, 78][qi];
    const siteDist = 155 + qi * 75;
    const lod0 = [52, 105, 135][qi];
    const lod1 = [104, 195, 240][qi];
    const rockDist = 120 + qi * 55;
    for (const m of sites) {
      const dist =
        m.boundingSphere!.center.distanceTo(p) - m.boundingSphere!.radius;
      m.visible = dist < siteDist;
      const casts = shadowDist > 0 && dist < shadowDist * 0.72;
      if (m.castShadow !== casts) shadowRevision++;
      m.castShadow = casts;
    }
    lodPending = false;
    let terrainUpdates = 0;
    for (const m of chunks) {
      const bounds = m.geometry.boundingSphere!;
      m.visible = bounds.center.distanceTo(p) < chunkDist;
      if (!m.visible || !view.sees(bounds, 22)) continue;
      const dist = bounds.center.distanceTo(view.position);
      // Apply ±12m hysteresis on terrain LOD index switching to prevent boundary flickering.
      const prevLod = (m.userData.lod as number) ?? 0;
      let nextLod = prevLod;
      if (m.userData.waterBank) nextLod = 0;
      else if (prevLod === 0) {
        if (dist > lod0 + 12) nextLod = dist > lod1 + 12 ? 2 : 1;
      } else if (prevLod === 1) {
        if (dist < lod0 - 12) nextLod = 0;
        else if (dist > lod1 + 12) nextLod = 2;
      } else {
        if (dist < lod1 - 12) nextLod = dist < lod0 - 12 ? 0 : 1;
      }
      if (nextLod !== prevLod) {
        if (dist > lod0 && terrainUpdates >= 8) {
          lodPending = true;
          continue;
        }
        terrainUpdates++;
        m.userData.lod = nextLod;
        // Each streamed chunk owns one reusable index buffer. Disposing one
        // chunk must never invalidate an index buffer shared by other chunks.
        const index = m.geometry.getIndex()!;
        (index.array as Uint16Array).set(ids[nextLod].array);
        index.needsUpdate = true;
        m.geometry.setDrawRange(0, ids[nextLod].count);
      }
    }
    for (const tile of overview)
      farTerrain.setVisibleAt(tile.id, !tile.detail?.visible);
    for (const g of groups) {
      const vehicleDist = Math.hypot(g.x - p.x, g.z - p.z);
      const dist = Math.hypot(g.x - view.position.x, g.z - view.position.z);
      for (const batch of g.batches) {
        const { mesh, kind, variant } = batch;
        const grass = kind === 3, understory = kind === 5;
        mesh.visible = vehicleDist < (kind === 4 ? rockDist : grass || understory ? vegetation.grassRange.value.y + 24 : vegetation.treeRange.value.y + 46);
        const bounds = mesh.boundingSphere!;
        const casts = !grass && !understory &&
          Math.hypot(bounds.center.x - p.x, bounds.center.z - p.z) - bounds.radius <
            (kind === 0 ? treeShadowDist : shadowDist);
        if (mesh.castShadow !== casts) shadowRevision++;
        mesh.castShadow = casts;
        mesh.receiveShadow = true;
        // Three.js tests each pass against its own frustum. Keep offscreen
        // batches resident for turns, reflections and offscreen shadow casters.
        if (kind === 4 || understory || !mesh.visible || (!mesh.castShadow && !view.sees(mesh.boundingSphere!, 18))) continue;
        const near = grass ? [0, 20, 28][qi] : [0, 38, 52][qi];
        const middle = grass ? [23, 38, 54][qi] : [57, 91, 125][qi];
        let lod = batch.lod;
        if (lod === 0 && dist > near + 8) lod = 1;
        if (lod === 1 && dist > middle + 8) lod = 2;
        if (lod === 2 && dist < middle - 8) lod = 1;
        if (lod === 1 && qi > 0 && dist < near - 8) lod = 0;
        if (qi === 0) lod = Math.max(1, lod);
        if (lod !== batch.lod) {
          batch.lod = lod;
          if (mesh.castShadow) shadowRevision++;
          mesh.geometry = grass ? vegetation.cover[lod] : vegetation.trees[variant][lod];
        }
        mesh.count = grass ? Math.ceil(batch.count * [0.38, 0.68, 1][qi] * [1, .85, .55][lod]) : batch.count;
      }
    }
  };
  return Object.assign(update, { water: waterFinish, waterMeshes, shadowRevision: () => shadowRevision, dispose() {
    workerPool.dispose();
    panorama?.dispose();
    for (const group of [...groups]) unload(group);

  } });
}
