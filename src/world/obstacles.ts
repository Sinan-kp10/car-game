import { pieces } from "./infrastructure.ts";
import { park, mudAnnex, rockAnnex, nearest } from "./network.ts";
import { structures, recoveryPosts } from "./structures.ts";
import * as T from "three";
import R from "@dimforge/rapier3d-compat";
import { pads, ground, roads, route, random } from "./map.ts";
import {
  sampleWaterNetwork,
  driveableLakes,
  driveableLakeNorm,
} from "./water-network.ts";
import type { Drive } from "../vehicle/drive.ts";
export function populate(
  d: Drive,
  visit?: (x: number, z: number, lists: T.Matrix4[][]) => void,
) {
  const chunks: {
    x: number;
    z: number;
    items: R.ColliderDesc[];
    live: R.Collider[];
  }[] = [];
  let previous = new T.Vector3(1e5, 0, 1e5);
  d.syncObstacles = () => {
    const p = d.position;
    if (previous.distanceToSquared(p) < 100) return;
    previous.copy(p);
    for (const chunk of chunks) {
      const distance = Math.hypot(p.x - chunk.x, p.z - chunk.z);
      if (distance < 79 && !chunk.live.length)
        chunk.live = chunk.items.map((desc) => d.world.createCollider(desc));
      else if (distance > 98 && chunk.live.length) {
        for (const collider of chunk.live)
          d.world.removeCollider(collider, false);
        chunk.live = [];
      }
    }
  };
  for (const [x,y,z] of recoveryPosts) d.winches.register("Recovery post", x, y, z, 0.45);
  const seed = random(31822);
  const sites = new Map<number, (typeof chunks)[number]>();
  for (const block of [
    ...structures,
    ...pieces
      .filter((p) => p.solid)
      .map((p) => ({
        ...p,
        log: false,
        rot: new T.Quaternion().setFromEuler(
          new T.Euler(p.pitch, p.angle, 0, "YXZ"),
        ),
      })),
  ]) {
    if (!block.solid) continue;
    const { x, y, z, w, h, l, rot } = block;
    const X = Math.round(x / 32) * 32,
      Z = Math.round(z / 32) * 32,
      id = X * 1000 + Z;
    if (!sites.has(id)) sites.set(id, { x: X, z: Z, items: [], live: [] });
    const shape = block.log
      ? R.ColliderDesc.cylinder(l / 2, w / 2)
      : R.ColliderDesc.cuboid(w / 2, h / 2, l / 2);
    sites.get(id)!.items.push(shape.setTranslation(x, y, z).setRotation(rot));
  }
  for (const block of structures) {
    if (block.solid && block.log && block.w >= .4 && block.l >= 3 && block.y <= ground(block.x,block.z)+.4)
      d.winches.register("Embedded log", block.x, block.y+block.w*.3, block.z, block.w*.6);
  }
  chunks.push(...sites.values());
  for (const s of [-1, 1])
    d.world.createCollider(
      R.ColliderDesc.cuboid(0.11, 0.44, 9).setTranslation(s * 2.54, 2, 0),
    );
  for (const z of [298, 178, -124, 65]) {
    const x = roads(z)[0] - 5,
      y = ground(x, z);
    d.winches.register("Embedded log", x, y + .4, z, .36);
    d.world.createCollider(
      R.ColliderDesc.cuboid(0.29, 0.31, 3).setTranslation(x, y + 0.19, z),
    );
  }
  const dummy = new T.Object3D();
  for (const north of [false, true])
    for (let X = -448; X < 448; X += 64)
      for (let Z = north ? -1280 : -448; Z < (north ? -448 : 448); Z += 64) {
        const items: R.ColliderDesc[] = [];
        chunks.push({ x: X + 32, z: Z + 32, items, live: [] });
        const lists: T.Matrix4[][] = [[], [], [], [], []];
        let clearApproach = false;
        function put(
          i: number,
          x: number,
          y: number,
          z: number,
          w: number,
          h: number,
          l: number,
          a: number,
        ) {
          if (!visit || clearApproach) return;
          dummy.position.set(x, y, z);
          dummy.rotation.set(0, a, 0);
          dummy.scale.set(w, h, l);
          dummy.updateMatrix();
          lists[i].push(dummy.matrix.clone());
        }
        for (let j = 0; j < 1400; j++) {
          const x = X + seed() * 64,
            z = Z + seed() * 64,
            { dist, width, r } = route(x, z, north),
            y = ground(x, z);
          const approach = !north && z < -330 ? nearest(x, z) : undefined;
          clearApproach =
            (!!approach &&
              approach.road.name === "Highland Approach" &&
              approach.dist < approach.road.width + 2.5) ||
            Math.hypot(x - -280, z - -410) < 8;
          if (
            (z > 344 && Math.abs(x) < 10) ||
            pads.some(
              ([cx, cz, , w, l]) =>
                Math.abs(cx - x) < w + 2 && Math.abs(cz - z) < l + 2,
            ) ||
            // Keep the north cliff viewing cone directly ahead of Highland Viewpoint unobstructed.
            (x > 95 && x < 265 && z < -962 && z > -1085) ||
            park(x, z, 2) ||
            mudAnnex(x, z, 3) ||
            rockAnnex(x, z, 3) ||
            (Math.abs(z) < 12 && Math.abs(x) > 303 && Math.abs(x) < 335) ||
            y < 0.16 ||
            driveableLakes.some(
              (lk) =>
                Math.abs(x - lk.x) < lk.rx * 1.4 &&
                Math.abs(z - lk.z) < lk.rz * 1.4 &&
                driveableLakeNorm(x, z, lk) < 1.08,
            ) ||
            (Math.abs(x) < 4 && Math.abs(z) < 12)
          )
            continue;
          const angle = seed() * Math.PI;
          if (j < 57) {
            // Broad meadows with wooded ridges and riparian groves. Coherent
            // habitat patches replace the old nearly uniform forest carpet.
            const clearing = Math.exp(-((x - 85) ** 2 / 3600 + (z - 205) ** 2 / 6400)) +
              Math.exp(-((x + 170) ** 2 / 2500 + (z + 225) ** 2 / 4900));
            const density = (0.68 - 0.29 * Math.sin(x / 36 + z / 22)) *
              (1 - .92 * T.MathUtils.smoothstep(clearing, .28, .85));
            if (
              dist < width + 1.3 ||
              seed() > density
            )
              continue;
            const h = 8 + seed() * 14,
              i = seed() < 0.5 ? 0 : 1;
            const slope = Math.max(Math.abs(ground(x+1,z)-ground(x-1,z)),Math.abs(ground(x,z+1)-ground(x,z-1))) / 2;
            if (slope > 1.15) continue;
            for (let a = 0; a < 3; a++)
              put(
                i,
                x,
                y - (north ? 1.1 : 0.25),
                z,
                h * 0.83,
                h,
                1,
                angle + (a * Math.PI) / 3,
              );
            if (!clearApproach && h >= 10) d.winches.register("Tree", x, y + 0.8, z, h * 0.017);
            if (!clearApproach)
              items.push(
                R.ColliderDesc.cylinder(h * 0.32, h * 0.017).setTranslation(
                  x,
                  y + h * 0.29,
                  z,
                ),
              );
          } else if (j < 100) {
            const on = dist < width;
            if (on && r >= 3) continue;
            if (
              on &&
              (r === 0 || Math.abs(z) > 260 || Math.cos(z * 0.14) < 0.2)
            )
              continue;
            // Off-route talus forms coherent clusters; riparian banks also carry natural boulders/stones.
            const nearShore =
              !north &&
              dist > width + 2.4 &&
              y <= 1.4 &&
              sampleWaterNetwork(x, z).bank > 0.25;
            if (!on && !nearShore && (Math.abs(ground(x+1,z)-ground(x-1,z)) > 2.6 ||
              Math.abs(ground(x,z+1)-ground(x,z-1)) > 2.6 ||
              Math.sin(x*.047+Math.cos(z*.033)) * Math.cos(z*.061) < .22)) continue;
            const h = nearShore
              ? 0.18 + seed() ** 2 * 0.95
              : !on && j < 61 && dist > width + 16
              ? 3.5 + seed() * 4
              : on
              ? 0.09 + seed() * 0.18
              : dist < width + 3.7
                ? 0.11 + seed() * 0.45
                : 0.3 + seed() ** 3 * 3;
            const base = h > 1.2
              ? Math.min(y, ground(x-h*.45,z),ground(x+h*.45,z),ground(x,z-h*.4),ground(x,z+h*.4))
              : y;
            put(4, x, base - h * .18, z, h * 1.24, h * 0.88, h, angle);
            if (h >= 1.2 && !clearApproach) d.winches.register("Stable rock", x, base + h * 0.55, z, h * 0.7);
            if (h > 0.17 && !clearApproach) {
              const rq = new T.Quaternion().setFromAxisAngle(
                new T.Vector3(0, 1, 0),
                angle,
              );
              items.push(
                R.ColliderDesc.roundCuboid(
                  h * 0.56,
                  h * 0.36,
                  h * 0.48,
                  h * 0.12,
                )
                  .setTranslation(x, base + h * 0.24, z)
                  .setRotation({ x: rq.x, y: rq.y, z: rq.z, w: rq.w })
                  .setFriction(0.95),
              );
            }
          } else if (dist > width - 0.48 && (dist < 18 || j < 215)) {
            if (Math.abs(ground(x+1,z)-ground(x-1,z)) > 2 || Math.abs(ground(x,z+1)-ground(x,z-1)) > 2) continue;
            const i = seed() < 0.26 ? 2 : 3,
              h = (i === 2 ? 1.98 : 1.06) * (0.42 + seed() * 0.78);
            for (let a = 0; a < 2; a++)
              put(
                i,
                x,
                y - 0.055,
                z,
                h * 1.18,
                h,
                1,
                angle + (a * Math.PI) / 2,
              );
          }
        }

        visit?.(X, Z, lists);
      }
}
