import assert from "node:assert/strict";
import { Guide, plan, junctions, distanceXZ } from "../src/navigation/gps.ts";
import { trails, bridges } from "../src/world/network.ts";
import { ground, surface } from "../src/world/map.ts";
import { trials, challenges } from "../src/world/trials.ts";
const start = { x: 0, z: 334 },
  center = { x: 0, z: 0 },
  bridge = plan(start, center);
assert.ok(bridge.length > 365 && bridge.length < 375);
assert.ok(
  bridge.steps.some((p) => p.x > 29) && bridge.steps.some((p) => p.x < -20),
);
const half = plan({ x: 0, z: 321.75 }, { x: 0, z: 321.25 });
assert.ok(Math.abs(half.length - 0.5) < 0.04);
const g = new Guide();
g.set(start, center, 0);
g.update({ x: 0, z: 315 }, 500);
assert.ok(g.remaining < bridge.length);
const msg = g.update({ x: 73, z: 289 }, 2500);
assert.equal(msg, "Route recalculated");
assert.ok(g.path.start.d < 0.01);
assert.equal(g.update(center, 5000), "Destination reached");
assert.equal(g.path, undefined);
assert.ok(plan(start, { x: -380, z: -380 }).end.d > 25);
for (const b of bridges)
  assert.ok(["concrete", "wood"].includes(surface(b.x, 0, 1.67)));
for (const t of trails)
  for (const p of [
    t.points[0],
    t.points.at(-1),
    t.points[Math.floor(t.points.length / 2)],
  ]) {
    const route = plan(start, p);
    assert.ok(route && route.end.d < 0.00001);
    assert.ok(
      route.steps.every((s, i, a) => !i || distanceXZ(s, a[i - 1]) < 8),
    );
  }
const now = performance.now();
for (let i = 0; i < 300; i++)
  plan(start, { x: 350 * Math.sin(i), z: 360 * Math.cos(i * 12) });
console.log(
  "Junctions",
  junctions.length,
  "ms per query",
  (performance.now() - now) / 300,
  "center bridge",
  bridge.length,
);
globalThis.document = { createElement: () => ({}) };
globalThis.localStorage = {};
let done = 0;
for (const trial of trials) {
  const run = challenges({ append() {} }, () => done++);
  for (const position of trial.gates) run.tick({ position }, 0.16);
}
assert.equal(done, trials.length);
console.log("Routing and timed challenge checks passed", done);
