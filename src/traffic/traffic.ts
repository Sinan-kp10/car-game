import { Vector3, Quaternion, Euler, MathUtils } from "three";
import R from "@dimforge/rapier3d-compat";
import {
  highway,
  highwayStart,
  bends,
  streets,
  townY,
} from "../world/valley.ts";
import type { Drive } from "../vehicle/drive.ts";
const { sin, cos, abs, atan2 } = Math;
export const specs = [
  { name: "Hatch", width: 1.75, length: 3.98, speed: 14, acc: 2.6 },
  { name: "Coach", width: 2.43, length: 10.4, speed: 10, acc: 1.22 },
  { name: "Motorcycle", width: 0.76, length: 2.16, speed: 14, acc: 3.3 },
  { name: "Cargo", width: 2.45, length: 8.1, speed: 8.7, acc: 1 },
  { name: "Utility", width: 1.98, length: 4.66, speed: 12, acc: 2 },
  { name: "Delivery", width: 2, length: 5.24, speed: 11, acc: 1.74 },
];
export const signals = [1960, 2080, 2200];
export const phase = (time: number, z: number) =>
  (time + signals.indexOf(z) * 7) % 40;
export function light(t: number, cross: boolean) {
  const v = t - (cross ? 15 : 0);
  return v < 0 || v > 12 ? "red" : v > 9 ? "amber" : "green";
}
class Lane {
  loop = false;
  samples: number[] = [0];
  length = 0;
  curves: number[] = [];
  points: Vector3[];
  cross: boolean;
  constructor(points: Vector3[], cross: boolean) {
    this.points = points;
    this.cross = cross;
    for (let j = 1; j < points.length; j++) {
      this.length += points[j].distanceTo(points[j - 1]);
      this.samples.push(this.length);
    }
    if (!cross)
      this.curves = bends.map((b) => this.samples[highwayStart + b.mid]);
  }
  at(s: number, out: Vector3) {
    if (this.loop) s = (this.length + s) % this.length;
    let l = 0,
      r = this.points.length - 1;
    while (l + 1 < r) {
      const i = (l + r) >> 1;
      if (this.samples[i] > s) r = i;
      else l = i;
    }
    out.lerpVectors(
      this.points[l],
      this.points[r],
      MathUtils.clamp(
        (s - this.samples[l]) / (this.samples[r] - this.samples[l]),
        0,
        1,
      ),
    );
  }
}
// Four tangent quarter arcs link the two commercial streets via the outer avenues.
const ring: Vector3[] = [];
for (const [i, [x, z]] of [
  [230, 1970],
  [230, 2190],
  [-230, 2190],
  [-230, 1970],
].entries()) {
  for (let j = 0; j <= 12; j++) {
    const a = ((i - 1 + j / 12) * Math.PI) / 2;
    ring.push(new Vector3(x + 10 * cos(a), townY, z + 10 * sin(a)));
  }
}
ring.push(ring[0]);
const circuit = new Lane(ring, true);
circuit.loop = true;
const lanes = [
  new Lane(highway.slice(0, -62), false),
  circuit,
  new Lane(streets[9].points.slice(5, -5), true),
];
const a = new Vector3(),
  b = new Vector3(),
  euler = new Euler(),
  rotation = new Quaternion();
