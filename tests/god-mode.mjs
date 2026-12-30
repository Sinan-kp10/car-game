import assert from "node:assert/strict";
import R from "@dimforge/rapier3d-compat";
import { Scene, Vector3 } from "three";
import { Drive } from "../src/vehicle/drive.ts";
import { teleport } from "../src/dev/god-mode.ts";
import { populate } from "../src/world/obstacles.ts";
import { rockSystem, buildRockGeometries } from "../src/world/rocks.ts";
import { highlandSummit } from "../src/world/network.ts";
await R.init();
const d = new Drive();
populate(d);
const geos = buildRockGeometries();
const rocks = rockSystem(new Scene(), d, { value: 0 }, geos);
const sync = d.syncObstacles;
d.syncObstacles = () => {
  sync();
  rocks.sync(d.position);
};
let warmed;
const prepare = async (p) => {
  warmed = p.clone();
};
for (const [name, x, z] of [
  ["mountain road", 0, -568],
  ["mud", 340, 256],
  ["waterlogged", -96, 28],
  ["rock garden", 193, 251],
  ["summit", highlandSummit.x, highlandSummit.z],
  ["Test Yard", 267, 282],
]) {
  d.body.setLinvel({ x: 9, y: -3, z: 5 }, true);
  d.body.setAngvel({ x: 1, y: 2, z: 3 }, true);
  const c = d.winches.cables[0];
  c.anchor = { name: "fixture", point: new Vector3(), radius: 1 };
  c.mode = -1;
  const p = await teleport(d, x, z, prepare);
  assert.equal(warmed.x, x);
  assert.equal(warmed.z, z);
  assert(Math.hypot(p.x - x, p.z - z) <= 12.001);
  assert.deepEqual({ ...d.body.linvel() }, { x: 0, y: 0, z: 0 });
  assert.deepEqual({ ...d.body.angvel() }, { x: 0, y: 0, z: 0 });
  assert(d.position.distanceTo(d.body.translation()) < 1e-4);
  assert(d.prev.equals(d.position));
  assert(
    d.wheels.every(
      (w) => !w.contact && w.slip === 0 && w.load === 0 && w.sink === 0,
    ),
  );
  assert(d.winches.cables.every((c) => !c.anchor));
  const hull = new R.Cuboid(1.24, 1.28, 2.6),
    centre = d.position.clone();
  centre.y += 0.05;
  d.world.forEachCollider((c) => {
    if (c.parent()?.handle !== d.body.handle && !c.isSensor())
      assert(!c.intersectsShape(hull, centre, d.rotation), name + " collision");
  });
  for (let i = 0; i < 120; i++) d.tick(new Set());
  assert(
    Math.hypot(d.position.x - p.x, d.position.z - p.z) < 8,
    name + " remains at destination",
  );
  console.log(name + " PASS");
}
const original = d.position.clone(),
  safe = { ...d.safe };
for (const [x, z] of [
  [NaN, 0],
  [419, 0],
  [0, -1300],
  [0, 419],
])
  await assert.rejects(teleport(d, x, z, prepare), /boundary/);
assert(d.position.equals(original));
assert.deepEqual(d.safe, safe);
const block = d.world.createCollider(
  R.ColliderDesc.cuboid(30, 40, 30).setTranslation(267, 40, 282),
);
await assert.rejects(teleport(d, 267, 282, prepare), /No clear/);
assert(d.position.equals(original));
assert.deepEqual(d.safe, safe);
d.world.removeCollider(block, false);
// Clicking a tree must select nearby clear ground rather than its canopy.
const tree = d.winches.anchors.find(
  (a) =>
    a.name === "Tree" &&
    Math.abs(a.point.x) < 380 &&
    a.point.z > 0 &&
    a.point.z < 350,
);
const p = await teleport(d, tree.point.x, tree.point.z, prepare);
assert(Math.hypot(p.x - tree.point.x, p.z - tree.point.z) > 0.5);
console.log("Bounds, failed placement rollback, and tree avoidance PASS");
rocks.dispose();
geos.geos.forEach((g) => g.dispose());
d.world.free();
