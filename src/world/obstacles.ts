import { forestSpecies, treeCount, trunks } from "./tree-pack.ts";
import { inMap, accessible, selectedMap } from "./expeditions.ts";
import { pieces } from "./infrastructure.ts";
import { park, mudAnnex, rockAnnex, nearest } from "./network.ts";
import { structures, recoveryPosts } from "./structures.ts";
import * as T from "three";
import R from "@dimforge/rapier3d-compat";
import { pads, ground, route, random, terrainHeight } from "./map.ts";
import {
  sampleWaterNetwork,
  driveableLakes,
  driveableLakeNorm,
} from "./water-network.ts";
import type { Drive } from "../vehicle/drive.ts";
type ForestChunk = { trees: Map<number, T.Matrix4[]>; rocks: T.Matrix4[] };

export function populate(
  d: Drive,
  visit?: (x: number, z: number, build: () => ForestChunk) => void,
) {
  const chunks: {
    x: number;
    z: number;
    items: R.ColliderDesc[];
    live: R.Collider[];
    prepare?: () => void;
  }[] = [];
  let previous = new T.Vector3(1e5, 0, 1e5);
  d.syncObstacles = () => {
    const p = d.position;
    if (previous.distanceToSquared(p) < 100) return;
    previous.copy(p);
    for (const chunk of chunks) {
      const distance = Math.hypot(p.x - chunk.x, p.z - chunk.z);
      if (distance < 110 && !chunk.live.length) {
        chunk.prepare?.();
        chunk.live = chunk.items.map((desc) => d.world.createCollider(desc));
      } else if (distance > 140 && chunk.live.length) {
        for (const collider of chunk.live)
          d.world.removeCollider(collider, false);
        chunk.live = [];
      }
    }
  };
  for (const [x, y, z] of recoveryPosts)
    d.winches.register("Recovery post", x, y, z, 0.45);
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
    if (!block.solid || !accessible(block.x, block.z, 8)) continue;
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
    if (
      block.solid &&
      block.log &&
      accessible(block.x, block.z, 8) &&
      block.w >= 0.4 &&
      block.l >= 3 &&
      block.y <= ground(block.x, block.z) + 0.4
    )
      d.winches.register(
        "Embedded log",
        block.x,
        block.y + block.w * 0.3,
        block.z,
        block.w * 0.6,
      );
  }
  chunks.push(...sites.values());
  for (const s of inMap(0,0) ? [-1, 1] : [])
    d.world.createCollider(
      R.ColliderDesc.cuboid(0.11, 0.44, 9).setTranslation(s * 2.54, 2, 0),
    );
  for (const north of [false, true])
    for (let X = -448; X < 448; X += 64)
      for (let Z = north ? -1280 : -448; Z < (north ? -448 : 448); Z += 64) {
        if (!inMap(X+32,Z+32,128)) continue;
        const items: R.ColliderDesc[] = [];
        let generated = false;
        const build = (visual = true) => {
          const seed = random(31822 + (X + 448) * 193 + (Z + 1280) * 977);
          const trees = new Map<number, T.Matrix4[]>(), rocks: T.Matrix4[] = [];
          const mapId = selectedMap?.id;
          const plants = random(7823 + (X + 448) * 311 + (Z + 1280) * 191);
          const dummy = new T.Object3D();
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
            if (!visual) return;
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, a, 0);
            dummy.scale.set(w, h, l);
            dummy.updateMatrix();
            if (i < 0) rocks.push(dummy.matrix.clone());
            else {
              let list = trees.get(i);
              if (!list) trees.set(i, list = []);
              list.push(dummy.matrix.clone());
            }
          }
          const positions: { x: number; z: number }[] = [];
          for (let j = 0; j < 159; j++) {
            const x = X + seed() * 64,
              z = Z + seed() * 64;
            const site = vegetationSite(x, z);
            if (!site) continue;
            const { dist, width, r, y } = site,
              angle = seed() * Math.PI * 2;
            if (j < 116) {
              const density = 0.88 + 0.11 * Math.sin(x / 37 + Math.cos(z / 51));
              if (
                dist < width + 2.4 ||
                seed() > density ||
                positions.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 12.25)
              )
                continue;
              const slope =
                Math.max(
                  Math.abs(ground(x + 1, z) - ground(x - 1, z)),
                  Math.abs(ground(x, z + 1) - ground(x, z - 1)),
                ) / 2;
              if (slope > 1.1) continue;
              positions.push({ x, z });
              const age = seed(), spread = .89 + seed() * .22;
              const highland = mapId === "highland" || north;
              const shore = mapId === "waterlands" && y < 23;
              const variant = forestSpecies(mapId, x, z, y, slope, plants());
              const h = (highland ? 11 : shore ? 8 : 10) + age * (highland ? 12 : 9);
              // Broad autumn crowns stay fuller inside the stand and taper
              // toward road shoulders, where large cards can fill the camera.
              const shoulder = Math.min(1, (dist - width - 2.4) / 8);
              const crown = variant === 3 || variant === 8 ? .72 + .28 * shoulder : 1;
              const widthScale = h * spread * crown, base = terrainHeight(x, z) - .06;
              const radius = widthScale * trunks[variant], halfHeight = h * .15;
              put(variant, x, base, z, widthScale, h, widthScale, angle);
              if (!generated && accessible(x, z, 8)) {
                d.winches.register("Tree", x, base + .85, z, radius);
                items.push(R.ColliderDesc.cylinder(halfHeight, radius)
                  .setTranslation(x, base + halfHeight, z));
              }
            } else {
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
              if (
                !on &&
                !nearShore &&
                (Math.abs(ground(x + 1, z) - ground(x - 1, z)) > 2.6 ||
                  Math.abs(ground(x, z + 1) - ground(x, z - 1)) > 2.6 ||
                  Math.sin(x * 0.047 + Math.cos(z * 0.033)) *
                    Math.cos(z * 0.061) <
                    0.22)
              )
                continue;
              const h = nearShore
                ? 0.18 + seed() ** 2 * 0.95
                : !on && j < 104 && dist > width + 16
                  ? 3.5 + seed() * 4
                  : on
                    ? 0.09 + seed() * 0.18
                    : dist < width + 3.7
                      ? 0.11 + seed() * 0.45
                      : 0.3 + seed() ** 3 * 3;
              const base =
                h > 1.2
                  ? Math.min(
                      y,
                      ground(x - h * 0.45, z),
                      ground(x + h * 0.45, z),
                      ground(x, z - h * 0.4),
                      ground(x, z + h * 0.4),
                    )
                  : y;
              put(-1, x, base - h * 0.18, z, h * 1.24, h * 0.88, h, angle);
              if (h >= 1.2 && !generated && accessible(x,z,8))
                d.winches.register(
                  "Stable rock",
                  x,
                  base + h * 0.55,
                  z,
                  h * 0.7,
                );
              if (h > 0.17 && !generated && accessible(x,z,8)) {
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
            }
          }
          generated = true;
          if (visual) {
            // One local understory palette entry keeps each chunk to one small-plant batch.
            const choices = selectedMap?.id === "waterlands" ? [2, 0, 2, 4] : north ? [0, 3, 4] : [1, 1, 3, 4];
            const variant = treeCount + choices[Math.floor(plants() * choices.length)];
            for (let j = 0; j < 22; j++) {
              const x = X + plants() * 64, z = Z + plants() * 64;
              const site = vegetationSite(x, z);
              if (!site || site.dist < site.width + 1.7 || site.dist > 33) continue;
              if (positions.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < 2.25)) continue;
              const h = .8 + plants() * 1.1;
              put(variant, x, terrainHeight(x, z) - .04, z, h, h, h, plants() * Math.PI * 2);
            }
          }
          return { trees, rocks };
        };
        chunks.push({
          x: X + 32,
          z: Z + 32,
          items,
          live: [],
          prepare: () => {
            if (!generated) build(false);
          },
        });
        visit?.(X, Z, build);
      }
  // Physics-only users and the initial vehicle position get the same lazy data.
  d.syncObstacles();
}

