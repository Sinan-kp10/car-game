import { Vector3, Quaternion } from "three";
import R from "@dimforge/rapier3d-compat";
import { bridge, ground, poolAt, mountainNorth } from "../world/map.ts";
import type { Drive } from "./drive.ts";
type Pose = { x: number; z: number; yaw: number };
const envelope = new R.Cuboid(1.16, 0.97, 2.52);
const up = new Vector3(0, 1, 0);
export class Recovery {
  private recent: Pose[] = [];
  private elapsed = 0;
  clear(origin: Pose) {
    this.recent = [origin];
    this.elapsed = 0;
  }
  // The local static collider stream covers the entire search radius.
  fits(d: Drive, { x, z, yaw }: Pose) {
    if (Math.abs(x) > 418 || z < mountainNorth + 30 || z > 2468) return false;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    let low = Infinity,
      high = -Infinity;
    for (const a of [-1, 0, 1])
      for (const b of [-2, -1, 0, 1, 2]) {
        const X = x + a * c + b * s,
          Z = z - a * s + b * c;
        const h = bridge(X, Z) ? 1.67 : ground(X, Z);
        if (
          (z < 448 && h < 0.16) ||
          h < (poolAt(X, Z)?.[2] ?? -Infinity) + 0.12
        )
          return false;
        high = Math.max(high, h);
        low = Math.min(low, h);
        if (high - low > 0.78) return false;
      }
    const rot = new Quaternion().setFromAxisAngle(up, yaw);
    return !d.world.intersectionWithShape(
      new Vector3(x, high + 1.06, z),
      rot,
      envelope,
      undefined,
      undefined,
      undefined,
      d.body,
    );
  }
  sample(d: Drive, dt: number, vertical: number, forward: Vector3) {
    if ((this.elapsed += dt) < 0.45) return;
    this.elapsed = 0;
    if (
      vertical < 0.965 ||
      d.impact > 0.45 ||
      Math.abs(d.body.linvel().y) > 2.6 ||
      !d.wheels.every((t) => t.contact && t.kind !== "water" && t.slip < 0.4)
    )
      return;
    const { x, z } = d.position,
      last = this.recent.at(-1);
    if (last && Math.hypot(last.x - x, last.z - z) < 2) return;
    const pose = { x, z, yaw: Math.atan2(-forward.x, -forward.z) };
    if (this.fits(d, pose)) {
      this.recent.push(pose);
      if (this.recent.length > 32) this.recent.shift();
    }
  }
  choose(d: Drive, origin: Pose) {
    const { x, z } = d.position;
    for (let i = this.recent.length - 1; i >= 0; i--) {
      const p = this.recent[i];
      if (p !== origin && Math.hypot(p.x - x, p.z - z) < 24 && this.fits(d, p))
        return p;
    }
    const v = new Vector3(0, 0, -1).applyQuaternion(d.rotation);
    const yaw = Math.atan2(-v.x, -v.z);
    for (let r = 0; r <= 42; r += 2) {
      const count = Math.max(1, r * 3);
      for (let j = 0; j < count; j++) {
        const a = (j * Math.PI * 2) / count;
        const p = { x: x + r * Math.sin(a), z: z + r * Math.cos(a), yaw };
        if (this.fits(d, p)) return p;
      }
    }
    return origin;
  }
}
