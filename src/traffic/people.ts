import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { phase, signals, type Traffic } from "./traffic.ts";
import { townY, bays, pass } from "../world/valley.ts";
import { frame } from "../world/infrastructure.ts";
import type { Drive } from "../vehicle/drive.ts";
const { sin, cos, PI } = Math;
export const finish = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.88,
});
// Bake rigid parts attached to each animated joint into one coloured draw.
export class Parts {
  list: T.BufferGeometry[] = [];
  add(
    g: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const a = g.index ? g.toNonIndexed() : g;
    a.deleteAttribute("uv");
    a.rotateX(rx);
    a.rotateY(ry);
    a.rotateZ(rz);
    a.translate(x, y, z);
    const c = new T.Color(color),
      data = new Float32Array(a.attributes.position.count * 3);
    for (let j = 0; j < data.length; j += 3) c.toArray(data, j);
    a.setAttribute("color", new T.BufferAttribute(data, 3));
    this.list.push(a);
  }
  mesh(parent: T.Object3D): T.Mesh {
    const m = new T.Mesh(mergeGeometries(this.list), finish);
    for (const geometry of this.list) geometry.dispose();
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    this.list = [];
    return m;
  }
  // Elliptical rings shaped around the joint's local Y axis.
  form(color: number, x: number, y: number, z: number, sections: number[][]) {
    const pos: number[] = [],
      idx: number[] = [],
      n = 10;
    sections.forEach(([v, w, h, dz = 0], k) => {
      for (let i = 0; i < n; i++) {
        const a = (2 * PI * i) / n;
        pos.push(w * cos(a), v, h * sin(a) + dz);
        if (k) {
          const p = k * n + i,
            q = k * n + ((i + 1) % n);
          idx.push(p - n, p, q, p - n, q, q - n);
        }
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.add(g, color, x, y, z);
  }
}
export function person(id: number, seated = false, rider = false) {
  const root = new T.Group(),
    kit = new Parts();
  const skin = [0x965739, 0xbf8057, 0x724431, 0xd29a6d][id % 4],
    shirt = [0x286b72, 0xea8846, 0x9c4045, 0x5a7798, 0xe7d7a6, 0x6c8360][
      id % 6
    ],
    pants = id % 3 ? 0x283242 : 0x5c4c40;
  const dark = 0x241c1b;
  kit.form(shirt, 0, 0, 0, [
    [-0.03, 0.09, 0.089],
    [0.01, 0.162, 0.113],
    [0.22, 0.148, 0.11],
    [0.4, 0.191, 0.13, -0.012],
    [0.496, 0.204, 0.093],
    [0.55, 0.079, 0.064],
    [0.551, 0, 0],
  ]);
  kit.form(skin, 0, 0.51, 0, [
    [0, 0.056, 0.054],
    [0.126, 0.06, 0.058],
  ]);
  const torso = kit.mesh(root);
  torso.position.y = 0.883;
  kit.form(skin, 0, 0, 0, [
    [0, 0.042, 0.055, -0.041],
    [0.046, 0.081, 0.095, -0.024],
    [0.127, 0.098, 0.112],
    [0.194, 0.092, 0.098],
    [0.23, 0.054, 0.059],
  ]);
  kit.form(rider ? 0xebe2cf : dark, 0, 0, 0, [
    [0.037, 0.079, 0.057, 0.051],
    [0.107, 0.105, 0.088, 0.031],
    [0.16, 0.109, 0.119],
    [0.215, 0.09, 0.106],
    [0.247, 0.061, 0.077],
    [0.26, 0, 0],
  ]);
  kit.form(skin, 0, 0.056, -0.111, [
    [0, 0.02, 0.014],
    [0.025, 0.019, 0.027],
    [0.072, 0, 0],
  ]);
  for (const s of [-1, 1]) {
    kit.form(dark, s * 0.04, 0.106, -0.108, [
      [0, 0.017, 0.006],
      [0.013, 0.015, 0.006],
      [0.018, 0, 0],
    ]);
    kit.form(skin, s * 0.094, 0.071, 0.003, [
      [0, 0.007, 0.01],
      [0.032, 0.015, 0.02],
      [0.063, 0, 0],
    ]);
  }
  if (rider)
    kit.form(0x213039, 0, 0, 0, [
      [0.051, 0.11, 0.124],
      [0.174, 0.112, 0.129],
    ]);
  const head = kit.mesh(torso);
  head.position.y = 0.57;
  const limbs: {
    s: number;
    thigh: T.Mesh;
    knee: T.Mesh;
    shoulder: T.Mesh;
    elbow: T.Mesh;
  }[] = [];
  for (const s of [-1, 1]) {
    kit.form(pants, 0, 0, 0, [
      [-0.46, 0.064, 0.069],
      [-0.31, 0.071, 0.081],
      [-0.08, 0.094, 0.113],
      [0.046, 0.076, 0.085],
      [0.078, 0, 0],
    ]);
    const thigh = kit.mesh(root);
    thigh.position.set((rider ? 0.17 : 0.086) * s, 0.898, 0);
    kit.form(pants, 0, 0, 0, [
      [-0.389, 0.057, 0.061],
      [-0.2, 0.068, 0.08, 0.009],
      [-0.05, 0.069, 0.074],
      [0.02, 0.058, 0.065],
    ]);
    kit.form(dark, 0, -0.434, 0, [
      [0, 0.068, 0.136, -0.054],
      [0.052, 0.069, 0.14, -0.055],
      [0.116, 0.051, 0.056],
    ]);
    const knee = kit.mesh(thigh);
    knee.position.y = -0.434;
    kit.form(shirt, 0, 0, 0, [
      [-0.221, 0.064, 0.069],
      [-0.042, 0.079, 0.083],
      [0.044, 0.058, 0.056],
      [0.061, 0, 0],
    ]);
    kit.form(skin, 0, 0, 0, [
      [-0.325, 0.046, 0.049],
      [-0.184, 0.055, 0.057],
    ]);
    const shoulder = kit.mesh(torso);
    shoulder.position.set(s * 0.211, 0.439, 0);
    kit.form(skin, 0, 0, 0, [
      [-0.348, 0, 0],
      [-0.326, 0.027, 0.045],
      [-0.265, 0.032, 0.048],
      [-0.218, 0.032, 0.034],
      [-0.095, 0.049, 0.052],
      [0.024, 0.039, 0.04],
    ]);
    const elbow = kit.mesh(shoulder);
    elbow.position.y = -0.298;
    limbs.push({ s, shoulder, elbow, knee, thigh });
  }
  function pose(t: number, gait: number, gesture = false, sit = seated) {
    const stride = sin(t) * gait;
    torso.rotation.y = stride * 0.14;
    torso.rotation.x = rider ? -0.14 : -0.027;
    torso.scale.y = 1 + 0.006 * sin(t);
    head.rotation.y = sin(t * 0.23) * (gait > 0.2 ? 0.09 : 0.22);
    for (const { s, shoulder, elbow, knee, thigh } of limbs) {
      // Stance moves the foot backward at the travel speed; swing lifts the toe.
      const cycle = (((t / (2 * PI) + (s > 0 ? 0.5 : 0)) % 1) + 1) % 1;
      const stance = cycle < 0.5;
      const phase = stance ? cycle * 2 : (cycle - 0.5) * 2;
      const footZ =
        (stance ? -0.3 + phase * 0.6 : 0.3 * cos(phase * PI)) * gait;
      const footY = -0.83 + (stance ? 0 : sin(phase * PI) * 0.1) * gait;
      const reach = Math.min(0.866, Math.hypot(footY, footZ));
      const bend = Math.acos(reach / 0.868);
      thigh.rotation.x = sit ? 1.42 : Math.atan2(-footZ, -footY) + bend;
      knee.rotation.x = sit ? -1.57 : -2 * bend;
      shoulder.rotation.x = seated
        ? 0.86
        : sit
          ? 0.34
          : -s * stride * 0.42 - 0.14;
      elbow.rotation.x = seated
        ? rider
          ? 0.8
          : 0.48
        : sit
          ? 0.88
          : gesture && s === 1
            ? 1.38 + 0.44 * sin(t * 2)
            : 0.21;
      shoulder.rotation.z = s * (rider ? 0.22 : 0.086);
    }
  }
  pose(0, 0);
  return { root, pose };
}
export function people(scene: T.Scene) {
  const routes: {
    x: number;
    z: number;
    angle: number;
    type: number;
    span: number;
    y: number;
  }[] = [];
  for (const z of [1840, 1960, 2080, 2200])
    for (const s of [-1, 1]) {
      for (let j = 0; j < 5; j++)
        routes.push({
          x: s * (6.97 + (j % 2) * 1.08),
          z: z + 19 + 18 * j,
          angle: j % 2 ? 0 : PI,
          type: j % 3,
          span: 7,
          y: townY + 0.15,
        });
      if (signals.includes(z))
        routes.push({
          x: s * 7.62,
          z: z + 8,
          angle: (s * PI) / 2,
          type: 3,
          span: 0,
          y: townY + 0.08,
        });
    }
  for (const z of [2120, 2122, 2252, 2254, 2136, 2146])
    routes.push({
      x: z < 2130 ? -10 : z > 2200 ? -15 : 18,
      z,
      angle: z < 2130 ? -PI / 2 : z % 4 ? PI : 0,
      type: z < 2130 ? 4 : 2,
      span: 0,
      y: townY,
    });
  for (const i of bays) {
    const p = frame(pass, i, -10);
    routes.push(
      { ...p, type: 1, span: 0 },
      { ...p, x: p.x + 1.6, type: 2, span: 0 },
    );
  }
  // Reuse four articulated skeletons. Snapshot each limb transform into an instance buffer.
  const pool = Array.from({ length: 4 }, (_, i) => {
    const rig = person(i),
      parts: { joint: T.Mesh; batch: T.InstancedMesh }[] = [];
    rig.root.traverse((joint) => {
      if (!(joint instanceof T.Mesh)) return;
      const batch = new T.InstancedMesh(joint.geometry, finish, 28);
      batch.count = 0;
      batch.castShadow = true;
      batch.receiveShadow = true;
      batch.frustumCulled = false;
      scene.add(batch);
      parts.push({ joint, batch });
    });
    return { ...rig, parts };
  });
  const motion = routes.map(() => ({
    x: 0,
    z: 0,
    time: -1,
    phase: 0,
    gait: 0,
    angle: 0,
  }));
  let next = 0;
  const skip = new Set<number>(),
    missed = new Set<number>();
  return (d: Drive, traffic: Traffic, q: number) => {
    const time = traffic.clock;
    if (time < next && next - time < 0.2) return;
    next = time + 1 / [12, 19, 30][q];
    const dist = (i: number) =>
      Math.hypot(routes[i].x - d.position.x, routes[i].z - d.position.z);
    const wanted = routes
      .map((_, i) => i)
      .filter((i) => dist(i) < [92, 136, 174][q])
      .sort((a, b) => dist(a) - dist(b))
      .slice(0, [8, 15, 28][q]);
    for (const rig of pool) for (const { batch } of rig.parts) batch.count = 0;
    for (const i of wanted) {
      const rig = pool[i % pool.length],
        r = routes[i];
      let { x, y, z, angle } = r;
      let walk = 0,
        t = time + i;
      if (r.type === 0) {
        const phase = (time * (1.12 + (i % 3) * 0.12) + i * 7) % (r.span * 4);
        z += r.span - Math.abs(phase - r.span * 2);
        angle = phase < r.span * 2 ? PI : 0;
        walk = 1;
        t = phase * 4.9;
      }
      if (r.type === 3) {
        z += Math.sign(x) * 0.54;
        const f = phase(time, r.z - 8),
          progress = MathUtilsClamp((f - 29) / 10);
        const cycle = Math.floor((time + signals.indexOf(r.z - 8) * 7) / 40);
        if (Boolean(cycle % 2) !== missed.has(i)) {
          x = -x;
          angle += PI;
        }
        const safe =
          (Math.abs(d.position.z - z) > 7 || Math.abs(d.position.x) > 6) &&
          traffic.active.every(
            (c) => Math.abs(c.p.z - z) > 5 || Math.abs(c.p.x) > 5.6,
          );
        if (f >= 29 && f < 30 && !safe) skip.add(i);
        if (f < 28 && skip.delete(i)) {
          if (!missed.delete(i)) missed.add(i);
          x = -x;
          angle += PI;
        }
        if (!skip.has(i)) {
          x *= 1 - progress * 2;
          walk = progress > 0 && progress < 1 ? 1 : 0;
          t = progress * 72;

          y = townY + (Math.abs(x) > 6 ? 0.15 : 0.06);
        }
      }
      if (
        r.type !== 3 &&
        ((x < 0 && z > 2208 && z < 2312) || (x > 0 && z > 2088 && z < 2192))
      )
        y = townY + 0.038;
      const movement = motion[i];
      const elapsed = movement.time < 0 ? 0 : time - movement.time;
      if (elapsed > 0 && elapsed < 0.4) {
        const distance = Math.hypot(x - movement.x, z - movement.z);
        movement.phase += (distance * 2 * PI) / 1.2;
        movement.gait += (walk - movement.gait) * (1 - Math.exp(-elapsed * 7));
        const turn = Math.atan2(
          Math.sin(angle - movement.angle),
          Math.cos(angle - movement.angle),
        );
        movement.angle += turn * (1 - Math.exp(-elapsed * 5));
      } else {
        movement.angle = angle;
        movement.gait = walk;
      }
      movement.x = x;
      movement.z = z;
      movement.time = time;
      t = movement.gait > 0.01 ? movement.phase : time * 0.8 + i;
      walk = movement.gait;
      angle = movement.angle;
      const sit = r.type === 4;
      rig.root.position.set(
        x,
        y + (walk ? 0.012 * Math.abs(cos(t)) : 0) - (sit ? 0.35 : 0),
        z,
      );
      rig.root.rotation.y = angle;
      rig.root.visible = true;
      rig.root.scale.setScalar(0.94 + (i % 6) * 0.021);
      rig.pose(t, walk, r.type === 2, sit);
      rig.root.updateMatrixWorld(true);
      for (const { joint, batch } of rig.parts) {
        batch.setMatrixAt(batch.count++, joint.matrixWorld);
        batch.instanceMatrix.needsUpdate = true;
      }
    }
    for (const rig of pool)
      for (const { batch } of rig.parts) {
        batch.visible = batch.count > 0;
        batch.castShadow = q > 0;
      }
  };
}
function MathUtilsClamp(x: number) {
  return Math.max(0, Math.min(1, x));
}
