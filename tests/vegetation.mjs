import assert from "node:assert/strict";
import R from "@dimforge/rapier3d-compat";
import { PerspectiveCamera, Sphere, Vector3 } from "three";
import { Drive } from "../src/vehicle/drive.ts";
import { populate, grassChunk } from "../src/world/obstacles.ts";
import { route } from "../src/world/map.ts";
import { StreamView, WorldStream } from "../src/rendering/streaming.ts";

await R.init();
const drive = new Drive(),
  jobs = [];
populate(drive, (x, z, build) => jobs.push({ x, z, build }));
const initialAnchors = drive.winches.anchors.filter(
  (a) => a.name === "Tree",
).length;
assert(
  initialAnchors > 0 && initialAnchors < 1000,
  "Startup prepares only nearby tree collisions",
);
const job = jobs.find((j) => j.x === -256 && j.z === -640);
const first = job.build(),
  anchors = drive.winches.anchors.length;
assert(first[0].length > 0);
assert.deepEqual(
  job.build(),
  first,
  "Reloading regenerates identical transforms",
);
assert.equal(
  drive.winches.anchors.length,
  anchors,
  "Reloading does not duplicate anchors",
);
assert(
  first[1].length === 0 && first[2].length === 0 && first[3].length === 0,
  "No legacy crossed planes",
);
for (const m of first[0]) {
  const [x, z] = [m.elements[12], m.elements[14]],
    road = route(x, z, z < -448);
  assert(road.dist >= road.width + 2.4, "Trunks leave driving routes clear");
}
const grass = grassChunk(-256, -640);
assert(grass.length > 40);
assert.deepEqual(grassChunk(-256, -640), grass);
for (const m of grass) {
  const road = route(m.elements[12], m.elements[14], true);
  assert(road.dist >= road.width + 0.35);
}
drive.world.free();

const stream = new WorldStream(),
  built = [],
  unloaded = [];
for (const x of [0, 80, 300])
  stream.add(
    x,
    0,
    () => {
      built.push(x);
      return () => unloaded.push(x);
    },
    () => 50,
  );
const player = new Vector3();
stream.step(player, 300, 30, 0);
assert.deepEqual(built, [0], "Prediction never leaves nearby cover unprepared");
stream.step(player, 300);
assert.deepEqual(
  built,
  [0],
  "Cover uses its own range inside the terrain stream",
);
player.x = 150;
stream.step(player, 300);
assert.deepEqual(unloaded, [0], "Out-of-range instance buffers unload");
player.x = 0;
stream.step(player, 300);
assert.deepEqual(built, [0, 0], "Unloaded chunks can regenerate");

const camera = new PerspectiveCamera(60, 1, .1, 500);
const view = new StreamView(), directional = new WorldStream();
const loaded = [], evicted = [];
for (const z of [100, -100, 30]) {
  directional.add(0, z, () => {
    loaded.push(z);
    return () => evicted.push(z);
  }, undefined, new Sphere(new Vector3(0, 0, z), 12));
}
camera.updateMatrixWorld();
view.update(camera);
directional.step(player, 150, 0, 0, 220, 3, view);
directional.step(player, 150, 0, 0, 220, 3, view);
assert.deepEqual(loaded, [30, -100], "Prepare nearby cover first, then visible chunks");
camera.rotation.y = Math.PI;
camera.updateMatrixWorld();
view.update(camera);
directional.step(player, 150, 0, 0, 220, 3, view);
assert.deepEqual(loaded, [30, -100, 100], "A turn reprioritizes remaining work");
assert.deepEqual(evicted, [], "Camera turns never evict cached chunks");
console.log(
  "Vegetation: lazy generation, deterministic reloads, anchors, route clearance and stream ranges passed.",
);
