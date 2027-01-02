import * as T from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Project the existing sky into the constant and linear terms of diffuse
// irradiance. The Lambert tree shader can then use the same environment as the
// authored material without a cubemap read or its specular lighting path.
const skyCoefficients = new WeakMap<T.Texture, T.Vector3[]>();
function diffuseSky(source: T.Texture) {
  const cached = skyCoefficients.get(source);
  if (cached) return cached;
  const width = 64, height = 32;
  const image = source.image;
  let canvasPixels: Uint8ClampedArray | undefined;
  if (!(source instanceof T.DataTexture)) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0, width, height);
    canvasPixels = ctx.getImageData(0, 0, width, height).data;
  }
  const terms = Array.from({ length: 4 }, () => new T.Vector3());
  const sample = new T.Vector3(), color = new T.Color();
  let area = 0;
  for (let row = 0; row < height; row++) {
    const v = (row + .5) / height;
    const theta = Math.PI * (source.flipY ? v : 1 - v);
    const sinTheta = Math.sin(theta);
    for (let col = 0; col < width; col++) {
      const u = (col + .5) / width;
      const phi = (u - .5) * 2 * Math.PI;
      if (canvasPixels) {
        const i = 4 * (row * width + col);
        color.setRGB(canvasPixels[i] / 255, canvasPixels[i + 1] / 255, canvasPixels[i + 2] / 255, T.SRGBColorSpace);
        sample.set(color.r, color.g, color.b);
      } else {
        const i = 4 * (Math.floor(v * image.height) * image.width + Math.floor(u * image.width));
        sample.fromArray(image.data, i);
        if (source.type === T.HalfFloatType) {
          sample.set(T.DataUtils.fromHalfFloat(sample.x), T.DataUtils.fromHalfFloat(sample.y), T.DataUtils.fromHalfFloat(sample.z));
        }
      }
      area += sinTheta;
      terms[0].addScaledVector(sample, sinTheta);
      terms[1].addScaledVector(sample, sinTheta * sinTheta * Math.cos(phi));
      terms[2].addScaledVector(sample, sinTheta * Math.cos(theta));
      terms[3].addScaledVector(sample, sinTheta * sinTheta * Math.sin(phi));
    }
  }
  terms[0].multiplyScalar(Math.PI / area);
  for (let i = 1; i < terms.length; i++) terms[i].multiplyScalar(2 * Math.PI / area);
  skyCoefficients.set(source, terms);
  return terms;
}

type TreeLighting = { treeSky: { value: T.Vector3[] }; treeEnvironmentIntensity: { value: number } };

function lightTreeCanopies(material: T.MeshLambertMaterial, lighting: TreeLighting) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    Object.assign(shader.uniforms, lighting);
    // The crossed cards are cutouts through a canopy. Their geometric normals
    // describe the cards, so their facing should not determine canopy lighting.
    // Shape the sky-facing normal around the crown. Keep authored normals
    // for direct light and shadow bias.
    shader.vertexShader = "varying vec3 canopyNormal;\n" + shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
       vec3 crown = vec3(position.x, .30, position.z);
       #ifdef USE_INSTANCING
         crown = mat3(instanceMatrix) * crown;
       #endif
       canopyNormal = mat3(modelViewMatrix) * crown;`,
    );
    shader.fragmentShader = "varying vec3 canopyNormal; uniform vec3 treeSky[4]; uniform float treeEnvironmentIntensity;\n" + shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      // Lower-right atlas slots are authored trunk geometry, not canopy cards.
      `vec3 environmentNormal = (vMapUv.x < .5 || vMapUv.y < .5) ? normalize(canopyNormal) : normal;
       vec3 skyNormal = inverseTransformDirection(environmentNormal, viewMatrix);
       vec3 skyIrradiance = treeSky[0] + treeSky[1] * skyNormal.x + treeSky[2] * skyNormal.y + treeSky[3] * skyNormal.z;
       irradiance += max(skyIrradiance, vec3(0.)) * treeEnvironmentIntensity;
       #include <lights_fragment_end>`,
    );
  };
  material.customProgramCacheKey = () => "tree-canopy-sky-v2-" + key;
  return material;
}

