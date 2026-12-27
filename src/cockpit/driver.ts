import * as T from "three";
import { batch } from "../vehicle/suv";
import type { Drive } from "../vehicle/drive";
const { sin, cos, PI } = Math,
  V = T.Vector3;
// Tailored sections from knuckles to wrist or cuff. Each ring has an offset and two radii.
function loft(rows: number[][]) {
  const pos: number[] = [],
    indices: number[] = [],
    n = 16;
  rows.forEach(([x, y, z, w, h], i) => {
    for (let j = 0; j < n; j++) {
      const a = (j * 2 * PI) / n;
      pos.push(x + w * cos(a), y + h * sin(a), z);
      const b = i * n + j,
        c = i * n + ((j + 1) % n);
      if (i) indices.push(b - n, c - n, b, b, c - n, c);
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute(
    "uv",
    new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2),
  );
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
export function driver(
  root: T.Group,
  mount: T.Group,
  rim: T.Group,
  stick: T.Group,
) {
  const leather = new T.MeshStandardMaterial({
      color: 0x44352c,
      roughness: 0.78,
    }),
    pad = new T.MeshStandardMaterial({ color: 0x191b1d }),
    thread = new T.MeshStandardMaterial({ color: 0xe28a35 }),
    cloth = new T.MeshStandardMaterial({ color: 0x465147, roughness: 1 });
  const arms = [-1, 1].map((side) => {
    const hand = new T.Group(),
      digits = new T.Group(),
      sleeve = new T.Group();
    const upper = new T.Group();
    root.add(hand, sleeve, upper);
    hand.add(digits);
    const add = (parent: T.Group, g: T.BufferGeometry, m: T.Material) =>
      parent.add(new T.Mesh(g, m));
    const seam = (parent: T.Group, pts: number[][], r: number, m: T.Material) =>
      add(
        parent,
        new T.TubeGeometry(
          new T.CatmullRomCurve3(pts.map((p) => new V(...p))),
          12,
          r,
          8,
        ),
        m,
      );
    add(
      hand,
      loft([
        [0.035, 0, -0.027, 0.005, 0.036],
        [0.033, 0, -0.013, 0.016, 0.049],
        [0.026, 0, 0.017, 0.024, 0.052],
        [0.011, 0.002, 0.049, 0.032, 0.048],
        [0.005, 0.004, 0.076, 0.029, 0.04],
        [0, 0, 0.097, 0.026, 0.036],
        [0, 0, 0.125, 0.029, 0.037],
      ]),
      leather,
    );
    add(
      hand,
      loft([
        [0.047, 0, -0.014, 0.004, 0.038],
        [0.044, 0, 0.006, 0.012, 0.046],
        [0.036, 0.002, 0.041, 0.016, 0.038],
        [0.023, 0.003, 0.07, 0.008, 0.031],
      ]),
      pad,
    );
    for (let i = 0; i < 4; i++) {
      const y = 0.036 - i * 0.024,
        k = i === 3 ? 0.008 : 0,
        r = i === 3 ? 0.0108 : 0.0123;
      seam(
        digits,
        [
          [0.037, y, 0.009],
          [0.034, y, -0.018 + k],
          [0.011, y, -0.036 + k],
          [-0.012, y, -0.033 + k],
          [-0.028, y, -0.017 + k],
          [-0.028, y, 0.002],
        ],
        r,
        leather,
      );
      seam(
        digits,
        [
          [0.047, y, 0.014],
          [0.046, y, -0.009],
          [0.039, y, -0.022 + k],
        ],
        r * 0.61,
        pad,
      );
      seam(
        hand,
        [
          [0.055, y, 0.009],
          [0.053, y * 0.9, 0.033],
          [0.04, y * 0.72, 0.059],
        ],
        0.0012,
        thread,
      );
    }
    seam(
      hand,
      [
        [0.01, 0.012, 0.059],
        [-0.014, 0.032, 0.04],
        [-0.034, 0.043, 0.019],
        [-0.039, 0.044, -0.008],
        [-0.023, 0.044, -0.024],
      ],
      0.015,
      leather,
    );
    seam(
      hand,
      [
        [0.028, 0.041, 0.056],
        [0.042, 0, 0.069],
        [0.028, -0.038, 0.055],
      ],
      0.0023,
      thread,
    );
    add(
      hand,
      loft([
        [0, 0, 0.074, 0.031, 0.04],
        [0, 0, 0.078, 0.033, 0.043],
        [0, 0, 0.106, 0.036, 0.046],
        [0, 0, 0.11, 0.032, 0.042],
      ]),
      pad,
    );
    add(
      hand,
      loft([
        [0, 0, 0.088, 0.035, 0.045],
        [0, 0, 0.092, 0.035, 0.045],
      ]),
      thread,
    );
    add(
      sleeve,
      loft([
        [0, 0, 0, 0.031, 0.041],
        [0, 0, 0.026, 0.046, 0.053],
        [0, 0, 0.07, 0.042, 0.05],
        [0.004, 0, 0.09, 0.054, 0.058],
        [0.005, 0.005, 0.13, 0.049, 0.055],
        [0, 0.001, 0.18, 0.065, 0.068],
        [0, 0, 0.22, 0.062, 0.065],
        [0, 0, 0.246, 0.071, 0.074],
        [0, 0, 0.32, 0.066, 0.069],
      ]),
      cloth,
    );
    add(
      sleeve,
      loft([
        [0, 0, 0.019, 0.046, 0.054],
        [0, 0, 0.024, 0.047, 0.055],
      ]),
      pad,
    );
    add(
      upper,
      loft([
        [0, 0, -0.053, 0.009, 0.009],
        [0, 0, -0.034, 0.062, 0.061],
        [0, 0, 0.024, 0.075, 0.072],
        [0, 0, 0.07, 0.068, 0.07],
        [0, 0, 0.108, 0.081, 0.077],
        [0, 0, 0.184, 0.073, 0.071],
        [0, 0, 0.33, 0.085, 0.084],
        [0, 0, 0.37, 0.079, 0.078],
        [0, 0, 0.4, 0.055, 0.053],
        [0, 0, 0.41, 0.001, 0.001],
      ]),
      cloth,
    );
    add(
      sleeve,
      loft([
        [0, 0, -0.006, 0.038, 0.046],
        [0, 0, 0.016, 0.045, 0.052],
      ]),
      pad,
    );
    batch(hand);
    batch(digits);
    batch(sleeve);
    hand.scale.x = side;
    return { upper, hand, digits, sleeve, side, angle: 0, release: false };
  });
  const grip = new V(),
    wrist = new V(),
    elbow = new V(),
    reach = new V(),
    rot = new T.Quaternion(),
    axis = new V(0, 0, 1),
    shiftRot = new T.Quaternion().setFromEuler(new T.Euler(0.95, -0.36, -0.6));
  let previous = 0,
    gear = 1,
    phase = 1,
    target = 1,
    manual = false;
  function gate(n: number, m: boolean) {
    if (!m) return [0, n < 0 ? -0.06 : n === 0 ? 0 : 0.06];
    return n < 0
      ? [-0.073, -0.047]
      : n === 0
        ? [0, 0]
        : [(Math.floor((n - 1) / 2) - 1) * 0.046, n % 2 ? -0.047 : 0.047];
  }
  return (d: Drive, dt: number, snap: boolean) => {
    const spin = d.steer * 10.8,
      delta = snap ? 0 : spin - previous;
    rim.rotation.z = previous = spin;
    if (snap || manual !== d.manual) {
      phase = 1;
      gear = target = d.gear;
      manual = d.manual;
      for (const arm of arms) {
        arm.angle = 0;
        arm.release = false;
      }
    }
    if (target !== d.gear) {
      target = d.gear;
      if (d.manual && phase >= 1) phase = 0;
      else if (d.manual && phase > 0.57) phase = 0.36;
    }
    phase = Math.min(1, phase + dt / 0.69);
    const smooth = T.MathUtils.smoothstep,
      blend = smooth(phase, 0, 0.36) - smooth(phase, 0.6, 1);
    if (phase >= 0.42) gear = target;
    const [gx, gz] = gate(gear, d.manual);
    stick.rotation.x = T.MathUtils.damp(
      stick.rotation.x,
      gz / 0.205,
      22,
      snap ? 1 : dt,
    );
    stick.rotation.z = T.MathUtils.damp(
      stick.rotation.z,
      -gx / 0.205,
      22,
      snap ? 1 : dt,
    );
    reach
      .set(0, 0.205, 0)
      .applyQuaternion(stick.quaternion)
      .add(stick.position);
    for (const arm of arms) {
      const { upper, hand, sleeve, side, digits } = arm;
      const shift = side < 0 ? blend : 0;
      // Let go and slide back to the side of the rim before crossing the opposite arm.
      if (
        Math.abs(arm.angle + delta) > (side > 0 ? 0.82 : 1.08) &&
        !arms[side > 0 ? 0 : 1].release
      )
        arm.release = true;
      if (arm.release) {
        arm.angle = T.MathUtils.damp(arm.angle, 0, 18, dt);
        if (Math.abs(arm.angle) < 0.055) arm.release = false;
      } else arm.angle = T.MathUtils.clamp(arm.angle + delta, -1.25, 1.25);
      if (Math.abs(d.steer) < 0.025)
        arm.angle = T.MathUtils.damp(arm.angle, 0, 9, dt);
      const a = arm.angle,
        lift = arm.release ? 0.045 : 0;
      grip
        .set(side * 0.19 * cos(a), side * 0.19 * sin(a), 0)
        .applyQuaternion(mount.quaternion)
        .add(mount.position);
      hand.position.lerpVectors(grip, reach, shift);
      hand.position.z += 0.11 * sin(PI * shift) + lift;
      hand.position.y += 0.06 * sin(PI * shift);
      hand.quaternion
        .copy(mount.quaternion)
        .multiply(rot.setFromAxisAngle(axis, a * 0.78))
        .slerp(shiftRot, shift);
      digits.rotation.y = (arm.release ? -0.43 : 0) - 0.76 * sin(PI * shift);
      wrist.set(0, 0, 0.09).applyQuaternion(hand.quaternion).add(hand.position);
      // Solve the elbow along a shoulder-to-wrist triangle with an outward, low pole.
      elbow.set(0.44 + side * 0.2, 0.73, 0.19).sub(wrist);
      const distance = elbow.length();
      elbow.normalize();
      const along = Math.min(
        0.31,
        Math.max(
          0,
          (distance * distance + 0.31 ** 2 - 0.345 ** 2) / (2 * distance),
        ),
      );
      const pole = grip.set(side * 0.36, -1, 0.23);
      pole.addScaledVector(elbow, -pole.dot(elbow)).normalize();
      elbow
        .multiplyScalar(along)
        .addScaledVector(pole, Math.sqrt(0.31 ** 2 - along ** 2))
        .add(wrist);
      upper.position.copy(elbow);
      upper.quaternion.setFromUnitVectors(
        axis,
        grip
          .set(0.44 + side * 0.2, 0.73, 0.19)
          .sub(elbow)
          .normalize(),
      );
      sleeve.position.copy(wrist);
      sleeve.quaternion.setFromUnitVectors(axis, elbow.sub(wrist).normalize());
    }
  };
}
