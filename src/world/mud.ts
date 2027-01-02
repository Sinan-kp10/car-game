import { inMap } from "./expeditions.ts";
import { surfaceNoise, materialDetail } from "../rendering/surfaces.ts";
import * as T from "three";
import type { Drive } from "../vehicle/drive";
import { mudBeds, mudMaskAt, surfaceGround, clamp } from "./map.ts";

export const mudMaps: Record<string, T.Texture> = {};

export async function loadMudMaps() {
  const loader = new T.TextureLoader();
  await Promise.all(
    (["Diffuse", "nor_gl", "Rough", "AO", "Displacement"] as const).map(
      async (name) => {
        const texture = await loader.loadAsync(`./assets/pbr/mud/${name}.jpg`);
        texture.wrapS = texture.wrapT = T.RepeatWrapping;
        texture.colorSpace =
          name === "Diffuse" ? T.SRGBColorSpace : T.NoColorSpace;
        texture.anisotropy = 4;
        mudMaps[name] = texture;
      },
    ),
  );
}

const NEUTRAL = 180;
const CELL = 0.2;
// Configurable mud trench persistence & gradual recovery durations (seconds).
export const MUD_HOLD_SECONDS = 180;
export const MUD_RECOVER_SECONDS = 420;

export type MudBedState = {
  def: (typeof mudBeds)[number];
  mesh: T.Mesh;
  nx: number;
  nz: number;
  data: Uint8Array;
  baseline: Uint8Array;
  touchTime: Float32Array;
  recoveryCredit: Float32Array;
  tex: T.DataTexture;
  mat: T.MeshStandardMaterial;
  active: boolean;
};