// The pack contains four matched branch/trunk pairs and thirteen standalone
// atlas meshes. Keep the authored relative transforms, discarding display offsets.
function treeGeometries(pack: GLTF) {
  const atlas = document.createElement("canvas");
  atlas.width = 2048;
  atlas.height = 1024;
  const ctx = atlas.getContext("2d")!;
  const slots = {
    Background_Tree_Atlas: {
      x: 0,
      y: 0,
      w: 1024,
      h: 1024,
      u: 0,
      v: 0,
      cols: 1,
      rows: 1,
    },
    Tree_Branches_01: {
      x: 1024,
      y: 0,
      w: 512,
      h: 512,
      u: 0,
      v: 1,
      cols: 1,
      rows: 1,
    },
    Tree_Branches_02: {
      x: 1536,
      y: 0,
      w: 512,
      h: 512,
      u: 0,
      v: 1,
      cols: 1,
      rows: 1,
    },
    Tree_Trunk_01: {
      x: 1024,
      y: 512,
      w: 128,
      h: 100,
      u: -1,
      v: -1,
      cols: 3,
      rows: 5,
    },
    Tree_Trunk_02: {
      x: 1536,
      y: 512,
      w: 64,
      h: 500,
      u: -1,
      v: 0,
      cols: 3,
      rows: 1,
    },
  };
  const meshes = new Map<number, T.Mesh>();
  const materials = new Set<T.MeshStandardMaterial>(),
    textures = new Set<T.Texture>();
  pack.scene.updateMatrixWorld(true);
  pack.scene.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const index = pack.parser.associations.get(obj)?.meshes;
    if (index !== undefined) meshes.set(index, obj);
  });
  const variants = [
    [27, 22],
    [26, 23],
    [28, 24],
    [29, 25],
    ...Array.from({ length: 13 }, (_, i) => [i]),
  ];
  const geometries = variants.map((indices) => {
    const parts = indices.map((index) => {
      const mesh = meshes.get(index);
      if (!mesh)
        throw Error("Tree pack is missing a vegetation mesh: " + index);
      const material = mesh.material as T.MeshStandardMaterial;
      const map = material.map!;
      const slot = slots[material.name as keyof typeof slots];
      const { x, y, w, h, u, v, rows, cols } = slot;
      const insetX = cols === 1 ? 2 : 0,
        insetY = rows === 1 ? 2 : 0;
      if (!textures.has(map))
        for (let row = 0; row < rows; row++)
          for (let col = 0; col < cols; col++)
            ctx.drawImage(
              map.image,
              x + w * col + insetX,
              y + h * row + insetY,
              w - insetX * 2,
              h - insetY * 2,
            );
      materials.add(material);
      textures.add(map);
      const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      const uv = geometry.getAttribute("uv");
      for (let i = 0; i < uv.count; i++)
        uv.setXY(
          i,
          (x +
            insetX +
            T.MathUtils.clamp(uv.getX(i) - u, 0, cols) * (w - insetX * 2)) /
            atlas.width,
          (y +
            insetY +
            T.MathUtils.clamp(uv.getY(i) - v, 0, rows) * (h - insetY * 2)) /
            atlas.height,
        );
      geometry.computeBoundingBox();
      return geometry;
    });
    const geometry = mergeGeometries(parts)!;
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!,
      root = parts[0].boundingBox!;
    const height = bounds.max.y - bounds.min.y;
    geometry.translate(
      -(root.min.x + root.max.x) * 0.5,
      -root.min.y,
      -(root.min.z + root.max.z) * 0.5,
    );
    geometry.scale(1 / height, 1 / height, 1 / height);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    for (const part of parts) part.dispose();
    return geometry;
  });
  for (const mesh of meshes.values()) mesh.geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) {
    texture.dispose();
    texture.image.close?.();
  }
  pack.scene.clear();
  const map = new T.CanvasTexture(atlas);
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  const distant = [4, 10, 7, 8];
  return {
    map,
    trees: geometries.map((geometry, i) => [
      geometry,
      geometry,
      geometries[distant[i] ?? i],
    ]),
  };
}

