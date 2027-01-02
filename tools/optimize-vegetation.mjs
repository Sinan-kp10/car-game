// Optional grass authoring step. Normal builds use the checked-in derivative.
import fs from "node:fs";
import { Matrix4, Vector3 } from "three";

function read(path) {
  const file = fs.readFileSync(path),
    length = file.readUInt32LE(12);
  const json = JSON.parse(file.toString("utf8", 20, 20 + length));
  const binary = file.subarray(28 + length);
  const array = (id) => {
    const a = json.accessors[id],
      v = json.bufferViews[a.bufferView];
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const bytes = a.componentType === 5123 ? 2 : 4;
    const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return Array.from({ length: a.count * size }, (_, i) => {
      const offset =
        start +
        Math.floor(i / size) * (v.byteStride ?? size * bytes) +
        (i % size) * bytes;
      return a.componentType === 5126
        ? binary.readFloatLE(offset)
        : bytes === 2
          ? binary.readUInt16LE(offset)
          : binary.readUInt32LE(offset);
    });
  };
  const meshes = [];
  const walk = (id, parent) => {
    const node = json.nodes[id],
      world = parent
        .clone()
        .multiply(
          new Matrix4().fromArray(node.matrix ?? new Matrix4().elements),
        );
    if (node.mesh !== undefined)
      for (const p of json.meshes[node.mesh].primitives) {
        const position = array(p.attributes.POSITION),
          normal = array(p.attributes.NORMAL),
          uv = array(p.attributes.TEXCOORD_0);
        const v = new Vector3();
        for (let i = 0; i < position.length; i += 3) {
          v.fromArray(position, i).applyMatrix4(world).toArray(position, i);
          v.fromArray(normal, i).transformDirection(world).toArray(normal, i);
        }
        meshes.push({
          position,
          normal,
          uv,
          indices: array(p.indices),
          material: p.material,
        });
      }
    for (const child of node.children ?? []) walk(child, world);
  };
  for (const id of json.scenes[json.scene ?? 0].nodes) walk(id, new Matrix4());
  return { json, binary, meshes };
}
function writer(source) {
  const chunks = [],
    out = {
      asset: {
        ...source.json.asset,
        version: "2.0",
        generator: "Trailforge vegetation authoring",
      },
      scene: 0,
      scenes: [{ nodes: [] }],
      nodes: [],
      meshes: [],
      materials: [],
      textures: [],
      images: [],
      samplers: [
        { magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 },
      ],
      accessors: [],
      bufferViews: [],
      buffers: [],
    };
  let offset = 0;
  function buffer(bytes) {
    const id = out.bufferViews.length;
    out.bufferViews.push({
      buffer: 0,
      byteOffset: offset,
      byteLength: bytes.length,
    });
    const padded = Buffer.alloc((bytes.length + 3) & ~3);
    bytes.copy(padded);
    chunks.push(padded);
    offset += padded.length;
    return id;
  }
  for (const m of source.json.materials) {
    const old = m.extensions?.KHR_materials_pbrSpecularGlossiness;
    const texture =
      old?.diffuseTexture ?? m.pbrMetallicRoughness.baseColorTexture;
    const image =
        source.json.images[source.json.textures[texture.index].source],
      view = source.json.bufferViews[image.bufferView];
    const id = out.images.length;
    out.images.push({
      mimeType: image.mimeType,
      bufferView: buffer(
        source.binary.subarray(
          view.byteOffset ?? 0,
          (view.byteOffset ?? 0) + view.byteLength,
        ),
      ),
    });
    out.textures.push({ source: id, sampler: 0 });
    out.materials.push({
      name: m.name,
      doubleSided: true,
      alphaMode: m.alphaMode ?? "OPAQUE",
      alphaCutoff: m.alphaCutoff ?? 0.5,
      pbrMetallicRoughness: {
        baseColorTexture: { index: id },
        metallicFactor: 0,
        roughnessFactor: 1,
      },
    });
  }
  function accessor(values, size, indices = false) {
    const array = indices
        ? values.every((v) => v < 65536)
          ? new Uint16Array(values)
          : new Uint32Array(values)
        : new Float32Array(values),
      id = out.accessors.length;
    const a = {
      bufferView: buffer(Buffer.from(array.buffer)),
      componentType: indices
        ? array instanceof Uint16Array
          ? 5123
          : 5125
        : 5126,
      count: values.length / size,
      type: ["SCALAR", "VEC2", "VEC3"][size - 1],
    };
    if (size === 3) {
      a.min = [Infinity, Infinity, Infinity];
      a.max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < values.length; i++) {
        a.min[i % 3] = Math.min(a.min[i % 3], values[i]);
        a.max[i % 3] = Math.max(a.max[i % 3], values[i]);
      }
    }
    out.accessors.push(a);
    return id;
  }
  return {
    add(name, parts) {
      const primitives = parts.map((p) => {
        const remap = new Map(),
          attributes = { position: [], normal: [], uv: [] },
          indices = [];
        for (const i of p.indices) {
          if (!remap.has(i)) {
            remap.set(i, remap.size);
            for (const key of Object.keys(attributes))
              attributes[key].push(
                ...p[key].slice(
                  i * (key === "uv" ? 2 : 3),
                  (i + 1) * (key === "uv" ? 2 : 3),
                ),
              );
          }
          indices.push(remap.get(i));
        }
        return {
          attributes: {
            POSITION: accessor(attributes.position, 3),
            NORMAL: accessor(attributes.normal, 3),
            TEXCOORD_0: accessor(attributes.uv, 2),
          },
          indices: accessor(indices, 1, true),
          material: p.material,
        };
      });
      out.scenes[0].nodes.push(out.nodes.length);
      out.nodes.push({ name, mesh: out.meshes.length });
      out.meshes.push({ name, primitives });
      console.log(
        name,
        parts.reduce((sum, p) => sum + p.indices.length / 3, 0),
        "triangles",
      );
    },
    save(path) {
      out.buffers.push({ byteLength: offset });
      const json = Buffer.from(JSON.stringify(out)),
        padded = Buffer.alloc((json.length + 3) & ~3, 32);
      json.copy(padded);
      const header = Buffer.alloc(20),
        binHeader = Buffer.alloc(8);
      header.writeUInt32LE(0x46546c67);
      header.writeUInt32LE(2, 4);
      header.writeUInt32LE(28 + padded.length + offset, 8);
      header.writeUInt32LE(padded.length, 12);
      header.writeUInt32LE(0x4e4f534a, 16);
      binHeader.writeUInt32LE(offset);
      binHeader.writeUInt32LE(0x004e4942, 4);
      fs.writeFileSync(
        path,
        Buffer.concat([header, padded, binHeader, ...chunks]),
      );
    },
  };
}
const grass = read("public/models/grass/grass.glb"),
  grasses = writer(grass);
