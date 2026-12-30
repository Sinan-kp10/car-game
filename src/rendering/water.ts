import { waterReflection } from "./reflections";
import * as T from "three";
import type { Drive } from "../vehicle/drive";
import { ground, mudBedAt, poolAt } from "../world/map";
import { waterLevelAt } from "../world/water-network";

export type WaterEnv = {
  sunDir: T.Vector3;
  sunColor: T.Color;
  night: number;
  cloud: number;
  fogColor: T.Color;
};

export function waterSurface() {
  const time = { value: 0 },
    rain = { value: 0 },
    detail = { value: 1 },
    skyTopU = { value: new T.Color(0x3a6fa8) },
    skyHorizU = { value: new T.Color(0xc8d8e6) },
    cloudSkyColor = new T.Color(0x5d6a75),
    nightSkyColor = new T.Color(0x0b1630);
  const wakes = {
    value: Array.from({ length: 8 }, () => new T.Vector4(0, 0, 0, -10)),
  };
  let wakeIdx = 0;
  const material = new T.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.1,
    metalness: 0,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    ior: 1.333,
    specularIntensity: 1,
    envMapIntensity: 0.9,
  });
  material.name = "depth-water";
  const reflection = waterReflection(material);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      ...reflection.uniforms,
      waterTime: time,
      waterRain: rain,
      waterDetail: detail,
      waterWakes: wakes,
      waterSkyTop: skyTopU,
      waterSkyHoriz: skyHorizU,
    });
    shader.vertexShader =
      "attribute float waterDepth; attribute float waterSilt; attribute vec2 waterRock; varying float depth; varying float silt; varying vec2 vRock; varying vec3 waterPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nwaterPoint=(modelMatrix*vec4(position,1.)).xyz;depth=waterDepth;silt=waterSilt;vRock=waterRock;",
      );
    shader.fragmentShader =
      `varying float depth; varying float silt; varying vec2 vRock; varying vec3 waterPoint;
      uniform float waterTime,waterRain,waterDetail;
      uniform vec3 waterSkyTop,waterSkyHoriz;
      uniform sampler2D waterReflection; uniform mat4 waterReflectionMatrix;
      uniform float waterReflectionPlane,waterReflectionStrength;
      uniform vec4 waterWakes[8];\n` +
      shader.fragmentShader
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
        vec2 p=waterPoint.xz;
        // Domain-warped non-periodic wave directions eliminate hexagonal/diamond interference grids.
        vec2 pw=p+vec2(sin(p.y*.37+waterTime*.22),cos(p.x*.31-waterTime*.19))*.45;
        vec2 d1=vec2(.92,.39), d2=vec2(-.28,.96), d3=vec2(.61,-.79), d4=vec2(-.83,-.56);
        vec2 wave=(d1*sin(dot(pw,d1)*2.17+waterTime*1.35)+d2*cos(dot(pw,d2)*3.07-waterTime*1.12))*.018;
        wave+=(d3*sin(dot(pw,d3)*5.31+waterTime*1.95)+d4*cos(dot(pw,d4)*8.43-waterTime*1.65))*.007*waterDetail;
        vec2 cell=floor(p*1.4);
        float hash=fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453);
        float age=fract(waterTime*.55+hash);
        float ring=length(fract(p*1.4)-vec2(.2+.6*hash,.2+.6*fract(hash*7.1)));
        float ripple=sin((ring-age*.65)*40.)*exp(-abs(ring-age*.65)*26.)*(1.-age)*.007*waterRain*waterDetail;
        // Localized ripples & turbulence around exposed river/lake rocks (stronger in flowing rivers)
        float rockNear=vRock.x;
        float rockFlow=vRock.y;
        float rockTurb=0.;
        if(rockNear>.01){
          float speed=mix(1.4,3.8,rockFlow);
          float rWave=sin(p.x*8.5+waterTime*speed)*cos(p.y*7.8-waterTime*speed*.75);
          float rEddy=sin(p.x*5.2-p.y*6.1-waterTime*speed*1.1);
          float smoothNear=smoothstep(.04,.95,rockNear);
          rockTurb=smoothNear*(.42+.38*rWave+.2*rEddy)*mix(.3,1.,rockFlow);
          wave+=vec2(rWave,rEddy)*smoothNear*mix(.01,.028,rockFlow)*waterDetail;
        }
        for(int i=0;i<8;i++) {
          vec4 wake=waterWakes[i];
          vec2 delta=p-wake.xy; float radius=length(delta), wAge=waterTime-wake.w;
          if(wAge>0. && wAge<2.6) {
            float envelope=exp(-abs(radius-wAge*1.9)*4.2)*max(0.,1.-wAge/2.6);
            wave+=delta/max(radius,.02)*sin((radius-wAge*1.9)*14.)*envelope*wake.z*.030;
          }
        }
        vec3 tangent=(viewMatrix*vec4(1.,0.,0.,0.)).xyz;
        vec3 bitangent=(viewMatrix*vec4(0.,0.,1.,0.)).xyz;
        normal=normalize(normal+tangent*(wave.x+ripple)+bitangent*(wave.y+ripple));`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
        if(depth<=0.) discard;
        float absorption=1.-exp(-depth*mix(1.8,6.0,silt));
        vec3 tint=mix(vec3(.048,.118,.092),vec3(.165,.112,.062),silt);
        // Transmission uses the actual terrain already behind the surface.
        vec2 bend=vec2(sin(waterPoint.z*2.1+waterTime*.7),cos(waterPoint.x*1.7-waterTime*.9));
        // Dynamic sky/horizon Fresnel reflection & subtle sunlit/moonlit glint (no extra render pass)
        vec3 N=normalize(vNormal), V=normalize(vViewPosition);
        vec3 reflDir=inverseTransformDirection(reflect(-V,N),viewMatrix);
        float reflElev=clamp(reflDir.y*.5+.5,0.,1.);
        vec3 skyRefl=mix(waterSkyHoriz,waterSkyTop,pow(reflElev,.65));
        vec4 reflected=waterReflectionMatrix*vec4(waterPoint,1.);
        vec2 reflectionUV=reflected.xy/max(reflected.w,.001);
        reflectionUV+=bend*.0015*min(depth,1.);
        float edge=smoothstep(0.,.06,min(min(reflectionUV.x,reflectionUV.y),min(1.-reflectionUV.x,1.-reflectionUV.y)));
        float fresnel=.03+.97*pow(1.-clamp(abs(dot(N,V)),0.,1.),4.6);
        diffuseColor.rgb=tint;
        diffuseColor.a=1.;`,
        )
        .replace(
          "#include <opaque_fragment>",
          `// Fresnel uses the disturbed normal; wakes also distort local reflections.
          fresnel=.02+.98*pow(1.-clamp(abs(dot(normal,V)),0.,1.),5.);
          reflectionUV+=(wave+vec2(ripple))*.025;
          if(waterReflectionStrength>.5 && abs(waterPoint.y-waterReflectionPlane)<.025 && reflected.w>0.)
            skyRefl=mix(skyRefl,texture2D(waterReflection,clamp(reflectionUV,.001,.999)).rgb,edge);
          float coverage=fresnel+(1.-fresnel)*absorption;
          // Normalize for straight-alpha blending: reflection must not be
          // multiplied by water transparency a second time.
          outgoingLight=(outgoingLight*absorption*(1.-fresnel)+skyRefl*fresnel)/max(coverage,.001);
          // Subtle white foam collar & riffle shimmer around exposed rocks (stronger in flowing rivers).
          float rockFoam=clamp(smoothstep(.12,.92,rockNear)*smoothstep(.18,.88,rockTurb)*mix(.10,.44,rockFlow),0.,.46);
          float shoreFoam=smoothstep(.04,.005,depth)*smoothstep(0.,.008,depth)*rockFlow*.09;
          float foam=clamp(rockFoam+shoreFoam,0.,.48);
          outgoingLight=mix(outgoingLight,vec3(.86,.91,.92),foam);
          diffuseColor.a=clamp(coverage*smoothstep(0.,.035,depth)+foam*.38,0.,1.);
          #include <opaque_fragment>`,
        );
  };
  material.customProgramCacheKey = () => "basin-water-v6";
  function depth(mesh: T.Mesh, turbidity = 0.08) {
    mesh.updateMatrixWorld(true);
    const pos = mesh.geometry.getAttribute("position"),
      existing = mesh.geometry.getAttribute("waterDepth"),
      values = existing ? existing.array as Float32Array : new Float32Array(pos.count);
    const point = new T.Vector3();
    for (let i = 0; !existing && i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      values[i] = mudBedAt(point.x, point.z)
        ? 0
        : point.y - ground(point.x, point.z);
    }
    mesh.geometry.setAttribute("waterDepth", new T.BufferAttribute(values, 1));
    mesh.geometry.setAttribute(
      "waterSilt",
      new T.BufferAttribute(new Float32Array(pos.count).fill(turbidity), 1),
    );
    if (!mesh.geometry.getAttribute("waterRock")) {
      mesh.geometry.setAttribute(
        "waterRock",
        new T.BufferAttribute(new Float32Array(pos.count * 2), 2),
      );
    }
    // Disable receiveShadow on transparent water planes to prevent dark shadow-acne patches
    // and diagonal moire lines; riverbed terrain & submerged rocks already receive real shadows.
    mesh.receiveShadow = false;
    mesh.renderOrder = 2;
    if (values.some(value => value > 0)) reflection.add(mesh);
  }
  function bindRocks(
    meshes: T.Mesh[],
    rocks: { x: number; z: number; r: number; flow: number }[],
  ) {
    if (!rocks.length) return;
    const p = new T.Vector3();
    for (const mesh of meshes) {
      const attr = mesh.geometry.getAttribute("waterRock") as T.BufferAttribute;
      const pos = mesh.geometry.getAttribute("position");
      if (!attr || !pos) continue;
      mesh.updateMatrixWorld(true);
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox!;
      const minX = box.min.x + mesh.position.x - 4;
      const maxX = box.max.x + mesh.position.x + 4;
      const minZ = box.min.z + mesh.position.z - 4;
      const maxZ = box.max.z + mesh.position.z + 4;
      const local = rocks.filter(
        (rk) => rk.x >= minX && rk.x <= maxX && rk.z >= minZ && rk.z <= maxZ,
      );
      if (!local.length) continue;
      let changed = false;
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        let best = 0,
          bestFlow = 0;
        for (let k = 0; k < local.length; k++) {
          const rk = local[k];
          const dx = p.x - rk.x,
            dz = p.z - rk.z;
          const dist = Math.hypot(dx, dz);
          const span = rk.r + 2.4;
          if (dist < span) {
            const f = 1 - dist / span;
            const s = f * f;
            if (s > best) {
              best = s;
              bestFlow = rk.flow;
            }
          }
        }
        if (best > 0) {
          attr.setXY(i, best, bestFlow);
          changed = true;
        }
      }
      if (changed) attr.needsUpdate = true;
    }
  }
  return {
    material,
    depth,
    bindRocks,
    reflect: reflection.render,
    dispose: reflection.dispose,
    update(
      t: number,
      wet: number,
      q: number,
      wheels: Drive["wheels"],
      speed = 0,
      raining = wet,
      env?: WaterEnv,
    ) {
      time.value = t;
      rain.value = raining;
      detail.value = [0.35, 0.75, 1.0][q];
      if (env) {
        skyHorizU.value.copy(env.fogColor);
        skyTopU.value
          .setHex(0x1f5ca8)
          .lerp(cloudSkyColor, env.cloud * 0.72)
          .lerp(nightSkyColor, env.night);
      }
      for (let i = 0; i < 4; i++) {
        const w = wheels[i];
        if (!w.contact || w.kind !== "water" || (q === 0 && i > 1)) continue;
        const wDepth = Math.max(
          0,
          (poolAt(w.point.x, w.point.z)?.[2] ?? waterLevelAt(w.point.x, w.point.z)) - w.point.y,
        );
        const movement = Math.abs(w.spin - w.previousSpin) * 0.483 * 120;
        const strength =
          Math.min(1.6, (Math.abs(speed) + movement) / 8) *
          Math.min(1, wDepth * 5);
        const last = wakes.value[(wakeIdx + 7) % 8];
        if (strength > 0.03 && t - last.w > 0.11) {
          wakes.value[wakeIdx].set(w.point.x, w.point.z, strength, t);
          wakeIdx = (wakeIdx + 1) % 8;
        }
      }
      material.roughness = 0.07 + wet * 0.11 + (q === 0 ? 0.04 : 0);
    },
  };
}
