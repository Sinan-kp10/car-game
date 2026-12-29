import { Traffic, signals, light, phase } from "../src/traffic/traffic.ts";
import R from "@dimforge/rapier3d-compat";
import { Drive, spawn } from "../src/vehicle/drive.ts";
import { populate } from "../src/world/obstacles.ts";
import {
  bends,
  climb,
  pass,
  summit,
  highway,
  highwayStart,
} from "../src/world/valley.ts";
import { plan } from "../src/navigation/gps.ts";
import { Vector3 } from "three";
import assert from "node:assert/strict";
await R.init();
const d = new Drive();
populate(d);
const top = { x: 0, z: 324, yaw: Math.PI };
const v = new Vector3(),
  keys = new Set();
console.log(
  "pass",
  climb,
  Math.hypot(climb, 302),
  pass[summit],
  spawn,
  plan(spawn, top)?.length,
);
for (const dir of [1, -1]) {
  const live = process.argv.includes("--traffic");
  d.traffic = live ? new Traffic() : undefined;
  const encounters = new Set();
  d.safe = dir === 1 ? spawn : top;
  d.reset();
  d.four = false;
  const path = plan(d.position, dir === 1 ? top : spawn);
  assert(path.length > climb + 700);
  let seen = [],
    index = 0,
    stall = 0,
    worst = 0;
  const pts = path.steps.map((p, i, arr) => {
      const a = arr[Math.max(0, i - 1)],
        b = arr[Math.min(arr.length - 1, i + 1)];
      const yaw = Math.atan2(a.x - b.x, a.z - b.z);
      return { x: p.x - 2.55 * Math.cos(yaw), z: p.z + 2.55 * Math.sin(yaw) };
    }),
    dist = (p) => Math.hypot(p.x - d.position.x, p.z - d.position.z);
  for (let tick = 0; tick < 120 * 900; tick++) {
    if (dist(pts.at(-1)) < 6) break;
    while (index + 1 < pts.length && dist(pts[index + 1]) < dist(pts[index])) {
      index++;
      stall = 0;
    }
    if (++stall > 6000) break;
    worst = Math.max(worst, dist(pts[index]));
    let j = index;
    while (j < pts.length - 1 && dist(pts[j]) < 7.2) j++;
    const a = pts[j];
    v.set(0, 0, -1).applyQuaternion(d.rotation);
    const angle =
      Math.atan2(a.x - d.position.x, d.position.z - a.z) -
      Math.atan2(v.x, -v.z);
    const error = Math.atan2(Math.sin(angle), Math.cos(angle));
    keys.clear();
    if (Math.abs(error) > 0.022) keys.add(error > 0 ? "KeyD" : "KeyA");
    const bend = bends.findIndex(
      (b) => dist(highway[highwayStart + b.mid]) < 54,
    );
    if (bend >= 0 && !seen.includes(bend + 1)) seen.push(bend + 1);
    let speed = bend >= 0 ? 7.6 : 11;
    if (live) {
      // Follow the intended lane corridor when yielding. A momentary steering
      // yaw toward a parked shoulder vehicle must not deadlock the test driver.
      const routeForward = new Vector3(
        a.x - pts[index].x,
        0,
        a.z - pts[index].z,
      ).normalize();
      for (const car of d.traffic.active) {
        const delta = car.p.clone().sub(d.position),
          forward = delta.dot(routeForward);
        const side = Math.abs(
          (car.p.x - pts[index].x) * routeForward.z -
            (car.p.z - pts[index].z) * routeForward.x,
        );
        if (car.dir !== dir && delta.length() < 17)
          encounters.add(car.size.name);
        if (forward > 0 && side < 2.51 && Math.abs(delta.y) < 4) {
          speed = Math.min(
            speed,
            Math.max(0, (forward - 6 - car.size.length / 2) * 0.85),
          );
        }
      }
      for (const z of signals) {
        const delta = (d.position.z - z) * dir;
        if (delta > 12 && light(phase(d.traffic.clock, z), false) !== "green")
          speed = Math.min(speed, Math.max(0, (delta - 14) * 0.88));
      }
      if (speed < 0.5) {
        speed = -0.2;
        keys.add("Space");
      }
    }
    if (d.speed < speed && speed > 0) keys.add("KeyW");
    if (d.speed > speed + 0.8) keys.add("KeyS");
    d.parking = keys.delete("Space");
    d.tick(keys);
  }
  console.log("encounters", encounters, "time", d.traffic?.clock);
  console.log(
    "direction",
    dir,
    seen.join(" "),
    "distance",
    d.distance,
    "end",
    d.position,
    "closest sample max",
    worst,
  );
  assert.equal(dist(pts.at(-1)) < 6, true);
  assert.equal(seen.join(""), dir === 1 ? "12345" : "54321");
}
d.world.free();
