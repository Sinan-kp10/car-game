import * as T from "three";
import type { Drive } from "../vehicle/drive";
import { ground, poolAt } from "../world/map";

export function waterSurface(earth: T.Texture) {
  const time = { value: 0 },
    rain = { value: 0 },
    detail = { value: 1 };
  const wakes = {
    value: Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, -10)),
  };
  const material = new T.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.16,
    metalness: 0,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    ior: 1.333,
    specularIntensity: 1,
    envMapIntensity: 1.1,
  });
  material.name = "depth-water";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      waterTime: time,
      waterRain: rain,
      waterDetail: detail,
      waterWakes: wakes,
      waterBed: { value: earth },
    });
    shader.vertexShader =
      "attribute float waterDepth; attribute float waterSilt; varying float depth; varying float silt; varying vec3 waterPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nwaterPoint=(modelMatrix*vec4(position,1.)).xyz;depth=waterDepth;silt=waterSilt;",
      );
    shader.fragmentShader =
      `varying float depth; varying float silt; varying vec3 waterPoint;
      uniform float waterTime,waterRain,waterDetail; uniform vec4 waterWakes[4]; uniform sampler2D waterBed;\n` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
        if(depth<=0.) discard;
        float absorption=1.-exp(-depth*mix(1.15,5.0,silt));
        vec3 tint=mix(vec3(.065,.115,.085),vec3(.16,.115,.065),silt);
        // Bed-texture distortion approximates shallow refraction without a scene capture.
        vec2 bend=vec2(sin(waterPoint.z*2.1+waterTime*.7),cos(waterPoint.x*1.7-waterTime*.9));
        vec2 bedUV=.012+.476*abs(fract((waterPoint.xz+bend*min(depth,.4)*.12)*.103)*2.-1.);
        vec3 bed=texture2D(waterBed,bedUV+vec2(0.,.5)).rgb;
        diffuseColor.rgb=mix(bed*.7,tint,absorption*.85+.15);
        vec3 N=normalize(vNormal), V=normalize(vViewPosition);
        float fresnel=.02+.98*pow(1.-clamp(abs(dot(N,V)),0.,1.),5.);
        diffuseColor.a=clamp(.04+absorption*.74+fresnel*.22,0.,.95)*smoothstep(0.,.025,depth);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
        vec2 p=waterPoint.xz;
        vec2 d1=vec2(.86,.51), d2=vec2(-.42,.91), d3=vec2(.31,-.95);
        vec2 wave=(d1*sin(dot(p,d1)*2.4+waterTime*1.5)+d2*cos(dot(p,d2)*3.1-waterTime*1.25))*.018;
        wave+=(d3*sin(dot(p,d3)*6.8+waterTime*2.4)+d1*cos(dot(p,d1)*9.2-waterTime*2.0))*.007*waterDetail;
        vec2 cell=floor(p*1.4);
        float hash=fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453);
        float age=fract(waterTime*.55+hash);
        float ring=length(fract(p*1.4)-vec2(.2+.6*hash,.2+.6*fract(hash*7.1)));
        float ripple=sin((ring-age*.65)*40.)*exp(-abs(ring-age*.65)*26.)*(1.-age)*.006*waterRain*waterDetail;
        for(int i=0;i<4;i++) {
          vec4 wake=waterWakes[i];
          vec2 delta=p-wake.xy; float radius=length(delta), age=waterTime-wake.w;
          float envelope=exp(-abs(radius-age*1.8)*5.)*max(0.,1.-age/2.);
          wave+=delta/max(radius,.02)*sin((radius-age*1.8)*15.)*envelope*wake.z*.025;
        }
        vec3 tangent=(viewMatrix*vec4(1.,0.,0.,0.)).xyz;
        vec3 bitangent=(viewMatrix*vec4(0.,0.,1.,0.)).xyz;
        normal=normalize(normal+tangent*(wave.x+ripple)+bitangent*(wave.y+ripple));`,
        );
  };
  function depth(mesh: T.Mesh, turbidity = 0.08) {
    mesh.updateMatrixWorld(true);
    const pos = mesh.geometry.getAttribute("position"),
      values = new Float32Array(pos.count);
    const point = new T.Vector3();
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      values[i] = point.y - ground(point.x, point.z);
    }
    mesh.geometry.setAttribute("waterDepth", new T.BufferAttribute(values, 1));
    mesh.geometry.setAttribute(
      "waterSilt",
      new T.BufferAttribute(new Float32Array(pos.count).fill(turbidity), 1),
    );
    mesh.receiveShadow = true;
  }
  return {
    material,
    depth,
    update(
      t: number,
      wet: number,
      q: number,
      wheels: Drive["wheels"],
      speed = 0,
      raining = wet,
    ) {
      time.value = t;
      rain.value = raining;
      detail.value = q > 0 ? 1 : 0;
      for (let i = 0; i < 4; i++) {
        const w = wheels[i],
          wake = wakes.value[i];
        if (!w.contact || w.kind !== "water" || (q === 0 && i > 1)) continue;
        const depth = Math.max(
          0,
          (poolAt(w.point.x, w.point.z)?.[2] ?? 0.084) - w.point.y,
        );
        const movement = Math.abs(w.spin - w.previousSpin) * 0.483 * 120;
        const strength =
          Math.min(1.5, (Math.abs(speed) + movement) / 9) *
          Math.min(1, depth * 5);
        if (strength > 0.03 && t - wake.w > 0.18)
          wake.set(w.point.x, w.point.z, strength, t);
      }
      material.roughness = 0.13 + wet * 0.09 + (q === 0 ? 0.035 : 0);
    },
  };
}
