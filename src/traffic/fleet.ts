import { silhouette as makeSilhouette, lodMaterial, lodQuality } from "./lod";
import { parked } from "../world/infrastructure.ts";
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Parts, person } from "./people.ts";
import {
  signals,
  phase,
  light,
  specs,
  type Traffic,
  type Motorist,
} from "./traffic.ts";
import { valleyHeight, townY } from "../world/valley.ts";
import type { Drive } from "../vehicle/drive.ts";
const { PI, sin, abs } = Math;
const coachDisplay = (() => {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#182322";
  c.fillRect(0, 0, 512, 128);
  c.textAlign = "center";
  c.fillStyle = "#dfd4a4";
  c.font = "bold 40px sans-serif";
  c.fillText("CEDAR  /  HIGHLANDS", 256, 55);
  c.font = "22px sans-serif";
  c.fillText("F E R N L I N E   0 5", 256, 101);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshBasicMaterial({ map });
})();
const bodyFinish = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.38,
  metalness: 0.24,
});
bodyFinish.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <roughnessmap_fragment>",
    `#include <roughnessmap_fragment>
    float tone=max(vColor.r,max(vColor.g,vColor.b));
    roughnessFactor=tone<.025?.82:(vColor.b>vColor.r*1.3?.19:.38);`,
  );
};
const tyreFinish = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.72,
  metalness: 0.12,
});
type Model = {
  root: T.Group;
  body: T.Mesh;
  wheels: T.Mesh[];
  rider: T.Group;
  brake: T.Mesh;
  lamps: T.Mesh;
  indicator: T.Mesh;
  silhouette: T.Mesh;
  detail: T.Object3D[];
};
const templates = new Map<string, Model>();
const stop = new T.MeshBasicMaterial({ color: 0xff1d05 }),
  lights = new T.MeshBasicMaterial({ color: 0xfff7cf }),
  flash = new T.MeshBasicMaterial({ color: 0xff9912 });
