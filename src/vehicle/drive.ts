import { selectedMap, accessible, inMap } from "../world/expeditions.ts";
import { Winches } from "./winch.ts";
import { HPattern } from "../input/h-pattern.ts";
import { Recovery } from "./recovery.ts";
import { controls } from "../input/bindings.ts";
import R from "@dimforge/rapier3d-compat";
import { Vector3 as V, Quaternion as Q } from "three";
import {
  surface,
  clamp,
  ground,
  mudBedAt,
  bridge,
  n,
  size,
  start,
  elevations,
  mountainElevations,
  attachHeightfields,
  mountainRows,
  mountainNorth,
  step,
} from "../world/map.ts";
export const dt = 1 / 120,
  radius = 0.483,
  ratios = [-4.49, 0, 5.13, 2.63, 1.53, 1, 0.81, 0.72];
// D478 6-speed manual ratios; 5.38 axles match the 38-inch visual/physical tires (r=0.483m).
// https://www.quadratec.com/blogs/news/2018-jeep-wrangler-specifications
export const finalDrive = 5.38, lowRange = 2.72;
// Precomputed circular tire-arc contact offsets: [longitudinal m, arc drop m]
const tireArc: [number, number][] = [0.22, -0.22, 0.34, -0.34].map((s) => [
  s,
  radius - Math.sqrt(radius * radius - s * s),
]);
export const manualGears = 5;
export const forwardGears = ratios.length - 2;
export const maxRpm = 6200,
  torqueCutoff = 6050;
export const powered = (z: number, four: boolean) => z > 0 || four;
const mass = 2080,
  spring = 31000,
  damping = 3700;
