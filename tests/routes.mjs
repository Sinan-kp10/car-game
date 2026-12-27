import R from "@dimforge/rapier3d-compat";
import { Drive } from "../src/vehicle/drive.ts";
import { roads, route } from "../src/world/map.ts";
import { Vector3 } from "three";
await R.init();
import { populate } from "../src/world/obstacles.ts";
const d = new Drive();
populate(d);
for (let j = 0; j < 3; j++) {
  d.safe = { x: 0, z: 334, yaw: 0 };
  d.reset();
  d.low = j > 0;
  const k = new Set(),
    surfaces = new Set();
  let high = 0,
    last = 340,
    stall = 0;
  for (let i = 0; i < 120 * 230; i++) {
    const { x, z } = d.position;
    if (z < -304) break;
    const v = new Vector3(0, 0, -1).applyQuaternion(d.rotation);
    const aim = 5 + Math.abs(d.speed) * 0.35;
    const error =
      Math.atan2(roads(z - aim)[j] - x, aim) - Math.atan2(v.x, -v.z);
    const speed = j ? 6 : 8;
    k.clear();
    if (d.speed < speed) k.add("KeyW");
    if (d.speed > speed + 1) k.add("KeyS");
    if (Math.abs(error) > 0.035) k.add(error > 0 ? "KeyD" : "KeyA");
    if (z < last - 0.5) {
      stall = 0;
      last = z;
    } else stall++;
    if (stall > 500) break;
    high = Math.max(high, route(x, z).dist);
    d.tick(k);
    d.wheels.forEach((w) => surfaces.add(w.kind));
  }
  if (d.position.z > -304) throw Error("Blocked on route " + j);
  console.log(j, d.position.toArray(), d.speed, high, surfaces, d.rpm, d.gear);
}
