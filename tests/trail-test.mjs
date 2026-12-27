import R from "@dimforge/rapier3d-compat";
import { Drive } from "../src/vehicle/drive.ts";
import { trails } from "../src/world/network.ts";
import { populate } from "../src/world/obstacles.ts";
import { Vector3 } from "three";
await R.init();
const d = new Drive();
populate(d);
const ahead = new Vector3(),
  keys = new Set();
let failed = 0;
for (const road of trails.slice(3)) {
  const pts = road.points,
    p = pts[0],
    next = pts[1];
  if (process.argv[2] && !process.argv.slice(2).includes(String(road.id)))
    continue;
  d.safe = { x: p.x, z: p.z, yaw: Math.atan2(p.x - next.x, p.z - next.z) };
  d.reset();
  d.low = true;
  let index = 0,
    idle = 0,
    peak = 0,
    reached = false;
  const surfaces = new Set();
  for (let i = 0; i < 24000; i++) {
    const { x, z } = d.position;
    const dist = (a) => Math.hypot(a.x - x, a.z - z);
    if (dist(pts.at(-1)) < 5) {
      reached = true;
      break;
    }
    if (index < pts.length - 1 && dist(pts[index + 1]) < dist(pts[index])) {
      index++;
      idle = 0;
    }
    if (++idle > 820) break;
    let j = index;
    while (j < pts.length - 1 && dist(pts[j]) < 5.4) j++;
    const target = pts[j];
    ahead.set(0, 0, -1).applyQuaternion(d.rotation);
    const e =
        Math.atan2(target.x - x, z - target.z) - Math.atan2(ahead.x, -ahead.z),
      angle = Math.atan2(Math.sin(e), Math.cos(e));
    keys.clear();
    const speed = road.grade >= 2 ? 4.3 : 6;
    if (d.speed < speed) keys.add("KeyW");
    if (d.speed > speed + 0.85) keys.add("KeyS");
    if (Math.abs(angle) > 0.03) keys.add(angle > 0 ? "KeyD" : "KeyA");
    d.tick(keys);
    for (const w of d.wheels) surfaces.add(w.kind);
    peak = Math.max(peak, Math.abs(d.rotation.z));
  }
  if (!reached) failed++;
  console.log(
    road.id,
    road.name,
    reached ? "pass" : "STOP",
    index + "/" + pts.length,
    d.position.toArray().map(Math.round),
    [...surfaces].join(","),
    peak.toFixed(2),
  );
}
d.world.free();
process.exitCode = failed ? 1 : 0;
