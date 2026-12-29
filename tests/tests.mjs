import assert from "node:assert/strict";
import R from "@dimforge/rapier3d-compat";
import { Drive } from "../src/vehicle/drive.ts";
await R.init();
const d = new Drive();
function go(seconds, ...codes) {
  const input = new Set(codes);
  for (let i = 0; i < seconds * 120; i++) d.tick(input);
  assert.ok(Number.isFinite(d.speed) && d.position.y > -300);
  return d.speed;
}
go(1);
assert.ok(
  Math.abs(d.speed) < 0.1 &&
    d.wheels.every((w) => w.contact && Math.abs(w.travel - 0.4) < 0.03),
);
assert.ok(go(2, "KeyW") > 8);
assert.ok(go(4, "KeyW") > 15 && d.gear >= 2);
assert.ok(d.wheels.every((w) => w.spin < -40));
assert.ok(go(2, "KeyS") < 5);
assert.ok(go(2, "KeyS") < -4 && d.gear === -1);
go(1, "KeyS", "KeyA");
assert.ok(d.steer > 0.2);
d.recover();
assert.ok(d.position.z < 2260 && d.speed === 0);
function run(four = true, low = false, wet = 0) {
  d.reset(true);
  d.manual = true;
  d.four = four;
  d.low = low;
  d.wet = wet;
  go(1);
  return go(1, "KeyW");
}
const normal = run(),
  rear = run(false),
  crawler = run(true, true),
  wet = run(false, false, 1);
console.log({ normal, rear, crawler, wet });
assert.ok(run(true, false, 1) > wet && crawler < normal && crawler > 3.5 && wet < rear);
d.parking = true;
go(1);
assert.ok(d.parking && Math.abs(d.speed) < wet);
d.reset(true);
go(1);
d.change(0);
go(1, "KeyW");
assert.ok(d.gear === 0 && d.rpm > 4500 && Math.abs(d.speed) < 0.1);
d.change(-1);
assert.ok(go(1, "KeyW") < -1);
console.log("Drivetrain and suspension checks passed");
