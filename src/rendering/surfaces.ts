import * as T from "three";

export const materialDetail = { value: 1 };
export const surfaceNoise = `
float surfaceHash(vec2 p){vec3 v=fract(vec3(p.xyx)*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
float surfaceNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(surfaceHash(i),surfaceHash(i+vec2(1,0)),f.x),mix(surfaceHash(i+vec2(0,1)),surfaceHash(i+1.),f.x),f.y);}
`;
export const surfaceMaps: Record<string, T.Texture> = {};
export async function loadSurfaceMaps() {
  const loader = new T.TextureLoader();
  await Promise.all(
    ["concrete_wall_006", "forest_ground_04"].flatMap((asset) =>
      ["Diffuse", "nor_gl", "Rough", "AO"].map(async (name) => {
        const texture = await loader.loadAsync(
          `./assets/pbr/${asset}-${name}.jpg`,
        );
        texture.wrapS = texture.wrapT = T.RepeatWrapping;
        texture.colorSpace =
          name === "Diffuse" ? T.SRGBColorSpace : T.NoColorSpace;
        texture.anisotropy = 4;
        surfaceMaps[`${asset}-${name}`] = texture;
      }),
    ),
  );
}

// World-space projection keeps texel size consistent on instanced buildings,
// roadside props and terrain, without adding draw calls or per-object textures.
export function texturedDetail(
  material: T.MeshStandardMaterial,
  asset: string,
  amount: number,
  metres: number,
) {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.detailStrength = materialDetail;
    for (const name of ["Diffuse", "nor_gl", "Rough", "AO"])
      shader.uniforms[`detail${name}`] = {
        value: surfaceMaps[`${asset}-${name}`],
      };
    shader.vertexShader =
      "varying vec3 detailPoint;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
      vec4 detailPosition=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      detailPosition=instanceMatrix*detailPosition;
      #endif
      detailPoint=(modelMatrix*detailPosition).xyz;`,
      );
    shader.fragmentShader =
      `varying vec3 detailPoint;
      uniform float detailStrength; uniform sampler2D detailDiffuse,detailnor_gl,detailRough,detailAO;\n` +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
        vec3 worldN=abs(inverseTransformDirection(normalize(vNormal),viewMatrix));
        vec2 detailUV=worldN.y>max(worldN.x,worldN.z)?detailPoint.xz:
          worldN.x>worldN.z?detailPoint.zy:detailPoint.xy;
        detailUV/=${metres.toFixed(2)};
        float detailFade=detailStrength*(1.-smoothstep(18.,100.,length(vViewPosition)));
        vec3 detailColor=texture2D(detailDiffuse,detailUV).rgb;
        float detailSurface=${asset === "forest_ground_04" ? "smoothstep(.45,.85,worldN.y)" : "1."};
        diffuseColor.rgb*=mix(vec3(1.),clamp(detailColor*2.,vec3(.25),vec3(1.4)),${amount.toFixed(2)}*(.4+.6*detailFade)*detailSurface);
        diffuseColor.rgb*=mix(1.,texture2D(detailAO,detailUV).r,${(amount * 0.3).toFixed(2)}*detailSurface);`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
        roughnessFactor*=mix(1.,max(.65,texture2D(detailRough,detailUV).g),${amount.toFixed(2)});`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
        vec2 grain=texture2D(detailnor_gl,detailUV).xy*2.-1.;
        vec3 dpdx=dFdx(-vViewPosition),dpdy=dFdy(-vViewPosition);
        vec2 duvdx=dFdx(detailUV),duvdy=dFdy(detailUV);
        vec3 tangent=dpdx*duvdy.y-dpdy*duvdx.y;
        vec3 bitangent=-dpdx*duvdy.x+dpdy*duvdx.x;
        tangent/=max(length(tangent),.0001); bitangent/=max(length(bitangent),.0001);
        normal=normalize(normal+(tangent*grain.x+bitangent*grain.y)*${(amount * 0.25).toFixed(2)}*detailFade);`,
        );
  };
  material.customProgramCacheKey = () => `detail-${asset}-${amount}-${metres}`;
}

// Same world-space accumulation mask in the road shader and tyre effects.
export function puddleAt(x: number, z: number, wet: number) {
  const basin =
    (Math.sin(x * 0.73 + Math.sin(z * 0.19)) *
      Math.sin(z * 0.51 + Math.cos(x * 0.31)) +
      0.35 * Math.sin(x * 1.73 + z * 0.93) +
      0.18 * Math.cos(z * 2.11 - x * 0.57)) /
    1.53;
  const permanent = T.MathUtils.smoothstep(basin, 0.58, 0.82) * 0.85;
  const rain =
    T.MathUtils.smoothstep(basin, 0.32, 0.7) *
    T.MathUtils.smoothstep(wet, 0.35, 0.95);
  return Math.max(permanent, rain);
}