const grip = {
  asphalt: 0.92,
  deep: 0.46,
  gravel: 0.812,
  sand: 0.68,
  concrete: 0.94,
  grass: 0.7,
  mud: 0.55,
  dirt: 0.95,
  water: 0.65,
  rock: 1.18,
  wood: 0.91,
};
const drag = {
  asphalt: 0.014,
  deep: 0.196,
  gravel: 0.054,
  sand: 0.107,
  concrete: 0.016,
  grass: 0.052,
  mud: 0.12,
  dirt: 0.027,
  water: 0.14,
  rock: 0.04,
  wood: 0.02,
};
export const spawn = { x: 0, z: start, yaw: 0 };
export class Drive {
  world = new R.World(new V(0, -9.81, 0));
  body: R.RigidBody;
  winches: Winches;
  position = new V();
  rotation = new Q();
  prev = new V();
  oldQ = new Q();
  wheels = [-1, 1, -1, 1].map((s, i) => ({
    x: s * 0.944,
    z: i < 2 ? -1.44 : 1.44,
    travel: 0.4,
    previousTravel: 0.4,
    spin: 0,
    previousSpin: 0,
    slip: 0,
    sink: 0,
    contact: false,
    load: 0,
    kind: "dirt" as keyof typeof grip,
    point: new V(),
    normal: new V(0, 1, 0),
  }));
  justReset = true;
  gear = 1;
  manual = false;
  selecting = false;
  clutch = 1;
  selector = new HPattern();
  four = true;
  low = false;
  lights = false;
  parking = false;
  braking = false;
  wet = 0;
  raining = 0;
  mudCoat = 0;
  steer = 0;
  throttle = 0;
  speed = 0;
  rpm = 850;
  shift = 0;
  impact = 0;
  safe = spawn;
  rutAt?: (x: number, z: number) => number;
  private recovery = new Recovery();
  private scratch = {
    vel: new V(),
    up: new V(),
    front: new V(),
    origin: new V(),
    normal: new V(),
    f: new V(),
    side: new V(),
    local: new V(),
    impulse: new V(),
    down: new V(),
  };
  private ray = new R.Ray(new V(), new V());
  distance = 0;
  duration = 0;
  recover() {
    this.safe = this.recovery.choose(this, spawn);
    const gear = this.gear;
    this.reset();
    if (this.manual) this.gear = Math.min(1, gear);
  }
  syncObstacles = () => {};
  heights = elevations();
  mountainHeights = mountainElevations();
  constructor() {
    const heights = this.heights;
    attachHeightfields(heights, this.mountainHeights);
    const w = this.world;
    w.timestep = dt;
    if (selectedMap) {
      Object.assign(spawn, selectedMap.spawn);
      for (let X = 0; X < n; X += 40) for (let Z = -mountainRows; Z < n; Z += 40) {
        const cx = (X + 20) * step - size / 2, cz = (Z + 20) * step - size / 2;
        if (!accessible(cx, cz, 48)) continue;
        const data = new Float32Array(41 * 41);
        for (let x = 0; x <= 40; x++) for (let z = 0; z <= 40; z++)
          data[x * 41 + z] = Z < 0 ? this.mountainHeights[(X+x)*(mountainRows+1)+Z+z+mountainRows] : heights[(X+x)*(n+1)+Z+z];
        w.createCollider(R.ColliderDesc.heightfield(40, 40, data, new V(40*step,1,40*step)).setTranslation(cx,0,cz));
      }
    } else {
      w.createCollider(R.ColliderDesc.heightfield(n, n, heights, new V(size, 1, size)));
      w.createCollider(R.ColliderDesc.heightfield(mountainRows, n, this.mountainHeights,
        new V(size, 1, mountainRows * step)).setTranslation(0, 0, mountainNorth + mountainRows * step / 2));
    }
    if (inMap(0,0)) w.createCollider(R.ColliderDesc.cuboid(2.65,.14,9).setTranslation(0,1.53,0));
    this.body = w.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setCcdEnabled(true)
        .setAngularDamping(0.52)
        .setAdditionalMassProperties(
          mass,
          new V(0, -0.18, 0),
          new V(3500, 3800, 1450),
          new Q(),
        ),
    );
    for (const [x, y, z, h] of [
      [0.96, 0.31, 2.28, 0.03],
      [0.85, 0.34, 1.58, 0.68],
    ]) {
      w.createCollider(
        R.ColliderDesc.roundCuboid(x, y, z, 0.075)
          .setDensity(0)
          .setFriction(0.52)
          .setTranslation(0, h, h > 0.5 ? 0.55 : 0),
        this.body,
      );
    }
    this.winches = new Winches(this.body, w);
    this.reset(true);
  }
  reset(full = false) {
    this.winches.reset();
    if (full) {
      this.safe = spawn;
      this.recovery.clear(spawn);
      this.distance = this.duration = 0;
      this.four = true;
      this.low = this.lights = false;
    }
    const { x, z, yaw } = this.safe;
    let h = ground(x, z);
    for (let a = -1; a <= 1; a++)
      for (let b = -2; b <= 2; b++) {
        const X = x + a * Math.cos(yaw) + b * Math.sin(yaw),
          Z = z - a * Math.sin(yaw) + b * Math.cos(yaw);
        h = Math.max(h, ground(X, Z), bridge(X, Z) ? 1.67 : -Infinity);
      }
    this.position.set(x, h + 1.03, z);
    this.rotation.setFromAxisAngle(new V(0, 1, 0), yaw);
    this.prev.copy(this.position);
    this.oldQ.copy(this.rotation);
    this.body.setTranslation(this.position, true);
    this.body.setRotation(this.rotation, true);
    this.body.setLinvel(new V(), true);
    this.body.setAngvel(new V(), true);
    this.justReset = true;
    this.impact = 0;
    this.parking = this.braking = false;
    this.speed = this.throttle = this.steer = this.shift = 0;
    for (const t of this.wheels) {
      t.spin = t.previousSpin = t.slip = 0;
      t.contact = false;
      t.travel = t.previousTravel = 0.4;
      t.point.set(0, 0, 0);
      t.kind = "dirt";
    }
    this.gear = 1;
    this.selecting = false;
    this.clutch = 1;
    this.selector.setGear(1, true);
    this.rpm = 850;
    this.raining = 0;
    this.mudCoat = 0;
    for (const t of this.wheels) t.sink = 0;
    this.syncObstacles();
    this.world.step();
    this.body.setLinvel(new V(), true);
    this.body.setAngvel(new V(), true);
  }
  beginSelection() {
    if (!this.manual || this.selecting) return false;
    this.selector.setGear(this.gear, true);
    this.selecting = true;
    this.clutch = 0;
    return true;
  }
  endSelection(confirm = true) {
    if (!this.selecting) return;
    this.selecting = false;
    const reason =
      confirm && this.manual
        ? this.change(this.selector.gear ?? this.selector.fallback)
        : undefined;
    this.selector.setGear(this.gear);
    return reason;
  }
  setManual(manual: boolean) {
    this.endSelection(false);
    this.manual = manual;
    if (manual && this.gear > manualGears) {
      this.gear = 0;
      this.change(manualGears);
    }
    this.selector.setGear(this.gear > manualGears ? 0 : this.gear);
  }
  change(g: number) {
    const next = clamp(
      Math.round(g),
      -1,
      this.manual ? manualGears : forwardGears,
    );
    if (next === this.gear) return;
    if (next * this.speed < 0 && Math.abs(this.speed) > 1)
      return "Slow down to change direction";
    if (
      this.manual &&
      next !== 0 &&
      (Math.abs(this.speed * ratios[next + 1] * finalDrive * (this.low ? lowRange : 1)) *
        9.55) /
        radius >
        torqueCutoff
    )
      return "Speed too high for selected gear";
    this.gear = next;
    this.shift = 0.21;
  }
  tick(k: Set<string>) {
    this.justReset = false;
    if (!this.selecting)
      this.selector.setGear(this.gear > manualGears ? 0 : this.gear);
    this.selector.tick(dt);
    this.syncObstacles();
    const b = this.body,
      w = this.world,
      q = this.rotation,
      p = this.position;
    this.prev.copy(p);
    this.oldQ.copy(q);
    const { vel, up, front, origin, normal, f, side, local, impulse, down } =
      this.scratch;
    vel.copy(b.linvel());
    up.set(0, 1, 0).applyQuaternion(q);
    front.set(0, 0, -1).applyQuaternion(q);
    const speed = (this.speed = vel.dot(front)),
      v = Math.abs(speed);
    this.impact *= 0.95;
    const W = k.has(controls.accelerate),
      S = k.has(controls.brake);
    this.shift = Math.max(0, this.shift - dt);
    const inDeepMud = this.wheels.some((t) => t.sink > 0.15);
    if (!this.manual && !this.shift) {
      if (S && !W && speed < 0.38) this.change(-1);
      else if (W && speed > -0.38 && this.gear < 1) this.change(1);
      else if (this.gear > 0 && this.rpm > 5050 && !inDeepMud)
        this.change(this.gear + 1);
      else if (this.gear > 1 && this.rpm < 1950) this.change(this.gear - 1);
    }
    this.braking = this.manual
      ? S
      : (S && this.gear >= 0) || (W && this.gear < 0);
    const gas = this.manual ? W : this.gear < 0 ? S : W;
    this.throttle += ((gas && !this.braking ? 1 : 0) - this.throttle) * dt * 9;
    // Progressive road-wheel authority; traction, not a hard lateral-g cap,
    // limits cornering. Large parking lock tapers gently to motorway inputs.
    const maxSteer = 0.035 + 0.685 / (1 + (Math.max(0, v - 3) / 9) ** 1.7);
    const target = (+k.has(controls.left) - +k.has(controls.right)) * maxSteer;
    const rate = 0.8 + 1.6 / (1 + v / 15);
    this.steer += clamp(
      (target - this.steer) * (1 - Math.exp(-dt * 8)),
      -rate * dt,
      rate * dt,
    );
    const ratio = this.selecting
      ? 0
      : ratios[this.gear + 1] * finalDrive * (this.low ? lowRange : 1);
    this.clutch = this.selecting ? 0 : Math.min(1, this.clutch + dt / 0.18);
    let slip = 0;
    for (const wheel of this.wheels) slip = Math.max(slip, wheel.slip);
    this.rpm +=
      (clamp(
        ratio
          ? (Math.abs(speed * ratio) * 9.55) / radius +
              this.throttle * (600 * (1 - this.clutch) + slip * 1700)
          : 850 + this.throttle * 5250,
        850,
        maxRpm,
      ) -
        this.rpm) *
      dt *
      10;
    const torque =
      (405 - 0.000013 * (this.rpm - 3200) ** 2) *
      this.throttle *
      clamp((torqueCutoff - this.rpm) / 700, 0, 1);
    const power =
      (this.shift ? 0 : (torque * ratio * 0.89 * this.clutch) / radius) /
      (this.four ? 4 : 2);
    b.applyImpulse(
      impulse.copy(vel).multiplyScalar(-dt * vel.length() * 0.84),
      true,
    );
    for (const t of this.wheels) {
      t.previousSpin = t.spin;
      t.previousTravel = t.travel;
      origin.set(t.x, 0.23, t.z).applyQuaternion(q).add(p);
      down.copy(up).negate();
      Object.assign(this.ray.origin, origin);
      Object.assign(this.ray.dir, down);
      let hit = w.castRayAndGetNormal(
        this.ray,
        2.25,
        true,
        undefined,
        undefined,
        undefined,
        b,
      );
      let hitOriginX = origin.x,
        hitOriginY = origin.y,
        hitOriginZ = origin.z;
      let hitToi = hit ? hit.timeOfImpact : Infinity;
      let bestEff = hitToi;
      let bestNx = hit ? hit.normal.x : 0,
        bestNy = hit ? hit.normal.y : 1,
        bestNz = hit ? hit.normal.z : 0;
      const centerBed = hit
        ? mudBedAt(origin.x + down.x * hitToi, origin.z + down.z * hitToi)
        : undefined;
      // Outside deformable MudBeds, sample the circular tire arc (+/-0.22m, +/-0.34m)
      // so leading/trailing tire edges climb rocks, ledges, and boulders smoothly.
      if (!centerBed) {
        f.copy(front).applyAxisAngle(up, t.z < 0 ? this.steer : 0);
        for (const [s, arcDrop] of tireArc) {
          this.ray.origin.x = origin.x + f.x * s;
          this.ray.origin.y = origin.y + f.y * s;
          this.ray.origin.z = origin.z + f.z * s;
          const sh = w.castRayAndGetNormal(
            this.ray,
            2.25,
            true,
            undefined,
            undefined,
            undefined,
            b,
          );
          if (!sh) continue;
          const dotUp =
            sh.normal.x * up.x + sh.normal.y * up.y + sh.normal.z * up.z;
          if (dotUp < 0.25) continue;
          const eff = sh.timeOfImpact + arcDrop;
          if (eff < bestEff) {
            bestEff = eff;
            hit = sh;
            hitToi = sh.timeOfImpact;
            hitOriginX = this.ray.origin.x;
            hitOriginY = this.ray.origin.y;
            hitOriginZ = this.ray.origin.z;
            bestNx = sh.normal.x;
            bestNy = sh.normal.y;
            bestNz = sh.normal.z;
          }
        }
      }
      t.contact = !!hit;
      t.load = 0;
      if (!hit) {
        t.travel = 0.64;
        t.sink = Math.max(0, t.sink - dt * 2);
        t.spin -= (dt * speed) / radius;
        t.slip = 0;
        continue;
      }
      const length = bestEff - 0.23 - radius;
      const pt = t.point.set(
        hitOriginX + down.x * hitToi,
        hitOriginY + down.y * hitToi,
        hitOriginZ + down.z * hitToi,
      );
      normal.set(bestNx, bestNy, bestNz);
      t.normal.copy(normal);
      if (normal.dot(up) < 0.25) {
        t.contact = false;
        continue;
      }
      const bedHit = centerBed ?? mudBedAt(pt.x, pt.z);
      const mudThickness = bedHit ? bedHit.depth : 0;
      const type = (t.kind = surface(pt.x, pt.z, pt.y));
      const existingRut = bedHit && this.rutAt ? this.rutAt(pt.x, pt.z) : 0;
      const targetSink = bedHit
        ? clamp(
            Math.max(existingRut, mudThickness * (0.85 + t.slip * 0.14)),
            0.08,
            Math.max(0.08, mudThickness - 0.04),
          )
        : 0;
      t.sink += (targetSink - t.sink) * dt * (targetSink > t.sink ? 2.4 : 4.5);
      // Under MudBeds, Rapier ground() sits at the compacted sub-base (-mudThickness).
      // effectiveLength places both physics spring support and visual wheel travel inside the mud bed.
      const effectiveLength = length - mudThickness + t.sink;
      t.travel = clamp(effectiveLength, 0.16, 0.64);
      f.copy(front)
        .applyAxisAngle(up, t.z < 0 ? this.steer : 0)
        .projectOnPlane(normal)
        .normalize();
      side.copy(f).cross(normal);
      local.copy(b.velocityAtPoint(pt));
      const vertical = local.dot(normal);
      const load = (t.load = clamp(
        (0.55 - effectiveLength) * spring +
          // Progressive bump stop; digressive compression prevents sharp impacts
          // from producing a single excessive impulse. Rebound controls oscillation.
          Math.max(0, 0.25 - effectiveLength) ** 2 * 260000 -
          (vertical < 0
            ? damping / (1 + Math.abs(vertical) * 0.16)
            : damping * 1.42) *
            vertical,
        0,
        22500,
      ));
      const limit =
        load *
        grip[type] *
        (1 -
          this.wet *
            (type === "asphalt" ? 0.4 : type === "rock" ? 0.48 : 0.23)) *
        (t.sink > 0 ? 1 - t.sink * (this.low ? 0.14 : 0.36) : 1);
      const longitudinal = local.dot(f),
        lateral = local.dot(side);
      const locked = t.z > 0 && this.parking;
      const drive = powered(t.z, this.four) ? power : 0;
      const mudScale = t.sink > 0 ? 1 + t.sink * (this.low ? 1.1 : 1.9) : 1;
      const resistance =
        load * drag[type] * mudScale +
        (ratio ? Math.abs(ratio) * 28 * (1 - this.throttle) : 0);
      const effectiveLimit =
        t.sink > 0
          ? limit * (1 - (this.low ? 0.0 : 0.3) * Math.max(0, t.slip - 0.2))
          : limit;
      let fx =
        t.sink > 0
          ? drive
          : drive - clamp(longitudinal * 8500, -resistance, resistance);
      if (this.braking || locked) fx = -longitudinal * 14500;
      let fy = -lateral * (locked ? 1800 : 12500);
      const scale = Math.min(1, effectiveLimit / (Math.hypot(fx, fy) + 0.001));
      t.slip = (1 - scale) * Math.min(1, Math.abs(drive) / 3000);
      const tractionSlip =
        Math.min(
          1,
          Math.abs(lateral) / 3 +
            (this.braking || locked ? Math.abs(longitudinal) / 6 : 0),
        ) *
        (1 - scale);
      if (!locked)
        t.spin -=
          (dt * (longitudinal + t.slip * Math.sign(drive) * 4)) / radius;
      t.slip = Math.max(t.slip, tractionSlip);
      const mudResist =
        t.sink > 0 && !this.braking && !locked
          ? clamp(longitudinal * 1600, -resistance, resistance) +
            longitudinal * t.sink * (this.low ? 650 : 1200)
          : 0;
      impulse
        .copy(normal)
        .multiplyScalar(load)
        .addScaledVector(f, fx * scale - mudResist)
        .addScaledVector(side, fy * scale);
      b.applyImpulseAtPoint(impulse.multiplyScalar(dt), pt, true);
    }
    // Axle torsion bars transfer load without an upright constraint. Only a
    // supported axle acts; low range softens coupling for rock articulation.
    for (const axle of [0, 2]) {
      const left = this.wheels[axle],
        right = this.wheels[axle + 1];
      if (!left.contact || !right.contact) continue;
      const rate = (axle ? 6200 : 8200) * (this.low ? 0.28 : 1);
      const force = clamp(
        (right.travel - left.travel) * rate,
        -Math.min(left.load, right.load) * 0.4,
        Math.min(left.load, right.load) * 0.4,
      );
      b.applyImpulseAtPoint(
        impulse.copy(up).multiplyScalar(force * dt),
        left.point,
        true,
      );
      b.applyImpulseAtPoint(
        impulse.copy(up).multiplyScalar(-force * dt),
        right.point,
        true,
      );
    }
    this.winches.tick(dt);
    w.step();
    p.copy(b.translation());
    q.copy(b.rotation());
    this.impact = Math.max(this.impact, vel.distanceTo(b.linvel()));
    this.duration += dt;
    let avgSink = 0;
    for (const w of this.wheels) avgSink += w.sink;
    avgSink *= 0.25;
    if (avgSink > 0.42) {
      b.applyImpulse(
        impulse.copy(vel).multiplyScalar(-dt * (avgSink - 0.42) * 1600),
        true,
      );
    }
    const inMud = this.wheels.some(
      (w) => w.contact && (w.kind === "deep" || w.kind === "mud"),
    );
    const inWater = this.wheels.some((w) => w.contact && w.kind === "water");
    if (
      inMud &&
      (Math.abs(speed) > 0.3 || this.wheels.some((w) => w.slip > 0.1))
    )
      this.mudCoat = Math.min(1, this.mudCoat + dt * 0.18);
    else if (inWater) this.mudCoat = Math.max(0, this.mudCoat - dt * 0.35);
    else if (this.wet > 0.5 && Math.abs(speed) > 2)
      this.mudCoat = Math.max(0, this.mudCoat - dt * 0.04);
    this.distance += Math.hypot(this.prev.x - p.x, this.prev.z - p.z);
    this.recovery.sample(this, dt, up.y, front);
    if (
      p.y < (p.z > 448 ? -340 : -10) ||
      Math.abs(p.x) > 422 ||
      p.z < mountainNorth + 26 ||
      p.z > 422
    )
      this.recover();
  }
}
