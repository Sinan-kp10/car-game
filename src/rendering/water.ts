import * as T from "three";
import { ground } from "../world/map";

export function waterSurface() {
  const time = { value: 0 },
    rain = { value: 0 },
    detail = { value: 1 };
  const wake = { value: new T.Vector4(0, 0, 0, 0) };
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
      waterWake: wake,
    });
    shader.vertexShader =
      "attribute float waterDepth; varying float depth; varying vec3 waterPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nwaterPoint=(modelMatrix*vec4(position,1.)).xyz;depth=waterDepth;",
      );
    shader.fragmentShader =
      `varying float depth; varying vec3 waterPoint;
      uniform float waterTime,waterRain,waterDetail; uniform vec4 waterWake;\n` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
        float absorption=1.-exp(-max(depth,0.)*1.45);
        float foam=smoothstep(.11,.0,depth)*(.10+.06*sin(waterPoint.x*2.7+waterPoint.z*1.3+waterTime*2.1));
        diffuseColor.rgb=mix(vec3(.16,.28,.23),vec3(.016,.072,.092),absorption)+vec3(foam*.88);
        vec3 N=normalize(vNormal), V=normalize(vViewPosition);
        float fresnel=0.025+0.975*pow(1.-clamp(abs(dot(N,V)),0.,1.),5.);
        diffuseColor.a=(mix(.06,.92,absorption)+fresnel*.18+foam*.5)*smoothstep(0.,.14,depth);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
        vec2 p=waterPoint.xz;
        vec2 d1=vec2(.86,.51), d2=vec2(-.42,.91), d3=vec2(.31,-.95);
        vec2 wave=(d1*sin(dot(p,d1)*2.4+waterTime*1.5)+d2*cos(dot(p,d2)*3.1-waterTime*1.25))*.034;
        wave+=(d3*sin(dot(p,d3)*6.8+waterTime*2.4)+d1*cos(dot(p,d1)*9.2-waterTime*2.0))*.013*waterDetail;
        float ripple=sin(length(fract(p*1.9)-.5)*46.-waterTime*12.)*.0055*waterRain*waterDetail;
        vec2 delta=p-waterWake.xy; float distanceToWake=length(delta);
        wave+=normalize(delta+vec2(.001))*sin(distanceToWake*12.-waterTime*7.)*
          exp(-distanceToWake*.8)*waterWake.z*.020*waterDetail;
        vec3 tangent=(viewMatrix*vec4(1.,0.,0.,0.)).xyz;
        vec3 bitangent=(viewMatrix*vec4(0.,0.,1.,0.)).xyz;
        normal=normalize(normal+tangent*(wave.x+ripple)+bitangent*(wave.y+ripple));`,
        );
  };
  function depth(mesh: T.Mesh) {
    mesh.updateMatrixWorld(true);
    const pos = mesh.geometry.getAttribute("position"),
      values = new Float32Array(pos.count);
    const point = new T.Vector3();
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      values[i] = Math.max(0, point.y - ground(point.x, point.z));
    }
    mesh.geometry.setAttribute("waterDepth", new T.BufferAttribute(values, 1));
    mesh.receiveShadow = true;
  }
  return {
    material,
    depth,
    update(t: number, wet: number, q: number, x = 0, z = 0, speed = 0) {
      time.value = t;
      rain.value = wet;
      detail.value = q > 0 ? 1 : 0;
      wake.value.set(x, z, Math.min(4, Math.abs(speed)), 0);
      material.roughness = q === 0 ? 0.3 : 0.14 + wet * 0.08;
    },
  };
}