export function mudSystem(scene: T.Scene) {
  const wetUniform = { value: 0 };
  const beds: MudBedState[] = [];
  let mudClock = 0;
  let recoverAccum = 0;
  const prevPoints = [
    new T.Vector3(),
    new T.Vector3(),
    new T.Vector3(),
    new T.Vector3(),
  ];
  const hasPrev = [false, false, false, false];

  for (const def of mudBeds) {
    if (!inMap(def.x,def.z)) continue;
    const nx = Math.max(16, Math.round(def.w / CELL) + 1);
    const nz = Math.max(24, Math.round(def.l / CELL) + 1);
    const data = new Uint8Array(nx * nz);

    // Initialize undisturbed mud with subtle pre-existing ruts and organic unevenness
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const u = i / (nx - 1) - 0.5;
        const v = j / (nz - 1) - 0.5;
        const wx = def.x + u * def.w;
        const wz = def.z + v * def.l;
        const preRut =
          Math.exp(-(((Math.abs(wx - def.x) - 0.92) / 0.55) ** 2)) * 22;
        const clod = Math.sin(wx * 2.1 + wz * 1.3) * 8;
        data[j * nx + i] = clamp(Math.round(NEUTRAL - preRut + clod), 40, 235);
      }
    }

    const baseline = new Uint8Array(data);
    const touchTime = new Float32Array(nx * nz).fill(-1);

    const tex = new T.DataTexture(
      data,
      nx,
      nz,
      T.RedFormat,
      T.UnsignedByteType,
    );
    tex.magFilter = T.LinearFilter;
    tex.minFilter = T.LinearFilter;
    tex.wrapS = T.ClampToEdgeWrapping;
    tex.wrapT = T.ClampToEdgeWrapping;
    tex.needsUpdate = true;

    const geo = new T.PlaneGeometry(def.w, def.l, nx - 1, nz - 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as T.BufferAttribute;
    const mask = new Float32Array(pos.count);
    for (let k = 0; k < pos.count; k++) {
      const lx = pos.getX(k);
      const lz = pos.getZ(k);
      const wx = def.x + lx;
      const wz = def.z + lz;
      const edge = mudMaskAt(wx, wz, def);
      mask[k] = edge;
      pos.setY(k, surfaceGround(wx, wz) + 0.015 * edge);
    }
    geo.setAttribute("mudMask", new T.BufferAttribute(mask, 1));
    geo.computeVertexNormals();

    const mat = new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.68,
      metalness: 0.01,
      envMapIntensity: 0.58,
      transparent: true,
      depthWrite: true,
    });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        mudAlbedo: { value: mudMaps.Diffuse },
        mudNormal: { value: mudMaps.nor_gl },
        mudRough: { value: mudMaps.Rough },
        mudAO: { value: mudMaps.AO },
        mudDisp: { value: mudMaps.Displacement },
        mudDeform: { value: tex },
        mudWet: wetUniform,
        mudDetail: materialDetail,
        mudTexel: { value: new T.Vector2(1 / nx, 1 / nz) },
        mudSize: { value: new T.Vector2(def.w, def.l) },
        mudDepthScale: { value: Math.max(0.65, def.depth * 1.45) },
      });
      // Compute vMudDeformUv directly from local position.xz so DataTexture (gx, gz)
      // matches world (x, z) 1:1 with zero PlaneGeometry UV rotation mismatch.
      shader.vertexShader =
        `attribute float mudMask;
        varying float vMudMask;
        varying vec3 vMudWorld;
        varying vec2 vMudDeformUv;
        uniform sampler2D mudDeform, mudDisp;
        uniform vec2 mudSize;
        uniform float mudDepthScale;\n` +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          vMudMask = mudMask;
          vMudDeformUv = vec2(position.x / mudSize.x + 0.5, position.z / mudSize.y + 0.5);
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vMudWorld = worldPos.xyz;
          float deformVal = texture2D(mudDeform, vMudDeformUv).r;
          float dispVal = texture2D(mudDisp, worldPos.xz * 0.42).r;
          transformed.y += ((deformVal - ${(NEUTRAL / 255).toFixed(4)}) * mudDepthScale + (dispVal - 0.5) * 0.11) * mudMask;`,
        );
      shader.fragmentShader =
        surfaceNoise + `varying float vMudMask;
        varying vec3 vMudWorld;
        varying vec2 vMudDeformUv;
        uniform sampler2D mudAlbedo, mudNormal, mudRough, mudAO, mudDeform;
        uniform float mudWet,mudDetail;
        uniform vec2 mudTexel;\n` +
        shader.fragmentShader
          .replace(
            "#include <color_fragment>",
            `#include <color_fragment>
            vec2 mUV = vMudWorld.xz * 0.42;
            float mudPatch=surfaceNoise(vMudWorld.xz*.19);
            vec3 alb = mix(texture2D(mudAlbedo, mUV).rgb,texture2D(mudAlbedo,mat2(.8,-.6,.6,.8)*mUV*.43+7.3).rgb,mudPatch*.3);
            float ao = texture2D(mudAO, mUV).r;
            float dC = texture2D(mudDeform, vMudDeformUv).r;
            float rutDepth = clamp((${(NEUTRAL / 255).toFixed(4)} - dC) * 2.4, 0.0, 1.0);
            float macro = 0.88 + 0.16 * mudPatch;
            vec3 soilTint = mix(vec3(0.76, 0.54, 0.36), vec3(0.40, 0.26, 0.17), rutDepth);
            diffuseColor.rgb = alb * soilTint * mix(0.70, 1.0, ao) * macro;
            diffuseColor.rgb *= mix(1.0, 0.76, mudWet * 0.6);
            diffuseColor.a = smoothstep(0.0, 0.48, vMudMask);
            if (diffuseColor.a < 0.02) discard;`,
          )
          .replace(
            "#include <roughnessmap_fragment>",
            `#include <roughnessmap_fragment>
            float rMap = texture2D(mudRough, vMudWorld.xz * 0.42).g;
            float dR = texture2D(mudDeform, vMudDeformUv).r;
            float rRut = clamp((${(NEUTRAL / 255).toFixed(4)} - dR) * 2.4, 0.0, 1.0);
            roughnessFactor = mix(clamp(rMap, 0.52, 0.88), mix(.28,.4,mudPatch), clamp(rRut * 0.72 + mudWet * 0.35, 0.0, 0.9));`,
          )
          .replace(
            "#include <normal_fragment_maps>",
            `#include <normal_fragment_maps>
            vec2 nUV = vMudWorld.xz * 0.42;
            vec2 mNorm = texture2D(mudNormal, nUV).xy * 2.0 - 1.0;
            float hL = texture2D(mudDeform, vMudDeformUv - vec2(mudTexel.x, 0.0)).r;
            float hR = texture2D(mudDeform, vMudDeformUv + vec2(mudTexel.x, 0.0)).r;
            float hN = texture2D(mudDeform, vMudDeformUv - vec2(0.0, mudTexel.y)).r;
            float hS = texture2D(mudDeform, vMudDeformUv + vec2(0.0, mudTexel.y)).r;
            vec3 tX = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
            vec3 tZ = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
            vec2 rutSlope = vec2(hL - hR, hN - hS) * 2.8 * vMudMask;
            float fade=mudDetail*(1.-smoothstep(18.,80.,length(vViewPosition)));
            normal = normalize(normal + tX * (mNorm.x * 0.48 * fade + rutSlope.x) + tZ * (mNorm.y * 0.48 * fade + rutSlope.y));`,
          );
    };
    mat.customProgramCacheKey = () => "mud-bed";

    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(def.x, 0, def.z);
    mesh.receiveShadow = true;
    scene.add(mesh);
    beds.push({
      def,
      mesh,
      nx,
      nz,
      data,
      baseline,
      touchTime,
      recoveryCredit: new Float32Array(nx * nz),
      tex,
      mat,
      active: false,
    });
  }

  function stampPoint(
    b: MudBedState,
    wx: number,
    wz: number,
    sink: number,
    slip: number,
    dt: number,
  ) {
    const halfW = b.def.w * 0.5,
      halfL = b.def.l * 0.5;
    const lx = wx - b.def.x,
      lz = wz - b.def.z;
    if (Math.abs(lx) > halfW || Math.abs(lz) > halfL) return false;

    const gx = ((lx + halfW) / b.def.w) * (b.nx - 1);
    const gz = ((lz + halfL) / b.def.l) * (b.nz - 1);
    const ix0 = Math.max(1, Math.floor(gx - 3));
    const ix1 = Math.min(b.nx - 2, Math.ceil(gx + 3));
    const iz0 = Math.max(1, Math.floor(gz - 3));
    const iz1 = Math.min(b.nz - 2, Math.ceil(gz + 3));

    const targetSink = Math.round(
      NEUTRAL - clamp(sink / b.def.depth, 0.25, 1.05) * 145,
    );
    const rate = clamp(dt * (5.5 + slip * 10), 0.05, 0.55);
    let dirty = false;

    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const dx = (ix - gx) * CELL;
        const dz = (iz - gz) * CELL;
        const r = Math.hypot(dx, dz);
        const idx = iz * b.nx + ix;
        const cur = b.data[idx];
        if (r < 0.38) {
          const f = 1 - r / 0.38;
          const next = Math.round(cur + (targetSink - cur) * rate * f);
          b.touchTime[idx] = mudClock;
          b.recoveryCredit[idx] = 0;
          b.active = true;
          if (next < cur) {
            b.data[idx] = Math.max(18, next);
            dirty = true;
          }
        } else if (r < 0.74 && cur >= NEUTRAL - 6) {
          // Displace mud upward ONLY onto undisturbed outer cells so passing
          // tires never refill the trench carved directly behind them.
          const berm = Math.min(238, NEUTRAL + 38);
          if (cur < berm) {
            const f = (1 - (r - 0.38) / 0.36) * 0.35;
            const next = Math.round(cur + (berm - cur) * rate * f);
            if (next > cur) {
              b.data[idx] = next;
              b.touchTime[idx] = mudClock;
              b.recoveryCredit[idx] = 0;
              b.active = true;
              dirty = true;
            }
          }
        }
      }
    }
    return dirty;
  }

  function rutAt(wx: number, wz: number) {
    for (const b of beds) {
      const halfW = b.def.w * 0.5,
        halfL = b.def.l * 0.5;
      const lx = wx - b.def.x,
        lz = wz - b.def.z;
      if (Math.abs(lx) > halfW || Math.abs(lz) > halfL) continue;
      const ix = clamp(
        Math.round(((lx + halfW) / b.def.w) * (b.nx - 1)),
        0,
        b.nx - 1,
      );
      const iz = clamp(
        Math.round(((lz + halfL) / b.def.l) * (b.nz - 1)),
        0,
        b.nz - 1,
      );
      const val = b.data[iz * b.nx + ix];
      return Math.max(
        0,
        ((NEUTRAL - val) / 255) * Math.max(0.65, b.def.depth * 1.45),
      );
    }
    return 0;
  }

  function surfaceAt(wx: number, wz: number): number | undefined {
    for (const b of beds) {
      const halfW = b.def.w * 0.5,
        halfL = b.def.l * 0.5;
      const lx = wx - b.def.x,
        lz = wz - b.def.z;
      if (Math.abs(lx) > halfW || Math.abs(lz) > halfL) continue;
      const edge = mudMaskAt(wx, wz, b.def);
      if (edge <= 0) continue;
      const fx = clamp(((lx + halfW) / b.def.w) * (b.nx - 1), 0, b.nx - 1);
      const fz = clamp(((lz + halfL) / b.def.l) * (b.nz - 1), 0, b.nz - 1);
      const x0 = Math.floor(fx),
        z0 = Math.floor(fz);
      const x1 = Math.min(b.nx - 1, x0 + 1),
        z1 = Math.min(b.nz - 1, z0 + 1);
      const tx = fx - x0,
        tz = fz - z0;
      const val =
        (b.data[z0 * b.nx + x0] * (1 - tx) +
          b.data[z0 * b.nx + x1] * tx) *
          (1 - tz) +
        (b.data[z1 * b.nx + x0] * (1 - tx) +
          b.data[z1 * b.nx + x1] * tx) *
          tz;
      const depthScale = Math.max(0.65, b.def.depth * 1.45);
      // Match displaced mud height (trenches & berms) + half of max micro noise.
      return (
        surfaceGround(wx, wz) +
        (0.015 + ((val - NEUTRAL) / 255) * depthScale + 0.025) * edge
      );
    }
    return undefined;
  }

  return {
    rutAt,
    surfaceAt,
    update(d: Drive, dt: number, wet: number) {
      wetUniform.value = wet;
      mudClock += dt;
      recoverAccum += dt;
      const doRecover = recoverAccum >= 0.5;
      const recDt = doRecover ? recoverAccum : 0;
      if (doRecover) recoverAccum = 0;
      const px = d.position.x,
        pz = d.position.z;

      for (const b of beds) {
        const dist = Math.hypot(px - b.def.x, pz - b.def.z);
        b.mesh.visible = dist < 240;
        let dirty = false;

        if (dist <= 60) {
          for (let wi = 0; wi < d.wheels.length; wi++) {
            const w = d.wheels[wi];
            if (!w.contact) continue;
            const prev = prevPoints[wi];
            if (hasPrev[wi] && !d.justReset) {
              const distMoved = Math.hypot(
                w.point.x - prev.x,
                w.point.z - prev.z,
              );
              const steps = clamp(Math.ceil(distMoved / 0.14), 1, 8);
              const movingOrSpinning = distMoved > 0.004 || w.slip > 0.08;
              if (movingOrSpinning) {
                for (let s = 1; s <= steps; s++) {
                  const f = s / steps;
                  const sx = prev.x + (w.point.x - prev.x) * f;
                  const sz = prev.z + (w.point.z - prev.z) * f;
                  if (stampPoint(b, sx, sz, w.sink, w.slip, dt / steps))
                    dirty = true;
                }
              }
            } else {
              if (stampPoint(b, w.point.x, w.point.z, w.sink, w.slip, dt))
                dirty = true;
            }
          }
        }

        // Delayed gradual mud recovery (only for cells untouched > MUD_HOLD_SECONDS)
        if (doRecover && b.active) {
          let anyActive = false;
          for (let idx = 0; idx < b.data.length; idx++) {
            const tt = b.touchTime[idx];
            if (tt < 0) continue;
            const cur = b.data[idx];
            const base = b.baseline[idx];
            if (cur === base) {
              b.touchTime[idx] = -1;
              continue;
            }
            anyActive = true;
            const age = mudClock - tt;
            if (age <= MUD_HOLD_SECONDS) continue;
            const depthRatio = Math.min(1, Math.abs(base - cur) / 140);
            const dur = MUD_RECOVER_SECONDS * (1 + depthRatio * 0.6);
            b.recoveryCredit[idx] += (recDt / dur) * 255;
            const step = Math.floor(b.recoveryCredit[idx]);
            b.recoveryCredit[idx] -= step;
            const next =
              cur < base
                ? Math.min(base, cur + step)
                : Math.max(base, cur - step);
            if (next !== cur) {
              b.data[idx] = next;
              dirty = true;
              if (next === base) b.touchTime[idx] = -1;
            }
          }
          b.active = anyActive;
        }
        if (dirty) b.tex.needsUpdate = true;
      }

      for (let wi = 0; wi < d.wheels.length; wi++) {
        const w = d.wheels[wi];
        if (w.contact) {
          prevPoints[wi].copy(w.point);
          hasPrev[wi] = true;
        } else {
          hasPrev[wi] = false;
        }
      }
    },
    dispose() {
      for (const b of beds) {
        b.mesh.geometry.dispose();
        b.mat.dispose();
        b.tex.dispose();
      }

    },
  };
}
