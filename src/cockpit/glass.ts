import * as T from "three";
export function windshield(root: T.Group) {
  const plane = new T.Group();
  plane.position.set(0, 0.882, -0.925);
  plane.rotation.x = 0.465;
  root.add(plane);
  const canvas = document.createElement("canvas"),
    c = canvas.getContext("2d")!,
    tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = T.LinearFilter;
  const pane = new T.Mesh(
    new T.PlaneGeometry(1.78, 0.676),
    new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  plane.add(pane);
  const black = new T.MeshStandardMaterial({ color: 0x121516 });
  const blades = [-0.09, 0.77].map((x) => {
    const pivot = new T.Group();
    pivot.position.set(x, -0.324, -0.012);
    plane.add(pivot);
    for (const [r, w, h] of [
      [0.24, 0.48, 0.011],
      [0.534, 0.454, 0.021],
    ]) {
      const blade = new T.Mesh(new T.BoxGeometry(w, h, 0.013), black);
      blade.position.x = -r;
      pivot.add(blade);
    }
    return pivot;
  });
  let next = 0,
    preset = -1,
    prev = 0;
  const random = Math.random;
  return (time: number, q: number, rain: boolean) => {
    pane.visible = rain;
    const angle = rain ? 0.78 * (1 - Math.cos(time * 4.4)) : 0;
    for (const b of blades) b.rotation.z = -angle;
    if (!rain || time < next) return;
    next = time + 1 / [16, 24, 36][q];
    if (q !== preset) {
      preset = q;
      tex.dispose();
      canvas.width = [512, 768, 1280][q];
      canvas.height = canvas.width * 0.38;
      c.scale(canvas.width / 890, canvas.width / 890);
    }
    c.globalCompositeOperation = "destination-out";
    c.fillStyle = "rgba(0,0,0,.035)";
    c.fillRect(0, 0, 890, 338);
    c.globalCompositeOperation = "source-over";
    for (let i = 0; i < 85 + q * 30; i++) {
      const x = random() * 890,
        y = random() * 338,
        r = 0.5 + random() ** 3 * 2;
      c.beginPath();
      c.ellipse(x, y, r, r * (i % 12 ? 1.2 : 4), 0.09, 0, 7);
      c.fillStyle = "rgba(36,58,66,.34)";
      c.fill();
      c.fillStyle = "rgba(221,243,255,.62)";
      c.fillRect(x - r * 0.6, y, r, r * 0.62);
    }
    c.globalCompositeOperation = "destination-out";
    c.strokeStyle = "black";
    c.lineWidth = 227;
    for (const x of [400, 830]) {
      c.beginPath();
      c.arc(
        x,
        331,
        267,
        Math.PI + Math.min(prev, angle) - 0.035,
        Math.PI + Math.max(prev, angle) + 0.035,
      );
      c.stroke();
    }
    prev = angle;
    c.globalCompositeOperation = "source-over";
    c.fillStyle = "rgba(191,218,223,.003)";
    c.fillRect(0, 0, 890, 338);
    tex.needsUpdate = true;
  };
}
// Share one throttled rear pass between mirrors. Crop separate fields of view.
export function mirrors(
  root: T.Group,
  car: T.Group,
  scene: T.Scene,
  renderer: T.WebGLRenderer,
) {
  const target = new T.WebGLRenderTarget(512, 160),
    cam = new T.PerspectiveCamera(42, 3.2, 0.25, 68);
  const rear = new T.Vector3(),
    flip = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI);
  const faces = [] as T.Mesh[];
  for (const side of [0, -1, 1]) {
    const face = new T.PlaneGeometry(
        side ? 0.218 : 0.266,
        side ? 0.134 : 0.072,
      ),
      uv = face.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        0.5 - side * 0.265 + (0.5 - uv.getX(i)) * (side ? 0.29 : 0.55),
        0.46 + (uv.getY(i) - 0.5) * (side ? 0.63 : 0.48),
      );
    const mirror = new T.Mesh(
      face,
      new T.MeshBasicMaterial({ map: target.texture, toneMapped: false }),
    );
    mirror.position.set(
      side * 1.112,
      side ? 0.825 : 1.07,
      side ? -0.848 : -0.602,
    );
    mirror.rotation.y = side ? -0.47 * side : 0.25;
    root.add(mirror);
    faces.push(mirror);
  }
  let next = 0;
  return {
    dispose: () => target.dispose(),
    update(t: number, q: number) {
      for (let i = 1; i < 3; i++) faces[i].visible = q > 0;
      if (t < next) return;
      next = t + 1 / [4, 8, 12][q];
      cam.far = [34, 52, 68][q];
      cam.updateProjectionMatrix();
      const width = [256, 384, 576][q];
      target.setSize(width, Math.round(width / 3.2));
      cam.position
        .copy(rear.set(0, 1, 2.42).applyQuaternion(car.quaternion))
        .add(car.position);
      cam.quaternion.copy(car.quaternion).multiply(flip);
      cam.rotateX(-0.1);
      const bg = scene.background;
      scene.background = scene.fog?.color ?? bg;
      const auto = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      car.visible = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, cam);
      renderer.setRenderTarget(null);
      scene.background = bg;
      car.visible = true;
      renderer.shadowMap.autoUpdate = auto;
    },
  };
}
