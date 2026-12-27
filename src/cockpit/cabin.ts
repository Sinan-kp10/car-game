import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { batch } from "../vehicle/suv";
import { driver } from "./driver";
import { mirrors, windshield } from "./glass";
import { instruments } from "./cluster";
import type { Drive } from "../vehicle/drive";
const pi = Math.PI;
export function cabin(car: T.Group, scene: T.Scene, renderer: T.WebGLRenderer) {
  const root = new T.Group(),
    shell = new T.Group(),
    mount = new T.Group(),
    rim = new T.Group(),
    stick = new T.Group();
  car.add(root);
  root.add(shell, mount, stick);
  mount.add(rim);
  const material = (color: number, metalness = 0, roughness = 0.65) =>
    new T.MeshStandardMaterial({ color, metalness, roughness });
  const trim = material(0x23272b),
    steel = material(0x929899, 0.55, 0.32),
    black = material(0x101114),
    orange = material(0xed922e, 0.28),
    leather = material(0x463e35),
    cloth = material(0x393d40);
  const grain = new Uint8Array(128 * 128);
  for (let i = 0; i < grain.length; i++) grain[i] = Math.random() * 256;
  const noise = new T.DataTexture(grain, 128, 128, T.RedFormat);
  noise.wrapS = noise.wrapT = T.RepeatWrapping;
  noise.repeat.set(10, 7);
  noise.needsUpdate = true;
  function put(
    parent: T.Group,
    g: T.BufferGeometry,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    parent.add(mesh);
    return mesh;
  }
  let group = shell;
  function box(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    r = 0.006,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    return put(
      group,
      r ? new RoundedBoxGeometry(w, h, l, 1, r) : new T.BoxGeometry(w, h, l),
      m,
      x,
      y,
      z,
      rx,
      ry,
      rz,
    );
  }
  function disc(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    rx = pi / 2,
  ) {
    return put(group, new T.CylinderGeometry(r, r, h, 28), m, x, y, z, rx);
  }
  function ring(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
  ) {
    return put(group, new T.TorusGeometry(r, h, 10, 64), m, x, y, z);
  }
  // Padded cowl, inset passenger grab handle, glove box and raised instrument hood.
  box(trim, 0, 0.433, -0.884, 1.86, 0.376, 0.46, 0.079, -0.075);
  box(cloth, 0, 0.579, -0.85, 1.86, 0.09, 0.436, 0.042);
  box(black, 0, 0.52, -0.651, 1.82, 0.038, 0.021);
  box(orange, 0, 0.531, -0.639, 1.8, 0.005, 0.009);
  box(leather, -0.47, 0.384, -0.642, 0.56, 0.21, 0.038, 0.026);
  box(black, -0.47, 0.443, -0.614, 0.16, 0.032, 0.02);
  box(steel, -0.456, 0.551, -0.578, 0.47, 0.029, 0.036, 0.014);
  for (const s of [-1, 1])
    box(black, -0.456 + s * 0.217, 0.55, -0.614, 0.048, 0.048, 0.112);
  box(trim, 0.44, 0.657, -0.793, 0.468, 0.226, 0.214, 0.065, -0.28);
  box(black, 0.44, 0.682, -0.702, 0.395, 0.163, 0.064, 0.026, -0.28);
  box(black, 0.44, 0.769, -0.709, 0.415, 0.029, 0.177, 0.014, -0.18);
  for (const x of [-0.81, -0.184, 0.184, 0.795]) {
    disc(steel, x, 0.532, -0.635, 0.067, 0.034);
    disc(black, x, 0.532, -0.616, 0.06, 0.018);
    for (let i = -2; i <= 2; i++)
      box(
        trim,
        x,
        0.532 + i * 0.019,
        -0.602,
        0.104 - 0.008 * Math.abs(i),
        0.009,
        0.015,
        0.002,
        0.28,
      );
    box(steel, x, 0.532, -0.59, 0.035, 0.012, 0.009);
  }
  box(trim, 0, 0.315, -0.604, 0.322, 0.512, 0.18, 0.052, -0.24);
  box(black, 0, 0.477, -0.54, 0.258, 0.15, 0.032, 0.016, -0.24);
  box(steel, 0, 0.546, -0.535, 0.241, 0.006, 0.006);
  box(black, 0, 0.588, -0.803, 1.47, 0.01, 0.067);
  for (let j = 0; j < 72; j++)
    box(leather, -0.865 + j * 0.024, 0.587, -0.632, 0.014, 0.002, 0.003, 0);
  for (let i = -2; i <= 2; i++) {
    box(cloth, i * 0.047, 0.478, -0.512, 0.042, 0.079, 0.024, 0.006, -0.24);
    box(
      i === 0 ? orange : steel,
      i * 0.047,
      0.495,
      -0.497,
      0.019,
      0.005,
      0.004,
      0,
    );
  }
  for (const x of [-0.086, 0, 0.086]) {
    disc(steel, x, 0.347, -0.496, 0.039, 0.03);
    disc(black, x, 0.347, -0.473, 0.034, 0.031);
    box(orange, x, 0.371, -0.455, 0.004, 0.014, 0.003, 0);
  }
  box(black, 0, 0.033, 0, 1.9, 0.13, 2.3);
  box(trim, 0, 0.198, -0.067, 0.346, 0.252, 0.822, 0.052);
  box(steel, 0, 0.32, -0.246, 0.223, 0.023, 0.27, 0.01);
  box(black, 0, 0.334, -0.246, 0.205, 0.019, 0.246, 0.008);
  for (let i = 0; i < 6; i++)
    box(
      leather,
      0,
      0.35 + i * 0.012,
      -0.246,
      0.166 - i * 0.021,
      0.021,
      0.17 - i * 0.02,
      0.01,
      0,
      i * 0.036,
    );
  for (let i = -1; i <= 1; i++) {
    box(black, 0.09 + i * 0.038, 0.33, -0.037, 0.03, 0.019, 0.068);
    box(orange, 0.09 + i * 0.038, 0.341, -0.05, 0.016, 0.003, 0.005);
  }
  box(black, -0.125, 0.365, 0.045, 0.044, 0.047, 0.268, 0.018, 0.24);
  disc(steel, -0.125, 0.396, -0.09, 0.013, 0.026);
  stick.position.set(0, 0.384, -0.246);
  group = stick;
  disc(steel, 0, 0.091, 0, 0.012, 0.18, 0);
  box(black, 0, 0.195, 0, 0.063, 0.078, 0.068, 0.028);
  box(steel, 0, 0.23, 0, 0.048, 0.01, 0.048, 0.005);
  const label = document.createElement("canvas");
  label.width = label.height = 128;
  const ctx = label.getContext("2d")!;
  ctx.fillStyle = "#13171a";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "white";
  ctx.font = "bold 27px sans-serif";
  ctx.fillText("R 1 3 5", 12, 40);
  ctx.fillText("  2 4 6", 16, 105);
  ctx.fillRect(18, 59, 93, 4);
  for (let i = 0; i < 4; i++) ctx.fillRect(18 + i * 30, 45, 4, i ? 31 : 18);
  put(
    stick,
    new T.PlaneGeometry(0.044, 0.044),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(label) }),
    0,
    0.236,
    0,
    -pi / 2,
  );
  group = shell;
  box(cloth, 0, 1.173, 0.36, 1.875, 0.079, 2.3);
  box(black, 0, 1.147, -0.754, 1.85, 0.05, 0.08);
  box(trim, 0, 1.092, -0.664, 0.035, 0.108, 0.035);
  box(black, 0, 1.07, -0.631, 0.292, 0.098, 0.044, 0.02, 0, 0.25);
  for (const s of [-1, 1]) {
    box(
      trim,
      s * 0.892,
      0.86,
      -0.928,
      0.082,
      0.727,
      0.097,
      0.037,
      0.46,
      0,
      -s * 0.082,
    );
    box(trim, s * 0.946, 0.83, 0.22, 0.09, 0.73, 0.116, 0.016);
    box(cloth, s * 0.453, 1.122, -0.61, 0.455, 0.036, 0.232, 0.017, 0.065);
    box(trim, s * 0.936, 0.35, 0.08, 0.132, 0.526, 2, 0.033);
    box(leather, s * 0.87, 0.423, -0.114, 0.044, 0.221, 0.841, 0.021);
    box(black, s * 0.838, 0.374, -0.112, 0.103, 0.073, 0.58, 0.025);
    box(steel, s * 0.833, 0.49, -0.384, 0.04, 0.032, 0.137, 0.01);
    box(
      black,
      s * 1.124,
      0.825,
      -0.876,
      0.254,
      0.175,
      0.053,
      0.022,
      0,
      -s * 0.47,
    );
    box(
      trim,
      s * 1.01,
      0.704,
      -0.899,
      0.226,
      0.05,
      0.054,
      0.016,
      0,
      0,
      s * 0.46,
    );
    box(black, s * 0.951, 0.625, -0.893, 0.08, 0.132, 0.128, 0.018);
    box(leather, s * 0.44, 0.278, 0.107, 0.556, 0.174, 0.61, 0.073);
    box(cloth, s * 0.44, 0.598, 0.354, 0.551, 0.647, 0.154, 0.07, -0.19);
    box(black, s * 0.44, 0.99, 0.438, 0.31, 0.232, 0.148, 0.059);
    for (const t of [-1, 1]) {
      box(
        trim,
        s * 0.44 + t * 0.221,
        0.613,
        0.309,
        0.109,
        0.586,
        0.156,
        0.047,
        -0.19,
      );
      box(
        orange,
        s * 0.44 + t * 0.172,
        0.616,
        0.259,
        0.005,
        0.524,
        0.009,
        0.002,
        -0.19,
      );
    }
  }
  for (const s of [-1, 1]) {
    const x = 0.44 + s * 0.138;
    box(cloth, x, 0.386, -0.069, 0.193, 0.171, 0.495, 0.084, 0.148, s * -0.07);
    box(cloth, x, 0.246, -0.393, 0.154, 0.163, 0.388, 0.066, -0.87);
    box(black, x, 0.152, -0.572, 0.148, 0.121, 0.216, 0.056);
    box(trim, x, 0.463, -0.17, 0.119, 0.027, 0.134, 0.012, 0.148);
  }
  box(cloth, 0.44, 0.415, 0.15, 0.393, 0.188, 0.235, 0.077);
  box(trim, 0.44, 0.586, 0.219, 0.425, 0.401, 0.213, 0.092, -0.165);
  for (const x of [0.31, 0.46, 0.62])
    box(black, x, 0.178, -0.661, 0.083, 0.126, 0.03, 0.008, -0.33);
  mount.position.set(0.44, 0.494, -0.397);
  mount.rotation.x = -0.35;
  group = mount;
  disc(black, 0, 0, -0.158, 0.069, 0.291);
  for (const s of [-1, 1])
    box(
      trim,
      s * 0.145,
      0.019,
      -0.085,
      0.136,
      0.029,
      0.032,
      0.014,
      0,
      0,
      s * 0.18,
    );
  group = rim;
  ring(black, 0, 0, 0, 0.19, 0.021);
  ring(leather, 0, 0, 0.013, 0.177, 0.003);
  for (let i = 0; i < 58; i++) {
    const a = (i * pi * 2) / 58;
    box(
      leather,
      0.176 * Math.cos(a),
      0.176 * Math.sin(a),
      0.016,
      0.009,
      0.002,
      0.002,
      0,
      0,
      0,
      a + pi / 2,
    );
  }
  for (const s of [-1, 1]) {
    box(
      steel,
      s * 0.119,
      -0.018,
      0.001,
      0.132,
      0.068,
      0.025,
      0.011,
      0,
      0,
      s * 0.102,
    );
    box(
      trim,
      s * 0.116,
      -0.012,
      0.014,
      0.101,
      0.057,
      0.021,
      0.009,
      0,
      0,
      s * 0.102,
    );
    for (let j = -1; j <= 1; j++) {
      box(
        black,
        s * 0.117 + j * 0.022,
        -0.009,
        0.027,
        0.021,
        0.034,
        0.009,
        0.004,
      );
      box(steel, s * 0.117 + j * 0.022, -0.008, 0.032, 0.01, 0.003, 0.001, 0);
    }
    box(
      steel,
      s * 0.048,
      -0.126,
      0,
      0.033,
      0.126,
      0.021,
      0.008,
      0,
      0,
      -s * 0.25,
    );
  }
  box(black, 0, -0.012, 0.025, 0.16, 0.137, 0.074, 0.037);
  box(orange, 0, 0.188, 0, 0.023, 0.044, 0.044, 0.01);
  for (const s of [-1, 1])
    box(
      steel,
      s * 0.012,
      -0.004,
      0.064,
      0.011,
      0.041,
      0.006,
      0.002,
      0,
      0,
      s * 0.63,
    );
  for (const g of [shell, rim, stick, mount]) batch(g);
  const range = new T.Group();
  root.add(range);
  range.position.set(0.102, 0.336, -0.372);
  group = range;
  disc(black, 0, 0.042, 0, 0.011, 0.084, 0);
  box(orange, 0, 0.088, 0, 0.03, 0.026, 0.036);
  const animate = driver(root, mount, rim, stick),
    display = instruments(root),
    glass = windshield(root),
    rear = mirrors(root, car, scene, renderer);
  root.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });
  let preset = -1,
    velocity = 0;
  const offset = new T.Vector3(),
    temp = new T.Vector3();
  return {
    root,
    dispose() {
      noise.dispose();
      rear.dispose();
    },
    update(
      d: Drive,
      dt: number,
      t: number,
      q: number,
      rain: boolean,
      camera: T.PerspectiveCamera,
      orbit: number,
      pitch: number,
      snap: boolean,
    ) {
      if (q !== preset) {
        preset = q;
        for (const m of [trim, leather, cloth, black]) {
          m.bumpMap = q ? noise : null;
          m.bumpScale = q * 0.00024;
          m.needsUpdate = true;
        }
      }
      range.rotation.x = T.MathUtils.damp(
        range.rotation.x,
        d.low ? 0.44 : -0.25,
        13,
        dt,
      );
      range.rotation.z = T.MathUtils.damp(
        range.rotation.z,
        d.four ? -0.2 : 0.2,
        13,
        dt,
      );
      animate(d, dt, snap);
      display(d, t, q);
      glass(t, q, rain);
      if (snap) {
        offset.setScalar(0);
        velocity = d.speed;
      }
      const force = T.MathUtils.clamp(
        (d.speed - velocity) / Math.max(dt, 0.001),
        -10,
        10,
      );
      velocity = d.speed;
      offset.lerp(
        temp.set(
          Math.min(1, d.speed * d.speed * 0.018) * d.steer * 0.049,
          T.MathUtils.clamp(-d.body.linvel().y * 0.006, -0.021, 0.021),
          force * 0.003,
        ),
        1 - Math.exp(-dt * 6),
      );
      camera.position
        .set(0.44, 0.985, 0.089)
        .add(offset)
        .applyQuaternion(car.quaternion)
        .add(car.position);
      camera.quaternion.copy(car.quaternion);
      camera.rotateY(orbit);
      camera.rotateX(-pitch - 0.105);
      rear.update(t, q);
    },
  };
}