function vegetationSite(x: number, z: number) {
  if (!inMap(x,z,128)) return;
  const north = z < -448;
  const { dist, width, r } = route(x, z, north),
    y = ground(x, z);
  const approach = !north && z < -330 ? nearest(x, z) : undefined;
  const clearApproach =
    (!!approach &&
      approach.road.name === "Highland Approach" &&
      approach.dist < approach.road.width + 2.5) ||
    Math.hypot(x - -280, z - -410) < 8;
  if (
    clearApproach ||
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
    return;

  return { dist, width, r, y };
}

// Ground cover is generated only for a streamed 32 m cell, never at startup.
export function grassChunk(X: number, Z: number) {
  const seed = random(7919 + (X + 448) * 193 + (Z + 1280) * 977);
  const matrices: T.Matrix4[] = [],
    dummy = new T.Object3D();
  for (let j = 0; j < 400; j++) {
    const x = X + seed() * 32,
      z = Z + seed() * 32;
    const site = vegetationSite(x, z);
    if (!site || site.dist < site.width + 0.35) continue;
    if (
      Math.abs(ground(x + 1, z) - ground(x - 1, z)) > 1.8 ||
      Math.abs(ground(x, z + 1) - ground(x, z - 1)) > 1.8
    )
      continue;
    const density = 0.83 + 0.17 * Math.sin(x * 0.12 + Math.cos(z * 0.09));
    if (seed() > density) continue;
    const h = 1.05 + seed() * 0.65;
    dummy.position.set(x, site.y + .015, z);
    const normal = new T.Vector3(ground(x-.6,z)-ground(x+.6,z), 1.2, ground(x,z-.6)-ground(x,z+.6)).normalize();
    dummy.quaternion.setFromUnitVectors(new T.Vector3(0,1,0), normal)
      .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0), seed()*Math.PI*2));
    dummy.scale.set(h * (1.1 + seed() * 0.5), h, h * (1.1 + seed() * 0.5));
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
  }
  return matrices;
}
