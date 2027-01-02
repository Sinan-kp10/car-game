const sharedTextureImages = new WeakMap<T.Texture, HTMLImageElement>();
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { extractSteering } from "./model-geometry.ts";
import { createCluster } from "./cluster.ts";
import type { Drive } from "./drive";

export function batch(group: T.Group, cellSize = 0) {
  const cells = new Map<string, Map<T.Material, T.BufferGeometry[]>>();
  const source = new Set<T.BufferGeometry>();
  for (const child of [...group.children]) {
    if (!(child instanceof T.Mesh)) continue;
    const key = cellSize ? `${Math.floor(child.position.x / cellSize)},${Math.floor(child.position.z / cellSize)}` : "";
    let sets = cells.get(key);
    if (!sets) cells.set(key, sets = new Map());
    child.updateMatrix();
    const g = child.geometry.index
      ? child.geometry.toNonIndexed()
      : child.geometry.clone();
    g.applyMatrix4(child.matrix);
    if (!sets.has(child.material)) sets.set(child.material, []);
    sets.get(child.material)!.push(g);
    source.add(child.geometry);
    group.remove(child);
  }
  for (const sets of cells.values()) for (const [material, list] of sets) {
    const geometry = list.length === 1 ? list[0] : mergeGeometries(list)!;
    if (list.length > 1) for (const part of list) part.dispose();
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const geometry of source) geometry.dispose();
}

