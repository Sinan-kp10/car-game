import assert from "node:assert/strict";
import R from "@dimforge/rapier3d-compat";
import { Vector3 } from "three";
import { Drive, dt } from "../src/vehicle/drive.ts";
import { populate } from "../src/world/obstacles.ts";
import { winchCapacity } from "../src/vehicle/winch.ts";
await R.init();
const d = new Drive(),
  keys = new Set();
function settle(x, z, yaw = 0) {
  d.safe = { x, z, yaw };
  d.reset();
  for (let i = 0; i < 240; i++) d.tick(keys);
}
function run(seconds) {
  for (let i = 0; i < seconds / dt; i++) {
    d.tick(keys);
    assert(Number.isFinite(d.position.y));
    assert(new Vector3().copy(d.body.linvel()).length() < 15, "no launching");
    for (const c of d.winches.cables)
      assert(c.tension >= 0 && c.tension <= winchCapacity);
  }
}
function anchor(i, distance = 15, rise = 0) {
  const point = d.winches.mount(i, new Vector3());
  return d.winches.register(
    "Test post",
    point.x,
    point.y + rise,
    point.z + (i ? distance : -distance),
    0.3,
  );
}
for (const i of [0, 1]) {
  settle(267, 282);
  assert(d.winches.attach(i, anchor(i, 8)));
  const z = d.position.z;
  d.winches.cables[i].mode = -1;
  run(5);
  assert(
    (d.position.z - z) * (i ? 1 : -1) > 0.5,
    "bumper recovery moves vehicle",
  );
  const c = d.winches.cables[i],
    length = c.length;
  c.mode = 1;
  run(1);
  assert(c.length > length + 0.9);
  c.mode = 0;
  const hold = c.length;
  run(1);
  assert.equal(c.length, hold);
  d.winches.detach(i);
  assert.equal(c.anchor, null);
  assert.equal(c.tension, 0);
  console.log(
    i
      ? "Rear recovery, payout, stop, detach PASS"
      : "Front recovery, payout, stop, detach PASS",
  );
}
settle(267, 282);
for (let i = 0; i < 2; i++) {
  assert(d.winches.attach(i, anchor(i, 10)));
  d.winches.cables[i].mode = -1;
}
const z = d.position.z;
run(10);
assert(d.winches.cables.every((c) => c.anchor && c.tension > 10000));
assert(Math.abs(d.position.z - z) < 1);
console.log("Opposed simultaneous tension PASS");
settle(267, 272);
assert(
  d.wheels.some((w) => w.kind === "mud" || w.kind === "deep"),
  "practice mud active",
);
assert(d.winches.attach(0, anchor(0, 16, 0.4)));
const mudStart = d.position.z;
d.winches.cables[0].mode = -1;
run(12);
assert(d.position.z < mudStart - 2);
console.log(
  "Deep mud recovery PASS",
  (mudStart - d.position.z).toFixed(2),
  "m",
);
// A 22-degree Rapier slope, isolated from other obstacles.
const q = { x: Math.sin(0.38 / 2), y: 0, z: 0, w: Math.cos(0.38 / 2) };
d.world.createCollider(
  R.ColliderDesc.cuboid(4, 0.2, 12)
    .setTranslation(267, 25.1, 239)
    .setRotation(q),
);
settle(267, 242);
// Place on the actual ramp, then settle with the wheel suspension.
d.body.setTranslation(
  { x: 267, y: 25.1 - Math.sin(0.38) * 3 + 1.1, z: 242 },
  true,
);
d.position.copy(d.body.translation());
d.parking = true;
run(0.5);
d.parking = false;
const a = d.winches.register("Uphill post", 267, 28.3, 232, 0.4);
assert(d.winches.attach(0, a));
d.winches.cables[0].mode = -1;
const slopeStart = d.position.z;
run(5);
assert(d.position.z < slopeStart - 0.4);
const c = d.winches.cables[0];
c.mode = 0;
run(2);
assert(c.anchor);
const held = d.position.z;
run(2);
assert(Math.abs(d.position.z - held) < 0.5, "brake holds slope");
c.mode = 1;
const before = c.length;
run(2);
assert(c.length > before + 1.9);
assert(d.position.z > held + 0.3, "controlled descent");
console.log("Slope recovery, holding and controlled payout PASS");
settle(267, 282);
assert(!d.winches.attach(0, anchor(0, 40)));
const foreign = {
  name: "Decorative",
  point: new Vector3(267, 24, 270),
  radius: 0.3,
};
assert(!d.winches.attach(0, foreign));
assert(d.winches.attach(0, anchor(0, 8)));
d.winches.cables[0].length = 0.8;
run(dt);
assert.equal(d.winches.cables[0].status, "Overload released");
assert(d.winches.attach(1, anchor(1, 8)));
d.reset();
assert(d.winches.cables.every((c) => !c.anchor));
settle(267, 282);
const sideAnchor = d.winches.register("Offset post", 272, 24, 268);
assert(d.winches.attach(0, sideAnchor));
d.winches.cables[0].mode = -1;
run(3);
assert(Math.abs(d.rotation.y) > 0.01, "bumper force produces rotation");
settle(267, 282);
const slackAnchor = anchor(0, 8);
assert(d.winches.attach(0, slackAnchor));
d.winches.cables[0].mode = 1;
run(24);
assert.equal(d.winches.cables[0].length, 30);
assert.equal(d.winches.cables[0].tension, 0);
const blocker = d.world.createCollider(
  R.ColliderDesc.cuboid(2, 2, 0.4).setTranslation(267, 24, 275),
);
run(0.5);
assert.equal(d.winches.cables[0].anchor, null, "obstructed cable releases");
assert(!d.winches.attach(0, slackAnchor), "blocked anchor rejected");
console.log("Off-axis torque, slack, maximum payout and obstruction PASS");
d.world.removeCollider(blocker, false);
populate(d);
settle(267, 282);
const posts = d.winches.anchors.filter((a) => a.name === "Recovery post");
assert.equal(posts.length, 3);
assert(d.winches.anchors.some((a) => a.name === "Tree"));
assert(d.winches.anchors.some((a) => a.name === "Stable rock"));
assert(
  d.winches.attach(1, posts[0]),
  "practice rear post has clear cable path",
);
assert(
  d.winches.attach(0, posts[1]),
  "practice front post has clear cable path",
);
console.log("World anchor registration and practice posts PASS");
d.world.free();
console.log("Range, unsuitable anchor, overload and reset PASS");