function copyModel(model: Model): Model {
  const root = model.root.clone(true),
    originals: T.Object3D[] = [],
    copies: T.Object3D[] = [];
  model.root.traverse((o) => originals.push(o));
  root.traverse((o) => copies.push(o));
  const find = <T extends T.Object3D>(o: T) =>
    copies[originals.indexOf(o)] as T;
  return {
    root,
    body: find(model.body),
    wheels: model.wheels.map(find),
    rider: find(model.rider),
    brake: find(model.brake),
    lamps: find(model.lamps),
    indicator: find(model.indicator),
    silhouette: find(model.silhouette),
    detail: model.detail.map(find),
  };
}
function vehicle(kind: number, index: number) {
  index %= 3;
  const cached = templates.get(kind + ":" + index);
  if (cached) return animateVehicle(copyModel(cached), kind);
  const root = new T.Group(),
    parts = new Parts(),
    { width: w, length: l } = specs[kind];
  const bus = kind === 1,
    truck = kind === 3,
    moto = kind === 2,
    van = kind === 5;
  const paint = [
      0x42666c, 0xb5aa79, 0x754b40, 0xd7d5cc, 0x48566d, 0x62705b, 0x936c51,
    ][(index * 3 + kind) % 7],
    black = 0x161a1d,
    glass = 0x20323d,
    steel = 0xbfc5c1;
  const box = (
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    color: number,
    r = 0.04,
    rx = 0,
  ) =>
    parts.add(
      r ? new RoundedBoxGeometry(a, b, c, 1, r) : new T.BoxGeometry(a, b, c),
      color,
      x,
      y,
      z,
      rx,
    );
  const wheel = bus || truck ? 0.474 : moto ? 0.314 : 0.346;
  const axle = l * (moto ? 0.338 : bus ? 0.304 : 0.322);
  const top = bus ? 3.05 : truck ? 2.68 : van ? 2.28 : kind === 4 ? 1.8 : 1.48;
  const rider = person(index + kind, true, moto);
  if (moto) {
    box(0, 0.546, 0, 0.32, 0.43, 1.24, black, 0.136);
    box(0, 0.787, -0.24, 0.396, 0.338, 0.631, paint, 0.154, 0.18);
    box(0, 0.77, 0.335, 0.369, 0.131, 0.83, black, 0.061);
    box(0, 1.017, -0.616, 0.72, 0.054, 0.076, steel);
    box(0, 0.89, -0.722, 0.301, 0.27, 0.24, paint, 0.089, 0.42);
    for (const s of [-1, 1])
      box(s * 0.086, 0.66, -0.662, 0.039, 0.77, 0.052, steel, 0.012, 0.24);
  } else {
    // Side-profile extrusion with open wheel arches, tapered bonnet and roof.
    const shell = new T.Shape();
    const bottom = wheel * 0.68,
      shoulder = wheel + 0.73;
    shell.moveTo(-l / 2, bottom);
    shell.lineTo(-l / 2, shoulder - 0.18);
    shell.quadraticCurveTo(-l / 2 + 0.15, shoulder - 0.02, -l * 0.38, shoulder);
    shell.lineTo(l * 0.38, shoulder);
    shell.quadraticCurveTo(l / 2, shoulder - 0.02, l / 2, shoulder - 0.15);
    shell.lineTo(l / 2, bottom);
    const arch = wheel * 1.19,
      alpha = Math.asin((bottom - wheel) / arch);
    for (const z of truck ? [axle, axle * 0.54, -axle] : [axle, -axle]) {
      shell.lineTo(z + Math.cos(alpha) * arch, bottom);
      for (let i = 0; i <= 20; i++) {
        const angle = alpha + ((Math.PI - 2 * alpha) * i) / 20;
        shell.lineTo(
          z + Math.cos(angle) * arch,
          wheel + Math.sin(angle) * arch,
        );
      }
    }
    shell.closePath();
    const extrude = (shape: T.Shape, width: number) => {
      const g = new T.ExtrudeGeometry(shape, {
        depth: width,
        bevelEnabled: false,
        steps: 1,
        curveSegments: 5,
      });
      g.rotateY(-Math.PI / 2);
      g.translate(width / 2, 0, 0);
      return g;
    };
    parts.add(extrude(shell, w), paint, 0, 0, 0);
    const front = bus || truck || van ? -l / 2 + 0.14 : -l * 0.29;
    const rear = truck ? front + 1.95 : kind === 4 ? l * 0.32 : l * 0.38;
    const rake = bus || truck ? 0.16 : van ? 0.34 : 0.53;
    const cabin = new T.Shape();
    cabin.moveTo(front, shoulder - 0.025);
    cabin.lineTo(front + rake, top - 0.12);
    cabin.quadraticCurveTo(front + rake + 0.12, top, front + rake + 0.3, top);
    cabin.lineTo(rear - 0.28, top);
    cabin.quadraticCurveTo(rear - 0.1, top, rear, top - 0.2);
    cabin.lineTo(rear + 0.17, shoulder - 0.025);
    cabin.closePath();
    parts.add(extrude(cabin, w * 0.89), glass, 0, 0, 0);
    box(
      0,
      top - 0.02,
      (front + rake + rear) / 2,
      w * 0.92,
      0.12,
      rear - front - rake,
      paint,
      0.05,
    );
    box(0, wheel * 0.8, 0, w * 0.63, 0.22, l * 0.84, black, 0.04);
    for (const side of [-1, 1]) {
      const x = side * w * 0.454;
      for (let j = 0; j <= (bus ? 7 : 2); j++) {
        const z = front + rake + ((rear - front - rake) * j) / (bus ? 7 : 2);
        box(
          x,
          (top + shoulder) / 2,
          z,
          0.065,
          top - shoulder,
          0.085,
          paint,
          0.015,
        );
        if (j && !bus) {
          box(
            side * w * 0.502,
            shoulder - 0.16,
            z - 0.19,
            0.025,
            0.045,
            0.19,
            steel,
            0.01,
          );
          box(side * w * 0.502, wheel + 0.36, z, 0.018, 0.54, 0.016, black, 0);
        }
      }
      box(
        side * w * 0.53,
        shoulder + 0.32,
        front + 0.22,
        0.24,
        0.16,
        0.23,
        black,
        0.045,
      );
      box(
        side * w * 0.502,
        shoulder - 0.07,
        0,
        0.02,
        0.055,
        l * 0.86,
        steel,
        0.01,
      );
      for (const z of [-axle, axle]) {
        const ring = new T.TorusGeometry(arch, 0.036, 4, 20, Math.PI);
        ring.rotateY(Math.PI / 2);
        parts.add(ring, black, side * w * 0.505, wheel, z);
      }
      box(
        side * w * 0.35,
        wheel + 0.42,
        -l / 2 - 0.015,
        0.48,
        0.22,
        0.09,
        black,
        0.06,
      );
      for (const u of [-1, 1])
        parts.add(
          new T.SphereGeometry(0.073, 10, 6),
          0xb9c5bc,
          side * w * 0.35 + u * 0.105,
          wheel + 0.43,
          -l / 2 - 0.065,
        );
      box(
        side * w * 0.41,
        wheel + 0.39,
        l / 2,
        0.22,
        0.26,
        0.08,
        0x8f2821,
        0.045,
      );
    }
    for (const end of [-1, 1]) {
      box(0, wheel + 0.08, (end * l) / 2, w * 0.95, 0.18, 0.16, black, 0.055);
      box(
        0,
        wheel + 0.22,
        end * (l / 2 + 0.085),
        0.45,
        0.12,
        0.025,
        0xcac4ad,
        0.008,
      );
    }
    box(0, wheel + 0.35, -l / 2 - 0.025, w * 0.44, 0.27, 0.06, black, 0.04);
    for (let j = 0; j < 4; j++)
      box(
        0,
        wheel + 0.25 + j * 0.063,
        -l / 2 - 0.065,
        w * 0.42,
        0.02,
        0.025,
        steel,
        0,
      );
    if (truck) {
      box(0, 1.78, 1.12, w * 0.95, 1.82, 5.55, 0x888b7b, 0.04);
      for (const side of [-1, 1])
        for (let j = 0; j < 12; j++)
          box(
            side * w * 0.48,
            1.8,
            -1.45 + j * 0.47,
            0.035,
            1.76,
            0.045,
            steel,
            0,
          );
      box(0, 0.62, 1.45, w * 0.65, 0.16, 5.1, black, 0.02);
    }
    if (bus) {
      box(0, top + 0.13, 0.6, 1.36, 0.23, 2.8, 0xb1b4ac, 0.1);
      for (const z of [-2, 2])
        box(0, top + 0.045, z, 1.15, 0.06, 0.73, black, 0.03);
      box(-w * 0.456, 1.58, -l * 0.32, 0.045, 2.12, 0.83, black, 0.03);
      for (const z of [-l * 0.32 - 0.36, -l * 0.32, -l * 0.32 + 0.36])
        box(-w * 0.48, 1.63, z, 0.035, 2, 0.035, steel, 0);
      box(0, top - 0.25, -l / 2 + 0.06, w * 0.73, 0.25, 0.055, black, 0.025);
      box(0, shoulder - 0.21, 0, w * 1.003, 0.12, l * 0.93, 0x496363, 0.01);
    }
  }
  const body = parts.mesh(root);
  body.material = bodyFinish;
  if (bus) {
    const display = new T.Mesh(
      new T.PlaneGeometry(w * 0.73, 0.32),
      coachDisplay,
    );
    display.rotation.y = PI;
    display.position.set(0, top - 0.25, -l / 2 - 0.003);
    root.add(display);
  }
  const wheels: T.Mesh[] = [];
  for (const end of truck ? [-1, 0.54, 1] : [-1, 1]) {
    const group = new T.Group();
    root.add(group);
    group.position.set(0, wheel, axle * end);
    for (const s of moto ? [0] : [-1, 1]) {
      const x = s * w * 0.434;
      parts.add(
        new T.TorusGeometry(wheel * 0.77, wheel * 0.23, 6, 20).rotateY(PI / 2),
        black,
        x,
        0,
        0,
        0,
        0,
        0,
      );
      parts.add(
        new T.CylinderGeometry(
          wheel * 0.597,
          wheel * 0.597,
          moto ? 0.176 : 0.302,
          12,
        ),
        steel,
        x,
        0,
        0,
        0,
        0,
        PI / 2,
      );
      for (let spoke = 0; spoke < 6; spoke++) {
        const angle = (spoke * PI) / 3;
        parts.add(
          new T.BoxGeometry(moto ? 0.18 : 0.32, 0.042, wheel * 0.93),
          black,
          x,
          0,
          0,
          angle,
        );
      }
      parts.add(
        new T.CylinderGeometry(
          wheel * 0.19,
          wheel * 0.19,
          moto ? 0.19 : 0.33,
          10,
        ),
        steel,
        x,
        0,
        0,
        0,
        0,
        PI / 2,
      );
    }
    const wheelMesh = parts.mesh(group);
    wheelMesh.material = tyreFinish;
    wheels.push(wheelMesh);
  }
  rider.root.position.set(
    moto ? 0 : w * 0.244,
    moto ? -0.08 : top - 1.33,
    moto ? 0.067 : -l * (bus ? 0.412 : truck ? 0.38 : van ? 0.32 : 0.133),
  );
  rider.root.scale.setScalar(moto ? 0.96 : 0.78);
  root.add(rider.root);

  for (const s of moto ? [0] : [-1, 1]) {
    box(
      s * w * 0.39,
      moto ? 0.815 : wheel + 0.49,
      moto ? 0.743 : l / 2 + 0.045,
      0.19,
      0.101,
      0.04,
      0xffffff,
    );
  }
  const brake = parts.mesh(root);
  brake.material = stop;
  brake.castShadow = false;
  for (const s of moto ? [0] : [-1, 1])
    box(
      s * w * 0.36,
      moto ? 0.91 : wheel + 0.523,
      moto ? -0.856 : -l / 2 - 0.04,
      moto ? 0.166 : 0.362,
      0.106,
      0.046,
      0xffffff,
    );
  const lamps = parts.mesh(root);
  lamps.material = lights;
  lamps.castShadow = false;
  box(0, wheel + 0.36, l / 2 + 0.03, 0.093, 0.079, 0.048, 0xffffff);
  const indicator = parts.mesh(root);
  indicator.material = flash;
  indicator.castShadow = false;
  const detail = [...root.children];
  const silhouette = makeSilhouette(kind, paint);
  root.add(silhouette);
  root.traverse((obj) => {
    if (obj instanceof T.Mesh)
      obj.material = lodMaterial(
        obj === silhouette ? bodyFinish : (obj.material as T.Material),
        bus || truck,
        obj === silhouette,
      );
  });
  const model = {
    root,
    body,
    wheels,
    rider: rider.root,
    brake,
    lamps,
    indicator,
    silhouette,
    detail,
  };
  templates.set(kind + ":" + index, model);
  return animateVehicle(model, kind);
}
function animateVehicle(model: Model, kind: number) {
  const wheel = kind === 1 || kind === 3 ? 0.474 : kind === 2 ? 0.314 : 0.346;
  const {
    root,
    body,
    wheels,
    rider,
    brake,
    lamps,
    indicator,
    silhouette,
    detail,
  } = model;
  const w = specs[kind].width,
    moto = kind === 2,
    heavy = kind === 1 || kind === 3;
  let nextWheel = 0;
  return {
    root,
    show(c: Motorist, dist: number, t: number, night: number) {
      root.visible = true;
      root.position.copy(c.p);
      root.position.y += 0.064;
      root.rotation.set(
        c.pitch,
        c.yaw,
        moto ? T.MathUtils.clamp(c.turn * c.speed * 0.132, -0.34, 0.34) : 0,
        "YXZ",
      );
      const start =
        lodQuality.value === 0 ? (heavy ? 60 : 45) : heavy ? 100 : 80;
      const close = dist < start + 35 + specs[kind].length;
      silhouette.visible = dist > start - specs[kind].length;
      for (const obj of detail) obj.visible = close;
      if (!close) return;
      brake.visible = c.braking;
      lamps.visible = night > 0.25 || moto;
      indicator.visible = abs(c.turn) > 0.079 && sin(t * 8) > 0;
      indicator.position.x = -Math.sign(c.turn) * w * 0.434;
      rider.visible = moto || dist < 42;
      body.castShadow = dist < 62;
      if (dist > 45 && t < nextWheel) return;
      nextWheel = t + 1 / 12;
      for (const [i, m] of wheels.entries()) {
        m.rotation.x = (-c.s / wheel) * c.dir;
        m.parent!.rotation.y = i ? 0 : c.turn * 0.6;
        m.castShadow = dist < 52;
      }
    },
  };
}
export function fleet(scene: T.Scene) {
  const stationary = parked.map(([x, z, a, k], i) => {
    const car = vehicle(k, i + 1).root;
    car.position.set(x, valleyHeight(x, z) + 0.05, z);
    car.rotation.y = a;
    car.children.at(-1)!.visible = false;
    for (const obj of car.children.slice(3)) obj.visible = false;
    scene.add(car);
    return car;
  });
  const pool = specs.map(() => [] as ReturnType<typeof vehicle>[]);
  const dimMats = {
    red: new T.MeshStandardMaterial({
      color: 0x3b0d0d,
      emissive: 0x220404,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.1,
    }),
    amber: new T.MeshStandardMaterial({
      color: 0x3b2a08,
      emissive: 0x221602,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.1,
    }),
    green: new T.MeshStandardMaterial({
      color: 0x0a3316,
      emissive: 0x041e0b,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.1,
    }),
  };
  const lightGroups = [] as {
    z: number;
    side: boolean;
    group: T.Group;
    lenses: { red: T.Mesh; amber: T.Mesh; green: T.Mesh };
  }[];
  const housing = new T.BoxGeometry(0.48, 1.33, 0.37),
    dark = new T.MeshStandardMaterial({ color: 0x272826 });
  const bulb = new T.SphereGeometry(0.153, 10, 8);
  const mats = {
    green: new T.MeshBasicMaterial({ color: 0x41ff72 }),
    amber: new T.MeshBasicMaterial({ color: 0xffaa11 }),
    red: new T.MeshBasicMaterial({ color: 0xff2416 }),
  };
  for (const z of signals)
    for (let i = 0; i < 4; i++) {
      const g = new T.Group(),
        a = (i * PI) / 2;
      g.position.set(
        -6.84 * Math.cos(a) + 10.4 * sin(a),
        townY,
        z + 6.84 * sin(a) + 10.4 * Math.cos(a),
      );
      g.rotation.y = a;
      const pole = new T.Mesh(housing, dark);
      pole.scale.set(0.28, 2.6, 0.35);
      pole.position.y = 1.72;
      g.add(pole);
      pole.scale.y = 4.48;
      pole.position.y = 2.99;
      const arm = new T.Mesh(housing, dark);
      arm.scale.set(9.66, 0.143, 0.38);
      arm.position.set(2.28, 5.91, 0);
      g.add(arm);
      const h = new T.Mesh(housing, dark);
      h.position.set(4.5, 5.41, 0);
      h.scale.set(1.41, 1.26, 1.17);
      g.add(h);
      const makeLens = (y: number, mat: T.Material) => {
        const m = new T.Mesh(bulb, mat);
        m.position.set(4.5, y, 0.246);
        m.scale.setScalar(1.36);
        g.add(m);
        return m;
      };
      const lenses = {
        red: makeLens(5.91, dimMats.red),
        amber: makeLens(5.41, dimMats.amber),
        green: makeLens(4.91, dimMats.green),
      };
      scene.add(g);
      lightGroups.push({ z, side: i % 2 === 1, group: g, lenses });
    }
  const counts = new Uint8Array(specs.length);
  const update = (d: Drive, traffic: Traffic, q: number, night: number) => {
    lodQuality.value = q;
    for (const m of stationary)
      m.visible = m.position.distanceToSquared(d.position) < 17000;
    counts.fill(0);
    for (const { z, side, group, lenses } of lightGroups) {
      group.visible = Math.abs(d.position.z - z) < 170;
      const lamp = light(phase(traffic.clock, z), side);
      lenses.red.material = lamp === "red" ? mats.red : dimMats.red;
      lenses.amber.material = lamp === "amber" ? mats.amber : dimMats.amber;
      lenses.green.material = lamp === "green" ? mats.green : dimMats.green;
    }
    for (const c of traffic.active) {
      const dist = d.position.distanceTo(c.p);
      if (dist > [106, 168, 242][q]) continue;
      const slot = counts[c.kind]++,
        list = pool[c.kind];
      if (slot === list.length) {
        const obj = vehicle(c.kind, slot);
        scene.add(obj.root);
        list.push(obj);
      }
      list[slot].show(c, dist, traffic.clock, night);
    }
    pool.forEach((list, k) => {
      for (let i = counts[k]; i < list.length; i++)
        list[i].root.visible = false;
    });
  };
  return Object.assign(update, {
    async prepare(progress: (done: number, total: number) => void) {
      const total = specs.length * 3;
      let done = 0;
      for (let kind = 0; kind < specs.length; kind++)
        for (let slot = 0; slot < 3; slot++) {
          if (!pool[kind][slot]) {
            const obj = vehicle(kind, slot);
            obj.root.visible = false;
            scene.add(obj.root);
            pool[kind].push(obj);
          }
          progress(++done, total);
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve()),
          );
        }
    },
  });
}
