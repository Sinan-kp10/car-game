import assert from "node:assert/strict";
import R from "@dimforge/rapier3d-compat";
import { Vector3, Quaternion } from "three";
import { Drive, dt } from "../src/vehicle/drive.ts";
await R.init();
const d = new Drive();
d.world.createCollider(
  R.ColliderDesc.cuboid(390, 1, 390).setTranslation(0, 20, 2050),
);
const results = [];
for (const fps of [30, 60, 144])
  for (const speed of [5, 12, 22, 32])
    for (const wet of [0, 1]) {
      d.reset(true);
      d.wet = wet;
      d.body.setTranslation({ x: 0, y: 22, z: 2200 }, true);
      d.position.copy(d.body.translation());
      for (let i = 0; i < 120; i++) d.tick(new Set());
      d.body.setLinvel({ x: 0, y: 0, z: -speed }, true);
      let accumulator = 0,
        minUp = 1,
        maxRate = 0;
      for (let frame = 0; frame < fps * 5; frame++) {
        accumulator += 1 / fps;
        while (accumulator >= dt) {
          const time = frame / fps;
          d.tick(
            new Set([
              time < 2.5 ? "KeyA" : Math.floor(time * 4) % 2 ? "KeyD" : "KeyA",
            ]),
          );
          minUp = Math.min(
            minUp,
            new Vector3(0, 1, 0).applyQuaternion(d.rotation).y,
          );
          maxRate = Math.max(maxRate, Math.abs(d.body.angvel().z));
          accumulator -= dt;
        }
      }
      results.push({
        fps,
        speed,
        wet,
        minUp: +minUp.toFixed(3),
        maxRate: +maxRate.toFixed(2),
      });
    }
console.table(results);
if (!process.argv.includes("--baseline"))
  assert(
    results.every((r) => r.minUp > 0.75),
    "Ordinary steering must remain stable",
  );
// A severely banked airborne landing must retain physical roll freedom.
d.reset(true);
d.body.setTranslation({ x: 0, y: 30, z: 2100 }, true);
d.body.setRotation(
  new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 1.8),
  true,
);
d.position.copy(d.body.translation());
d.rotation.copy(d.body.rotation());
let rolled = false;
for (let i = 0; i < 360; i++) {
  d.tick(new Set());
  if (new Vector3(0, 1, 0).applyQuaternion(d.rotation).y < 0) rolled = true;
}
assert(rolled, "Extreme landings must still roll");
d.world.free();
