import * as T from "three";
import R from "@dimforge/rapier3d-compat";
import type { Drive } from "../vehicle/drive";
import { surfaceGround } from "../world/map";
import { winchRange, type Anchor, type AnchorVisual } from "../vehicle/winch";

const CABLE_SEGMENTS = 24;
const CABLE_CLEARANCE = 0.04;

export function winchView(
  scene: T.Scene,
  car: T.Group,
  d: Drive,
  hud: HTMLElement,
  cursor: () => void,
  camera: T.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  mudSurfaceAt?: (x: number, z: number) => number | undefined,
) {
  const status = document.createElement("div"),
    layer = document.createElement("div"),
    tooltip = document.createElement("span");
  status.id = "winch-hud";
  status.hidden = true;
  status.setAttribute("role", "status");
  const statusHeader = document.createElement("div"),
    statusDot = document.createElement("span"),
    statusTitle = document.createElement("span");
  statusHeader.className = "winch-header";
  statusDot.className = "winch-dot";
  statusTitle.className = "winch-title";
  statusHeader.append(statusDot, statusTitle);
  const statusHint = document.createElement("div");
  statusHint.className = "winch-hint";
  const statusActions = document.createElement("div");
  statusActions.className = "winch-actions";
  function makeAction(key: string, label: string) {
    const item = document.createElement("span"),
      cap = document.createElement("kbd"),
      text = document.createElement("span");
    item.className = "winch-action";
    cap.textContent = key;
    text.textContent = label;
    item.append(cap, text);
    return item;
  }
  const pullAction = makeAction("Z", "Pull In"),
    payAction = makeAction("X", "Pay Out"),
    detachAction = makeAction("C", "Detach"),
    cancelAction = makeAction("C", "Cancel");
  statusActions.append(pullAction, payAction, detachAction, cancelAction);
  status.append(statusHeader, statusHint, statusActions);
  layer.id = "winch-world";
  layer.hidden = true;
  tooltip.className = "winch-distance";
  tooltip.hidden = true;
  hud.append(status, layer);
  layer.append(tooltip);
  let opened = false,
    selected = -1,
    hovered: Anchor | undefined,
    elapsed = 1,
    mouseKnown = false;
  const candidates: Anchor[] = [],
    point = new T.Vector3(),
    sample = new T.Vector3(),
    mount = new T.Vector3(),
    projected = new T.Vector3();
  const raycaster = new T.Raycaster(),
    mouse = new T.Vector2(),
    physicsRay = new R.Ray(new T.Vector3(), new T.Vector3());
  const matrix = new T.Matrix4(),
    instanceMatrix = new T.Matrix4();
  const intersections: T.Intersection[] = [];
  const emptyGeometry = new T.BufferGeometry();
  const pickMaterial = new T.MeshBasicMaterial({ side: T.DoubleSide });
  const proxy = new T.Mesh(emptyGeometry, pickMaterial);
  proxy.matrixAutoUpdate = false;
  const overlayMaterial = new T.MeshBasicMaterial({
    color: 0x63ef98,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const leafShift = { value: 0 };
  overlayMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.leafShift = leafShift;
    shader.vertexShader =
      "uniform float leafShift;\n" +
      shader.vertexShader.replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv.x+=leafShift;\n#endif",
      );
  };
  // Only the hovered object uses these shared overlays; geometry and textures
  // remain owned by the original streamed/instanced meshes.
  const overlays = Array.from({ length: 3 }, () => {
    const mesh = new T.Mesh(emptyGeometry, overlayMaterial);
    mesh.name = "winch-hover";
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    mesh.renderOrder = 30;
    scene.add(mesh);
    return mesh;
  });
  const alphaCache = new WeakMap<
    T.Texture,
    { data: Uint8ClampedArray; width: number; height: number }
  >();
  const lines = d.winches.cables.map(() => {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.BufferAttribute(
        new Float32Array((CABLE_SEGMENTS + 1) * 3),
        3,
      ).setUsage(T.DynamicDrawUsage),
    );
    const line = new T.Line(
      geometry,
      new T.LineBasicMaterial({ color: 0xe8b754 }),
    );
    line.frustumCulled = false;
    scene.add(line);
    return line;
  });
  const cableFloor = new Float32Array(CABLE_SEGMENTS + 1);
  const cableY = new Float32Array(CABLE_SEGMENTS + 1);
  const hookSteel = new T.MeshStandardMaterial({
    color: 0x3b4046,
    metalness: 0.86,
    roughness: 0.34,
  });
  const fairleadMat = new T.MeshStandardMaterial({
    color: 0x22262b,
    metalness: 0.72,
    roughness: 0.52,
  });
  const plateGeo = new T.BoxGeometry(0.22, 0.064, 0.14);
  const lipGeo = new T.BoxGeometry(0.15, 0.036, 0.016);
  const lugGeo = new T.BoxGeometry(0.014, 0.044, 0.034);
  const pinGeo = new T.CylinderGeometry(0.007, 0.007, 0.062, 10);
  pinGeo.rotateZ(Math.PI / 2);
  const eyeGeo = new T.TorusGeometry(0.014, 0.005, 6, 12);
  eyeGeo.rotateY(Math.PI / 2);
  const latchGeo = new T.CylinderGeometry(0.0025, 0.0025, 0.028, 6);
  const hookGeos = [-1, 1].map(
    (sign) =>
      new T.TubeGeometry(
        new T.CatmullRomCurve3([
          new T.Vector3(0, -0.018, sign * 0.006),
          new T.Vector3(0, -0.046, sign * 0.014),
          new T.Vector3(0, -0.072, sign * 0.006),
          new T.Vector3(0, -0.066, sign * 0.034),
          new T.Vector3(0, -0.04, sign * 0.038),
        ]),
        14,
        0.0085,
        8,
        false,
      ),
  );
  const hooks = d.winches.cables.map((c, i) => {
    const sign = i ? 1 : -1;
    const group = new T.Group();
    group.name = i ? "winch-hook-rear" : "winch-hook-front";
    group.position.copy(c.mount);
    const plate = new T.Mesh(plateGeo, fairleadMat);
    plate.position.set(0, 0.015, -sign * 0.095);
    const lip = new T.Mesh(lipGeo, fairleadMat);
    lip.position.set(0, 0.015, -sign * 0.02);
    const lugL = new T.Mesh(lugGeo, fairleadMat);
    lugL.position.set(-0.022, 0.002, -sign * 0.012);
    const lugR = new T.Mesh(lugGeo, fairleadMat);
    lugR.position.set(0.022, 0.002, -sign * 0.012);
    const pin = new T.Mesh(pinGeo, hookSteel);
    pin.position.set(0, 0.006, -sign * 0.002);
    const eye = new T.Mesh(eyeGeo, hookSteel);
    eye.position.set(0, -0.006, sign * 0.006);
    const body = new T.Mesh(hookGeos[i], hookSteel);
    const latch = new T.Mesh(latchGeo, hookSteel);
    latch.position.set(0, -0.031, sign * 0.024);
    latch.rotation.x = sign * 0.78;
    group.add(plate, lip, lugL, lugR, pin, eye, body, latch);
    car.add(group);
    return group;
  });
  let canvasRect = { left: 0, top: 0, width: 1, height: 1 };
  const mounts = d.winches.cables.map((_, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "winch-marker winch-mount";
    button.innerHTML = `<span>${i ? "Rear" : "Front"} Winch</span>`;
    button.setAttribute("aria-label", `${i ? "Rear" : "Front"} Winch`);
    button.onpointerdown = (e) => e.preventDefault();
    button.onclick = () => {
      selected = i;
      elapsed = 1;
      hideHighlight();
      refresh();
    };
    layer.append(button);
    return button;
  });
  const dots = Array.from({ length: 48 }, () => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "winch-marker winch-anchor";
    button.hidden = true;
    const slot = { button, anchor: undefined as Anchor | undefined };
    button.onpointerenter = () => {
      if (slot.anchor) {
        mouseKnown = false;
        highlight(slot.anchor);
      }
    };
    button.onpointerleave = hideHighlight;
    button.onclick = () => {
      if (slot.anchor) attach(slot.anchor);
    };
    button.onpointerdown = (e) => e.preventDefault();
    layer.append(button);
    return slot;
  });
  function visible(v: AnchorVisual) {
    return (
      v.object.visible &&
      (!(v.object instanceof T.InstancedMesh) || v.instance < v.object.count)
    );
  }
  function worldMatrix(v: AnchorVisual) {
    if (v.object instanceof T.InstancedMesh) {
      v.object.getMatrixAt(v.instance, instanceMatrix);
      return matrix.multiplyMatrices(v.object.matrixWorld, instanceMatrix);
    }
    return matrix.copy(v.object.matrixWorld);
  }
  function sourceMaterial(v: AnchorVisual) {
    return (
      Array.isArray(v.object.material)
        ? v.object.material[0]
        : v.object.material
    ) as T.MeshStandardMaterial;
  }
  function treeShift(anchor: Anchor, transform: T.Matrix4) {
    if (anchor.name !== "Tree") return 0;
    const phase =
      transform.elements[12] * 0.717 + transform.elements[14] * 0.913;
    return phase - Math.floor(phase) >= 0.5 ? 0.5 : 0;
  }
  function opaque(anchor: Anchor, v: AnchorVisual, hit: T.Intersection) {
    const material = sourceMaterial(v),
      texture = material.map;
    if (!texture || !material.alphaTest || !hit.uv) return true;
    let mask = alphaCache.get(texture);
    if (!mask) {
      const image = document.createElement("canvas");
      image.width = image.height = 128;
      const context = image.getContext("2d", { willReadFrequently: true })!;
      try {
        context.drawImage(texture.image, 0, 0, 128, 128);
        mask = {
          data: context.getImageData(0, 0, 128, 128).data,
          width: 128,
          height: 128,
        };
        alphaCache.set(texture, mask);
      } catch {
        return true;
      }
    }
    const u = hit.uv.x + treeShift(anchor, matrix),
      vCoord = texture.flipY ? 1 - hit.uv.y : hit.uv.y;
    const x = Math.min(127, Math.max(0, Math.floor(u * 128))),
      y = Math.min(127, Math.max(0, Math.floor(vCoord * 128)));
    return mask.data[(y * 128 + x) * 4 + 3] >= material.alphaTest * 255;
  }
  function cameraClear(anchor: Anchor) {
    sample.subVectors(anchor.point, camera.position);
    const distance = sample.length();
    sample.multiplyScalar(1 / Math.max(distance, 0.001));
    Object.assign(physicsRay.origin, camera.position);
    Object.assign(physicsRay.dir, sample);
    return !d.world.castRay(
      physicsRay,
      Math.max(0, distance - anchor.radius - 0.15),
      true,
      undefined,
      undefined,
      undefined,
      d.body,
    );
  }
  function updateCanvasRect() {
    const rect = canvas.getBoundingClientRect();
    canvasRect.left = rect.left;
    canvasRect.top = rect.top;
    canvasRect.width = rect.width || canvas.clientWidth;
    canvasRect.height = rect.height || canvas.clientHeight;
  }
  function position(element: HTMLElement, world: T.Vector3) {
    projected.copy(world).project(camera);
    const visible =
      projected.z >= -1 &&
      projected.z <= 1 &&
      Math.abs(projected.x) < 1 &&
      Math.abs(projected.y) < 1;
    element.hidden = !visible;
    if (visible) {
      element.style.left = `${canvasRect.left + (projected.x * 0.5 + 0.5) * canvasRect.width}px`;
      element.style.top = `${canvasRect.top + (-projected.y * 0.5 + 0.5) * canvasRect.height}px`;
    }
    return visible;
  }
  function cableOrigin(index: number, out: T.Vector3) {
    const sign = index ? 1 : -1;
    return out
      .copy(d.winches.cables[index].mount)
      .setY(d.winches.cables[index].mount.y - 0.006)
      .setZ(d.winches.cables[index].mount.z + sign * 0.01)
      .applyQuaternion(car.quaternion)
      .add(car.position);
  }
  function hideHighlight() {
    hovered = undefined;
    tooltip.hidden = true;
    for (const mesh of overlays) mesh.visible = false;
  }
  function highlight(anchor: Anchor) {
    hovered = anchor;
    const valid = d.winches.valid(selected, anchor);
    overlayMaterial.color.setHex(valid ? 0x50e68a : 0xf05e5e);
    const distance = d.winches.mount(selected, mount).distanceTo(anchor.point);
    tooltip.textContent = `${distance.toFixed(1)} m${!valid && distance <= winchRange ? " - blocked" : ""}`;
    tooltip.dataset.valid = String(valid);
    position(tooltip, anchor.point);
    let index = 0;
    for (const visual of anchor.visuals) {
      if (!visible(visual) || index >= overlays.length) continue;
      const source = sourceMaterial(visual);
      if (overlayMaterial.map !== source.map) {
        overlayMaterial.map = source.map ?? null;
        overlayMaterial.needsUpdate = true;
      }
      overlayMaterial.alphaTest = source.alphaTest || 0;
      leafShift.value = treeShift(anchor, worldMatrix(visual));
      const overlay = overlays[index++];
      overlay.geometry = visual.object.geometry;
      overlay.matrix.copy(matrix);
      overlay.matrixWorld.copy(matrix);
      overlay.visible = true;
    }
    while (index < overlays.length) overlays[index++].visible = false;
  }
  function close() {
    opened = false;
    selected = -1;
    layer.hidden = true;
    mouseKnown = false;
    hideHighlight();
    syncStatus();
    cursor();
    canvas.focus({ preventScroll: true });
  }
  function attach(anchor: Anchor) {
    if (d.winches.attach(selected, anchor)) close();
    else highlight(anchor);
  }
  function refresh() {
    if (!opened || selected < 0) {
      for (const slot of dots) slot.button.hidden = true;
      return;
    }
    d.winches.mount(selected, mount);
    d.winches.nearby(mount, 18, candidates);
    candidates.sort(
      (a, b) =>
        a.point.distanceToSquared(mount) - b.point.distanceToSquared(mount),
    );
    candidates.length = Math.min(candidates.length, 64);
    let index = 0;
    for (const anchor of candidates) {
      if (index >= dots.length) break;
      if (!anchor.visuals.some(visible) || !cameraClear(anchor)) continue;
      const slot = dots[index++];
      slot.anchor = anchor;
      slot.button.setAttribute("aria-label", anchor.name);
      position(slot.button, anchor.point);
    }
    while (index < dots.length) {
      dots[index].button.hidden = true;
      dots[index++].anchor = undefined;
    }
    if (hovered && !candidates.includes(hovered)) hideHighlight();
  }
  function pickClear(distance: number, radius: number) {
    Object.assign(physicsRay.origin, raycaster.ray.origin);
    Object.assign(physicsRay.dir, raycaster.ray.direction);
    return !d.world.castRay(
      physicsRay,
      Math.max(0, distance - radius - 0.15),
      true,
      undefined,
      undefined,
      undefined,
      d.body,
    );
  }
  function pick() {
    if (!opened || selected < 0) return;
    raycaster.setFromCamera(mouse, camera);
    let nearest = Infinity,
      found: Anchor | undefined;
    for (const anchor of candidates) {
      for (const visual of anchor.visuals) {
        if (!visible(visual)) continue;
        proxy.geometry = visual.object.geometry;
        proxy.matrixWorld.copy(worldMatrix(visual));
        intersections.length = 0;
        raycaster.intersectObject(proxy, false, intersections);
        for (const hit of intersections)
          if (
            hit.distance < nearest &&
            opaque(anchor, visual, hit) &&
            pickClear(hit.distance, anchor.radius)
          ) {
            found = anchor;
            nearest = hit.distance;
            break;
          }
      }
    }
    if (found) highlight(found);
    else hideHighlight();
  }
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (!opened || e.buttons) {
        mouseKnown = false;
        hideHighlight();
        return;
      }
      const rect = canvas.getBoundingClientRect();
      mouse.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((e.clientY - rect.top) / rect.height) * 2,
      );
      mouseKnown = true;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointerleave",
    () => {
      mouseKnown = false;
      hideHighlight();
    },
    { signal },
  );
  canvas.addEventListener(
    "click",
    (e) => {
      if (opened && selected >= 0 && e.button === 0) {
        const rect = canvas.getBoundingClientRect();
        mouse.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          1 - ((e.clientY - rect.top) / rect.height) * 2,
        );
        pick();
        if (hovered) attach(hovered);
      }
    },
    { signal },
  );
  let statusKey = "";
  let lastMode = 0;
  function syncStatus() {
    const active = d.winches.active;
    const mode = active >= 0 && !opened ? d.winches.cables[active].mode : 0;
    status.hidden = !opened && active < 0;
    const key = opened
      ? selected < 0
        ? "select-mount"
        : "select-anchor"
      : active >= 0
        ? `connected-${active}`
        : "";
    if (key !== statusKey) {
      statusKey = key;
      const connected = !opened && active >= 0;
      status.dataset.state = connected ? "connected" : opened ? "selecting" : "";
      if (connected) {
        statusTitle.textContent = `${active ? "Rear" : "Front"} Winch`;
        statusHint.hidden = true;
        pullAction.hidden = false;
        payAction.hidden = false;
        detachAction.hidden = false;
        cancelAction.hidden = true;
      } else if (opened) {
        statusTitle.textContent = "Winch";
        statusHint.textContent =
          selected < 0
            ? "Choose Front Winch or Rear Winch · Right-drag to look"
            : "Click an anchor within 10 m · Right-drag to look";
        statusHint.hidden = false;
        pullAction.hidden = true;
        payAction.hidden = true;
        detachAction.hidden = true;
        cancelAction.hidden = false;
      }
    }
    if (mode !== lastMode) {
      lastMode = mode;
      pullAction.dataset.active = String(mode < 0);
      payAction.dataset.active = String(mode > 0);
    }
  }
  return {
    get open() {
      return opened;
    },
    toggle() {
      if (d.winches.active >= 0) {
        d.winches.reset();
        close();
        return;
      }
      if (opened) {
        close();
        return;
      }
      opened = true;
      selected = -1;
      layer.hidden = false;
      elapsed = 1;
      updateCanvasRect();
      hideHighlight();
      refresh();
      syncStatus();
      cursor();
    },
    close,
    update(dt: number) {
      syncStatus();
      if (opened) {
        updateCanvasRect();
        for (let i = 0; i < 2; i++) {
          mounts[i].hidden = selected >= 0;
          if (selected < 0) {
            cableOrigin(i, point);
            position(mounts[i], point);
          }
        }
        elapsed += dt;
        if (elapsed >= 0.12) {
          elapsed = 0;
          refresh();
        } else if (selected >= 0) {
          // Re-project every frame so markers stay locked to world anchors during camera rotation.
          for (const slot of dots) {
            if (slot.anchor) position(slot.button, slot.anchor.point);
          }
        }
        if (mouseKnown) pick();
        else if (hovered) {
          highlight(hovered);
        }
      }
      for (let i = 0; i < 2; i++) {
        const c = d.winches.cables[i],
          line = lines[i];
        line.visible = !!c.anchor;
        if (!c.anchor) continue;
        cableOrigin(i, point);
        const distance = point.distanceTo(c.anchor.point),
          tensionBlend = Math.max(0, Math.min(1, 1 - c.tension / 1200)),
          sag =
            Math.min(
              5,
              Math.sqrt(Math.max(0, c.length * c.length - distance * distance)) *
                0.43,
            ) * tensionBlend;
        const positions = line.geometry.attributes.position;
        cableFloor[0] = cableY[0] = point.y;
        cableFloor[CABLE_SEGMENTS] = cableY[CABLE_SEGMENTS] = c.anchor.point.y;
        physicsRay.dir.x = 0;
        physicsRay.dir.y = -1;
        physicsRay.dir.z = 0;
        for (let j = 1; j < CABLE_SEGMENTS; j++) {
          const t = j / CABLE_SEGMENTS;
          sample.lerpVectors(point, c.anchor.point, t);
          const rawY = sample.y - sag * 4 * t * (1 - t);
          const mudY = mudSurfaceAt?.(sample.x, sample.z);
          const baseY = mudY ?? surfaceGround(sample.x, sample.z);
          const rayTop = Math.max(rawY, baseY) + 0.9;
          physicsRay.origin.x = sample.x;
          physicsRay.origin.y = rayTop;
          physicsRay.origin.z = sample.z;
          const hit = d.world.castRay(
            physicsRay,
            rayTop - baseY + 1.5,
            true,
            undefined,
            undefined,
            undefined,
            d.body,
          );
          const hitY =
            hit && hit.timeOfImpact > 0.001
              ? rayTop - hit.timeOfImpact
              : -Infinity;
          const floorY = Math.max(baseY, hitY) + CABLE_CLEARANCE;
          cableFloor[j] = floorY;
          cableY[j] = Math.max(rawY, floorY);
        }
        // Single floor-clamped smoothing pass drapes slack cable smoothly across rocks/ruts.
        for (let j = 1; j < CABLE_SEGMENTS; j++) {
          const smoothY =
            (cableY[j - 1] + cableY[j] * 2 + cableY[j + 1]) * 0.25;
          cableY[j] = Math.max(cableFloor[j], smoothY);
        }
        for (let j = 0; j <= CABLE_SEGMENTS; j++) {
          const t = j / CABLE_SEGMENTS;
          sample.lerpVectors(point, c.anchor.point, t);
          positions.setXYZ(j, sample.x, cableY[j], sample.z);
        }
        positions.needsUpdate = true;
        line.material.color.setHex(
          c.tension > 38000 ? 0xef4444 : c.tension > 500 ? 0xe8b754 : 0xa9b3bc,
        );
      }
    },
    dispose() {
      status.remove();
      layer.remove();
      for (const mesh of overlays) scene.remove(mesh);
      for (const line of lines) {
        scene.remove(line);
        line.geometry.dispose();
        line.material.dispose();
      }
      for (const hook of hooks) car.remove(hook);
      emptyGeometry.dispose();
      pickMaterial.dispose();
      overlayMaterial.dispose();
      plateGeo.dispose();
      lipGeo.dispose();
      lugGeo.dispose();
      pinGeo.dispose();
      eyeGeo.dispose();
      latchGeo.dispose();
      for (const g of hookGeos) g.dispose();
      hookSteel.dispose();
      fairleadMat.dispose();
    },
  };
}
