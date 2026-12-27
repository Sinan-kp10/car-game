import R from "@dimforge/rapier3d-compat";
import { Drive } from "../src/vehicle/drive.ts";
import { Traffic, phase, signals, light } from "../src/traffic/traffic.ts";
import { paved } from "../src/world/valley.ts";
import assert from "node:assert/strict";
await R.init();
const d = new Drive(),
  t = new Traffic();
d.position.set(30, -295, 2118);
let overlaps = 0,
  unsafe = 0,
  red = 0,
  go = 0,
  first = "",
  curveMax = 0;
const wait = new Set(),
  walk = new Set();
for (let i = 0; i < 180 * 30; i++) {
  t.tick(d, 1 / 30, 2);
  if (i % 5) continue;
  for (const c of t.cars) {
    const x = c.p.x,
      z = c.p.z;
    for (const k of signals) {
      const f = phase(t.clock, k);
      assert.ok(light(f, false) !== "green" || light(f, true) !== "green");
      if (Math.abs(z - k) < 18 && Math.abs(x) < 18) {
        if (c.speed < 0.25 && light(f, !!c.path) === "red") {
          wait.add(c.id);
          red++;
        }
        if (c.speed > 2 && wait.has(c.id)) go++;
        if (f > 29 && f < 39 && Math.abs(z - k) < 9 && Math.abs(x) < 5)
          walk.add(c.id);
      }
    }
    if (z < 1300 && z > 551) {
      const r = paved(x, z);
      if (!r || r.d > r.width) unsafe++;
      if (Math.abs(c.turn) > 0.15 && c.size.length > 7)
        curveMax = Math.max(curveMax, c.speed);
    }
    for (const b of t.cars) {
      if (b.id <= c.id || Math.abs(b.p.z - z) > 12 || Math.abs(b.p.x - x) > 12)
        continue;
      if (c.p.distanceTo(b.p) < (c.size.width + b.size.width) * 0.5) {
        overlaps++;
        if (!first) first = [c.id, b.id, t.clock, c.p.clone()];
      }
    }
  }
}
console.log({ overlaps, unsafe, red, go, first, curveMax, walk: [...walk] });
assert.equal(walk.size, 0);
assert.equal(overlaps + unsafe, 0);
assert.ok(red && go);
const uphill = t.cars.find((c) => c.kind === 3 && c.dir === 1 && c.path === 0);
t.cars = [uphill];
uphill.s = 310;
uphill.speed = 6;
uphill.pose();
d.position.set(-2.55, -295, 1984);
for (let i = 0; i < 320; i++) t.tick(d, 1 / 30, 2);
console.log("stationary player", uphill.p.z, uphill.speed);
assert.ok(uphill.speed < 0.25 && uphill.p.z > 1990);
d.position.set(30, -295, 1984);
for (let i = 0; i < 240; i++) t.tick(d, 1 / 30, 2);
assert.ok(uphill.p.z < 1991);
d.world.free();