// Asset coordinates: +Z forward; road wheels are merged by material.
export function suv(model?: T.Object3D) {
  const car = new T.Group();
  car.name = "player-vehicle";
  const wheels = Array.from({ length: 4 }, (_, i) => {
    const steer = new T.Group(),
      roll = new T.Group();
    steer.name = "wheel-" + i;
    roll.name = "roll";
    steer.add(roll);
    car.add(steer);
    return { steer, roll, center: new T.Vector3() };
  });
  const steering = new T.Group();
  steering.name = "steering-wheel";
  car.add(steering);
  const steeringAxis = new T.Vector3(0, 0.34, 0.94).normalize();
  const meshes: T.Mesh[] = [];
  const lamps: { material: T.MeshStandardMaterial; kind: string }[] = [];
  const scale = 0.483 / (0.831 / 2);
  const transform = new T.Matrix4().makeRotationY(Math.PI);
  transform.scale(new T.Vector3(scale, scale, scale));
  transform.setPosition(0, -0.4 - 0.3945 * scale, 0.125 * scale);
  const driver = new T.Vector3(0.39, 1.48, -0.15).applyMatrix4(transform);
  const tyreMats: { mat: T.MeshStandardMaterial; base: T.Color }[] = [];
  const bodyWet = { value: 0 }, bodyDirt = { value: 0 };
  const mudColor = new T.Color(0x4a2f1a);
  let cluster: ReturnType<typeof createCluster> | undefined;
  if (model) {
    cluster = createCluster(transform);
    car.add(cluster.root);
    model.updateMatrixWorld(true);
    const originals: T.Mesh[] = [];
    model.traverse((o) => {
      if (o instanceof T.Mesh) originals.push(o);
    });
    const finishes = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>();
    for (const source of originals) {
      const base = source.material as T.MeshStandardMaterial;
      let material = finishes.get(base) ?? base.clone();
      if (!finishes.has(base)) {
      if (material.name.startsWith("bodypaint")) {
        const paint = new T.MeshPhysicalMaterial();
        T.MeshStandardMaterial.prototype.copy.call(paint, material);
        paint.metalness = 0.42;
        paint.roughness = 0.3;
        paint.clearcoat = 0.88;
        paint.clearcoatRoughness = 0.16;
        paint.envMapIntensity = 1.0;
        paint.onBeforeCompile = (s) => {
          Object.assign(s.uniforms, { bodyWet, bodyDirt });
          s.vertexShader = "varying vec3 bodyPoint;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nbodyPoint=position;");
          s.fragmentShader = "varying vec3 bodyPoint; uniform float bodyWet,bodyDirt;\n" + s.fragmentShader
            .replace("#include <color_fragment>", `#include <color_fragment>
              float fleck=fract(sin(dot(floor(bodyPoint.xz*65.),vec2(12.9898,78.233)))*43758.5453);
              float soil=bodyDirt*(1.-smoothstep(.15,.95,bodyPoint.y))*(.3+.7*smoothstep(.36,.7,fleck));
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.105,.066,.032),soil*.7);`)
            .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor*(1.-bodyWet*.45),.88,soil);");
        };
        material = paint;
      }
      if (material.name === "interior_part") {
        material = material.clone();
        // The supplied albedo was multiplied by a near-black baseColor factor.
        material.color.setScalar(0.35);
        material.roughness = 0.86;
        material.envMapIntensity = 0.7;
      }
      if (material.name === "light_glass") {
        material = material.clone();
        material.opacity = 0.16;
        material.roughness = 0.06;
        material.envMapIntensity = 1.2;
      }
      if (material.name.startsWith("tyre")) {
        material = material.clone();
        material.metalness = 0;
        material.roughness = 0.78;
        material.envMapIntensity = 0.65;
        tyreMats.push({ mat: material, base: material.color.clone() });
      }
      if (material.name === "Dark_glass") {
        const glass = new T.MeshPhysicalMaterial();
        T.MeshStandardMaterial.prototype.copy.call(glass, material);
        glass.metalness = 0; glass.roughness = .065; glass.ior = 1.5;
        glass.opacity = .33; glass.envMapIntensity = 1.05;
        material = glass;
      }
      if (/^(crome|crom|silver|bolt|disk)/.test(material.name)) {
        material = material.clone(); material.metalness = .95;
        material.roughness = material.name.startsWith("crom") ? .21 : .36;
      }
      finishes.set(base, material);
      }
      if (material.name === "shadow") continue;
      const geometry = source.geometry
        .clone()
        .applyMatrix4(
          new T.Matrix4().multiplyMatrices(transform, source.matrixWorld),
        );
      if (source.name === "Object_142") {
        const split = extractSteering(source.geometry, source.matrixWorld);
        if (split) {
          const moving = geometry.clone();
          moving.setIndex(split.moving);
          geometry.setIndex(split.fixed);
          const center = new T.Vector3(0.38816, 1.23715, 0.33127).applyMatrix4(
            transform,
          );
          moving.translate(-center.x, -center.y, -center.z);
          const mesh = new T.Mesh(moving, material);
          steering.position.copy(center);
          steering.add(mesh);
          meshes.push(mesh);
        }
      }
      const roadWheel = [150, 152, 154, 156, 158, 160, 162].some(
        (n) => source.name === "Object_" + n,
      );
      if (roadWheel) {
        const g = geometry.index ? geometry.toNonIndexed() : geometry;
        const pos = g.getAttribute("position");
        const triangles: number[][] = [[], [], [], []];
        for (let n = 0; n < pos.count; n += 3) {
          const x = (pos.getX(n) + pos.getX(n + 1) + pos.getX(n + 2)) / 3;
          const z = (pos.getZ(n) + pos.getZ(n + 1) + pos.getZ(n + 2)) / 3;
          triangles[(z < 0 ? 0 : 2) + (x > 0 ? 1 : 0)].push(n, n + 1, n + 2);
        }
        triangles.forEach((indices, i) => {
          const part = new T.BufferGeometry();
          for (const [name, attr] of Object.entries(g.attributes)) {
            const values = new Float32Array(indices.length * attr.itemSize);
            indices.forEach((index, k) => {
              for (let c = 0; c < attr.itemSize; c++)
                values[k * attr.itemSize + c] = attr.getComponent(index, c);
            });
            part.setAttribute(
              name,
              new T.BufferAttribute(values, attr.itemSize),
            );
          }
          const mesh = new T.Mesh(part, material);
          mesh.name = source.name;
          (source.name === "Object_152" ? wheels[i].steer : wheels[i].roll).add(
            mesh,
          );
          if (source.name === "Object_150") {
            part.computeBoundingBox();
            part.boundingBox!.getCenter(wheels[i].center);
          }
          meshes.push(mesh);
        });
        if (g !== geometry) g.dispose();
        geometry.dispose();
      } else {
        const mesh = new T.Mesh(geometry, material);
        mesh.name = source.name;
        car.add(mesh);
        meshes.push(mesh);
        const kind = /^(projector_lamp|LED_Tube|white_light|fog_lamps)$/.test(
          material.name,
        )
          ? "head"
          : /^(TB_light|inner_gls|red_ridges_tex|break_lights)/.test(
                material.name,
              )
            ? "brake"
            : material.name === "white_gls"
              ? "reverse"
              : "";
        if (kind) {
          mesh.material = material.clone();
          lamps.push({ material: mesh.material, kind });
        }
      }
    }

    wheels.forEach(({ steer, center }) => {
      steer.position.copy(center);
      steer.traverse((o) => {
        if (o instanceof T.Mesh)
          o.geometry.translate(-center.x, -center.y, -center.z);
      });
    });
  }
  const beams = [-1, 1].map((side) => {
    const beam = new T.SpotLight(0xffedc0, 0, 55, 0.53, 0.65, 1.36);
    beam.position.copy(
      new T.Vector3(side * 0.49, 0.979, 2.09).applyMatrix4(transform),
    );
    beam.target.position.set(beam.position.x, -1.1, -20);
    car.add(beam, beam.target);
    return beam;
  });
  const reverse = new T.SpotLight(0xe4edff, 0, 9, 0.8, 0.7, 1.5);
  reverse.position.copy(new T.Vector3(0, 1.02, -2.1).applyMatrix4(transform));
  reverse.target.position.set(0, -1, 8);
  car.add(reverse, reverse.target);
  for (const mesh of meshes) {
    const m = mesh.material as T.MeshStandardMaterial;
    mesh.castShadow = !m.transparent;
    mesh.receiveShadow = true;
    if (m.transparent) m.depthWrite = false;
  }
  const textureSources = new Map<T.Texture, HTMLImageElement>();
  const resizedCache = new Map<T.Texture, Map<number, HTMLCanvasElement>>();
  for (const mesh of meshes)
    for (const value of Object.values(mesh.material))
      if (value instanceof T.Texture && value.image)
        { const image = sharedTextureImages.get(value) ?? value.image;
          sharedTextureImages.set(value,image); textureSources.set(value,image); }
  let lastQuality = -1;
  return {
    car,
    driver,
    configure(d: Drive) {
      wheels.forEach((w, i) => {
        d.wheels[i].x = w.center.x;
        d.wheels[i].z = w.center.z;
      });
    },
    finish(q: number, maxAniso = 16) {
      const qi = Math.max(0, Math.min(2, q));
      if (qi !== lastQuality) {
        lastQuality = qi;
        const limit = [1024, 1024, 2048][qi];
        const aniso = Math.min(maxAniso, [2, 4, 8][qi]);
        for (const [texture, image] of textureSources) {
          const maxDim = Math.max(image.width, image.height);
          const ratio = Math.min(1, limit / maxDim);
          let nextImage: HTMLImageElement | HTMLCanvasElement = image;
          if (ratio < 1) {
            let cache = resizedCache.get(texture);
            if (!cache) {
              cache = new Map();
              resizedCache.set(texture, cache);
            }
            let cached = cache.get(limit);
            if (!cached) {
              cached = document.createElement("canvas");
              cached.width = Math.max(1, Math.round(image.width * ratio));
              cached.height = Math.max(1, Math.round(image.height * ratio));
              cached
                .getContext("2d")!
                .drawImage(image, 0, 0, cached.width, cached.height);
              cache.set(limit, cached);
            }
            nextImage = cached;
          }
          if (texture.image !== nextImage) {
            texture.dispose();
            texture.image = nextImage;
            texture.needsUpdate = true;
          }
          if (texture.anisotropy !== aniso) {
            texture.anisotropy = aniso;
            texture.needsUpdate = true;
          }
        }
      }
      for (const m of meshes)
        m.castShadow = !(m.material as T.Material).transparent;
    },
    update(d: Drive, t: number, night = 0) {
      car.position.lerpVectors(d.prev, d.position, t);
      car.quaternion.slerpQuaternions(d.oldQ, d.rotation, t);
      cluster?.update(d, night);
      wheels.forEach((w, i) => {
        w.steer.position.y = -T.MathUtils.lerp(
          d.wheels[i].previousTravel,
          d.wheels[i].travel,
          t,
        );
        w.steer.rotation.y = i < 2 ? d.steer : 0;
        w.roll.rotation.x = T.MathUtils.lerp(
          d.wheels[i].previousSpin,
          d.wheels[i].spin,
          t,
        );
      });
      steering.quaternion.setFromAxisAngle(steeringAxis, d.steer * 5);
      bodyWet.value = d.wet;
      bodyDirt.value = d.mudCoat;
      for (const { mat, base } of tyreMats) {
        mat.color.copy(base).lerp(mudColor, d.mudCoat * 0.65);
        mat.roughness = 0.78 - d.wet * 0.28 + d.mudCoat * 0.12;
        mat.envMapIntensity = 0.65 + d.wet * 0.28;
      }
      for (const beam of beams) beam.intensity = d.lights ? 150 : 0;
      reverse.intensity = d.gear < 0 ? 25 : 0;
      for (const lamp of lamps) {
        const head = lamp.kind === "head",
          back = lamp.kind === "reverse";
        lamp.material.emissive.setHex(
          head ? 0xffedcf : back ? 0xe4edff : 0xff1505,
        );
        lamp.material.emissiveIntensity = head
          ? d.lights
            ? 2
            : 0
          : back
            ? d.gear < 0
              ? 1.5
              : 0
            : d.braking || d.parking
              ? 2.5
              : d.lights
                ? 0.35
                : 0;
      }
    },
  };
}
