import { waterReflection } from "./reflections";
import * as T from "three";
import type { Drive } from "../vehicle/drive";
import { ground, mudBedAt, poolAt } from "../world/map";

export type WaterEnv = {
  sunDir: T.Vector3;
  sunColor: T.Color;
  night: number;
  cloud: number;
  fogColor: T.Color;
};

export function waterSurface(earth: T.Texture) {
  const time = { value: 0 },
    rain = { value: 0 },
    detail = { value: 1 },
    nightU = { value: 0 },
    cloudU = { value: 0 },
    sunDirU = { value: new T.Vector3(-0.6, 0.6, 0.3).normalize() },
    sunColorU = { value: new T.Color(0xfff4d6) },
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
      waterBed: { value: earth },
      waterNight: nightU,
      waterCloud: cloudU,
      waterSunDir: sunDirU,
      waterSunColor: sunColorU,
      waterSkyTop: skyTopU,
      waterSkyHoriz: skyHorizU,
    });
    shader.vertexShader =
      "attribute float waterDepth; attribute float waterSilt; varying float depth; varying float silt; varying vec3 waterPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nwaterPoint=(modelMatrix*vec4(position,1.)).xyz;depth=waterDepth;silt=waterSilt;",
      );
    shader.fragmentShader =
      `varying float depth; varying float silt; varying vec3 waterPoint;
      uniform float waterTime,waterRain,waterDetail,waterNight,waterCloud;
      uniform vec3 waterSunDir,waterSunColor,waterSkyTop,waterSkyHoriz;
      uniform sampler2D waterReflection; uniform mat4 waterReflectionMatrix;
      uniform float waterReflectionPlane,waterReflectionStrength;
      uniform vec4 waterWakes[8]; uniform sampler2D waterBed;\n` +
      shader.fragmentShader
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
        vec2 p=waterPoint.xz;
        vec2 d1=vec2(.86,.51), d2=vec2(-.42,.91), d3=vec2(.31,-.95);
        vec2 wave=(d1*sin(dot(p,d1)*2.4+waterTime*1.5)+d2*cos(dot(p,d2)*3.1-waterTime*1.25))*.020;
        wave+=(d3*sin(dot(p,d3)*6.8+waterTime*2.4)+d1*cos(dot(p,d1)*9.2-waterTime*2.0))*.008*waterDetail;
        vec2 cell=floor(p*1.4);
        float hash=fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453);
        float age=fract(waterTime*.55+hash);
        float ring=length(fract(p*1.4)-vec2(.2+.6*hash,.2+.6*fract(hash*7.1)));
        float ripple=sin((ring-age*.65)*40.)*exp(-abs(ring-age*.65)*26.)*(1.-age)*.007*waterRain*waterDetail;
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
        float absorption=1.-exp(-depth*mix(1.15,4.8,silt));
        vec3 tint=mix(vec3(.048,.118,.092),vec3(.165,.112,.062),silt);
        // Refracted riverbed approximation shifted by surface depth & animated waves
        vec2 bend=vec2(sin(waterPoint.z*2.1+waterTime*.7),cos(waterPoint.x*1.7-waterTime*.9));
        vec2 bedUV=.012+.476*abs(fract((waterPoint.xz+bend*min(depth,.45)*.14)*.103)*2.-1.);
        vec3 bed=texture2D(waterBed,bedUV+vec2(0.,.5)).rgb*mix(vec3(.92,.96,.9),vec3(.78,.68,.54),silt);
        vec3 baseCol=mix(bed*.74,tint,absorption*.84+.14);
        // Dynamic sky/horizon Fresnel reflection & subtle sunlit/moonlit glint (no extra render pass)
        vec3 N=normalize(vNormal), V=normalize(vViewPosition);
        vec3 reflDir=inverseTransformDirection(reflect(-V,N),viewMatrix);
        float reflElev=clamp(reflDir.y*.5+.5,0.,1.);
        vec3 skyRefl=mix(waterSkyHoriz,waterSkyTop,pow(reflElev,.65));
        vec4 reflected=waterReflectionMatrix*vec4(waterPoint,1.);
        vec2 reflectionUV=reflected.xy/max(reflected.w,.001);
        reflectionUV+=bend*.0015*min(depth,1.);
        float edge=smoothstep(0.,.06,min(min(reflectionUV.x,reflectionUV.y),min(1.-reflectionUV.x,1.-reflectionUV.y)));
        if(waterReflectionStrength>.5 && abs(waterPoint.y-waterReflectionPlane)<.025 && reflected.w>0.)
          skyRefl=mix(skyRefl,texture2D(waterReflection,clamp(reflectionUV,.001,.999)).rgb,edge*.92);
        float fresnel=.03+.97*pow(1.-clamp(abs(dot(N,V)),0.,1.),4.6);
        vec3 lDir=normalize((viewMatrix*vec4(waterSunDir,0.)).xyz);
        vec3 hVec=normalize(lDir+V);
        float glint=pow(max(dot(N,hVec),0.),mix(240.,64.,waterRain))*(1.-waterCloud*.72)*mix(1.25,.55,waterNight);
        vec3 col=mix(baseCol,skyRefl,clamp(fresnel*(1.-silt*.32),0.,.88))+waterSunColor*glint*.7;
        // Soft shoreline meniscus blend (subtle foam/damp rim right along water edge)
        float shore=1.-smoothstep(0.,.065,depth);
        col=mix(col,col*1.08+vec3(.07,.075,.07),shore*.38*(1.-silt*.5));
        diffuseColor.rgb=col;
        diffuseColor.a=clamp(.12+absorption*.76+fresnel*.28,0.,.96)*smoothstep(0.,.022,depth);`,
        );
  };
  material.customProgramCacheKey = () => "depth-water-planar-v3";
  function depth(mesh: T.Mesh, turbidity = 0.08) {
    mesh.updateMatrixWorld(true);
    const pos = mesh.geometry.getAttribute("position"),
      values = new Float32Array(pos.count);
    const point = new T.Vector3();
    for (let i = 0; i < pos.count; i++) {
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
    mesh.receiveShadow = true;
    if (values.some(value => value > 0)) reflection.add(mesh);
  }
  return {
    material,
    depth,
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
        nightU.value = env.night;
        cloudU.value = env.cloud;
        sunDirU.value.copy(env.sunDir);
        sunColorU.value.copy(env.sunColor);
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
          (poolAt(w.point.x, w.point.z)?.[2] ?? 0.084) - w.point.y,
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
