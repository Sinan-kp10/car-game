import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Drive } from "./drive";
const pi = Math.PI;
export function batch(group: T.Group) {
  const sets = new Map<T.Material, T.BufferGeometry[]>();
  for (const child of [...group.children]) {
    if (!(child instanceof T.Mesh)) continue;
    child.updateMatrix();
    const g = child.geometry.index
      ? child.geometry.toNonIndexed()
      : child.geometry.clone();
    g.applyMatrix4(child.matrix);
    if (!sets.has(child.material)) sets.set(child.material, []);
    sets.get(child.material)!.push(g);
    group.remove(child);
  }
  sets.forEach((list, m) => {
    const mesh = new T.Mesh(mergeGeometries(list), m);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  });
}
export function suv() {
  const car = new T.Group(),
    mat = (color: number, metalness = 0.15, roughness = 0.48) =>
      new T.MeshStandardMaterial({ color, metalness, roughness });
  const paint = new T.MeshPhysicalMaterial({
      color: 0xd3ae76,
      metalness: 0.49,
      roughness: 0.29,
      clearcoat: 1,
      clearcoatRoughness: 0.13,
    }),
    satin = mat(0x43484a, 0.59, 0.37),
    chrome = mat(0xc3c8c7, 0.84, 0.17),
    fabric = mat(0x26292a, 0.01, 0.96),
    reverse = mat(0x9ca2a3),
    lens = mat(0x7b9bad, 0.66, 0.095),
    led = mat(0xffffff, 0.28, 0.15),
    trim = mat(0x262828),
    rubber = mat(0x25231f, 0.02, 0.86),
    steel = mat(0x666663, 0.73, 0.32),
    dark = mat(0x080a0a),
    glass = mat(0x171b1b, 0.21, 0.11),
    rear = mat(0x990807),
    lamp = mat(0xffefd1),
    amber = mat(0xff8215);
  const wet = { value: 0 };
  let mud = 0;
  paint.onBeforeCompile = (s) => {
    s.uniforms.wetness = wet;
    s.vertexShader =
      "varying vec3 panel;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n panel=position;",
      );
    s.fragmentShader =
      "uniform float wetness;" +
      "varying vec3 panel;\n" +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `
 vec3 p=floor(panel*235.);
 float grit=fract(sin(dot(p,vec3(12.8,78.2,34.5)))*983.23);
 float soil=1.-smoothstep(-.3,.36,panel.y+.11*sin(panel.z*4.));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.154,.069,.023),min(.93,soil*(.32*grit+.62*step(.8,grit)+.32*wetness)));
 `,
      );
  };
  glass.transparent = true;
  glass.opacity = 0.977;
  glass.depthWrite = false;
  glass.side = T.DoubleSide;
  glass.forceSinglePass = true;
  const drops = document.createElement("canvas");
  drops.width = drops.height = 256;
  const dc = drops.getContext("2d")!;
  dc.fillStyle = "#777";
  dc.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    dc.fillStyle = i % 2 ? "#eeeeee" : "#222";
    dc.beginPath();
    dc.ellipse(
      Math.random() * 256,
      Math.random() * 256,
      0.4 + Math.random(),
      1 + Math.random() * 1.4,
      0,
      0,
      pi * 2,
    );
    dc.fill();
  }
  const beads = new T.CanvasTexture(drops);
  beads.wrapS = beads.wrapT = T.RepeatWrapping;
  beads.repeat.set(2, 1);
  const sky = document.createElement("canvas"),
    reflection = new T.CanvasTexture(sky);
  reflection.mapping = T.EquirectangularReflectionMapping;
  reflection.colorSpace = T.SRGBColorSpace;
  // Sample the same forest panorama with a small amount of windshield curvature.
  const forest = new T.CanvasTexture(sky);
  forest.colorSpace = T.SRGBColorSpace;
  forest.wrapS = T.RepeatWrapping;
  glass.onBeforeCompile = (s) => {
    s.uniforms.forest = { value: forest };
    s.vertexShader =
      "varying vec3 pane;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n pane=position;",
      );
    s.fragmentShader =
      "uniform sampler2D forest; varying vec3 pane;\n" +
      s.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
 vec3 v=normalize(vViewPosition);
 vec3 r=inverseTransformDirection(reflect(-v,normal),viewMatrix);
 vec2 coord=vec2(atan(r.z,r.x)*.159155+.5+.13*pane.x+.068*pane.z,.47+.075*r.y+.22*(pane.y-.82)+.052*sin(pane.x*2.7+pane.z));
 vec3 canopy=texture2D(forest,coord).rgb;
 float edge=pow(1.-abs(dot(normal,v)),3.);
 outgoingLight=vec3(.004,.006,.006)+outgoingLight*(.21+edge*.52)+canopy*(.062+edge*.12);
 #include <opaque_fragment>`,
      );
  };
  const reflective = [paint, glass, lens, chrome];
  const budgetPaint = mat(0xd3ae76, 0.32, 0.32);
  budgetPaint.onBeforeCompile = paint.onBeforeCompile;
  let preset = -1;
  function finish(q: number, trees: HTMLCanvasElement) {
    if (preset === q) return;
    preset = q;
    reflection.dispose();
    forest.dispose();
    sky.width = [512, 1024, 2048][q];
    sky.height = sky.width / 2;
    const ctx = sky.getContext("2d")!;
    ctx.scale(sky.width / 1024, sky.height / 512);
    const gradient = ctx.createLinearGradient(0, 0, 0, 512);
    ["#76b4e2", "#e5f3ff", "#fff7de", "#263328", "#61452b", "#241912"].forEach(
      (v, i) => gradient.addColorStop([0, 0.32, 0.465, 0.52, 0.61, 1][i], v),
    );
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 18; i++) {
      const h = 95 + 70 * Math.sin(i * 14.13);
      ctx.drawImage(
        trees,
        ((i % 2) * Number(trees.width)) / 2,
        0,
        Number(trees.width) / 2,
        Number(trees.height) / 2,
        i * 61 - 40,
        272 - h,
        h,
        h,
      );
    }
    forest.needsUpdate = true;
    reflection.needsUpdate = true;
    for (const mat of reflective) {
      mat.envMap = reflection;
      mat.envMapIntensity = mat === glass ? 1.65 : 1.21;
      mat.needsUpdate = true;
    }
    for (const mat of [paint, glass]) {
      mat.bumpMap = q ? beads : null;
      mat.needsUpdate = true;
    }
    car.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        if (obj.material === paint || obj.material === budgetPaint)
          obj.material = q ? paint : budgetPaint;
        if (obj.material === chrome || obj.material === satin)
          obj.castShadow = q > 0;
      }
    });
  }
  let parent = car;
  function add(
    g: T.BufferGeometry,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const a = new T.Mesh(g, m);
    a.position.set(x, y, z);
    a.rotation.set(rx, ry, rz);
    parent.add(a);
    return a;
  }
  function box(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    r = 0.018,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    return add(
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
  function ring(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
    t: number,
    angle = 0,
  ) {
    return add(new T.TorusGeometry(r, t, 10, 40), m, x, y, z, 0, angle);
  }
  // Loft adjacent sections with shared normals along the shaped panels.
  const V = T.Vector3;
  function skin(rows: T.Vector3[][], m: T.Material) {
    const g = new T.BufferGeometry().setFromPoints(rows.flat()),
      n = rows[0].length,
      idx: number[] = [];
    for (let i = 1; i < rows.length; i++)
      for (let j = 1; j < n; j++) {
        const k = i * n + j;
        idx.push(k - n - 1, k - n, k, k - n - 1, k, k - 1);
      }
    g.setIndex(idx);
    g.computeVertexNormals();
    g.setAttribute(
      "uv",
      new T.Float32BufferAttribute(
        rows.flatMap((r, i) =>
          r.flatMap((_, j) => [j / (n - 1), i / (rows.length - 1)]),
        ),
        2,
      ),
    );
    add(g, m, 0, 0, 0);
  }
  function tube(m: T.Material, p: number[][], r: number) {
    add(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(p.map((a) => new V(...a))),
        p.length * 4,
        r,
        7,
      ),
      m,
      0,
      0,
      0,
    );
  }
  function disc(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    side = false,
    segments = 24,
  ) {
    add(
      new T.CylinderGeometry(r, r, h, segments),
      m,
      x,
      y,
      z,
      side ? 0 : pi / 2,
      0,
      side ? pi / 2 : 0,
    );
  }
  const wheel = (parent = new T.Group());
  // Beaded tyre cross section revolved around the axle.
  function lathe(m: T.Material, profile: number[][]) {
    add(
      new T.LatheGeometry(
        profile.map(([r, x]) => new T.Vector2(r, x)),
        48,
      ),
      m,
      0,
      0,
      0,
      0,
      0,
      -pi / 2,
    );
  }
  rubber.side =
    steel.side =
    trim.side =
    paint.side =
    budgetPaint.side =
      T.DoubleSide;
  lathe(rubber, [
    [0.232, -0.163],
    [0.274, -0.185],
    [0.338, -0.187],
    [0.395, -0.171],
    [0.421, -0.128],
    [0.425, 0],
    [0.421, 0.128],
    [0.395, 0.171],
    [0.338, 0.187],
    [0.274, 0.185],
    [0.232, 0.163],
  ]);
  lathe(trim, [
    [0.229, -0.178],
    [0.212, -0.148],
    [0.211, 0.148],
    [0.229, 0.178],
  ]);
  disc(satin, 0, 0, 0, 0.195, 0.041, true);
  for (let i = 0; i < 42; i++) {
    const a = (i * pi) / 21;
    for (const s of [-1, 1]) {
      const b = a + s * 0.014;
      box(
        rubber,
        s * 0.129,
        0.413 * Math.cos(b),
        0.413 * Math.sin(b),
        0.1,
        0.055,
        i % 3 ? 0.048 : 0.038,
        0,
        b,
        s * 0.22,
      );
      box(
        rubber,
        s * 0.045,
        0.43 * Math.cos(a),
        0.43 * Math.sin(a),
        0.095,
        0.029,
        0.048,
        0,
        a,
        -s * 0.41,
      );
      if (i % 2 === 0)
        box(
          rubber,
          s * 0.175,
          0.369 * Math.cos(a),
          0.369 * Math.sin(a),
          0.025,
          0.075,
          0.028,
          0,
          a + 0.08,
          0,
          -s * 0.14,
        );
    }
  }
  for (const s of [-1, 1]) {
    for (const r of [0.262, 0.281, 0.351])
      ring(rubber, s * 0.185, 0, 0, r, 0.004, pi / 2);
    ring(steel, s * 0.178, 0, 0, 0.23, 0.012, pi / 2);
    ring(trim, s * 0.171, 0, 0, 0.206, 0.018, pi / 2);
    disc(trim, s * 0.104, 0, 0, 0.087, 0.138, true, 12);
    disc(steel, s * 0.176, 0, 0, 0.042, 0.022, true, 12);
    for (let j = 0; j < 8; j++) {
      const a = (j * pi) / 4;
      const part = (
        m: T.Material,
        x: number,
        r: number,
        w: number,
        h: number,
        l: number,
        slant: number,
      ) =>
        box(
          m,
          s * x,
          r * Math.cos(a),
          r * Math.sin(a),
          w,
          h,
          l,
          0,
          a,
          0,
          s * slant,
        );
      part(trim, 0.126, 0.138, 0.046, 0.157, 0.044, 0.36);
      part(steel, 0.151, 0.138, 0.01, 0.15, 0.017, 0.36);
      disc(
        chrome,
        s * 0.179,
        0.063 * Math.cos(a),
        0.063 * Math.sin(a),
        0.011,
        0.02,
        true,
        6,
      );
      for (let i = 0; i < 2; i++) {
        const b = a + (pi * i) / 8;
        disc(
          steel,
          s * 0.193,
          0.23 * Math.cos(b),
          0.23 * Math.sin(b),
          0.006,
          0.01,
          true,
          6,
        );
      }
    }
  }
  for (const side of [-1, 1]) {
    ring(satin, side * 0.19, 0, 0, 0.243, 0.012, pi / 2);
    for (let i = 0; i < 22; i++) {
      const a = (i * pi) / 11,
        x = Math.cos(a),
        z = Math.sin(a);
      box(
        rubber,
        side * 0.178,
        0.359 * x,
        0.359 * z,
        0.03,
        0.085,
        0.024,
        0,
        a + 0.23,
        0,
        -side * 0.13,
      );
      disc(steel, side * 0.202, 0.243 * x, 0.243 * z, 0.008, 0.008, true, 6);
    }
  }
  batch(wheel);
  wheel.scale.set(1.06, 1.084, 1.084);
  parent = car;
  box(dark, 0, -0.137, 0, 1.35, 0.35, 4.29, 0.08);
  box(paint, 0, 0.325, 0, 1.98, 0.33, 4.55, 0.084);
  box(paint, 0, 0.145, 0, 1.95, 0.79, 1.68, 0.056);
  // Rolled leading edge, centre rise and shoulder creases.
  const bonnet = new T.Group();
  parent = bonnet;
  const hood = [
    [-2.285, 0.42, 0.9],
    [-2.272, 0.478, 0.928],
    [-2.23, 0.51, 0.943],
    [-2.126, 0.527, 0.954],
    [-1.87, 0.548, 0.957],
    [-1.32, 0.587, 0.966],
    [-1.117, 0.598, 0.966],
  ];
  skin(
    hood.map(([z, h, w]) =>
      [
        -1, -0.985, -0.943, -0.837, -0.81, -0.75, -0.707, -0.54, 0, 0.54, 0.707,
        0.75, 0.81, 0.837, 0.943, 0.985, 1,
      ].map((u) => {
        const v = Math.abs(u);
        return new V(
          w * u,
          h +
            (v === 1
              ? -0.111
              : v > 0.98
                ? -0.055
                : v > 0.93
                  ? -0.029
                  : v > 0.8
                    ? -0.024
                    : v > 0.74
                      ? -0.013
                      : v > 0.7
                        ? 0.012
                        : 0.022 - 0.014 * v),
          z + 0.043 * u * u,
        );
      }),
    ),
    paint,
  );
  for (const s of [-1, 1])
    tube(
      dark,
      hood.slice(1).map(([z, h, w]) => [s * w * 0.838, h - 0.021, z + 0.033]),
      0.006,
    );
  // Recessed bonnet intake with a raised leading lip.
  skin(
    [
      [-1.93, 0.557],
      [-1.905, 0.601],
      [-1.84, 0.62],
      [-1.4, 0.619],
      [-1.19, 0.614],
    ].map(([z, h]) =>
      [-0.45, -0.398, -0.338, 0, 0.338, 0.398, 0.45].map(
        (x) =>
          new V(
            x,
            h - 0.062 * Math.pow(Math.abs(x) / 0.45, 6),
            z + 0.24 * x * x,
          ),
      ),
    ),
    paint,
  );
  box(trim, 0, 0.584, -1.919, 0.631, 0.036, 0.044, 0.016);
  for (let i = -7; i <= 7; i++)
    box(satin, i * 0.038, 0.584, -1.941, 0.009, 0.024, 0.008, 0);
  box(trim, 0, 0.601, -1.112, 1.76, 0.032, 0.123);
  for (let j = 0; j < 36; j++)
    box(dark, (j - 17.5) * 0.044, 0.619, -1.119, 0.018, 0.008, 0.068, 0);

  batch(bonnet);
  car.add(bonnet);
  parent = car;
  box(paint, 0, 0.49, 0.54, 1.94, 0.17, 3.34, 0.055);
  box(trim, 0, 1.217, 0.715, 1.85, 0.145, 3.06, 0.068);
  box(glass, 0, 0.878, -0.927, 1.765, 0.712, 0.016, 0.008, 0.465);
  box(trim, 0, 1.174, -0.796, 1.765, 0.046, 0.055);
  box(fabric, 0, 0.148, 0.73, 1.8, 0.31, 2.94);
  box(trim, 0, 1.123, -0.692, 0.287, 0.085, 0.055);
  box(fabric, 0, 0.526, 1.142, 1.58, 0.573, 0.212, 0.083);
  box(dark, 0, 0.607, -0.658, 0.566, 0.203, 0.137);
  for (const x of [0.348, 0.551]) disc(steel, x, 0.692, -0.565, 0.071, 0.024);
  for (let j = 0; j < 3; j++)
    box(
      trim,
      0.45,
      0.735,
      -0.59,
      0.033,
      0.311,
      0.029,
      0.01,
      0.5,
      0,
      (j * pi) / 3,
    );
  disc(trim, 0.45, 0.73, -0.59, 0.063, 0.048);

  box(glass, 0, 0.87, 2.176, 1.742, 0.61, 0.05, 0.02, -0.07);
  box(trim, 0, 0.47, 2.25, 1.92, 0.052, 0.049);
  box(trim, 0, 0.6, -0.86, 1.77, 0.2, 0.42, 0.06);
  ring(trim, 0.45, 0.73, -0.59, 0.18, 0.021).rotation.x = 0.5;
  for (const s of [-1, 1]) {
    box(fabric, s * 0.821, 0.364, 0.534, 0.115, 0.476, 2.834, 0.04);
    box(fabric, s * 0.44, 0.57, -0.033, 0.419, 0.5, 0.099, 0.046, -0.12);
    box(fabric, s * 0.44, 0.92, 1.13, 0.3, 0.194, 0.145, 0.048);
    box(trim, s * 0.932, 1.14, 0.712, 0.033, 0.036, 2.853);
    const side = new T.Shape();
    side.moveTo(-1.048, 0.602);
    side.lineTo(-0.127, 0.602);
    side.lineTo(-0.127, 1.139);
    side.lineTo(-0.751, 1.139);
    side.closePath();
    const g = new T.ShapeGeometry(side);
    g.rotateY(-pi / 2);
    g.rotateZ(s * 0.085);
    add(g, glass, s * 1.002, 0, 0);
    tube(
      trim,
      [
        [s * 0.954, 0.6, -1.075],
        [s * 0.93, 0.866, -0.944],
        [s * 0.903, 1.164, -0.781],
      ],
      0.037,
    );
    for (const z of [-0.979, -0.059, 0.798, 1.97]) {
      box(trim, s * 0.994, 0.215, z, 0.013, 0.621, 0.008, 0);
      if (z < 0)
        for (const y of [0.017, 0.402]) {
          box(satin, s * 1.01, y, z, 0.029, 0.055, 0.117, 0.01);
          box(trim, s * 1.032, y, z, 0.029, 0.076, 0.031);
        }
    }
    box(trim, s * 1.144, 0.739, -0.973, 0.202, 0.022, 0.018);
    box(amber, s * 1.149, 0.773, -0.981, 0.201, 0.014, 0.009, 0);
    tube(
      satin,
      [
        [s * 0.75, -0.242, -0.867],
        [s * 1.082, -0.248, -0.681],
        [s * 1.082, -0.248, 0.691],
        [s * 0.75, -0.242, 0.857],
      ],
      0.036,
    );
    for (let j = 0; j < 14; j++)
      box(trim, s * 1.021, -0.187, (j - 6.5) * 0.104, 0.09, 0.015, 0.031, 0);
    box(trim, s * 0.44, 0.47, 0.05, 0.56, 0.763, 0.205, 0.09, -0.12);
    box(trim, s * 0.44, 0.91, 0.09, 0.31, 0.26, 0.15, 0.05);
    box(paint, s * 0.9, 0.87, -0.93, 0.096, 0.804, 0.102, 0.03, 0.465);
    box(paint, s * 0.901, 0.87, 2.15, 0.13, 0.677, 0.15, 0.034, -0.07);
    for (const z of [-0.085, 0.947])
      box(
        trim,
        s * 0.928,
        0.867,
        z,
        0.066,
        0.645,
        0.093,
        0.015,
        0,
        0,
        s * 0.085,
      );
    for (const [z, len] of [
      [0.431, 0.94],
      [1.536, 1.05],
    ])
      box(
        glass,
        s * 0.928,
        0.865,
        z,
        0.034,
        0.603,
        len,
        0.015,
        0,
        0,
        s * 0.085,
      );
    box(trim, s * 0.967, 0.573, 0.53, 0.06, 0.042, 3.255);
    for (const z of [-0.065, 0.762]) {
      box(trim, s * 0.994, 0.354, z - 0.189, 0.061, 0.06, 0.235);
    }
    box(trim, s * 1.04, 0.675, -0.908, 0.24, 0.052, 0.086);
    box(trim, s * 1.148, 0.766, -0.91, 0.252, 0.186, 0.137, 0.045);
    box(steel, s * 1.148, 0.77, -0.84, 0.203, 0.13, 0.014);
    box(trim, s * 0.981, -0.244, 0, 0.193, 0.085, 1.79);
    box(steel, s * 1.019, -0.201, 0, 0.107, 0.024, 1.71);
    for (const z of [-1.44, 1.44]) {
      const arch = [
        [-0.656, -0.245],
        [-0.644, -0.102],
        [-0.566, 0.073],
        [-0.424, 0.202],
        [-0.332, 0.255],
        [0.332, 0.217],
        [0.424, 0.173],
        [0.566, 0.073],
        [0.644, -0.102],
        [0.656, -0.245],
      ];
      skin(
        arch.map(([u, y]) =>
          [
            [0.747, 0.082],
            [0.991, 0.072],
            [1.109, 0.051],
            [1.164, 0.012],
            [1.165, -0.049],
            [1.085, -0.076],
            [0.701, -0.076],
          ].map(
            ([x, r]) =>
              new V(
                s * x,
                y + r * (Math.abs(u) > 0.58 ? 0.21 : 1),
                z + u + r * u * 1.42,
              ),
          ),
        ),
        trim,
      );
      skin(
        arch.map(([u, y]) => [
          new V(0.982 * s, 0.41, z + u),
          new V(s * 0.996, y + 0.027, z + u),
        ]),
        paint,
      );
      for (const [u, y] of arch)
        disc(steel, s * 1.166, y - 0.01, z + u, 0.012, 0.008, true, 6);
      box(dark, s * 0.676, -0.027, z, 0.146, 0.506, 1.198, 0.062);
    }
    box(paint, 0, 0.092, s * 2.148, 1.955, 0.56, 0.268, 0.046);
    // Folded bumper wings taper up and wrap back toward the wheels.
    const edge = [
      [-1.047, 0.203, 0.112],
      [-1.02, 0.131, 0.092],
      [-0.927, 0.067, 0.057],
      [-0.495, 0, 0],
      [0.495, 0, 0],
      [0.927, 0.067, 0.057],
      [1.02, 0.131, 0.092],
      [1.047, 0.203, 0.112],
    ];
    skin(
      edge.map(([x, r, h]) =>
        [
          [2.051, -0.03],
          [2.342, -0.035],
          [2.393, -0.077],
          [2.393, -0.239 + h],
          [2.327, -0.311 + h],
          [2.061, -0.311 + h],
          [2.051, -0.03],
        ].map(([z, y]) => new V(x, y, (z - r) * s)),
      ),
      trim,
    );
    for (const a of [-1, 1]) {
      box(satin, a * 0.463, -0.135, s * 2.401, 0.065, 0.194, 0.036, 0.012);
      for (const y of [-0.079, -0.196])
        disc(chrome, a * 0.463, y, s * 2.428, 0.012, 0.019, false, 6);
      box(
        trim,
        a * 0.712,
        -0.131,
        s * 2.361,
        0.278,
        0.124,
        0.055,
        0.026,
        0,
        -a * s * 0.142,
      );
    }

    box(trim, s * 0.865, 0.182, 2.295, 0.207, 0.53, 0.112, 0.041);
    for (const y of [0.043, 0.319])
      box(rear, s * 0.865, y, 2.358, 0.149, 0.16, 0.03);
    box(amber, s * 0.865, 0.183, 2.358, 0.152, 0.056, 0.034);
    box(amber, s * 0.905, 0.287, -2.298, 0.086, 0.147, 0.042);
    box(trim, s * 0.75, 1.367, 0.79, 0.047, 0.12, 2.58);
    for (const z of [-0.38, 0.6, 1.93])
      box(trim, s * 0.707, 1.305, z, 0.133, 0.118, 0.114);
    box(steel, s * 0.75, 1.434, 0.795, 0.028, 0.014, 2.54);
    for (let k = 0; k < 5; k++)
      box(
        satin,
        s * 0.779,
        1.369,
        k * 0.594 - 0.378,
        0.026,
        0.066,
        0.148,
        0.009,
      );
    box(reverse, s * 0.865, 0.097, 2.382, 0.122, 0.028, 0.016, 0.006);
    for (const y of [0.033, 0.313])
      for (let k = 0; k < 3; k++)
        box(rear, s * 0.865, y + (k - 1) * 0.035, 2.377, 0.12, 0.016, 0.011, 0);
    ring(amber, s * 0.54, -0.249, 2.381, 0.041, 0.012);
    box(trim, s * 0.66, -0.323, 0, 0.106, 0.13, 3.94);
  }
  for (const s of [-1, 1]) {
    box(trim, s * 0.864, 0.543, -2.001, 0.064, 0.056, 0.147, 0.009);
    box(steel, s * 0.863, 0.546, -2.006, 0.081, 0.028, 0.053);
    box(dark, s * 0.977, 0.059, 0.022, 0.014, 0.018, 1.64, 0);
    box(trim, s * 0.98, 0.191, 0.024, 0.023, 0.027, 1.65);
    box(trim, s * 0.67, 0.622, -1.087, 0.092, 0.042, 0.121);
    box(
      trim,
      s * 0.413,
      0.639,
      -1.074,
      0.578,
      0.032,
      0.028,
      0.008,
      0,
      0,
      s * 0.123,
    );
    disc(dark, s * 0.719, -0.119, -2.391, 0.063, 0.062);
    disc(lamp, s * 0.719, -0.119, -2.425, 0.043, 0.014);
    ring(steel, s * 0.719, -0.119, -2.431, 0.05, 0.009);

    ring(amber, 0.359 * s, -0.211, -2.466, 0.065, 0.016);
    for (let i = 0; i < 3; i++)
      box(
        trim,
        s * 0.991,
        0.34,
        -1.092 - i * 0.057,
        0.016,
        0.091,
        0.029,
        0.005,
        0.25,
      );
  }
  const guard = new T.CatmullRomCurve3(
    [
      [-0.55, -0.16],
      [-0.399, 0.072],
      [0, 0.096],
      [0.399, 0.072],
      [0.55, -0.16],
    ].map(([x, y]) => new T.Vector3(x, y, -2.415)),
  );
  add(new T.TubeGeometry(guard, 24, 0.042, 12), trim, 0, 0, 0);
  box(dark, 0, -0.121, -2.38, 0.566, 0.174, 0.156);
  box(steel, 0, -0.12, -2.47, 0.441, 0.077, 0.029);
  box(dark, 0, -0.117, -2.493, 0.386, 0.033, 0.026);

  box(trim, 0, 0.218, -2.295, 1.882, 0.485, 0.115, 0.064);
  box(dark, 0, 0.218, -2.36, 1.063, 0.403, 0.029, 0.041);
  for (let i = -18; i <= 18; i++)
    box(satin, i * 0.026, 0.223, -2.379, 0.008, 0.364, 0.019, 0);
  for (let i = 0; i < 14; i++)
    box(trim, 0, 0.055 + 0.026 * i, -2.389, 0.978, 0.009, 0.014, 0);
  // Twin projector pods, folded radiator surround and a split daytime signature.
  for (const side of [-1, 1]) {
    const x = 0.708 * side;
    box(satin, x, 0.235, -2.36, 0.463, 0.349, 0.086, 0.054);
    box(dark, x, 0.234, -2.397, 0.438, 0.303, 0.069, 0.043);
    for (const offset of [-0.092, 0.092]) {
      disc(steel, x + offset, 0.229, -2.426, 0.081, 0.033);
      disc(lens, x + offset, 0.229, -2.449, 0.066, 0.024);
      disc(lamp, x + offset, 0.23, -2.463, 0.04, 0.009);
      ring(chrome, x + offset, 0.229, -2.465, 0.059, 0.005);
    }
    tube(
      led,
      [
        [x - 0.181 * side, 0.357, -2.437],
        [x + 0.168 * side, 0.357, -2.437],
        [x + 0.193 * side, 0.338, -2.437],
        [x + 0.193 * side, 0.169, -2.437],
      ],
      0.014,
    );
    box(amber, x, 0.115, -2.441, 0.32, 0.023, 0.019, 0.009);
    box(
      satin,
      side * 0.474,
      0.216,
      -2.425,
      0.05,
      0.421,
      0.069,
      0.013,
      0,
      0,
      -side * 0.18,
    );
    box(trim, side * 0.324, 0.031, -2.431, 0.31, 0.064, 0.049, 0.012);
    box(trim, side * 0.37, 0.425, -2.394, 0.442, 0.053, 0.093, 0.014);
  }
  for (let i = -4; i <= 4; i++)
    box(trim, i * 0.095, 0.236, -2.408, 0.038, 0.333, 0.044, 0.009, 0, 0.23);
  for (let j = -1; j <= 1; j++)
    box(amber, j * 0.111, 0.412, -2.434, 0.061, 0.025, 0.018, 0.006);
  box(steel, 0, -0.323, -2.154, 1.023, 0.042, 0.612, 0.021, 0.216);
  for (let i = -3; i <= 3; i++)
    box(dark, i * 0.113, -0.301, -2.368, 0.05, 0.024, 0.132, 0.008, 0.216);
  for (let j = -5; j <= 5; j++)
    box(satin, j * 0.03, -0.117, -2.512, 0.022, 0.018, 0.012, 0);
  box(trim, 0, -0.151, 2.395, 0.574, 0.158, 0.014, 0.006);
  disc(steel, -0.681, -0.336, 2.221, 0.075, 0.313);
  disc(dark, -0.681, -0.336, 2.38, 0.061, 0.011);
  box(trim, 0, 0.127, 2.291, 1.4, 0.014, 0.036);
  for (const x of [-0.715, 0.715])
    box(trim, x, 0.273, 2.28, 0.014, 0.584, 0.034);
  for (let j = 0; j < 10; j++)
    box(trim, 0, 1.359, -0.457 + j * 0.271, 1.524, 0.051, 0.052);
  box(trim, 0, 1.413, -0.486, 1.4, 0.092, 0.099);
  for (let j = 0; j < 20; j++)
    box(lamp, -0.614 + j * 0.065, 1.416, -0.539, 0.047, 0.045, 0.01, 0);
  box(rear, 0, 1.199, 2.255, 0.46, 0.044, 0.031);
  box(trim, 0, 0.577, 2.217, 1.71, 0.045, 0.11);
  box(steel, 0.675, 0.353, 2.307, 0.19, 0.046, 0.029);
  for (const y of [0.065, 0.41])
    box(trim, -0.669, y, 2.299, 0.139, 0.066, 0.044);
  box(trim, 0.456, 0.798, 2.214, 0.027, 0.477, 0.036, 0.009, 0, 0, -0.89);
  box(trim, 0, 0.346, 2.36, 0.529, 0.29, 0.26);
  box(trim, 0.43, 0.768, 2.213, 0.594, 0.026, 0.03, 0.005, 0, 0, 0.16);
  const plate = document.createElement("canvas");
  plate.width = 384;
  plate.height = 90;
  const c = plate.getContext("2d")!;
  c.fillStyle = "#131617";
  c.fillRect(0, 0, 384, 90);
  c.fillStyle = "#ede3cb";
  c.font = "bold 59px Arial";
  c.textAlign = "center";
  c.fillText("TF  •  4X4", 192, 67);
  add(
    new T.PlaneGeometry(0.51, 0.12),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(plate) }),
    0,
    -0.135,
    2.404,
  );
  // High intake follows the A pillar. Two brackets tie it to the body.
  tube(
    trim,
    [
      [0.946, 0.42, -1.48],
      [1.021, 0.52, -1.413],
      [1.033, 0.63, -1.17],
      [0.972, 1.179, -0.865],
      [0.968, 1.326, -0.856],
    ],
    0.064,
  );
  box(trim, 0.968, 1.365, -0.913, 0.17, 0.134, 0.242, 0.029, 0.12);
  box(dark, 0.968, 1.37, -1.027, 0.144, 0.093, 0.021);
  for (let j = 0; j < 4; j++)
    box(satin, 0.968, 1.341 + j * 0.019, -1.043, 0.14, 0.006, 0.008, 0);
  for (const y of [0.737, 1.118])
    box(steel, 0.963, y, -1.116 + (y - 0.737) * 0.54, 0.163, 0.026, 0.041);
  // Serrated rock guards and reinforced shoulder panels.
  for (const side of [-1, 1]) {
    box(trim, side * 1.002, -0.101, 0, 0.069, 0.178, 1.619, 0.024);
    for (let j = 0; j < 7; j++)
      box(
        satin,
        side * 1.041,
        -0.106,
        j * 0.197 - 0.59,
        0.016,
        0.028,
        0.125,
        0.003,
        0.24,
      );
    tube(
      trim,
      [
        [side * 0.54, -0.197, -2.432],
        [side * 0.656, 0.017, -2.447],
        [side * 0.908, 0.019, -2.405],
        [side * 1.013, -0.054, -2.25],
      ],
      0.029,
    );
    box(satin, 0.75 * side, 1.465, 0.76, 0.043, 0.048, 2.54);
    for (let j = -1; j <= 1; j++)
      box(trim, 0.749 * side, 1.418, 0.79 + j * 1.17, 0.048, 0.101, 0.044);
  }
  // Waterproof case with hinged lid, recessed ribs, buckles and tie-down straps.
  box(trim, 0, 1.531, 0.641, 1.288, 0.257, 1.76, 0.091);
  box(satin, 0, 1.621, 0.641, 1.303, 0.105, 1.77, 0.047);
  for (let i = -3; i <= 3; i++)
    box(trim, i * 0.154, 1.678, 0.641, 0.07, 0.031, 1.5, 0.014);
  for (const z of [0.057, 1.226]) {
    box(dark, 0, 1.692, z, 1.301, 0.027, 0.082, 0.009);
    for (const side of [-1, 1]) {
      box(dark, side * 0.648, 1.553, z, 0.034, 0.271, 0.082, 0.009);
      box(steel, side * 0.671, 1.551, z, 0.022, 0.071, 0.109, 0.009);
    }
  }
  // Rear fuel carrier, spare cradle and access ladder.
  box(trim, -0.589, 0.393, 2.378, 0.36, 0.633, 0.191, 0.026);
  box(paint, -0.589, 0.425, 2.462, 0.297, 0.504, 0.149, 0.032);
  box(trim, -0.588, 0.693, 2.468, 0.204, 0.055, 0.081);
  for (const side of [-1, 1]) {
    box(
      satin,
      -0.589,
      0.416,
      2.543,
      0.034,
      0.47,
      0.021,
      0.008,
      0,
      0,
      side * 0.508,
    );
    box(trim, 0.624 + side * 0.123, 0.694, 2.371, 0.035, 1.312, 0.045, 0.011);
  }
  for (let i = 0; i < 6; i++)
    box(satin, 0.624, 0.187 + i * 0.207, 2.388, 0.258, 0.032, 0.061, 0.008);
  box(dark, 0, 0.535, 2.38, 0.41, 0.474, 0.26, 0.034);
  box(satin, 0, -0.282, 0.06, 0.811, 0.092, 2.52, 0.039);
  tube(
    steel,
    [
      [0, -0.329, -1.44],
      [0, -0.244, 0],
      [0, -0.336, 1.44],
    ],
    0.062,
  );
  batch(car);
  const spare = wheel.clone();
  spare.rotation.y = -pi / 2;
  spare.position.set(0, 0.596, 2.571);
  car.add(spare);
  const wheels = Array.from({ length: 4 }, () => wheel.clone());
  car.add(...wheels);
  const axles = [-1, 1].map((s) => {
    const mesh = box(trim, 0, -0.4, s * 1.44, 1.8, 0.102, 0.12);
    const diff = new T.Mesh(new T.SphereGeometry(0.197, 14, 9), satin);
    diff.scale.set(1.2, 0.84, 1);
    mesh.add(diff);
    return mesh;
  });
  const coils = Array.from({ length: 4 }, () => {
    const curve = new T.CatmullRomCurve3(
      Array.from(
        { length: 96 },
        (_, i) =>
          new T.Vector3(
            0.074 * Math.cos(i * 0.43),
            i / 95,
            0.074 * Math.sin(i * 0.43),
          ),
      ),
    );
    return add(new T.TubeGeometry(curve, 96, 0.014, 5), amber, 0, 0, 0);
  });
  const shocks = coils.map(() => box(steel, 0, 0, 0, 0.072, 1, 0.072, 0.035));
  const beam = new T.SpotLight(0xffedc0, 0, 45, 0.56, 0.51, 1.36);
  beam.position.set(0, 0.33, -2.43);
  beam.target.position.set(0, -1, -12);
  car.add(beam, beam.target);
  return {
    car,
    finish,
    exterior(on: boolean) {
      for (const obj of car.children)
        if (obj !== bonnet && obj !== beam && obj !== beam.target)
          obj.visible = on;
    },
    resetMud() {
      mud = 0;
    },
    disposeMaterials() {
      for (const resource of [budgetPaint, paint, forest, beads])
        resource.dispose();
    },
    update(d: Drive, t: number) {
      car.position.lerpVectors(d.prev, d.position, t);
      car.quaternion.slerpQuaternions(d.oldQ, d.rotation, t);
      d.wheels.forEach((w, i) => {
        coils[i].position.set(w.x * 0.729, -w.travel, w.z);
        coils[i].scale.y = w.travel;
        shocks[i].position.set(w.x * 0.705, -w.travel / 2, w.z + 0.126);
        shocks[i].scale.y = w.travel;
        wheels[i].position.set(w.x, -w.travel, w.z);
        wheels[i].rotation.set(w.spin, w.z < 0 ? d.steer : 0, 0, "YXZ");
      });
      axles.forEach((a, i) => {
        const l = d.wheels[i * 2].travel,
          r = d.wheels[i * 2 + 1].travel;
        a.position.y = -(l + r) / 2;
        a.rotation.z = Math.atan2(l - r, 1.888);
      });
      mud = Math.min(
        1,
        Math.max(
          0,
          mud +
            (d.wheels.some((w) => w.kind === "deep" || w.kind === "mud")
              ? 0.003
              : d.wheels.some((w) => w.kind === "water")
                ? -0.009
                : -0.00012),
        ),
      );
      wet.value = d.wet + mud;
      rubber.color.setRGB(
        0.018 + mud * 0.066,
        0.016 + mud * 0.034,
        0.014 + mud * 0.014,
      );
      paint.roughness = 0.268 - 0.126 * d.wet;
      paint.clearcoatRoughness = 0.176 - 0.117 * d.wet;
      paint.bumpScale = d.wet * 0.00075;
      glass.bumpScale = d.wet * 0.0012;
      glass.roughness = 0.135 - 0.074 * d.wet;
      rubber.roughness = 0.82 - 0.49 * d.wet;
      glass.envMapIntensity = 1.04 + 0.36 * d.wet;
      reverse.emissive.setHex(d.gear === -1 ? 0xfffce8 : 0x000000);
      led.emissive.setHex(0xbcd5eb);
      rear.emissive.setHex(d.braking || d.parking ? 0xff1b04 : 0x490000);
      lamp.emissive.setHex(d.lights ? 0xffedd0 : 0x42351e);
      beam.intensity = d.lights ? 270 : 0;
    },
  };
}
