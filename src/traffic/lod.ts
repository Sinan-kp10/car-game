import * as T from "three";
import { Parts } from "./people";
import { specs } from "./traffic";

export const lodQuality = { value: 1 };
const finishes = new Map<string, T.Material>();
// Complementary screen-door coverage avoids transparency sorting and a hard
// distance switch. Materials and shaders are shared across pooled vehicles.
export function lodMaterial(source: T.Material, heavy: boolean, far: boolean) {
  const key = source.uuid + heavy + far;
  if (finishes.has(key)) return finishes.get(key)!;
  const mat = source.clone();
  mat.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer);
    shader.uniforms.lodQuality = lodQuality;
    shader.vertexShader =
      "varying float lodDepth;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\n lodDepth=length(mvPosition.xyz);",
      );
    shader.fragmentShader =
      "uniform float lodQuality;varying float lodDepth;\n" +
      shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
      float start=mix(${heavy ? "60." : "45."},${heavy ? "100." : "80."},step(.5,lodQuality));
      float coverage=smoothstep(start,start+35.,lodDepth);
      float pattern=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(${far ? "pattern>=coverage" : "pattern<coverage"})discard;`,
      );
  };
  mat.customProgramCacheKey = () =>
    source.customProgramCacheKey() + heavy + far;
  finishes.set(key, mat);
  return mat;
}

export function silhouette(kind: number, paint: number) {
  const parts = new Parts(),
    root = new T.Group(),
    { width: w, length: l } = specs[kind];
  const bus = kind === 1,
    truck = kind === 3,
    moto = kind === 2,
    van = kind === 5;
  const black = 0x161a1d,
    glass = 0x20323d;
  const wheel = bus || truck ? 0.474 : moto ? 0.314 : 0.346,
    axle = l * (moto ? 0.338 : bus ? 0.304 : 0.322);
  const top = bus ? 3.05 : truck ? 2.68 : van ? 2.28 : kind === 4 ? 1.8 : 1.48;
  const box = (
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    color: number,
    rx = 0,
  ) => parts.add(new T.BoxGeometry(a, b, c), color, x, y, z, rx);
  if (moto) {
    box(0, 0.57, 0, 0.3, 0.35, 1.25, black);
    parts.add(
      new T.SphereGeometry(0.25, 8, 5).scale(0.8, 0.7, 1.3),
      paint,
      0,
      0.8,
      -0.22,
    );
    box(0, 0.77, 0.35, 0.35, 0.12, 0.8, black);
    box(0, 1.01, -0.62, 0.72, 0.06, 0.08, 0xa1aaa6);
    for (const x of [-0.1, 0.1])
      box(x, 0.63, -0.68, 0.04, 0.68, 0.05, 0xa1aaa6, 0.24);
    box(0, 1.04, 0.03, 0.37, 0.48, 0.28, 0x405a61, -0.14);
    parts.add(new T.SphereGeometry(0.15, 8, 5), 0xc6c4b4, 0, 1.4, -0.06);
  } else {
    const shape = new T.Shape();
    shape.moveTo(-l / 2, 0.4);
    shape.lineTo(-l / 2, 0.87);
    shape.lineTo(-l * 0.36, 1.06);
    shape.lineTo(l * 0.4, 1.06);
    shape.lineTo(l / 2, 0.9);
    shape.lineTo(l / 2, 0.4);
    shape.closePath();
    const g = new T.ExtrudeGeometry(shape, {
      depth: w,
      bevelEnabled: false,
      steps: 1,
    });
    g.rotateY(-Math.PI / 2);
    g.translate(w / 2, 0, 0);
    parts.add(g, paint, 0, 0, 0);
    const front = bus || truck || van ? -l / 2 + 0.14 : -l * 0.29;
    const rear = truck ? front + 1.95 : kind === 4 ? l * 0.32 : l * 0.38;
    const rake = bus || truck ? 0.16 : van ? 0.34 : 0.53;
    const cabin = new T.Shape();
    cabin.moveTo(front, 1.02);
    cabin.lineTo(front + rake, top - 0.06);
    cabin.lineTo(rear - 0.16, top - 0.06);
    cabin.lineTo(rear + 0.17, 1.02);
    cabin.closePath();
    const roof = new T.ExtrudeGeometry(cabin, {
      depth: w * 0.89,
      bevelEnabled: false,
      steps: 1,
    });
    roof.rotateY(-Math.PI / 2);
    roof.translate(w * 0.445, 0, 0);
    parts.add(roof, glass, 0, 0, 0);
    box(
      0,
      top - 0.02,
      (front + rake + rear) / 2,
      w * 0.92,
      0.12,
      rear - front - rake,
      paint,
    );
    for (const side of [-1, 1]) {
      for (let j = 0; j <= (bus ? 7 : 2); j++)
        box(
          side * w * 0.455,
          (top + 1.02) / 2,
          front + rake + ((rear - front - rake) * j) / (bus ? 7 : 2),
          0.06,
          top - 1.02,
          0.08,
          paint,
        );
      box(
        side * w * 0.35,
        wheel + 0.43,
        -l / 2 - 0.02,
        0.36,
        0.12,
        0.04,
        0xc4c9b6,
      );
      box(side * w * 0.4, wheel + 0.4, l / 2, 0.19, 0.21, 0.04, 0x8f2821);
    }
    box(0, wheel + 0.08, -l / 2, w * 0.94, 0.16, 0.13, black);
    if (truck) box(0, 1.78, 1.12, w * 0.95, 1.82, 5.55, 0x888b7b);
    if (bus) box(0, top + 0.13, 0.6, 1.36, 0.23, 2.8, 0xb1b4ac);
  }
  for (const end of truck ? [-1, 0.54, 1] : [-1, 1])
    for (const side of moto ? [0] : [-1, 1]) {
      const x = side * w * 0.434,
        z = axle * end;
      parts.add(
        new T.CylinderGeometry(wheel, wheel, moto ? 0.16 : 0.29, 10),
        black,
        x,
        wheel,
        z,
        0,
        0,
        Math.PI / 2,
      );
      parts.add(
        new T.CylinderGeometry(
          wheel * 0.57,
          wheel * 0.57,
          moto ? 0.18 : 0.31,
          8,
        ),
        0xa6afac,
        x,
        wheel,
        z,
        0,
        0,
        Math.PI / 2,
      );
    }
  const mesh = parts.mesh(root);
  mesh.castShadow = false;
  return mesh;
}
