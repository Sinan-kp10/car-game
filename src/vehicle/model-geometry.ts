import * as T from "three";

// Weld only for connectivity; retain the original vertices, normals and UV seams.
// This separates the authored steering wheel from the combined interior mesh.
export function extractSteering(source: T.BufferGeometry, world: T.Matrix4) {
  const position = source.getAttribute("position"),
    index = source.index;
  if (!index) return;
  const parent = Array.from({ length: position.count }, (_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const join = (a: number, b: number) => {
    parent[root(a)] = root(b);
  };
  const weld = new Map<string, number>(),
    point = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(world);
    const key = point
      .toArray()
      .map((v) => Math.round(v * 10000))
      .join(",");
    const previous = weld.get(key);
    if (previous !== undefined) join(i, previous);
    else weld.set(key, i);
  }
  for (let i = 0; i < index.count; i += 3) {
    join(index.getX(i), index.getX(i + 1));
    join(index.getX(i), index.getX(i + 2));
  }
  const bounds = new Map<number, T.Box3>();
  for (let i = 0; i < position.count; i++) {
    const id = root(i);
    if (!bounds.has(id)) bounds.set(id, new T.Box3());
    bounds
      .get(id)!
      .expandByPoint(
        point.fromBufferAttribute(position, i).applyMatrix4(world),
      );
  }
  const selected = new Set<number>();
  for (const [id, box] of bounds) {
    if (
      box.min.x > 0.19 &&
      box.max.x < 0.59 &&
      box.min.y > 1.05 &&
      box.max.y < 1.43 &&
      box.min.z > 0.25 &&
      box.max.z < 0.41
    )
      selected.add(id);
  }
  const moving: number[] = [],
    fixed: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const list = selected.has(root(index.getX(i))) ? moving : fixed;
    list.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  }
  return moving.length ? { moving, fixed } : undefined;
}
