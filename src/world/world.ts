import { texturedDetail, surfaceNoise } from "../rendering/surfaces";
import { waterSurface, type WaterEnv } from "../rendering/water";
import type { WorldStream } from "../rendering/streaming";
import { highlandSummit } from "./network.ts";
import { structures } from "./structures.ts";
import { buildPanorama } from "./panorama";
import { woodland } from "../rendering/woodland";
import { rockMaps } from "./rocks";
import { basinGeometry } from "../rendering/water-basin";
import { driveableLakes, inWaterNetworkCorridor } from "./water-network";

import { populate } from "./obstacles.ts";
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
  plants: T.Texture,
  record: (lists: T.Matrix4[][]) => void,
  stream: WorldStream,
  rockGeo?: T.BufferGeometry,
  rockMat?: T.Material,
) {
  earth.colorSpace = plants.colorSpace = T.SRGBColorSpace;
  const terrain = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.89,
  });
  const terrainWet = { value: 0 };
  terrain.onBeforeCompile = (s) => {
    s.uniforms.terrainWet = terrainWet;
    s.uniforms.atlas = { value: earth };
    s.uniforms.cliffAlbedo = { value: rockMaps.Diffuse };
    s.uniforms.cliffNormal = { value: rockMaps.nor_gl };
    s.vertexShader =
      "attribute float sand;varying float sandy;attribute float rut; varying float track; varying vec3 point; varying vec3 vWorldNorm;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n point=position; track=rut;sandy=sand; vWorldNorm=normalize(mat3(modelMatrix)*objectNormal);",
      );
    s.fragmentShader =
      surfaceNoise + `uniform sampler2D cliffAlbedo,cliffNormal;
      vec3 cliffSample(vec2 p){
        vec2 warp=vec2(surfaceNoise(p*.13),surfaceNoise(p*.13+27.))*1.7;
        float blend=smoothstep(.2,.8,surfaceNoise(p*.21));
        return mix(texture2D(cliffAlbedo,p+warp).rgb,
          texture2D(cliffAlbedo,mat2(.8,-.6,.6,.8)*p*.73+warp+13.7).rgb,blend);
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
 vec3 tw=pow(abs(vWorldNorm),vec3(4.));
 tw/=max(tw.x+tw.y+tw.z,.0001);
 vec3 rock=cliffSample(point.zy*.11)*tw.x+cliffSample(point.xz*.11)*tw.y+cliffSample(point.xy*.11)*tw.z;
 float strata=surfaceNoise(vec2(point.x*.016+point.z*.012,point.y*.075));
 rock*=mix(vec3(.48,.44,.37),vec3(.85,.80,.70),strata);
 float cliffMask=1.-smoothstep(.48,.82,abs(vWorldNorm.y));
 float g=smoothstep(.12,.86,vColor.x+(dirt.r-.25)*.74)*(1.-cliffMask*.85);
 dirt=mix(dirt,dirt*vec3(1.65,2.21,2.41),sandy);
 float stripe=smoothstep(.17,.52,abs(track-.96+.053*sin(point.z*2.))+(dirt.g-.2)*.45);
 dirt*=.68+.46*stripe;
 float mudRough=smoothstep(.25,.85,vColor.y);
 vec3 base=mix(mix(dirt,mud,vColor.y),moss,g);
 float rockAmt=clamp(max(vColor.z,cliffMask),0.,1.);
 diffuseColor.rgb*=mix(base,rock,rockAmt)*(.82+.23*surfaceNoise(p*.21));
 diffuseColor.rgb*=mix(1.,.72+.28*sin(p.x*1.9+p.y*2.3),mudRough*.35);
 `,
        )
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          roughnessFactor=mix(mix(.86,.97,g),.62,mudRough)*(1.-terrainWet*.25);
          roughnessFactor=mix(roughnessFactor,.84-terrainWet*.32,rockAmt);`)
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
 vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
 float h=diffuseColor.g*.038;
 normal=normalize(normal+(cross(dy,normal)*dFdx(h)+cross(normal,dx)*dFdy(h))/max(.00001,length(cross(dx,dy))));
 if(cliffMask>.1 && detailStrength>.3){
   vec3 nx=texture2D(cliffNormal,point.zy*.11).xyz*2.-1.;
   vec3 ny=texture2D(cliffNormal,point.xz*.11).xyz*2.-1.;
   vec3 nz=texture2D(cliffNormal,point.xy*.11).xyz*2.-1.;
   vec3 wn=normalize(vec3(nx.z*sign(vWorldNorm.x),nx.y,nx.x)*tw.x+
     vec3(ny.x,ny.z*sign(vWorldNorm.y),ny.y)*tw.y+
     vec3(nz.x,nz.y,nz.z*sign(vWorldNorm.z))*tw.z);
   normal=normalize(mix(normal,mat3(viewMatrix)*wn,cliffMask*.45));
 }
 `,
        );
  };
  texturedDetail(terrain, "forest_ground_04", 0.65, 3.2);
  const chunks: T.Mesh[] = [];
  const overview: { id: number; detail?: T.Mesh }[] = [];
  const tileCount = (n / 40) * ((n + mountainRows) / 40);
  const farTerrain = new T.BatchedMesh(
    tileCount,
    tileCount * 121,
    tileCount * 600,
    terrain,
  );
  farTerrain.receiveShadow = true;
  scene.add(farTerrain);
  const B = 40;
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
  for (let X = 0; X < n; X += B)
    for (let Z = -mountainRows; Z < n; Z += B) {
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
      stream.add(
        (X + B / 2) * step - size / 2,
        (Z + B / 2) * step - size / 2,
        () => {
          const geo = new T.BufferGeometry(),
            pos = [],
            colors = [],
            sand = [],
            tracks = [];
          const height = (i: number, j: number) =>
            Z < 0
              ? d.mountainHeights[i * (mountainRows + 1) + j + mountainRows]
              : d.heights[i * (n + 1) + j];
          for (let i = 0; i <= B; i++)
            for (let j = 0; j <= B; j++) {
              const x = (X + i) * step - size / 2,
                z = (Z + j) * step - size / 2,
                h = height(X + i, Z + j);
              pos.push(x, h, z);
              const m = materials(x, z),
                slope =
                  Math.hypot(
                    height(X + i + (X + i < n ? 1 : -1), Z + j) - h,
                    height(X + i, Z + j + (Z + j < (Z < 0 ? 0 : n) ? 1 : -1)) -
                      h,
                  ) / step;
              sand.push(m.sand);
              tracks.push(m.d);
              colors.push(
                m.grass * (Z < 0 ? 1 - smooth(h, 240, 390) * 0.65 : 1),
                m.mud,
                Math.max(
                  m.stone,
                  smooth(slope, 0.36, 0.8),
                  smooth(h, 210, 370) * 0.78 * (Z < 0 ? m.grass : 1),
                ),
              );
            }
          geo.setAttribute("sand", new T.Float32BufferAttribute(sand, 1));
          geo.setAttribute("rut", new T.Float32BufferAttribute(tracks, 1));
          geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
          geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
          geo.setIndex(ids[0]);
          geo.computeVertexNormals();
          geo.computeBoundingSphere();
          const mesh = new T.Mesh(geo, terrain);
          mesh.userData.waterBank = pools.some(([x,z]) =>
            x > X*step-size/2-5 && x < (X+B)*step-size/2+5 &&
            z > Z*step-size/2-7 && z < (Z+B)*step-size/2+7) ||
            (Z*step-size/2 < 32 && (Z+B)*step-size/2 > -32);
          mesh.receiveShadow = true;
          mesh.userData.lod = 0;
          scene.add(mesh);
          chunks.push(mesh);
          distantTile.detail = mesh;
          return () => {
            scene.remove(mesh);
            const idx = chunks.indexOf(mesh);
            if (idx >= 0) chunks.splice(idx, 1);
            if (distantTile.detail === mesh) distantTile.detail = undefined;
            geo.dispose();
          };
        },
      );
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
  batch(props);
  scene.add(props);
  const time = { value: 0 };
  const treeRange = { value: new T.Vector2(210, 250) };
  const coverRange = { value: new T.Vector2(65, 90) };
  // Remove residual light matte from the foliage before the GPU builds mipmaps.
  const cutout = document.createElement("canvas");
  cutout.width = plants.image.width;
  cutout.height = plants.image.height;
  const ctx = cutout.getContext("2d")!;
  ctx.drawImage(plants.image, 0, 0);
  const pixels = ctx.getImageData(0, 0, cutout.width, cutout.height),
    data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const b = data[i + 2],
      green = data[i + 1];
    if (data[i + 3] < 93 || b > 150 || (green > 175 && green - b < 49)) {
      data[i] = 71;
      data[i + 1] = 86;
      data[i + 2] = 39;
      data[i + 3] = 0;
    } else data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  plants.image = cutout;
  plants.needsUpdate = true;
  const foliage = new T.MeshLambertMaterial({
    map: plants,
    alphaTest: 0.365,
    side: T.DoubleSide,
  });
  const foliageLight = { value: new T.Vector3(0,1,0) }, foliageColor = { value: new T.Color() }, transmission = { value: .5 };
  foliage.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { foliageLight, foliageColor, transmission, foliageRange: coverRange });
    s.uniforms.tick = time;
    s.fragmentShader = s.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      "#include <normal_fragment_begin>\n if(dot(vViewPosition,vViewPosition)<2.56)discard;normal=normalize(mat3(viewMatrix)*vec3(0.,1.,.15));",
    );
    s.vertexShader =
      "uniform float tick; varying float crownH; varying float leafVariation; varying float foliageDistance;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n foliageDistance=distance(cameraPosition.xz,instanceMatrix[3].xz); leafVariation=fract(instanceMatrix[3].x*.717+instanceMatrix[3].z*.913); crownH=clamp(position.y,0.,1.); transformed.x+=.018*position.y*sin(tick*1.6+instanceMatrix[3].x);",
      );
    s.fragmentShader =
      "varying float crownH; varying float leafVariation; varying float foliageDistance; uniform vec2 foliageRange; uniform vec3 foliageLight,foliageColor; uniform float transmission;\n" +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        "#include <color_fragment>\n float fade=1.-smoothstep(foliageRange.x,foliageRange.y,foliageDistance); if(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>fade)discard; diffuseColor.rgb*=mix(.72,1.04,crownH)*mix(vec3(.91,.98,.86),vec3(1.04,.98,.91),leafVariation);",
      );
  };
  const leafCompile = foliage.onBeforeCompile;
  foliage.onBeforeCompile = (shader, renderer) => {
    leafCompile.call(foliage, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <shadowmap_pars_fragment>", "#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>")
      .replace("#include <opaque_fragment>", `float backLight=pow(max(dot(-normalize(vViewPosition),normalize(mat3(viewMatrix)*foliageLight)),0.),3.);
        outgoingLight+=diffuseColor.rgb*foliageColor*backLight*crownH*transmission*.18*getShadowMask();
        #include <opaque_fragment>`);
  };
  // Both tree cutouts occupy the same row of the atlas. Select by trunk
  // position so the crossed planes on each tree use the same cutout.
  const trees = foliage.clone();
  trees.customProgramCacheKey = () => "canopy";
  trees.onBeforeCompile = (shader, renderer) => {
    foliage.onBeforeCompile(shader, renderer);
    shader.uniforms.foliageRange = treeRange;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <uv_vertex>",
      "#include <uv_vertex>\n vMapUv.x+=.5*step(.5,fract(instanceMatrix[3].x*.717+instanceMatrix[3].z*.913));",
    );
  };
  const sprites = [0, 1, 2, 3].map((i) => {
    const g = new T.PlaneGeometry(1, 1).translate(0, 0.473, 0),
      uv = g.attributes.uv;
    for (let j = 0; j < 4; j++)
      uv.setXY(
        j,
        (i % 2) * 0.5 + 0.007 + 0.486 * uv.getX(j),
        i < 2 ? 0.505 + 0.49 * uv.getY(j) : 0.006 + 0.487 * uv.getY(j),
      );
    return g;
  });
  const rock = new T.IcosahedronGeometry(1, 1),
    pos = rock.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    pos.setXYZ(
      i,
      x * (1 + 0.21 * Math.sin(y * 13 + z * 5)),
      Math.min(0.72, y * 0.85) + x * 0.16,
      z * (1 + 0.16 * Math.sin(x * 11)),
    );
    rock.attributes.uv.setXY(
      i,
      0.75 + 0.15 * x + 0.066 * z,
      0.25 + 0.153 * y + 0.1 * z,
    );
  }
  rock.computeVertexNormals();
  const stone = new T.MeshStandardMaterial({ map: earth, color: 0xb2af96 });
  texturedDetail(stone, "forest_ground_04", 0.6, 2.4);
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
  texturedDetail(compound, "concrete_wall_006", 0.35, 2);
  const batchesBySite = new Map<string, typeof structures>();
  for (const b of structures) {
    const id = [Math.round(b.x / 72), Math.round(b.z / 72), b.log].join("/");
    if (!batchesBySite.has(id)) batchesBySite.set(id, []);
    batchesBySite.get(id)!.push(b);
  }
  const tmpPos = new V(),
    tmpScale = new V(),
    tmpQuat = new T.Quaternion(),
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
    scene.add(mesh);
    sites.push(mesh);
  }
  const woodlandModels = woodland(time, terrainWet, coverRange);
  const groups: {
    x: number;
    z: number;
    batches: { mesh: T.InstancedMesh; kind: number }[];
  }[] = [];
  populate(d, (X, Z, lists) => {
    record(lists);
    // Store two crossed planes per tree first, followed by extra near planes.
    const canopy = lists[0].concat(lists[1]);
    lists[0] = canopy
      .filter((_, i) => i % 3 !== 2)
      .concat(canopy.filter((_, i) => i % 3 === 2));
    lists[1] = [];
    // Keep old and new ground cover in stable patches, never swap their shape
    // on approach. Each new plant uses one mesh instead of two crossed cards.
    for (const i of [2, 3]) {
      lists[i + 3] = lists[i].filter((_, j) => j % 6 === 0);
      lists[i] = lists[i].filter((_, j) => j % 6 > 1);
    }
    stream.add(X + 32, Z + 32, () => {
      const batches: { mesh: T.InstancedMesh; kind: number }[] = [];
      for (let i = 0; i < lists.length; i++) {
        const list = lists[i];
        if (!list.length) continue;
        const o = new T.InstancedMesh(
          i > 4 ? woodlandModels.cover[i - 5] : i === 4 ? (rockGeo ?? rock) : sprites[i],
          i > 4 ? woodlandModels.coverMaterial : i === 4 ? (rockMat ?? stone) : i === 0 ? trees : foliage,
          list.length,
        );
        for (let j = 0; j < list.length; j++) {
          const m = list[j];
          if (i === 2 || i === 3 || i > 4) {
            m.decompose(tmpPos, tmpQuat, tmpScale);
            tmpScale.z = tmpScale.x;
            o.setMatrixAt(j, tmpMat.compose(tmpPos, tmpQuat, tmpScale));
          } else o.setMatrixAt(j, m);
          if (i === 0 || i === 4) d.winches.bindVisual(m.elements[12], m.elements[14], o, j);
          const v = 0.38 + seed() * 0.46;
          o.setColorAt(j, tmpColor.setRGB(v * 0.89, v, v * 0.95));
        }
        o.receiveShadow = true;
        scene.add(o);
        batches.push({ mesh: o, kind: i });
      }
      const group = { x: X + 32, z: Z + 32, batches };
      groups.push(group);
      return () => {
        for (const { mesh: o, kind } of group.batches) {
          if (kind === 0 || kind === 4) d.winches.unbindVisual(o);
          scene.remove(o);
          o.dispose();
        }
        const idx = groups.indexOf(group);
        if (idx >= 0) groups.splice(idx, 1);
      };
    });
  });

  let siteIndex = 0;
  for (const list of batchesBySite.values()) {
    const mesh = sites[siteIndex++];
    list.forEach((b,i) => d.winches.bindVisual(b.x,b.z,mesh,i));
  }
  const bark = new T.CylinderGeometry(0.27, 0.36, 6, 18, 8);
  for (let i = 0; i < bark.attributes.position.count; i++) {
    const uv = bark.attributes.uv;
    uv.setXY(i, 0.55 + 0.39 * uv.getX(i), 0.035 + 0.41 * uv.getY(i));
  }
  const logs = new T.InstancedMesh(bark, stone, 4),
    log = new T.Object3D();
  logs.castShadow = true;
  log.rotation.x = 1.53;
  [298, 178, -124, 65].forEach((z, i) => {
    const x = roads(z)[0] - 5;
    log.position.set(x, ground(x, z) + 0.19, z);
    log.updateMatrix();
    logs.setMatrixAt(i, log.matrix);
    d.winches.bindVisual(x,z,logs,i);
  });
  scene.add(logs);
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
      scene.add(tile);
      waterMeshes.push(tile);
    }
  }
  for (const lk of driveableLakes) {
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
    scene.add(mesh);
    waterMeshes.push(mesh);
  }
  for (const [x, z, h] of pools) {
    const geometry = basinGeometry(x, z, h, 10, 14, .32);
    if (!geometry.getAttribute("position")?.count) { geometry.dispose(); continue; }
    const pool = new T.Mesh(geometry, waterMat);
    pool.position.set(x, h, z);
    waterFinish.depth(pool, 0.28);
    scene.add(pool);
  }
  // Western Ghats layered panorama + distant valley village (no hollow fog-wall cylinder!)
  const panorama = buildPanorama(scene);
  const last = new V();
  let lastQ = -1,
    revision = -1;
  const update = (
    p: T.Vector3,
    q: number,
    wet: number,
    t: number,
    night = 0,
    waterEnv?: WaterEnv,
  ) => {
    panorama.update(night, p);
    waterFinish.update(t, wet, q, d.wheels, d.speed, d.raining, waterEnv);
    time.value = t;
    transmission.value = [.25,.6,1][q];
    if(waterEnv){foliageLight.value.copy(waterEnv.sunDir);foliageColor.value.copy(waterEnv.sunColor).multiplyScalar((1-night*.85)*(1-waterEnv.cloud*.7));}
    terrainWet.value = wet;
    treeRange.value.set([155, 245, 315][q], [190, 285, 355][q]);
    coverRange.value.set([45, 75, 95][q], [68, 100, 120][q]);
    terrain.roughness = 0.94 - wet * 0.27;
    terrain.color.setScalar(1 - wet * 0.27);
    if (
      q === lastQ &&
      last.distanceToSquared(p) < 4 &&
      revision === stream.revision
    )
      return;
    revision = stream.revision;
    last.copy(p);
    lastQ = q;
    const shadowDist = [0, 56, 92][q];
    const siteDist = 145 + q * 75;
    const chunkDist = [175, 288, 435][q];
    const lod0 = [48, 105, 135][q];
    const lod1 = [98, 195, 240][q];
    const rockDist = 115 + q * 55;
    for (const m of sites) {
      const dist =
        m.boundingSphere!.center.distanceTo(p) - m.boundingSphere!.radius;
      m.visible = dist < siteDist;
      m.castShadow = shadowDist > 0 && dist < shadowDist * 0.72;
    }
    for (const m of chunks) {
      const dist = m.geometry.boundingSphere!.center.distanceTo(p);
      m.visible = dist < chunkDist;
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
        m.userData.lod = nextLod;
        m.geometry.setIndex(ids[nextLod]);
      }
    }
    for (const tile of overview)
      farTerrain.setVisibleAt(tile.id, !tile.detail?.visible);
    for (const g of groups) {
      const dist = Math.hypot(g.x - p.x, g.z - p.z);
      for (const { mesh: o, kind: i } of g.batches) {
        o.visible =
          dist < (i < 2 ? treeRange.value.y + 42 : i === 4 ? rockDist : coverRange.value.y + 40);
        o.castShadow = shadowDist > 0 && dist < shadowDist && i !== 3;
      }
    }
  };
  return Object.assign(update, { water: waterFinish, waterMeshes, dispose() {
    woodlandModels.dispose();
    // Some LOD resources may not be attached to a visible mesh at shutdown.
    for (const geometry of sprites) geometry.dispose();
    trees.dispose(); foliage.dispose();
  } });
}