const positions = grass.meshes.flatMap((p) => p.position);
const lo = [Infinity, Infinity, Infinity],
  hi = [-Infinity, -Infinity, -Infinity];
positions.forEach((v, i) => {
  lo[i % 3] = Math.min(lo[i % 3], v);
  hi[i % 3] = Math.max(hi[i % 3], v);
});
const height = hi[1] - lo[1];
const parts = grass.meshes.map((p) => ({
  ...p,
  position: p.position.map(
    (v, i) =>
      (v - (i % 3 === 1 ? lo[1] : (lo[i % 3] + hi[i % 3]) / 2)) / height,
  ),
}));
// Grass is thousands of disconnected authored cards, not a manifold surface.
// Retain whole cards with nested deterministic density, never isolated triangles.
function thinCards(p, fraction) {
  const parent = Array.from({ length: p.position.length / 3 }, (_, i) => i);
  function root(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < p.indices.length; i += 3) {
    parent[root(p.indices[i + 1])] = root(p.indices[i]);
    parent[root(p.indices[i + 2])] = root(p.indices[i]);
  }
  const indices = [];
  for (let i = 0; i < p.indices.length; i += 3) {
    const hash =
      (Math.imul(root(p.indices[i]) + 1, 2654435761) >>> 0) / 4294967296;
    if (hash < fraction) indices.push(...p.indices.slice(i, i + 3));
  }
  return { ...p, indices };
}
for (let lod = 0; lod < 3; lod++)
  grasses.add(
    `grass_0_${lod}`,
    parts.map((p) => thinCards(p, [0.018, 0.006, 0.002][lod])),
  );
grasses.save("public/models/grass/cover.glb");
