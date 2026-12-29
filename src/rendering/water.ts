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
        float absorption=1.-exp(-max(depth,0.)*1.5);
        float foam=smoothstep(.09,.0,depth)*(.08+.06*sin(waterPoint.x*3.+waterTime*2.2));
        diffuseColor.rgb=mix(vec3(.17,.27,.22),vec3(.018,.085,.10),absorption)+vec3(foam);
        float fresnel=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),5.);
        diffuseColor.a=(mix(.035,.91,absorption)+fresnel*.12+foam*.5)*smoothstep(0.,.12,depth);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
        vec2 p=waterPoint.xz;
        vec2 wave=vec2(sin(p.x*2.1+p.y*.8+waterTime*1.3),cos(p.y*2.7-p.x*.4+waterTime*1.1))*.038;
        wave+=vec2(sin(p.x*8.+waterTime*2.),cos(p.y*9.-waterTime*1.8))*.012*waterDetail;
        float ripple=sin(length(fract(p*1.8)-.5)*45.-waterTime*12.)*.004*waterRain*waterDetail;
        vec2 delta=p-waterWake.xy; float distanceToWake=length(delta);
        wave+=normalize(delta+vec2(.001))*sin(distanceToWake*12.-waterTime*7.)*
          exp(-distanceToWake*.8)*waterWake.z*.018*waterDetail;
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
