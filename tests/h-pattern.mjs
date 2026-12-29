import assert from "node:assert/strict";
import R from "@dimforge/rapier3d-compat";
import { Drive, dt, ratios } from "../src/vehicle/drive.ts";
import { HPattern } from "../src/input/h-pattern.ts";
const gate = new HPattern();
const settle = () => {
  for (let i = 0; i < 120; i++) gate.tick(dt);
};
const push = (x, y, n = 20, reverse = true) => {
  for (let i = 0; i < n; i++) {
    gate.move(x / n, y / n, reverse);
    gate.tick(dt * 3);
  }
  settle();
};
gate.setGear(1, true);
for (let i = 0; i < 50; i++) {
  gate.move(2, 2);
  gate.move(-2, -2);
  gate.tick(dt);
}
assert.equal(gate.gear, 1, "Jitter stays in detent");
push(240, 0);
assert.equal(gate.gear, 1, "Cannot jump sideways from a slot");
push(0, 40);
assert.equal(gate.gear, null);
assert.equal(gate.fallback, 1, "Incomplete exit retains previous gear");
push(0, 74);
assert.equal(gate.gear, 0);
assert.equal(gate.fallback, 0);
push(192, 0);
assert.equal(gate.targetX, 1);
push(0, 115);
assert.equal(
  gate.gear,
  null,
  "Normal throw cannot accidentally engage reverse",
);
push(0, 60);
assert.equal(gate.gear, -1);
gate.setGear(0, true);
push(102, 0);
push(0, 240, 30, false);
assert.equal(gate.gear, null, "Forward travel locks reverse gate");
gate.setGear(1, true);
push(0, 120);
push(102, 0);
push(0, -120);
assert.equal(gate.gear, 3);
for (let i = 0; i < 120; i++) {
  gate.tick(dt);
  assert(
    gate.y === 0 || Math.abs(gate.x - Math.round(gate.x)) < 0.001,
    "Lever stays on tracks",
  );
}
await R.init();
const d = new Drive();
const run = (seconds, ...keys) => {
  for (let i = 0; i < seconds / dt; i++) d.tick(new Set(keys));
};
assert.equal(d.beginSelection(), false);
d.setManual(true);
for (const g of [1, 2, 3, 4, 5, 0, -1]) {
  d.speed = 0;
  d.beginSelection();
  d.selector.setGear(g, true);
  d.endSelection();
  assert.equal(d.gear, g);
}
d.reset(true);
run(1);
d.beginSelection();
run(1, "KeyW");
assert(Math.abs(d.speed) < 0.2);
assert(d.rpm > 4500, "Open clutch lets engine rev");
d.selector.setGear(1, true);
d.endSelection();
run(2, "KeyW");
assert(d.speed > 5, "Selected ratio applies wheel torque");
d.speed = 20;
d.beginSelection();
d.selector.setGear(-1, true);
assert.match(d.endSelection(), /direction/);
assert.equal(d.gear, 1);
d.gear = 5;
d.speed = 40;
d.beginSelection();
d.selector.setGear(1, true);
assert.match(d.endSelection(), /Speed too high/);
assert.equal(d.gear, 5);
d.beginSelection();
d.selector.setGear(0, true);
d.endSelection();
assert.equal(d.gear, 0);
assert.equal(ratios[d.gear + 1], 0);
d.reset(true);
d.change(-1);
run(1, "KeyW");
assert(d.speed < 0, "Reverse torque");
d.beginSelection();
d.selector.setGear(3, true);
d.endSelection(false);
assert.equal(d.gear, -1);
d.beginSelection();
d.reset(true);
assert(!d.selecting);
assert.equal(d.selector.gear, 1);
d.setManual(false);
d.gear = 6;
d.speed = 20;
d.setManual(true);
assert.equal(d.gear, 5);
d.world.free();
console.log(
  "H-pattern gate, clutch, ratios, neutral, reverse, over-rev and reset checks passed",
);
