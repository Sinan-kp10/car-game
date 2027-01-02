import * as T from "three";

export const materialDetail = { value: 1 };
export const envPbrMaps: Record<string, T.Texture> = {};
let envPbrLoaded = false;
export async function loadEnvPbrMaps() {
  if (envPbrLoaded) return envPbrMaps;
  const loader = new T.TextureLoader();
  const entries: [string, string, boolean][] = [
    ["ground-Diffuse", "./assets/pbr/forest_ground_04-Diffuse.jpg", true],
    ["ground-nor_gl", "./assets/pbr/forest_ground_04-nor_gl.jpg", false],
    ["ground-Rough", "./assets/pbr/forest_ground_04-Rough.jpg", false],
    ["ground-AO", "./assets/pbr/forest_ground_04-AO.jpg", false],
    ["rock-Diffuse", "./assets/pbr/rock/Diffuse.jpg", true],
    ["rock-nor_gl", "./assets/pbr/rock/nor_gl.jpg", false],
    ["rock-Rough", "./assets/pbr/rock/Rough.jpg", false],
    ["rock-AO", "./assets/pbr/rock/AO.jpg", false],
    ["concrete-Diffuse", "./assets/pbr/concrete_wall_006-Diffuse.jpg", true],
    ["concrete-nor_gl", "./assets/pbr/concrete_wall_006-nor_gl.jpg", false],
    ["concrete-Rough", "./assets/pbr/concrete_wall_006-Rough.jpg", false],
    ["concrete-AO", "./assets/pbr/concrete_wall_006-AO.jpg", false],
  ];
  await Promise.all(
    entries.map(async ([key, url, srgb]) => {
      const tex = await loader.loadAsync(url);
      tex.wrapS = tex.wrapT = T.RepeatWrapping;
      tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
      tex.anisotropy = 4;
      envPbrMaps[key] = tex;
    }),
  );
  envPbrLoaded = true;
  return envPbrMaps;
}
/** World-space PBR detail projection matching main branch texturedDetail(). */
export function texturedDetail(
  material: T.MeshStandardMaterial,
  asset: "ground" | "concrete",
  amount: number,
  metres: number,
) {
  const diff = envPbrMaps[`${asset}-Diffuse`];
  const norm = envPbrMaps[`${asset}-nor_gl`];
  const rough = envPbrMaps[`${asset}-Rough`];
  const ao = envPbrMaps[`${asset}-AO`];
  if (!diff || !norm || !rough || !ao) return;
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.detailStrength = materialDetail;
    shader.uniforms.detailDiffuse = { value: diff };
    shader.uniforms.detailnor_gl = { value: norm };
    shader.uniforms.detailRough = { value: rough };
    shader.uniforms.detailAO = { value: ao };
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
        float detailSurface=${asset === "ground" ? "smoothstep(.45,.85,worldN.y)" : "1."};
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
        vec2 duvdx=dFdx(detailUV),duvdy=dFdy(detailUV);
        vec3 dpdx=dFdx(-vViewPosition),dpdy=dFdy(-vViewPosition);
        if(detailFade>0.) {
          vec2 grain=textureGrad(detailnor_gl,detailUV,duvdx,duvdy).xy*2.-1.;
          vec3 tangent=dpdx*duvdy.y-dpdy*duvdx.y;
          vec3 bitangent=-dpdx*duvdy.x+dpdy*duvdx.x;
          tangent/=max(length(tangent),.0001); bitangent/=max(length(bitangent),.0001);
          normal=normalize(normal+(tangent*grain.x+bitangent*grain.y)*${(amount * 0.25).toFixed(2)}*detailFade);
        }`,
        );
  };
  material.customProgramCacheKey = () => `detail-${asset}-${amount}-${metres}`;
}
export const surfaceNoise = `
float surfaceHash(vec2 p){vec3 v=fract(vec3(p.xyx)*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
float surfaceNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(surfaceHash(i),surfaceHash(i+vec2(1,0)),f.x),mix(surfaceHash(i+vec2(0,1)),surfaceHash(i+1.),f.x),f.y);}
`;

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
