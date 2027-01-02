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
export type WinchReason = "" | "range" | "too-close" | "angle" | "blocked";
export class Winches {
  anchors: Anchor[] = [];
  private cells = new Map<string, Anchor[]>();
  private registered = new Set<Anchor>();
  private visualAnchors = new WeakMap<Mesh, Set<Anchor>>();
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
      ) {
        anchor.visuals.push({ object, instance });
        let anchors = this.visualAnchors.get(object);
        if (!anchors) this.visualAnchors.set(object, anchors = new Set());
        anchors.add(anchor);
      }
  }
  unbindVisual(object: Mesh) {
    for (const anchor of this.visualAnchors.get(object) ?? []) {
      for (let i = anchor.visuals.length - 1; i >= 0; i--) {
        if (anchor.visuals[i].object === object) anchor.visuals.splice(i, 1);
      }
    }
    this.visualAnchors.delete(object);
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
  /** True if a genuine physical obstruction blocks [origin -> anchor.point]. Ignores own body,
   *  the target anchor's own collider, and tiny bumper/ground self-grazes (e.g. overturned). */
  obstructed(origin: Vector3, anchor: Anchor, excludeAnchor = true) {
    this.direction.subVectors(anchor.point, origin);
    const distance = this.direction.length();
    if (distance <= 0.01) return false;
    this.direction.multiplyScalar(1 / distance);
    const maxToi = Math.max(0, distance - Math.min(anchor.radius, 0.45) - 0.12);
    if (maxToi <= 0.01) return false;
    let startOffset = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      const rem = maxToi - startOffset;
      if (rem <= 0.01) return false;
      this.ray.origin.x = origin.x + this.direction.x * startOffset;
      this.ray.origin.y = origin.y + this.direction.y * startOffset;
      this.ray.origin.z = origin.z + this.direction.z * startOffset;
      Object.assign(this.ray.dir, this.direction);
      const hit = this.world.castRay(
        this.ray,
        rem,
        true,
        undefined,
        undefined,
        undefined,
        this.body,
      );
      if (!hit) return false;
      const absToi = startOffset + hit.timeOfImpact;
      const col = hit.collider;
      const shape = col.shapeType();
      // Allow a buried bumper (e.g. overturned on dirt/mud) to exit a thin ground graze on attempt 0.
      if (attempt === 0 && shape === R.ShapeType.HeightField && absToi < 0.28) {
        startOffset = absToi + 0.08;
        continue;
      }
      // Ignore the anchor's own collider (elongated boulders, rocks, logs whose hull extends past anchor.radius).
      if (excludeAnchor && shape !== R.ShapeType.HeightField) {
        const ct = col.translation();
        const horiz = Math.hypot(ct.x - anchor.point.x, ct.z - anchor.point.z);
        const vert = Math.abs(ct.y - anchor.point.y);
        if (horiz <= Math.max(0.7, anchor.radius * 0.65) && vert <= 3.5)
          return false;
        // Nearby terrain slope right at the anchor's base shouldn't trigger false blockage.
        if (anchor.name === "Embedded log" && horiz <= 3.1 && vert <= 0.8)
          return false;
      }
      // Ignore grazing the heightfield right under the anchor base.
      if (shape === R.ShapeType.HeightField && distance - absToi <= anchor.radius + 0.4)
        return false;
      return true;
    }
    return false;
  }
  reason(index: number, anchor: Anchor): WinchReason {
    this.mount(index, this.point);
    this.direction.subVectors(anchor.point, this.point);
    const distance = this.direction.length();
    if (distance < 1) return "too-close";
    if (distance > winchRange) return "range";
    this.direction.multiplyScalar(1 / distance);
    this.outward.set(0, 0, index ? 1 : -1).applyQuaternion(this.rotation);
    // Allow wider recovery angle (up to ~105° from bumper normal) for overturned/side-stuck vehicles.
    if (this.direction.dot(this.outward) < -0.25) return "angle";
    return this.obstructed(this.point, anchor) ? "blocked" : "";
  }
  valid(index: number, anchor: Anchor) {
    return this.reason(index, anchor) === "";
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