export class Motorist {
  p = new Vector3();
  yaw = 0;
  pitch = 0;
  turn = 0;
  speed = 0;
  braking = false;
  target = 0;
  wheel = 0;
  body?: R.RigidBody;
  lane: Lane;
  size: (typeof specs)[number];
  id: number;
  path: number;
  dir: number;
  s: number;
  kind: number;
  constructor(id: number, path: number, dir: number, s: number, kind: number) {
    this.id = id;
    this.path = path;
    this.dir = dir;
    this.s = s;
    this.kind = kind;
    this.lane = lanes[path];
    this.size = specs[kind];
    this.pose();
  }
  pose() {
    const { lane, s, dir, size } = this,
      l = size.length * 0.36;
    lane.at(s, this.p);
    lane.at(s - l * dir, a);
    lane.at(s + l * dir, b);
    this.yaw = atan2(a.x - b.x, a.z - b.z);
    this.pitch = Math.atan2(b.y - a.y, Math.hypot(a.x - b.x, a.z - b.z));
    lane.at(s + dir * (l + 7), a);
    const angle = atan2(b.x - a.x, b.z - a.z) - this.yaw;
    this.turn = atan2(sin(angle), cos(angle));
    const shift =
      (lane.cross ? 2.25 : 2.55) +
      (!lane.cross
        ? 3.15 *
          MathUtils.smoothstep(100 - (dir === 1 ? lane.length - s : s), 0, 60)
        : 0) +
      (size.length > 7 ? Math.min(0.25, abs(this.turn)) : 0);
    this.p.x -= cos(this.yaw) * shift;
    this.p.z += sin(this.yaw) * shift;
  }
}
export class Traffic {
  cars: Motorist[] = [];
  clock = 0;
  next = 0;
  active: Motorist[] = [];
  private grid = new Map<number, Motorist[]>();
  constructor() {
    for (const dir of [1, -1]) {
      for (const [i, lane] of lanes.entries()) {
        const add = (s: number, kind: number) =>
          this.cars.push(new Motorist(this.cars.length, i, dir, s, kind));
        if (i === 0) {
          for (const [j, v] of (dir > 0
            ? [155, 277, 397, 558, 819]
            : [9, 103, 222, 361, 470, 703, 956]
          ).entries())
            add(v, (j * 5 + (dir > 0 ? 0 : 4)) % 6);
          for (
            let s = 1120 + (dir > 0 ? 65 : 0), i = 0;
            s < lane.length - 28;
            s += 163, i++
          )
            add(s, (i + (dir > 0 ? 3 : 1)) % 6);
        } else if (lane.loop) {
          for (let j = 0; j < 14; j++)
            add(
              42 + (j * lane.length) / 14 + (dir > 0 ? 0 : 29),
              [0, 4, 2, 5][j % 4],
            );
        } else
          for (let j = 0; j < 5; j++)
            add(40 + j * 93 + (dir > 0 ? 0 : 28), [0, 4, 2, 5, 0][(j + i) % 5]);
      }
    }
  }
  reset(d: Drive) {
    for (const c of this.cars) if (c.body) d.world.removeRigidBody(c.body);
    this.cars = new Traffic().cars;
    this.clock = this.next = 0;
    this.active = [];
    this.grid.clear();
  }
  private plan(d: Drive, q: number) {
    const p = d.position;
    this.grid.clear();
    this.active = [];
    const far = [109, 170, 244][q];
    for (const c of this.cars) {
      const distance = c.p.distanceTo(p);
      if (!c.lane.loop && distance > far + 40) {
        if (
          (c.s < 11 && c.dir < 0) ||
          (c.s > c.lane.length - 11 && c.dir > 0)
        ) {
          const s = c.dir > 0 ? 12 : c.lane.length - 12;
          c.lane.at(s, a);
          if (
            a.distanceTo(p) > far + 42 &&
            !this.cars.some(
              (o) =>
                o !== c &&
                o.lane === c.lane &&
                o.dir === c.dir &&
                Math.abs(o.s - s) < 22,
            )
          ) {
            c.s = s;
            c.pose();
            c.speed = 0;
          }
        }
      }
      if (distance < far) this.active.push(c);
      if (distance < 70 && !c.body) {
        c.body = d.world.createRigidBody(
          R.RigidBodyDesc.kinematicPositionBased()
            .setTranslation(c.p.x, c.p.y + 0.78, c.p.z)
            .setRotation(
              rotation.setFromEuler(euler.set(c.pitch, c.yaw, 0, "YXZ")),
            ),
        );
        d.world.createCollider(
          R.ColliderDesc.cuboid(
            c.size.width * 0.5,
            0.68,
            c.size.length * 0.5,
          ).setFriction(0.2),
          c.body,
        );
      } else if (distance > 85 && c.body) {
        d.world.removeRigidBody(c.body);
        c.body = undefined;
      }
      const id = Math.floor(c.p.x / 36) * 1000 + Math.floor(c.p.z / 36);
      if (!this.grid.has(id)) this.grid.set(id, []);
      this.grid.get(id)!.push(c);
    }
    for (const c of this.cars) {
      const { size, lane, dir, s } = c,
        heavy = size.length > 7;
      const remaining = dir > 0 ? lane.length - s : s;
      let speed =
        Math.min(
          c.p.z > 1820 ? 8.8 : 16,
          size.speed * (0.93 + (c.id % 7) * 0.019),
        ) *
        (1 - d.wet * 0.17);
      speed *= 1 - Math.max(0, c.pitch) * (heavy ? 2.4 : 0.8);
      for (const mid of lane.curves)
        if (abs(s - mid) < (heavy ? 104 : 83))
          speed = Math.min(speed, heavy ? 5.8 : 8.4);
      if (lane.loop && abs(c.p.x) > 202) speed = Math.min(speed, 4.5);
      let gap = lane.loop ? Infinity : remaining - 8;
      for (const z of signals) {
        const delta = lane.cross ? c.p.x * sin(c.yaw) : (c.p.z - z) * dir;
        if (
          (lane.cross && abs(c.p.z - z) > 10) ||
          delta < 10 + size.length / 2 ||
          delta > 65
        )
          continue;
        if (light(phase(this.clock, z), lane.cross) !== "green")
          gap = Math.min(gap, delta - 10.6 - size.length / 2);
      }
      const nearX = Math.floor(c.p.x / 36),
        nearZ = Math.floor(c.p.z / 36);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const list = this.grid.get((nearX + i) * 1000 + nearZ + j);
          if (!list) continue;
          for (const other of list) {
            if (other === c) continue;
            if (other.lane === lane) {
              let along = dir * (other.s - s);
              if (lane.loop && along < 0) along += lane.length;
              if (other.dir === dir && along > 0)
                gap = Math.min(
                  gap,
                  along - (size.length + other.size.length) / 2 - 2.4,
                );
            } else {
              const ahead =
                -(other.p.x - c.p.x) * sin(c.yaw) -
                (other.p.z - c.p.z) * cos(c.yaw);
              const side = abs(
                (other.p.x - c.p.x) * cos(c.yaw) -
                  (other.p.z - c.p.z) * sin(c.yaw),
              );
              if (ahead > 0 && side < other.size.length / 2 + 1.35)
                gap = Math.min(gap, ahead - size.length / 2 - 2.8);
            }
          }
        }
      if (abs(c.p.y - p.y) < 6 && c.p.distanceToSquared(p) < 1800) {
        const dx = p.x - c.p.x,
          dz = p.z - c.p.z,
          along = -dx * sin(c.yaw) - dz * cos(c.yaw);
        const side = abs(dx * cos(c.yaw) - dz * sin(c.yaw));
        if (along >= 0 && side < size.width / 2 + 1.54)
          gap = Math.min(gap, along - size.length / 2 - 4.2);
      }
      c.target = Math.min(
        speed,
        Math.sqrt(Math.max(0, gap) * 6),
        Math.max(0, gap * 1.1),
      );
      c.braking = c.target < c.speed - 0.22 || c.target < 0.2;
    }
  }
  tick(d: Drive, dt: number, q: number) {
    this.clock += dt;
    const decide = this.clock >= this.next;
    if (decide) {
      this.next = this.clock + 0.075;
      this.plan(d, q);
    }
    for (const c of this.cars) {
      c.speed += MathUtils.clamp(c.target - c.speed, -dt * 5, dt * c.size.acc);
      c.s += c.speed * c.dir * dt;
      if (c.lane.loop) c.s = (c.s + c.lane.length) % c.lane.length;
      if (!c.body && !decide) continue;
      c.pose();
      if (c.body) {
        c.body.setNextKinematicTranslation(
          a.copy(c.p).addScaledVector(up, 0.78),
        );
        c.body.setNextKinematicRotation(
          rotation.setFromEuler(euler.set(c.pitch, c.yaw, 0, "YXZ")),
        );
      }
    }
  }
}
const up = new Vector3(0, 1, 0);
