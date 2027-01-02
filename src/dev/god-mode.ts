import { accessible } from "../world/expeditions.ts";
import R from "@dimforge/rapier3d-compat";
import { Quaternion, Vector3 } from "three";
import { ground, bridge, mountainNorth } from "../world/map.ts";
import type { Drive } from "../vehicle/drive.ts";

// Imported only from Vite's DEV branch. No production recovery path uses this.
export async function teleport(
  d: Drive,
  x: number,
  z: number,
  prepare: (point: Vector3) => Promise<void>,
) {
  const inside = (x: number, z: number) =>
    accessible(x,z) &&
    Number.isFinite(x) &&
    Number.isFinite(z) &&
    Math.abs(x) <= 418 &&
    z >= mountainNorth + 30 &&
    z <= 418;
  if (!inside(x, z))
    throw Error("Choose a location inside the playable boundary.");
  const original = d.position.clone();
  const forward = new Vector3(0, 0, -1).applyQuaternion(d.rotation);
  const yaw = Math.atan2(-forward.x, -forward.z);
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
  const envelope = new R.Cuboid(1.24, 1.28, 2.6);
  const point = new Vector3(),
    sample = new Vector3();
  const ray = new R.Ray(new Vector3(), new Vector3(0, -1, 0));
  let committed = false;
  try {
    await prepare(new Vector3(x, ground(x, z), z));
    // Existing obstacle/rock streaming is synchronous and keyed by position.
    // The rigid body stays at its original pose until placement is validated.
    d.position.set(x, ground(x, z), z);
    d.syncObstacles();
    d.position.copy(original);
    const colliders: R.Collider[] = [],
      terrain: R.Collider[] = [];
    d.world.forEachCollider((c) => {
      if (c.parent()?.handle === d.body.handle || c.isSensor()) return;
      colliders.push(c);
      if (c.shapeType() === R.ShapeType.HeightField) terrain.push(c);
    });
    function fits(cx: number, cz: number) {
      if (!inside(cx, cz)) return false;
      let high = -Infinity,
        low = Infinity;
      for (const sx of [-1.24, 0, 1.24])
        for (const sz of [-2.6, -1.3, 0, 1.3, 2.6]) {
          sample.set(sx, 0, sz).applyQuaternion(rotation);
          const px = cx + sample.x,
            pz = cz + sample.z;
          ray.origin.x = px;
          ray.origin.z = pz;
          ray.origin.y = ground(px, pz) + 1000;
          let h = -Infinity;
          // Direct collider queries see newly streamed shapes without advancing physics.
          for (const collider of terrain) {
            const toi = collider.castRay(ray, 2000, true);
            if (toi >= 0) h = Math.max(h, ray.origin.y - toi);
          }
          if (!Number.isFinite(h)) return false;
          if (bridge(px, pz)) h = Math.max(h, 1.67);
          high = Math.max(high, h);
          low = Math.min(low, h);
        }
      // Avoid cliffs; ordinary steep roads remain selectable.
      if (high - low > 3.5) return false;
      point.set(cx, high + 1.4, cz);
      return !colliders.some((c) =>
        c.intersectsShape(envelope, point, rotation),
      );
    }
    let found = fits(x, z);
    for (let radius = 2; !found && radius <= 12; radius += 2) {
      const count = Math.ceil(radius * Math.PI);
      for (let i = 0; i < count && !found; i++) {
        const angle = (i * 2 * Math.PI) / count;
        found = fits(
          x + Math.sin(angle) * radius,
          z + Math.cos(angle) * radius,
        );
      }
    }
    if (!found)
      throw Error(
        "No clear vehicle-sized landing within 12 m. Choose another location.",
      );
    point.y -= 0.05; // Envelope centre is 5 cm above the chassis origin.
    d.body.setEnabled(false);
    try {
      d.safe = { x: point.x, z: point.z, yaw };
      d.reset();
      d.position.copy(point);
      d.prev.copy(point);
      d.body.setTranslation(point, true);
      d.body.resetForces(true);
      d.body.resetTorques(true);
      for (const wheel of d.wheels) {
        wheel.load = 0;
        wheel.normal.set(0, 1, 0);
      }
    } finally {
      d.body.setEnabled(true);
      d.world.propagateModifiedBodyPositionsToColliders();
    }
    committed = true;
    return point;
  } finally {
    if (!committed) {
      d.position.copy(original);
      d.syncObstacles();
    }
  }
}
