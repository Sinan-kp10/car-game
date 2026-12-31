import * as T from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Prepared once from the supplied GLBs. All streamed batches share these assets.
export function vegetationAssets(tree: GLTF, grass: GLTF) {
  const atlas = document.createElement("canvas");
  atlas.width = 2048;
  atlas.height = 1024;
  const ctx = atlas.getContext("2d")!;
  const textures = new Set<T.Texture>(),
    materials = new Set<T.Material>();
  const sourceGeometries = new Set<T.BufferGeometry>();
  const slots: Record<string, [number, number, number]> = {
    Leaf: [0, 0, 1024],
    Bark: [1024, 0, 512],
    Branch: [1024, 512, 256],
  };
  const painted = new Set<string>();
  const trees: T.BufferGeometry[][] = [[], [], []],
    cover: T.BufferGeometry[] = [];
  let grassMap: T.Texture | null = null;
  for (const [source, isTree] of [
    [tree, true],
    [grass, false],
  ] as const) {
    for (const root of source.scene.children) {
      const parts: T.BufferGeometry[] = [];
      root.traverse((obj) => {
        if (!(obj instanceof T.Mesh)) return;
        const material = obj.material as T.MeshStandardMaterial;
        materials.add(material);
        sourceGeometries.add(obj.geometry);
        const g = obj.geometry.clone();
        if (material.map) {
          textures.add(material.map);
          if (isTree) {
            const [x, y, size] = slots[material.name];
            // Insets isolate atlas mip levels; the opaque bark shares the
            // leaf cutout material without requiring another draw call.
            if (!painted.has(material.name)) {
              ctx.drawImage(
                material.map.image,
                x + 4,
                y + 4,
                size - 8,
                size - 8,
              );
              painted.add(material.name);
            }
            const uv = g.getAttribute("uv");
            for (let i = 0; i < uv.count; i++)
              uv.setXY(
                i,
                (x + 4 + T.MathUtils.clamp(uv.getX(i), 0, 1) * (size - 8)) /
                  atlas.width,
                (y + 4 + T.MathUtils.clamp(uv.getY(i), 0, 1) * (size - 8)) /
                  atlas.height,
              );
          } else grassMap = material.map;
        }
        parts.push(g);
      });
      const geometry = mergeGeometries(parts)!;
      for (const part of parts) part.dispose();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const [, variant, lod] = root.name.split("_");
      if (isTree) trees[Number(variant)][Number(lod)] = geometry;
      else cover[Number(lod)] = geometry;
    }
  }
  const treeMap = new T.CanvasTexture(atlas);
  treeMap.flipY = false;
  treeMap.colorSpace = T.SRGBColorSpace;
  const treeMaterial = new T.MeshLambertMaterial({
    map: treeMap,
    alphaTest: 0.41,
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
         float coverage=1.-smoothstep(vegetationRange.x,vegetationRange.y,vegetationDistance);
         float threshold=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
         if(coverage<threshold)discard;`,
        );
    };
    material.customProgramCacheKey = () => "vegetation-distance-v1";
  }
  fade(treeMaterial, treeRange);
  fade(grassMaterial, grassRange);
  // Trees use their exact original GLB textures, materials, colors, and shading.
  // Only ground-cover grass gets a subtle, natural green tone variation.
  const biomeTint = { value: new T.Color(1, 1, 1) };
  const grassCompile = grassMaterial.onBeforeCompile;
  grassMaterial.onBeforeCompile = (shader, renderer) => {
    grassCompile(shader, renderer);
    shader.vertexShader =
      "varying float grassVar;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
        grassVar=fract(instanceMatrix[3].x*.717+instanceMatrix[3].z*.913);
        #else
        grassVar=.5;
        #endif`,
      );
    shader.fragmentShader =
      "varying float grassVar;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        diffuseColor.rgb*=mix(vec3(.88,1.03,.82),vec3(1.02,1.04,.86),grassVar);`,
      );
  };
  grassMaterial.customProgramCacheKey = () => "grass-ground-cover-v1";
  for (const g of sourceGeometries) g.dispose();
  for (const m of materials) m.dispose();
  for (const texture of textures)
    if (texture !== grassMap) {
      texture.dispose();
      texture.image.close?.();
    }
  tree.scene.clear();
  grass.scene.clear();
  tree.animations.length = grass.animations.length = 0;
  let quality = 0;
  return {
    trees,
    cover,
    treeMaterial,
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
    setSun(_dir: T.Vector3, _color: T.Color, _night: number, _cloud: number) {
      // Original GLB tree shading responds natively to scene directional/hemisphere lighting.
    },
    setQuality(q: number, maxAniso = 16) {
      quality = Math.max(0, Math.min(2, Math.round(q)));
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
      for (const g of [...trees.flat(), ...cover]) g.dispose();
      treeMaterial.dispose();
      grassMaterial.dispose();
      treeMap.dispose();
      grassMap?.dispose();
      grassMap?.image.close?.();
    },
  };
}
export type VegetationAssets = ReturnType<typeof vegetationAssets>;
