import R from "@dimforge/rapier3d-compat";
import { Vector3, Quaternion, type Mesh } from "three";
export type AnchorVisual = { object: Mesh; instance: number };
export type Anchor = {
  name: string;
  point: Vector3;
  radius: number;
  visuals: AnchorVisual[];
};
export const winchRange = 10,
  winchCapacity = 42000;
export class Winches {
  anchors: Anchor[] = [];
  private cells = new Map<string, Anchor[]>();
  private registered = new Set<Anchor>();
  private cell(x: number, z: number) {
    return `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
  }
  nearby(point: Vector3, radius: number, out: Anchor[]) {
    out.length = 0;
    for (
      let x = Math.floor((point.x - radius) / 16);
      x <= Math.floor((point.x + radius) / 16);
      x++
    )
      for (
        let z = Math.floor((point.z - radius) / 16);
        z <= Math.floor((point.z + radius) / 16);
        z++
      )
        for (const anchor of this.cells.get(`${x},${z}`) ?? [])
          if (anchor.point.distanceToSquared(point) <= radius * radius)
            out.push(anchor);
    return out;
  }
  bindVisual(x: number, z: number, object: Mesh, instance: number) {
    for (const anchor of this.cells.get(this.cell(x, z)) ?? [])
      if (
        Math.abs(anchor.point.x - x) < 0.01 &&
        Math.abs(anchor.point.z - z) < 0.01
      )
        anchor.visuals.push({ object, instance });
  }
  get active() {
    return this.cables.findIndex((c) => c.anchor !== null);
  }
  operate(pull: boolean, pay: boolean) {
    const active = this.active;
    if (active >= 0)
      this.cables[active].mode = pull === pay ? 0 : pull ? -1 : 1;
  }
  // Aligned with Wrangler front bumper (blk_mat_1: z=-2.622, y=-0.34..-0.05)
  // and rear bumper below spare tire (material_57: z=+2.716, y=-0.34..-0.22).
  cables = [
    {
      mount: new Vector3(0, -0.18, -2.63),
      anchor: null as Anchor | null,
      length: 0,
      tension: 0,
      mode: 0,
      status: "Detached",
    },
    {
      mount: new Vector3(0, -0.25, 2.725),
      anchor: null as Anchor | null,
      length: 0,
      tension: 0,
      mode: 0,
      status: "Detached",
    },
  ];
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
    const anchor: Anchor = {
      name,
      point: new Vector3(x, y, z),
      radius,
      visuals: [],
    };
    const key = this.cell(x, z);
    if (!this.cells.has(key)) this.cells.set(key, []);
    this.cells.get(key)!.push(anchor);
    this.registered.add(anchor);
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
    if (
      this.active >= 0 ||
      !this.registered.has(anchor) ||
      !this.valid(index, anchor)
    )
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
