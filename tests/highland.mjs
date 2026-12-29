import assert from "node:assert/strict";
import R from "@dimforge/rapier3d-compat";
import { Scene, Vector3 } from "three";
import { Drive, dt } from "../src/vehicle/drive.ts";
import { trails, highlandTrail, highlandSummit } from "../src/world/network.ts";
import { ground, mountainNorth, mudBeds } from "../src/world/map.ts";
import { populate } from "../src/world/obstacles.ts";
import { rockSystem, buildRockGeometries } from "../src/world/rocks.ts";
import { mudSystem, MUD_HOLD_SECONDS } from "../src/world/mud.ts";

await R.init();
const d = new Drive(),
  scene = new Scene();
populate(d);
const rocks = rockSystem(scene, d, { value: 0 }, buildRockGeometries());
const sync = d.syncObstacles;
d.syncObstacles = () => {
  sync();
  rocks.sync(d.position);
};
const mud = mudSystem(scene);
d.rutAt = mud.rutAt;
const approach = trails.find((t) => t.name === "Highland Approach");
const finish = trails.find((t) => t.name === "Highland Viewpoint");
const points = [
  ...approach.points,
  ...highlandTrail.points.slice(1),
  ...finish.points.slice(1),
];
let length = 0;
for (let i = 1; i < points.length; i++)
  length += points[i].distanceTo(points[i - 1]);
assert(length > 2700 && length < 3300);
assert(
  highlandSummit.y - points[0].y > 280 && highlandSummit.y - points[0].y < 340,
);
for (let i = 0; i < points.length; i += 5) {
  const p = points[i];
  assert(Number.isFinite(ground(p.x, p.z)));
  assert(p.z > mountainNorth + 26);
}
console.log(
  `Survey: ${Math.round(length)} m, gain ${Math.round(highlandSummit.y - points[0].y)} m, 8 hairpins`,
);

const forward = new Vector3(),
  keys = new Set();
for (const reverse of process.argv.includes("--systems") ? [] : [false, true]) {
  const path = reverse ? [...points].reverse() : points;
  const p = path[0],
    next = path[1];
  d.safe = { x: p.x, z: p.z, yaw: Math.atan2(p.x - next.x, p.z - next.z) };
  d.reset();
  d.four = true;
  let index = 0,
    idle = 0,
    reached = false,
    highTicks = 0,
    lowTicks = 0;
  const surfaces = new Set();
  for (let tick = 0; tick < 230000; tick++) {
    const { x, z } = d.position;
    const dist = (a) => Math.hypot(a.x - x, a.z - z);
    if (dist(path.at(-1)) < 4) {
      reached = true;
      break;
    }
    while (
      index < path.length - 1 &&
      dist(path[index + 1]) < dist(path[index])
    ) {
      index++;
      idle = 0;
    }
    if (++idle > 3500) break;
    let j = index;
    while (j < path.length - 1 && dist(path[j]) < 5.4) j++;
    const target = path[j];
    forward.set(0, 0, -1).applyQuaternion(d.rotation);
    const error =
      Math.atan2(target.x - x, z - target.z) -
      Math.atan2(forward.x, -forward.z);
    const angle = Math.atan2(Math.sin(error), Math.cos(error));
    d.low =
      reverse ||
      d.wheels.some(
        (w) => w.kind === "deep" || w.kind === "rock" || w.sink > 0.05,
      );
    if (d.low) lowTicks++;
    else highTicks++;
    const speed = d.low ? 3.1 : 5;
    keys.clear();
    if (d.speed < speed) keys.add("KeyW");
    if (d.speed > speed + 0.5) keys.add("KeyS");
    if (Math.abs(angle) > 0.025) keys.add(angle > 0 ? "KeyD" : "KeyA");
    d.tick(keys);
    if (tick % 4 === 0) mud.update(d, dt * 4, 0.4);
    for (const w of d.wheels) if (w.contact) surfaces.add(w.kind);
  }
  console.log(reverse ? "Descent" : "Ascent", {
    reached,
    index,
    total: path.length,
    position: d.position.toArray().map(Math.round),
    highTicks,
    lowTicks,
    surfaces: [...surfaces],
  });
  assert(reached, `${reverse ? "Descent" : "Ascent"} stopped at ${index}`);
}

// The rail must stop a chassis-height ray, with colliders activated near the summit.
d.position.set(highlandSummit.x, highlandSummit.y + 1, highlandSummit.z);
d.syncObstacles();
d.world.step();
for (const direction of [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 0, z: -1 },
]) {
  const hit = d.world.castRay(
    new R.Ray(
      { x: highlandSummit.x, y: highlandSummit.y + 0.5, z: highlandSummit.z },
      direction,
    ),
    23,
    true,
    undefined,
    undefined,
    undefined,
    d.body,
  );
  assert(
    hit && hit.timeOfImpact > 15 && hit.timeOfImpact < 21,
    "Summit rail collider missing",
  );
}
// Stamp a real wheel path, then confirm hold and gradual recovery.
const bed = mudBeds.find((b) => b.name === "Highland Fern Bog");
d.position.set(bed.x, ground(bed.x, bed.z) + 1, bed.z);
for (const w of d.wheels) {
  w.contact = true;
  w.sink = 0.3;
  w.slip = 0.6;
  w.point.set(bed.x, ground(bed.x, bed.z), bed.z);
}
d.justReset = true;
for (let i = 0; i < 120; i++) mud.update(d, 1 / 60, 0.5);
const rut = mud.rutAt(bed.x, bed.z);
assert(rut > 0.15);
for (const w of d.wheels) w.contact = false;
for (let i = 0; i < (MUD_HOLD_SECONDS - 2) * 2; i++) mud.update(d, 0.5, 0);
assert.equal(mud.rutAt(bed.x, bed.z), rut);
for (let i = 0; i < 40; i++) mud.update(d, 0.5, 0);
assert(mud.rutAt(bed.x, bed.z) > rut * 0.85, "Ruts recovered too quickly");
assert(mud.rutAt(bed.x, bed.z) < rut, "Ruts did not recover");
console.log("Fence collisions and timed rut recovery passed");
d.world.free();
