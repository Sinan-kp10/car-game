import assert from "node:assert/strict";
import R from "@dimforge/rapier3d-compat";
import { Vector3 } from "three";
import { Drive } from "../src/vehicle/drive.ts";
await R.init();
const d = new Drive();
d.world.createCollider(
  R.ColliderDesc.cuboid(390, 1, 390).setTranslation(0, 20, 2050),
);
function place(speed) {
  d.reset(true);
  d.manual = true;
  d.gear = speed > 20 ? 6 : 1;
  d.body.setTranslation({ x: 0, y: 22, z: 2200 }, true);
  d.position.copy(d.body.translation());
  for (let i = 0; i < 120; i++) d.tick(new Set());
  d.body.setLinvel({ x: 0, y: 0, z: -speed }, true);
}
const rows = [];
for (const speed of [4, 12, 28, 34])
  for (const direction of ["KeyA", "KeyD"]) {
    place(speed);
    let minUp = 1,
      maxSteer = 0;
    for (let i = 0; i < 120; i++) {
      d.tick(new Set(i < 60 ? [direction] : []));
      minUp = Math.min(
        minUp,
        new Vector3(0, 1, 0).applyQuaternion(d.rotation).y,
      );
      maxSteer = Math.max(maxSteer, Math.abs(d.steer));
    }
    rows.push({
      speed,
      direction,
      lateral: +Math.abs(d.position.x).toFixed(3),
      maxSteer: +((maxSteer * 180) / Math.PI).toFixed(2),
      minUp: +minUp.toFixed(3),
    });
  }
console.table(rows);
if (!process.argv.includes("--baseline")) {
  assert(
    rows.every((r) => r.minUp > 0.85),
    "Lane-change pulse must remain supported",
  );
  assert(
    rows.filter((r) => r.speed >= 28).every((r) => r.lateral > 2.5),
    "High-speed steering must produce a useful lane-change response",
  );
  assert(
    rows.filter((r) => r.speed === 4).every((r) => r.maxSteer > 34),
    "Parking steering must reach sufficient lock",
  );
}
d.world.free();
