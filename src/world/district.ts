import type { WorldStream } from "../rendering/streaming";
import * as T from "three";
import { pieces, boards, clearSite, frame } from "./infrastructure.ts";
import {
  valleyGrid,
  nx,
  nz,
  streets,
  pass,
  bends,
  concreteBend,
  bays,
  townY,
  axes,
  blocks,
  valleyHeight,
  streamLine,
} from "./valley.ts";
import { random } from "./map.ts";
const { sin, PI, abs } = Math;
export function district(
  scene: T.Scene,
  land: T.Material,
  foliage: T.Material,
  sprites: T.BufferGeometry[],
  earth: T.Texture,
  streamer: WorldStream,
) {
  const seed = random(9743),
    tile = 64,
    heights = valleyGrid();
  const dim = { value: 0 };
  const asphalt = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.91,
  });
  asphalt.onBeforeCompile = (s) => {
    s.uniforms.dim = dim;
    s.uniforms.sheet = { value: earth };
    s.vertexShader =
      "varying vec2 lane;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n lane=position.xz;",
      );
    s.fragmentShader =
      "uniform float dim;uniform sampler2D sheet;varying vec2 lane;\n" +
      s.fragmentShader
        .replace(
          "#include <color_fragment>",
          "#include <color_fragment>\n diffuseColor.rgb*=.76+texture2D(sheet,.012+.476*abs(fract(lane*.29)*2.-1.)+vec2(.5,0.)).rgb*.82;",
        )
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n if(lane.y>1840.&&lane.y<2320.){float dx=abs(mod(lane.x+60.,120.)-60.);float dz=abs(mod(mod(lane.y-1840.,120.)+5.5,39.)-19.5);totalEmissiveRadiance+=vec3(.31,.18,.055)*dim*exp(-.019*(dx*dx+dz*dz));}",
        );
  };
  const roadChunks = new Map<number, { pos: number[]; colors: number[] }>();
  const key = (x: number, z: number) =>
    Math.floor(x / 104) * 100 + Math.floor(z / 104);
  for (const road of streets) {
    const pts = road.points;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i],
        id = key(p.x, p.z);
      if (!roadChunks.has(id)) roadChunks.set(id, { pos: [], colors: [] });
      const { pos, colors } = roadChunks.get(id)!;
      function width(j: number) {
        return (
          road.width +
          (road.id === 21
            ? bends.reduce(
                (v, b) =>
                  Math.max(
                    v,
                    0.85 *
                      T.MathUtils.clamp(
                        Math.min(j - b.start + 14, b.end - j + 14) / 14,
                        0,
                        1,
                      ),
                  ),
                0,
              )
            : 0)
        );
      }
      const a = width(i - 1),
        b = width(i);
      function ribbon(
        u: number,
        v: number,
        lift: number,
        hex: number,
        edge = false,
        joint = false,
      ) {
        const color = new T.Color(hex);
        const corners = [
          frame(pts, i - 1, u + (edge ? Math.sign(u) * a : 0)),
          frame(pts, i - 1, v + (edge ? Math.sign(v) * a : 0)),
          frame(pts, i, u + (edge ? Math.sign(u) * b : 0)),
          frame(pts, i, v + (edge ? Math.sign(v) * b : 0)),
        ];
        if (joint)
          for (const j of [0, 1]) {
            corners[j].x += (corners[j + 2].x - corners[j].x) * 0.985;
            corners[j].z += (corners[j + 2].z - corners[j].z) * 0.985;
            corners[j].y += (corners[j + 2].y - corners[j].y) * 0.985;
          }
        for (const n of [0, 1, 2, 2, 1, 3]) {
          const m = corners[n];
          pos.push(m.x, m.y + lift, m.z);
          const tint =
            road.id === 21 && m.z < 410
              ? color
                  .clone()
                  .lerp(
                    new T.Color(0x8c8065),
                    T.MathUtils.smoothstep(410 - m.z, 0, 64),
                  )
              : color;
          colors.push(tint.r, tint.g, tint.b);
        }
      }
      const h = road.id > 27 ? 0.041 : 0.036;
      const concrete = road.id === 21 && concreteBend(i);
      ribbon(-0.001, 0.001, h, concrete ? 0xb6b4a7 : 0x505358, true);
      if (
        road.id === 21 &&
        (Math.abs(i - bays[0]) < 16 || Math.abs(i - bays[2]) < 16)
      ) {
        ribbon(road.width, 29, h, concrete ? 0xb0ad9f : 0x938c7a);
        ribbon(12, 12.09, h + 0.007, 0xd7d0bb);
      }
      if (concrete && i % 4 === 0)
        ribbon(-0.001, 0.001, h + 0.002, 0x85867d, true, true);
      const junction =
        road.id >= 23 &&
        axes.some((x) => abs(p.x - x) < 9) &&
        blocks.some((z) => abs(p.z - z) < 9);
      if (!junction && !(road.id === 21 && p.z < 410)) {
        for (const s of [-1, 1])
          ribbon(-s * 0.29, -s * 0.135, h + 0.016, 0xe7e2d4, true);
        if (i % (road.id < 23 ? 5 : 3) < (road.id < 23 ? 2 : 1))
          ribbon(-0.086, 0.086, h + 0.018, 0xffdb76);
      }
    }
  }
  const layers: {
    mesh: T.Mesh;
    x: number;
    z: number;
    range: number;
    terrain?: boolean;
  }[] = [];
  const add = (mesh: T.Mesh, range: number, isLand = false) => {
    scene.add(mesh);
    if (mesh instanceof T.InstancedMesh) mesh.computeBoundingSphere();
    else mesh.geometry.computeBoundingSphere();
    const { x, z } = (
      mesh instanceof T.InstancedMesh
        ? mesh.boundingSphere!
        : mesh.geometry.boundingSphere!
    ).center;
    layers.push({
      mesh,
      x: x + mesh.position.x,
      z: z + mesh.position.z,
      range,
      terrain: isLand,
    });
  };
  for (const { pos, colors } of roadChunks.values()) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, asphalt);
    mesh.receiveShadow = true;
    add(mesh, 440);
  }
  const lod = [1, 2, 4].map((step) => {
    const idx: number[] = [];
    for (let i = 0; i < tile; i += step)
      for (let j = 0; j < tile; j += step) {
        const a = i * (tile + 1) + j,
          b = a + step,
          c = a + (tile + 1) * step;
        if (step === 1 || (i && j && i + step < tile && j + step < tile))
          idx.push(a, b, c, b, c + step, c);
        else {
          const center = a + ((tile + 2) * step) / 2;
          for (const [u, v, n] of [
            [a, b, i === 0 ? step : 1],
            [b, c + step, j + step === tile ? step : 1],
            [c + step, c, i + step === tile ? step : 1],
            [c, a, j === 0 ? step : 1],
          ])
            for (let k = 0; k < n; k++)
              idx.push(
                center,
                u + ((v - u) * k) / n,
                u + ((v - u) * (k + 1)) / n,
              );
        }
      }
    return new T.Uint16BufferAttribute(idx, 1);
  });
  for (let X = 0; X < nx; X += tile)
    for (let Z = 0; Z < nz; Z += tile) {
      streamer.add((X + tile / 2) * 2 - 448, (Z + tile / 2) * 2 + 448, () => {
        const g = new T.BufferGeometry(),
          points = [],
          colors = [],
          blank = new T.BufferAttribute(new Float32Array((tile + 1) ** 2), 1);
        for (let i = X; i <= X + tile; i++)
          for (let j = Z; j <= Z + tile; j++) {
            const x = i * 2 - 448,
              z = j * 2 + 448,
              k = i * (nz + 1) + j,
              h = heights[k];
            points.push(x, h, z);
            const rock = T.MathUtils.smoothstep(
              Math.hypot(
                heights[k + (i === nx ? -1 : 1) * (nz + 1)] - h,
                heights[k + (j === nz ? -1 : 1)] - h,
              ),
              0.84,
              2.6,
            );
            colors.push(
              z > 1822
                ? 0.48 + 0.17 * sin(x * 0.11 + z * 0.03)
                : 0.87 + 0.18 * sin(x * 0.29 + z * 0.04),
              0.08,
              rock,
            );
          }
        g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
        g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
        g.setAttribute("sand", blank);
        g.setAttribute("rut", blank);
        g.setIndex(lod[0]);
        g.computeVertexNormals();
        const m = new T.Mesh(g, land);
        m.receiveShadow = true;
        add(m, 950, true);
      });
    }
  const palette = new Map<string, T.MeshBasicMaterial>();
  for (const a of boards) {
    const key = a.text + a.color;
    if (!palette.has(key)) {
      const canvas = document.createElement("canvas");
      canvas.width = 384;
      canvas.height = a.height > 1.5 ? 164 : 72;
      const c = canvas.getContext("2d")!;
      c.fillStyle = a.color;
      c.fillRect(0, 0, 384, canvas.height);
      c.strokeStyle = "#fcf0cd";
      c.lineWidth = 3;
      c.strokeRect(5, 5, 374, canvas.height - 10);
      c.fillStyle = "#fff9df";
      c.textAlign = "center";
      c.textBaseline = "middle";
      const lines = a.text.split("|");
      lines.forEach((line, i) => {
        c.font = "bold " + (i ? 76 : 46) + 'px "Barlow Condensed",sans-serif';
        if (line === "❯" || line === "❮") {
          c.fillStyle = "#211913";
          c.translate(192, 36);
          c.scale(line === "❯" ? 1 : -1, 1);
          c.beginPath();
          c.moveTo(-115, -30);
          c.lineTo(23, -30);
          c.lineTo(153, 0);
          c.lineTo(23, 30);
          c.lineTo(-115, 30);
          c.lineTo(12, 0);
          c.fill();
        } else
          c.fillText(
            line,
            192,
            ((i + 0.5) * canvas.height) / lines.length,
            350,
          );
      });
      const map = new T.CanvasTexture(canvas);
      map.colorSpace = T.SRGBColorSpace;
      palette.set(key, new T.MeshBasicMaterial({ map, side: T.DoubleSide }));
    }
    const sign = new T.Mesh(
      new T.PlaneGeometry(a.width, a.height),
      palette.get(key),
    );
    sign.position.set(a.x, a.y, a.z);
    sign.rotation.y = a.angle;
    add(sign, 110);
  }
  const granite = new T.MeshStandardMaterial({ map: earth, color: 0xbcb5a2 });
  const stone = new T.MeshStandardMaterial({ roughness: 0.77 }),
    lit = new T.MeshBasicMaterial();
  const geometries = [
    new T.BoxGeometry(),
    new T.CylinderGeometry(0.5, 0.5, 1, 10),
    new T.BoxGeometry(),
    sprites[0],
    sprites[1],
    sprites[2],
    new T.IcosahedronGeometry(0.5, 1),
  ];
  const uv = geometries[6].attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, 0.54 + (uv.getX(i) % 1) * 0.39, 0.05 + uv.getY(i) * 0.4);
  const groups = new Map<
      number,
      { kind: number; matrices: T.Matrix4[]; colors: T.Color[] }
    >(),
    dummy = new T.Object3D();
  function put(
    kind: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    yaw: number,
    color: number,
    pitch = 0,
  ) {
    const id = key(x, z) * 10 + kind;
    if (!groups.has(id)) groups.set(id, { kind, matrices: [], colors: [] });
    const a = groups.get(id)!;
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, l);
    dummy.rotation.set(pitch, yaw, 0, "YXZ");
    dummy.updateMatrix();
    a.matrices.push(dummy.matrix.clone());
    a.colors.push(new T.Color(color));
  }
  for (const a of pieces)
    if (a.kind !== 7)
      put(a.kind, a.x, a.y, a.z, a.w, a.h, a.l, a.angle, a.color, a.pitch);
  function tree(x: number, y: number, z: number, h: number) {
    const k = seed() > 0.45 ? 3 : 4,
      angle = seed() * PI;
    for (let i = 0; i < 2; i++)
      put(
        k,
        x,
        y - h * 0.061,
        z,
        h * 1.06,
        h,
        1,
        angle + (i * PI) / 2,
        0xffffff,
      );
  }
  for (let i = 0; i < 7800; i++) {
    const x = seed() * 886 - 443,
      z = 452 + seed() * 1360;
    if (!clearSite(x, z)) continue;
    const y = valleyHeight(x, z);
    if (i % 6 === 0)
      put(
        6,
        x,
        y - 1.3,
        z,
        5 + seed() * 7,
        4 + seed() * 11,
        7,
        seed() * PI,
        0xe3d9c1,
      );
    else if (z < 1320 || abs(x) > 100 || i % 5 === 0)
      tree(x, y, z, 8 + seed() * 15);
  }
  for (const x of axes)
    for (const z of blocks.slice(0, 4))
      for (const s of [-1, 1])
        for (const j of [13, 36, 60, 83, 106]) {
          if (x === 0 && ((z === 2200 && s < 0) || (z === 2080 && s > 0)))
            continue;
          tree(x + s * 10, townY, z + j, 6 + seed() * 4);
        }
  for (let i = 0; i < 95; i++) {
    const x = seed() * 640 - 320,
      z = 1840 + seed() * 520;
    if (abs(x) > 269 || z > 2340) tree(x, townY, z, 14 + seed() * 11);
  }
  for (let k = 0; k < 7; k++)
    for (let j = 0; j < 12; j++) {
      const x = 85 + 18 * k,
        z = 1480 + j * 12,
        y = valleyHeight(x, z);
      for (let i = 0; i < 2; i++)
        put(5, x, y, z, 12, 4, 1, (i * PI) / 2, 0xc7e694);
    }
  // Curved palm fronds share a single indexed blade, batched with varying azimuths.
  const pos: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10,
      w = 0.51 * Math.sin(Math.PI * u) ** 0.6 * (i % 2 ? 0.71 : 1),
      y = 4 * u - 5.5 * u * u;
    pos.push(-w, y - 0.16, 4 * u, 0, y, 4 * u, w, y - 0.16, 4 * u);
    if (i)
      for (let k = 0; k < 2; k++) {
        const a = i * 3 + k;
        indices.push(a - 3, a, a - 2, a - 2, a, a + 1);
      }
  }
  const leaf = new T.BufferGeometry();
  leaf.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  leaf.setIndex(indices);
  leaf.computeVertexNormals();
  geometries.push(leaf);
  const palmMat = new T.MeshLambertMaterial({ side: T.DoubleSide });
  function palm(x: number, z: number) {
    const h = 7 + seed() * 6,
      y = valleyHeight(x, z);
    put(1, x, y + h * 0.49, z, 0.389, h + 0.55, 0.389, 0, 0x736450);
    for (let i = 0; i < 12; i++)
      put(
        7,
        x,
        y + h,
        z,
        0.7 + seed() * 0.5,
        1,
        0.78 + seed() * 0.36,
        2.4 * i,
        i % 2 ? 0x476227 : 0x638336,
        seed() * 0.82 - 0.53,
      );
  }
  for (let i = 0; i < 1300; i++) {
    const x = seed() * 830 - 415,
      z = 1830 + seed() * 614;
    if (abs(x) > 279 || z > 2350)
      tree(x, valleyHeight(x, z), z, 10 + seed() * 16);
  }
  for (const x of axes)
    for (const z of blocks.slice(0, 4))
      for (const side of [-1, 1]) {
        if (
          (x === 0 && side < 0 && z === 2200) ||
          (x === 0 && side > 0 && z === 2080)
        )
          continue;
        palm(x + side * 10.7, z + 26);
        palm(x + side * 10.7, z + 71);
      }
  for (let i = 0; i < 65; i++) {
    const x = seed() * 420 - 210,
      z = 1370 + seed() * 455;
    if (clearSite(x, z)) palm(x, z);
  }
  // Wet-rock cutting replaces the unsupported waterfall.
  const cutting = frame(pass, bays[1], 15.8);
  for (let j = -8; j <= 8; j++) {
    const p = frame(pass, bays[1] + j, 20 + seed() * 2);
    const h = 9 + 8 * Math.cos(j * 0.18) + 4 * seed();
    put(6, p.x, cutting.y + h * 0.36, p.z, 8, h * 1.39, 7, seed(), 0x667369);
    const shrub = frame(pass, bays[1] + j, 15.3);
    if (Math.abs(j) > 1) tree(shrub.x, cutting.y, shrub.z, 6 + seed() * 11);
  }
  for (let j = 0; j < 21; j++) {
    const p = frame(pass, bays[1] + (j % 5) - 2, 12.8 + seed() * 3);
    put(
      6,
      p.x + seed(),
      cutting.y + 0.08,
      p.z,
      1 + seed() * 2,
      1 + seed() * 1.45,
      1.4,
      seed(),
      0xaea89c,
    );
  }
  for (const { kind, matrices, colors } of groups.values()) {
    const m = new T.InstancedMesh(
      geometries[kind],
      kind >= 3 && kind <= 5
        ? foliage
        : kind === 2
          ? lit
          : kind === 6
            ? granite
            : kind === 7
              ? palmMat
              : stone,
      matrices.length,
    );
    matrices.forEach((a, i) => {
      m.setMatrixAt(i, a);
      m.setColorAt(i, colors[i]);
    });
    m.receiveShadow = kind < 2;
    add(m, kind >= 3 ? 342 : 268);
  }
  // A creek crosses the orchard embankment through a culvert.
  const creek = new T.PlaneGeometry(880, 7, 220, 1);
  creek.rotateX(-PI / 2);
  const stream = creek.attributes.position;
  for (let i = 0; i < stream.count; i++)
    stream.setXYZ(
      i,
      stream.getX(i),
      townY - 0.61,
      stream.getZ(i) + streamLine(stream.getX(i)),
    );
  add(
    new T.Mesh(
      creek,
      new T.MeshStandardMaterial({ color: 0x487e83, roughness: 0.21 }),
    ),
    650,
  );
  // One low-detail draw keeps the valley settlement visible from the lookout.
  const buildings = pieces.filter(
    (p) => p.solid && p.w > 6 && p.h > 3 && p.z > 1820,
  );
  const skyline = new T.InstancedMesh(geometries[0], stone, buildings.length);
  buildings.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.angle, 0);
    dummy.scale.set(b.w, b.h, b.l);
    dummy.updateMatrix();
    skyline.setMatrixAt(i, dummy.matrix);
    skyline.setColorAt(i, new T.Color(b.color));
  });
  scene.add(skyline);
  const last = new T.Vector3(0, 0, -999),
    ranges = [0.61, 0.82, 1];
  let quality = -1,
    revision = -1;
  return (p: T.Vector3, q: number, _t: number, wet: number, night: number) => {
    const vista = p.z > 550 && p.z < 1340 && q === 2;
    skyline.visible = vista;
    dim.value = night;
    lit.color.setScalar(1 + night * 3);
    asphalt.roughness = 0.9 - wet * 0.57;
    asphalt.color.setScalar(1 - wet * 0.36);
    if (
      q === quality &&
      last.distanceToSquared(p) < 9 &&
      revision === streamer.revision
    )
      return;
    revision = streamer.revision;
    last.copy(p);
    quality = q;
    for (const { mesh, x, z, range, terrain } of layers) {
      const distance = Math.hypot(p.x - x, p.z - z);
      mesh.visible =
        distance < (terrain && q === 0 ? 400 : range * ranges[q]) ||
        (vista && !!terrain && distance < 1550);
      if (!mesh.visible) continue;
      if (terrain)
        mesh.geometry.setIndex(
          lod[
            distance < [76, 140, 208][q]
              ? 0
              : distance < [160, 260, 346][q]
                ? 1
                : 2
          ],
        );
      else if (mesh instanceof T.InstancedMesh)
        mesh.castShadow = q > 0 && distance < 112;
    }
  };
}
