import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import R from "@dimforge/rapier3d-compat";
import { Drive } from "../src/vehicle/drive.ts";
import { suv } from "../src/vehicle/suv.ts";

// Load the real geometry in Node, omitting image decoding only.
const bytes = readFileSync("public/models/vehicles/player-vehicle.glb");
const size = bytes.readUInt32LE(12);
const json = JSON.parse(bytes.subarray(20, 20 + size));
json.buffers = [{ uri: "data:application/octet-stream;base64," + bytes.subarray(28 + size).toString("base64") }];
json.images = []; json.textures = [];
json.materials = json.materials.map(m => ({ name: m.name }));
globalThis.ProgressEvent = class {};
const { scene } = await new GLTFLoader().parseAsync(JSON.stringify(json), "");
let sourceTriangles = 0;
scene.traverse(o => { if (o.isMesh && o.material.name !== "shadow")
  sourceTriangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
});
const vehicle = suv(scene);
let rigTriangles = 0;
vehicle.car.traverse(o => { if (o.isMesh)
  rigTriangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
});
assert.equal(rigTriangles, sourceTriangles, "No duplicated or lost triangles during wheel/interior separation");
for (let i = 0; i < 4; i++) {
  const wheel = vehicle.car.getObjectByName(`wheel-${i}`);
  assert.equal(wheel.getObjectByName("roll").children.length, 6);
  assert.equal(wheel.children.length, 2, "Caliper suspends without rotating");
}
assert.equal(vehicle.car.getObjectByName("Object_165").parent, vehicle.car, "Spare stays fixed");
const steering = vehicle.car.getObjectByName("steering-wheel");
assert.equal(steering.children.length, 1);
assert(vehicle.driver.distanceTo(steering.position) > 0.5, "Camera has natural steering-wheel clearance");
const front = new T.Box3().setFromObject(vehicle.car.getObjectByName("Object_86"));
assert(front.max.z < 0, "Authored front bumper faces physics -Z");
await R.init();
const drive = new Drive();
vehicle.configure(drive);
for (let i = 0; i < 300; i++) drive.tick(new Set(["KeyW"]));
vehicle.update(drive, 0.5);
assert(drive.speed > 0);
for (let i = 0; i < 4; i++) {
  const physics = drive.wheels[i], visual = vehicle.car.getObjectByName(`wheel-${i}`);
  assert.equal(visual.position.x, physics.x);
  assert.equal(visual.position.z, physics.z);
  assert.equal(visual.position.y, -(physics.travel + physics.previousTravel) / 2);
  assert.equal(visual.getObjectByName("roll").rotation.x, (physics.spin + physics.previousSpin) / 2);
}
drive.world.free();
console.log(`Real GLB: ${rigTriangles} triangles preserved; wheel pivots, calipers, spare, steering wheel, camera, orientation and Rapier synchronization passed.`);
