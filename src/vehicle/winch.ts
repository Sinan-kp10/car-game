import R from "@dimforge/rapier3d-compat";
import { Vector3, Quaternion } from "three";
export type Anchor = { name: string; point: Vector3; radius: number };
export const winchRange = 30,
  winchCapacity = 42000;
export class Winches {
  anchors: Anchor[] = [];
  cables = [-1, 1].map((sign) => ({
    mount: new Vector3(0, 0.03, sign * 2.36),
    anchor: null as Anchor | null,
    length: 0,
    tension: 0,
    mode: 0,
    status: "Detached",
  }));
  private point = new Vector3();
  private direction = new Vector3();
  private velocity = new Vector3();
  private offset = new Vector3();
  private rotation = new Quaternion();
  private outward = new Vector3();
  private obstructionTime = 0;
  private ray = new R.Ray(new Vector3(), new Vector3());
  private body: R.RigidBody;
  private world: R.World;
  constructor(body: R.RigidBody, world: R.World) {
    this.body = body;
    this.world = world;
  }
  register(name: string, x: number, y: number, z: number, radius = 0.3) {
    const anchor = { name, point: new Vector3(x, y, z), radius };
    this.anchors.push(anchor);
    return anchor;
  }
  mount(index: number, out: Vector3) {
    return out
      .copy(this.cables[index].mount)
      .applyQuaternion(this.rotation.copy(this.body.rotation()))
      .add(this.body.translation());
  }
  valid(index: number, anchor: Anchor) {
    this.mount(index, this.point);
    this.direction.subVectors(anchor.point, this.point);
    const distance = this.direction.length();
    if (distance < 1 || distance > winchRange) return false;
    this.direction.multiplyScalar(1 / distance);
    this.outward.set(0, 0, index ? 1 : -1).applyQuaternion(this.rotation);
    if (this.direction.dot(this.outward) < 0) return false;
    Object.assign(this.ray.origin, this.point);
    Object.assign(this.ray.dir, this.direction);
    return !this.world.castRay(
      this.ray,
      Math.max(0, distance - anchor.radius - 0.15),
      true,
      undefined,
      undefined,
      undefined,
      this.body,
    );
  }
  attach(index: number, anchor: Anchor) {
    if (!this.anchors.includes(anchor) || !this.valid(index, anchor))
      return false;
    const c = this.cables[index];
    c.anchor = anchor;
    c.length = this.mount(index, this.point).distanceTo(anchor.point);
    c.mode = c.tension = 0;
    c.status = "Holding";
    return true;
  }
  detach(index: number, status = "Detached") {
    Object.assign(this.cables[index], {
      anchor: null,
      length: 0,
      tension: 0,
      mode: 0,
      status,
    });
  }
  stop() {
    for (const c of this.cables) c.mode = 0;
  }
  reset() {
    this.cables.forEach((_, i) => this.detach(i));
  }
  tick(dt: number) {
    this.obstructionTime += dt;
    const checkObstruction = this.obstructionTime >= 0.25;
    if (checkObstruction) this.obstructionTime = 0;
    for (let i = 0; i < 2; i++) {
      const c = this.cables[i];
      if (!c.anchor) continue;
      if (checkObstruction && !this.valid(i, c.anchor)) {
        this.detach(i, "Cable obstructed / out of range");
        continue;
      }
      this.mount(i, this.point);
      this.direction.subVectors(c.anchor.point, this.point);
      const distance = this.direction.length();
      // Load-sensitive drum speed; the brake holds in Stop. Overload releases
      // rather than accumulating unbounded elastic energy or moving the body.
      const speed =
        c.mode < 0 ? 0.65 * Math.max(0, 1 - c.tension / winchCapacity) : 1;
      c.length = Math.max(
        0.8,
        Math.min(winchRange, c.length + c.mode * speed * dt),
      );
      if (distance > winchRange + 1.5 || distance - c.length > 1.5) {
        this.detach(i, "Overload released");
        continue;
      }
      this.direction.multiplyScalar(1 / Math.max(distance, 0.001));
      this.offset.subVectors(this.point, this.body.worldCom());
      this.velocity
        .crossVectors(this.body.angvel(), this.offset)
        .add(this.body.linvel());
      const extension = distance - c.length;
      // Unilateral, damped spring. No compression, and no damping through slack.
      const target =
        extension > 0
          ? Math.max(
              0,
              Math.min(
                winchCapacity,
                65000 * extension - 10500 * this.velocity.dot(this.direction),
              ),
            )
          : 0;
      c.tension = Math.min(target, c.tension + 100000 * dt);
      c.status =
        c.tension >= winchCapacity * 0.98
          ? "At capacity"
          : c.mode < 0
            ? "Pulling"
            : c.mode > 0
              ? "Paying out"
              : "Holding";
      if (c.tension > 0)
        this.body.applyImpulseAtPoint(
          this.direction.multiplyScalar(c.tension * dt),
          this.point,
          true,
        );
    }
  }
}
