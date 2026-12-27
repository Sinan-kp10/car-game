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
import { townY } from "../world/valley.ts";
import type { Drive } from "../vehicle/drive.ts";
const { PI, sin, abs } = Math;
function vehicle(kind: number, index: number) {
  const root = new T.Group(),
    parts = new Parts(),
    { width: w, length: l } = specs[kind];
  const bus = kind === 1,
    truck = kind === 3,
    moto = kind === 2,
    van = kind === 5;
  const paint = [
      0x247787, 0xe8b948, 0xae412c, 0xefe6ce, 0x48566d, 0x627d48, 0xd87738,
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
    box(0, wheel * 0.96, 0, w * 0.93, 0.338, l * 0.93, black, 0.102);
    box(0, wheel + 0.375, 0, w, 0.73, l, paint, 0.136);
    const front = bus || truck || van ? -l / 2 + 0.08 : -l * 0.29,
      end = truck ? front + 2 : kind === 4 ? 0.68 : l / 2 - 0.14;
    const length = end - front,
      z = (front + end) / 2,
      h = top - wheel - 0.71;
    const cut = bus || truck ? 1.76 : 1.27;
    box(
      0,
      top - h / 2,
      z + cut / 2,
      w * 0.916,
      h,
      Math.max(0.22, length - cut),
      glass,
      0.09,
    );
    box(0, top - h / 2, front + cut, w * 0.87, h, 0.04, black, 0);
    box(0, top - 0.087, front + 0.33, w * 0.912, 0.114, 0.816, paint, 0.03);
    box(0, top - h, front + 0.225, w * 0.926, 0.15, 0.61, black, 0.056);
    box(0, top, z, w * 0.962, 0.123, length + 0.08, paint, 0.054);
    if (!truck && !bus && !van) {
      box(
        0,
        top - h + 0.12,
        front - 0.034,
        w * 0.855,
        0.164,
        0.09,
        glass,
        0.028,
        -0.46,
      );
      box(
        0,
        wheel + 0.728,
        -l * 0.38,
        w * 0.92,
        0.108,
        l * 0.216,
        paint,
        0.052,
      );
    }
    for (const s of [-1, 1]) {
      box(s * w * 0.478, top - h * 0.5, front + 0.111, 0.083, h, 0.117, paint);
      for (let i = 1; i <= (bus ? 8 : 2); i++)
        box(
          s * w * 0.46,
          top - h * 0.5,
          front + (length * i) / (bus ? 8 : 2) - 0.063,
          0.074,
          h,
          0.092,
          paint,
          0.012,
        );
      box(
        s * w * 0.52,
        top - h * 0.54,
        front + 0.151,
        0.22,
        0.133,
        0.159,
        black,
      );
      box(
        s * w * 0.497,
        wheel + 0.32,
        0,
        0.023,
        0.091,
        l * 0.932,
        bus ? 0xffd875 : steel,
        0,
      );
      box(s * w * 0.41, wheel + 0.48, l / 2, 0.27, 0.241, 0.056, 0xba241d);
      box(s * w * 0.36, wheel + 0.523, -l / 2, 0.42, 0.153, 0.074, 0xfff2d8);
      if (truck)
        for (let j = 0; j < 13; j++)
          box(
            s * w * 0.465,
            1.743,
            -1.49 + j * 0.42,
            0.065,
            1.74,
            0.074,
            0x8c8b79,
            0,
          );
    }
    if (truck) box(0, 1.854, 1.044, w * 0.906, 1.91, 5.78, 0xb5b29c);
    if (bus) {
      box(0, 2.74, 0, w, 0.31, l, paint);
      box(0, 2.753, -l / 2, 0.994, 0.186, 0.04, black);
    }
    box(0, wheel + 0.394, -l / 2, w * 0.49, 0.301, 0.058, black);
    for (const s of [-1, 1]) {
      box(0, wheel + 0.11, (s * l) / 2, w * 0.946, 0.158, 0.15, black);
      box(0, wheel + 0.19, s * (l / 2 + 0.08), 0.48, 0.113, 0.023, 0xffd297);
    }
  }
  const body = parts.mesh(root);
  const wheels: T.Mesh[] = [];
  for (const end of [-1, 1]) {
    const group = new T.Group();
    root.add(group);
    group.position.set(0, wheel, axle * end);
    for (const s of moto ? [0] : [-1, 1]) {
      const x = s * w * 0.434;
      parts.add(
        new T.CylinderGeometry(wheel, wheel, moto ? 0.158 : 0.285, 16),
        black,
        x,
        0,
        0,
        0,
        0,
        PI / 2,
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
      box(x, 0, 0, moto ? 0.18 : 0.316, wheel * 0.85, 0.077, black, 0.014);
    }
    wheels.push(parts.mesh(group));
  }
  rider.root.position.set(
    moto ? 0 : w * 0.244,
    moto ? 0.209 : top - 1.33,
    moto ? 0.067 : -l * (bus ? 0.412 : truck ? 0.38 : van ? 0.32 : 0.133),
  );
  if (!moto) {
    const wind = new T.Mesh(
      new T.PlaneGeometry(w * 0.92, bus || truck ? top - 1.15 : top - 1.02),
      new T.MeshStandardMaterial({
        color: 0x1c343c,
        transparent: true,
        opacity: 0.52,
        roughness: 0.13,
        side: T.DoubleSide,
      }),
    );
    wind.rotation.y = PI;
    wind.position.set(
      0,
      (top + (bus || truck ? 1.15 : 1.02)) * 0.5,
      -l * (bus || truck || van ? 0.487 : 0.29),
    );
    root.add(wind);
  }
  rider.root.scale.setScalar(moto ? 0.96 : 0.78);
  root.add(rider.root);
  const stop = new T.MeshBasicMaterial({ color: 0xff1d05 }),
    lights = new T.MeshBasicMaterial({ color: 0xfff7cf }),
    flash = new T.MeshBasicMaterial({ color: 0xff9912 });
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
  if (moto) {
    box(0, 0.67, 0, 0.5, 0.49, 1.85, paint, 0.11);
    box(0, 1.16, 0, 0.53, 0.91, 0.43, black, 0.18);
  } else {
    box(0, 0.62, 0, w, 0.93, l, paint, 0.11);
    box(
      0,
      (top + 1) / 2,
      0,
      w * 0.9,
      top - 0.92,
      bus || van || truck ? l * 0.95 : l * 0.665,
      glass,
      0.1,
    );
    box(
      0,
      top,
      0,
      w * 0.95,
      0.136,
      bus || van || truck ? l * 0.96 : l * 0.676,
      paint,
      0,
    );
  }
  const silhouette = parts.mesh(root);
  silhouette.castShadow = false;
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
      const close = dist < 72 || moto;
      silhouette.visible = !close;
      for (const obj of detail) obj.visible = close;
      if (!close) return;
      brake.visible = c.braking;
      lamps.visible = night > 0.25 || moto;
      indicator.visible = abs(c.turn) > 0.079 && sin(t * 8) > 0;
      indicator.position.x = -Math.sign(c.turn) * w * 0.434;
      rider.root.visible = moto || dist < 42;
      body.castShadow = dist < 62;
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
    car.position.set(x, townY + 0.05, z);
    car.rotation.y = a;
    car.children.at(-1)!.visible = false;
    for (const obj of car.children.slice(3)) obj.visible = false;
    scene.add(car);
    return car;
  });
  const pool = specs.map(() => [] as ReturnType<typeof vehicle>[]);
  const lightGroups = [] as { z: number; side: boolean; head: T.Mesh }[];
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
      const head = new T.Mesh(bulb, mats.red);
      head.position.set(4.5, 0, 0.246);
      head.scale.setScalar(1.36);
      g.add(head);
      scene.add(g);
      lightGroups.push({ z, side: i % 2 === 1, head });
    }
  const counts = new Uint8Array(specs.length);
  return (d: Drive, traffic: Traffic, q: number, night: number) => {
    for (const m of stationary)
      m.visible = m.position.distanceToSquared(d.position) < 17000;
    counts.fill(0);
    for (const { z, side, head } of lightGroups) {
      head.parent!.visible = Math.abs(d.position.z - z) < 170;
      const lamp = light(phase(traffic.clock, z), side);
      head.position.y =
        lamp === "green" ? 4.91 : lamp === "amber" ? 5.41 : 5.91;
      head.material = mats[lamp];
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
}
