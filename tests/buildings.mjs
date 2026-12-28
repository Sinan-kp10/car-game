import assert from "node:assert/strict";
import R from "@dimforge/rapier3d-compat";
import { Drive } from "../src/vehicle/drive.ts";
import { populate } from "../src/world/obstacles.ts";
import { pieces } from "../src/world/infrastructure.ts";
import { valleyHeight } from "../src/world/valley.ts";
await R.init();
const d = new Drive();
populate(d);
const walls = pieces.filter(
  (p) => p.solid && p.l === 10 && p.w >= 6 && p.h >= 3.8,
);
assert(walls.length > 30);
for (const p of walls) {
  const floor = p.y - p.h / 2 + 0.28;
  for (const u of [-p.w / 2, 0, p.w / 2])
    for (const v of [-5, 0, 5]) {
      const y = valleyHeight(
        p.x + u * Math.cos(p.angle) + v * Math.sin(p.angle),
        p.z - u * Math.sin(p.angle) + v * Math.cos(p.angle),
      );
      assert(floor >= y - 0.01, "Buried building footprint");
    }
  d.position.set(p.x, p.y, p.z);
  d.syncObstacles();
  d.world.step();
  const hit = d.world.castRay(
    new R.Ray(
      { x: p.x, y: p.y + p.h / 2 + 0.1, z: p.z },
      { x: 0, y: -1, z: 0 },
    ),
    0.2,
    true,
  );
  assert(hit, "Missing solid building collider");
}
d.world.free();
console.log(
  `${walls.length} building footprints and streamed box collisions passed`,
);