// Prepared once per session. All streamed batches share the same resources.
export function vegetationAssets(tree: GLTF, grass: GLTF) {
  const { map: treeMap, trees } = treeGeometries(tree);
  const cover: T.BufferGeometry[] = [];
  let grassMap: T.Texture | null = null;
  const grassMaterials = new Set<T.MeshStandardMaterial>();
  const grassGeometries = new Set<T.BufferGeometry>();
  for (const root of grass.scene.children) {
    const parts: T.BufferGeometry[] = [];
    root.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return;
      const material = obj.material as T.MeshStandardMaterial;
      grassMap = material.map;
      grassMaterials.add(material);
      grassGeometries.add(obj.geometry);
      parts.push(obj.geometry);
    });
    const geometry = mergeGeometries(parts)!;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    cover[Number(root.name.split("_")[2])] = geometry;
  }
  for (const material of grassMaterials) material.dispose();
  for (const geometry of grassGeometries) geometry.dispose();
  grass.scene.clear();
  const treeMaterial = new T.MeshLambertMaterial({
    map: treeMap,
    alphaTest: 0.4,
    side: T.DoubleSide,
  });
  const grassMaterial = new T.MeshLambertMaterial({
    map: grassMap,
    alphaTest: 0.6,
    side: T.DoubleSide,
  });
  treeMaterial.name = "GLB forest";
  grassMaterial.name = "GLB grass";
  const treeRange = { value: new T.Vector2(155, 190) },
    grassRange = { value: new T.Vector2(35, 48) };
  const treeLighting: TreeLighting = {
    treeSky: { value: Array.from({ length: 4 }, () => new T.Vector3()) },
    treeEnvironmentIntensity: { value: 0 },
  };
  function fade(material: T.Material, range: typeof treeRange) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.vegetationRange = range;
      shader.vertexShader =
        "varying float vegetationDistance;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          "#include <project_vertex>\n vegetationDistance=length(mvPosition.xyz);",
        );
      shader.fragmentShader =
        "uniform vec2 vegetationRange; varying float vegetationDistance;\n" +
        shader.fragmentShader.replace(
          "#include <alphatest_fragment>",
          `#include <alphatest_fragment>
         if(vegetationDistance >= vegetationRange.y) discard;
         if(vegetationDistance > vegetationRange.x) {
           float coverage=1.-smoothstep(vegetationRange.x,vegetationRange.y,vegetationDistance);
           float threshold=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
           if(coverage<threshold)discard;
         }`,
        );
    };
    material.customProgramCacheKey = () => "vegetation-distance-v1";
  }
  fade(treeMaterial, treeRange);
  lightTreeCanopies(treeMaterial, treeLighting);
  fade(grassMaterial, grassRange);
  // Match the exact natural muted olive-green foliage shader used by the Timber & Highland previews.
  const biomeTint = { value: new T.Color(1.08, 1.12, 1.0) };
  const foliageLight = { value: new T.Vector3(0, 1, 0) };
  const foliageColor = { value: new T.Color(1, 0.98, 0.9) };
  const transmission = { value: 0.6 };
  for (const material of [grassMaterial]) {
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      Object.assign(shader.uniforms, {
        biomeFoliage: biomeTint,
        foliageLight,
        foliageColor,
        transmission,
      });
      shader.vertexShader =
        "varying float crownH; varying float leafVar;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          crownH=clamp(position.y,0.,1.);
          #ifdef USE_INSTANCING
          leafVar=fract(instanceMatrix[3].x*.717+instanceMatrix[3].z*.913);
          #else
          leafVar=.5;
          #endif`,
        );
      shader.fragmentShader =
        "uniform vec3 biomeFoliage,foliageLight,foliageColor; uniform float transmission; varying float crownH; varying float leafVar;\n" +
        shader.fragmentShader
          .replace(
            "#include <color_fragment>",
            `#include <color_fragment>
            {
              diffuseColor.rgb=pow(max(diffuseColor.rgb,vec3(0.001)),vec3(0.80));
              diffuseColor.rgb*=mix(.86,1.16,crownH)*mix(vec3(.92,1.02,.86),vec3(1.06,1.0,.88),leafVar)*biomeFoliage*1.18;
            }`,
          )
          .replace(
            "#include <normal_fragment_begin>",
            `#include <normal_fragment_begin>
            normal=normalize(mix(normal,mat3(viewMatrix)*vec3(0.,1.,.15),.52));`,
          )
          .replace(
            "#include <shadowmap_pars_fragment>",
            "#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>",
          )
          .replace(
            "#include <opaque_fragment>",
            `{
              float backLight=pow(max(dot(-normalize(vViewPosition),normalize(mat3(viewMatrix)*foliageLight)),0.),3.);
              outgoingLight+=diffuseColor.rgb*foliageColor*backLight*crownH*transmission*.22*getShadowMask();
            }
            #include <opaque_fragment>`,
          );
    };
    material.customProgramCacheKey = () => "realistic-vegetation-v3-grass";
  }
  let quality = 0;
  return {
    trees,
    cover,
    treeMaterial,
    createDistantTreeMaterial: () => lightTreeCanopies(treeMaterial.clone(), treeLighting),
    setTreeEnvironment(source: T.Texture) {
      treeLighting.treeSky.value = diffuseSky(source);
    },
    setTreeEnvironmentIntensity(intensity: number) {
      treeLighting.treeEnvironmentIntensity.value = intensity;
    },
    grassMaterial,
    treeRange,
    grassRange,
    biomeTint,
    get quality() {
      return quality;
    },
    setBiome(tint: [number, number, number]) {
      biomeTint.value.setRGB(tint[0], tint[1], tint[2]);
    },
    setSun(dir: T.Vector3, color: T.Color, night: number, cloud: number) {
      foliageLight.value.copy(dir);
      foliageColor.value
        .copy(color)
        .multiplyScalar((1 - night * 0.85) * (1 - cloud * 0.7));
    },
    setQuality(q: number, maxAniso = 16) {
      quality = Math.max(0, Math.min(2, Math.round(q)));
      transmission.value = [0.4, 0.7, 1][quality];
      treeRange.value.set([155, 235, 310][quality], [190, 275, 355][quality]);
      grassRange.value.set([35, 55, 78][quality], [48, 72, 100][quality]);
      const aniso = Math.min(maxAniso, [2, 4, 8][quality]);
      for (const texture of [treeMap, grassMap])
        if (texture && texture.anisotropy !== aniso) {
          texture.anisotropy = aniso;
          texture.needsUpdate = true;
        }
    },
    dispose() {
      for (const g of new Set([...trees.flat(), ...cover])) g.dispose();
      treeMaterial.dispose();
      grassMaterial.dispose();
      treeMap.dispose();
      grassMap?.dispose();
      grassMap?.image.close?.();
    },
  };
}
export type VegetationAssets = ReturnType<typeof vegetationAssets>;
