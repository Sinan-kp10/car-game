import * as T from "three";
import type { Drive } from "../vehicle/drive";
import type { Anchor } from "../vehicle/winch";
export function winchView(
  scene: T.Scene,
  car: T.Group,
  d: Drive,
  hud: HTMLElement,
  cursor: () => void,
) {
  const panel = document.createElement("section");
  panel.id = "winches";
  panel.innerHTML =
    '<button id="winch-toggle">Winches � B</button><div hidden><small>30 m cable � 42 kN each � Test Yard centre lane</small></div>';
  hud.append(panel);
  const content = panel.querySelector("div")!;
  let selected = -1,
    elapsed = 0;
  const lastSelectionPosition = new T.Vector3(Infinity, Infinity, Infinity);
  const list = document.createElement("div");
  list.className = "winch-anchors";
  const outputs: HTMLOutputElement[] = [];
  const lines = d.winches.cables.map((c) => {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.BufferAttribute(new Float32Array(17 * 3), 3).setUsage(
        T.DynamicDrawUsage,
      ),
    );
    const line = new T.Line(
      geometry,
      new T.LineBasicMaterial({ color: 0xe8b754 }),
    );
    line.frustumCulled = false;
    scene.add(line);
    const eye = new T.Mesh(
      new T.TorusGeometry(0.09, 0.025, 5, 10),
      new T.MeshStandardMaterial({
        color: 0xf59e0b,
        metalness: 0.8,
        roughness: 0.4,
      }),
    );
    eye.position.copy(c.mount);
    car.add(eye);
    return line;
  });
  const markerGeometry = new T.OctahedronGeometry(0.35);
  const markerMaterial = new T.MeshBasicMaterial({
    color: 0x77edab,
    depthTest: false,
  });
  const markers = Array.from({ length: 12 }, () => {
    const mesh = new T.Mesh(markerGeometry, markerMaterial);
    mesh.renderOrder = 20;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });
  function refresh() {
    list.replaceChildren();
    markers.forEach((m) => (m.visible = false));
    if (selected < 0 || content.hidden) return;
    lastSelectionPosition.copy(d.position);
    const index = selected;
    const nearby = d.winches.anchors.filter(
      (a) =>
        a.point.distanceToSquared(d.position) < 34 * 34 &&
        d.winches.valid(index, a),
    );
    nearby.sort(
      (a, b) =>
        a.point.distanceToSquared(d.position) -
        b.point.distanceToSquared(d.position),
    );
    list.textContent = nearby.length
      ? "Choose a highlighted anchor:"
      : "No clear, stable anchors within 30 m";
    nearby.slice(0, 12).forEach((a: Anchor, i) => {
      markers[i].position.copy(a.point);
      markers[i].visible = true;
      const button = document.createElement("button");
      button.textContent = `${a.name} � ${a.point.distanceTo(d.position).toFixed(0)} m`;
      button.onpointerenter = () => markers[i].scale.setScalar(1.8);
      button.onpointerleave = () => markers[i].scale.setScalar(1);
      button.onclick = () => {
        if (d.winches.attach(index, a)) selected = -1;
        refresh();
      };
      list.append(button);
    });
  }
  for (let i = 0; i < 2; i++) {
    const row = document.createElement("section");
    const output = document.createElement("output");
    outputs.push(output);
    row.append(output);
    for (const [name, mode] of [
      ["Attach", 2],
      ["Pull in", -1],
      ["Pay out", 1],
      ["Stop", 0],
      ["Detach", 3],
    ] as const) {
      const button = document.createElement("button");
      button.textContent = name;
      button.onclick = () => {
        if (mode === 2) {
          selected = selected === i ? -1 : i;
          refresh();
        } else if (mode === 3) {
          d.winches.detach(i);
          selected = -1;
          refresh();
        } else d.winches.cables[i].mode = mode;
        button.blur();
      };
      row.append(button);
    }
    content.append(row);
  }
  content.append(list);
  function toggle() {
    content.hidden = !content.hidden;
    selected = -1;
    refresh();
    cursor();
  }
  panel.querySelector("button")!.onclick = toggle;
  const point = new T.Vector3(),
    sample = new T.Vector3();
  return {
    get open() {
      return !content.hidden;
    },
    toggle,
    close() {
      content.hidden = true;
      selected = -1;
      refresh();
      cursor();
    },
    update(dt: number) {
      elapsed += dt;
      const updateText = elapsed > 0.15;
      if (updateText) {
        elapsed = 0;
        if (
          selected >= 0 &&
          lastSelectionPosition.distanceToSquared(d.position) > 0.25
        )
          refresh();
      }
      if (updateText && content.hidden)
        panel.querySelector("button")!.textContent =
          "Winches ? B | " +
          d.winches.cables
            .map(
              (c, i) =>
                `${i ? "R" : "F"}: ${c.anchor ? `${c.length.toFixed(1)}m ${(c.tension / 1000).toFixed(0)}kN` : c.status}`,
            )
            .join(" ? ");
      else if (!content.hidden)
        panel.querySelector("button")!.textContent = "Winches ? B ? Close";
      d.winches.cables.forEach((c, i) => {
        if (updateText)
          outputs[i].textContent =
            `${i ? "Rear" : "Front"} � ${c.status}${c.anchor ? ` � ${c.length.toFixed(1)} m � ${(c.tension / 1000).toFixed(1)} kN` : ""}`;
        const line = lines[i];
        line.visible = !!c.anchor;
        if (!c.anchor) return;
        point.copy(c.mount).applyQuaternion(car.quaternion).add(car.position);
        const distance = point.distanceTo(c.anchor.point);
        const sag = Math.min(
          5,
          Math.sqrt(Math.max(0, c.length * c.length - distance * distance)) *
            0.43,
        );
        const positions = line.geometry.attributes.position;
        for (let j = 0; j <= 16; j++) {
          const t = j / 16;
          sample.lerpVectors(point, c.anchor.point, t);
          sample.y -= sag * 4 * t * (1 - t);
          positions.setXYZ(j, sample.x, sample.y, sample.z);
        }
        positions.needsUpdate = true;
        line.material.color.setHex(
          c.tension > 38000 ? 0xef4444 : c.tension > 500 ? 0xe8b754 : 0xa9b3bc,
        );
      });
    },
    dispose() {
      panel.remove();
    },
  };
}
