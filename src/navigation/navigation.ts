import { selectedMap, inMap, accessible, routeEnabled } from "../world/expeditions.ts";
import type { RouteProgress } from "../world/checkpoints";
import { bends, pass, region } from "../world/valley.ts";
import { trials } from "../world/trials";
import { Guide, distanceXZ, junctions } from "./gps.ts";
import { trails, bridges, highlandSummit } from "../world/network.ts";
import { size, half, projection, type Point } from "./atlas";
import { clamp, stream, mudZones, rockZones } from "../world/map";
import { spawn, type Drive } from "../vehicle/drive";
import {
  createElement,
  LocateFixed,
  Maximize,
  Trash2,
  X,
  MapPin,
} from "lucide";
import "./navigation.css";
const landmarks: [number, number, string][] = [
  [-280, -410, "HIGHLAND PASS ENTRANCE"],
  [170, -960, "HIGHLAND VIEWPOINT"],
  [-247, -351, "▲ CROWN SUMMIT"],
  [-305, 199, "LOG CAMP"],
  [278, 263, "TEST YARD"],
  [-318, -102, "QUARRY"],
  [324, -289, "LOOKOUT"],
  [-105, 50, "SWAMP"],
  [0, -320, "NORTH GATE"],
];
const distance = (m: number) =>
  m >= 1000 ? (m / 1000).toFixed(2) + " km" : Math.round(m) + " m";
export function navigation(
  hud: HTMLElement,
  base: HTMLCanvasElement,
  d: Drive,
  close: () => void,
  signal: AbortSignal,
  notify: (message: string) => void,
  teleport?: (point: Point) => Promise<void>,
  progress?: RouteProgress,
) {
  const guide = new Guide();
  const mini = document.createElement("div");
  mini.className = "mini";
  mini.innerHTML = "<canvas></canvas><b>N</b><div><kbd>TAB</kbd> MAP</div>";
  hud.prepend(mini);
  const range = document.createElement("div");
  range.className = "way";
  range.append(createElement(MapPin), document.createElement("b"));
  hud.append(range);
  const panel = document.createElement("div");
  panel.id = "atlas";
  panel.hidden = true;
  panel.innerHTML = `<section><small>TRAILFORGE &nbsp; / &nbsp; NAVIGATION</small><h2>Ember Range</h2>
 <p id="altitude"></p>
 <div class="key"><i>▲</i>Vehicle<i>◆</i>Waypoint<i>⚑</i>Start<i></i>Main road<i></i>Stream<i></i>Trail<i></i>Difficult<i></i>Extreme<i></i>Bridge<i></i>GPS<i>⚑</i>Timed start</div>
 <p id="destination"></p>
 <div id="mapActions"></div>
 <p>Click to set a waypoint<br>Scroll to zoom · Drag to pan<br>Tab or Esc to close</p></section>
 <div class="chart"><canvas></canvas><b>N</b><div class="scaleBar"></div></div>`;
  document.body.append(panel);
  const get = (id: string) => panel.querySelector<HTMLElement>(id)!;
  const action = (text: string, icon: typeof X, click: () => void) => {
    const btn = document.createElement("button");
    btn.append(createElement(icon), text);
    btn.onclick = click;
    get("#mapActions").append(btn);
    return btn;
  };
  const destinations = document.createElement("select");
  destinations.setAttribute("aria-label", "Navigate to landmark");
  const stops = [...landmarks.filter(p => accessible(p[0],p[1],8)), ...(progress?.points.map(p => [p.x,p.z,"CHECKPOINT ? "+p.name] as [number,number,string]) ?? [])];
  panel.querySelector("h2")!.textContent = selectedMap?.name ?? "Ember Range";
  destinations.add(new Option("Choose destination", ""));
  stops.forEach((a, i) => destinations.add(new Option(a[2], String(i))));
  get("#mapActions").prepend(destinations);
  destinations.onchange = () => {
    if (!destinations.value) return;
    const [x, z] = stops[Number(destinations.value)];
    waypoint = { x, z };
    guide.set(d.position, waypoint);
    destinations.value = "";
    draw(true);
  };
  // Dynamically compute playable world bounds from all routes & terrain zones
  // so future map expansions automatically frame tightly without empty void.
  const pad = selectedMap ? 0 : 34;
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  const include = (x: number, z: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  };
  for (const t of trails) for (const p of t.points) include(p.x, p.z);
  for (const z of mudZones) {
    include(z.x - z.rx, z.z - z.rz);
    include(z.x + z.rx, z.z + z.rz);
  }
  for (const z of rockZones) {
    include(z.x - z.rx, z.z - z.rz);
    include(z.x + z.rx, z.z + z.rz);
  }
  include(highlandSummit.x - 24, highlandSummit.z - 22);
  include(highlandSummit.x + 24, highlandSummit.z + 22);
  include(spawn.x, spawn.z);
  if(selectedMap) [minX,maxX,minZ,maxZ] = selectedMap.bounds;
  const bounds = {
    minX: minX - pad,
    maxX: maxX + pad,
    minZ: minZ - pad,
    maxZ: maxZ + pad,
    cx: (minX + maxX) * 0.5,
    cz: (minZ + maxZ) * 0.5,
    w: maxX - minX + pad * 2,
    h: maxZ - minZ + pad * 2,
  };
  const full = panel.querySelector("canvas")!,
    small = mini.querySelector("canvas")!;
  let waypoint: Point | undefined,
    center = { x: bounds.cx, z: bounds.cz },
    zoom = 1,
    drag:
      | { id: number; x: number; y: number; origin: Point; moved: boolean }
      | undefined;
  const reset = () => {
    center = { x: bounds.cx, z: bounds.cz };
    zoom = 1;
    draw(true);
  };
  action("Center vehicle", LocateFixed, () => {
    zoom = Math.max(zoom, 4);
    center = { x: d.position.x, z: d.position.z };
    draw(true);
  });
  action("Fit world", Maximize, reset);
  const remove = action("Clear waypoint", Trash2, () => {
    waypoint = undefined;
    guide.set(d.position, undefined);
    draw(true);
  });
  action("Close map", X, close);
  let godMode = false;
  if (import.meta.env.DEV && teleport) {
    const toggle = action("God Mode: OFF", LocateFixed, () => {
      godMode = !godMode;
      toggle.textContent = godMode ? "God Mode: ON" : "God Mode: OFF";
      toggle.setAttribute("aria-pressed", String(godMode));
      toggle.title = godMode ? "Click the map to teleport; drag to pan" : "Development-only vehicle teleportation";
      draw(true);
    });
    toggle.setAttribute("aria-pressed", "false");
  }
  function dimensions() {
    const width = full.clientWidth,
      height = full.clientHeight,
      scale =
        Math.min((width * 0.94) / bounds.w, (height * 0.94) / bounds.h) * zoom;
    return {
      ...projection(center, width, height, scale),
      scale,
      width,
      height,
    };
  }
  const arrow = new Path2D("M0 -12 L9 10 L0 6 L-9 10 Z");
  function draw(big: boolean) {
    const canvas = big ? full : small;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const pixels = Math.min(2, Math.max(1.5, devicePixelRatio));
    if (
      canvas.width !== Math.round(w * pixels) ||
      canvas.height !== Math.round(h * pixels)
    ) {
      canvas.width = Math.round(w * pixels);
      canvas.height = Math.round(h * pixels);
    }
    const c = canvas.getContext("2d")!,
      scale = big ? dimensions().scale : w / 156;
    c.setTransform(pixels, 0, 0, pixels, 0, 0);
    c.clearRect(0, 0, w, h);
    const { screen } = projection(big ? center : d.position, w, h, scale);
    const [x, y] = screen({ x: -half, z: -half });
    c.drawImage(base, x, y, scale * size, scale * size);
    const unit = clamp(innerHeight / 900, 0.85, 2.2);
    const [px, py] = screen(d.position);
    const LABEL_COLOR = "#ffb84d";
    const placed: [number, number, number, number][] = [];
    const labelQueue: { text: string; p: Point; off: number; priority: number; size: number }[] = [];
    function queueLabel(t: string, p: Point, priority: number, off = 0, size = big ? 16 : 13) {
      if (!inMap(p.x, p.z)) return;
      labelQueue.push({ text: t, p, off, priority, size });
    }
    function flushLabels() {
      labelQueue.sort((a, b) => b.priority - a.priority);
      c.save();
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineJoin = "round";
      c.shadowColor = "rgba(0, 0, 0, 0.65)";
      c.shadowBlur = 3 * unit;
      c.shadowOffsetY = 1 * unit;
      for (const item of labelQueue) {
        const [a, b] = screen(item.p);
        const yPos = b + item.off;
        if (a < 8 || a > w - 8 || yPos < 8 || yPos > h - 8) continue;
        const fontSize = Math.round(item.size * unit);
        c.font = `700 ${fontSize}px "Barlow Condensed", sans-serif`;
        const rawW = c.measureText(item.text).width;
        const halfW = rawW * 0.5 + 7 * unit;
        const halfH = fontSize * 0.58 + 3 * unit;
        const drawX = clamp(a, halfW + 2, w - halfW - 2);
        const drawY = clamp(yPos, halfH + 2, h - halfH - 2);
        const box: [number, number, number, number] = [drawX - halfW, drawY - halfH, drawX + halfW, drawY + halfH];
        if (placed.some(([x0, y0, x1, y1]) => box[0] < x1 && box[2] > x0 && box[1] < y1 && box[3] > y0))
          continue;
        placed.push(box);
        c.lineWidth = Math.max(2.5, 3.6 * unit);
        c.strokeStyle = "rgba(10, 15, 12, 0.92)";
        c.strokeText(item.text, drawX, drawY);
        c.fillStyle = LABEL_COLOR;
        c.fillText(item.text, drawX, drawY);
      }
      c.restore();
    }

    const path = guide.path;
    if (waypoint && path) {
      c.save();
      c.lineJoin = c.lineCap = "round";
      c.beginPath();
      c.moveTo(...(screen(guide.cursor) as [number, number]));
      for (let i = guide.index + 1; i < path.steps.length; i++) {
        const [x, y] = screen(path.steps[i]);
        c.lineTo(x, y);
        if (!big && (x < -10 || x > w + 10 || y < -10 || y > h + 10)) break;
      }
      c.lineWidth = 7.4 * unit;
      c.strokeStyle = "#402208";
      c.stroke();
      c.lineWidth = 4.6 * unit;
      c.strokeStyle = "#ff991b";
      c.stroke();
      c.setLineDash([5 * unit, 4 * unit]);
      c.strokeStyle = "#fff0ab";
      c.lineWidth = 2.1 * unit;
      const dash = (a: Point, b: Point) => {
        const [x, y] = screen(a),
          [u, v] = screen(b);
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(u, v);
        c.stroke();
      };
      if (distanceXZ(guide.cursor, d.position) > 4)
        dash(d.position, guide.cursor);
      if (path.end.d > path.end.link.road.width) dash(path.end.p, waypoint);
      c.restore();
    }
    if (!big || zoom > 2.4)
      for (const trial of trials) {
        const [x, y] = screen(trial.gates[0]);
        if (x < 0 || y < 0 || x > w || y > h) continue;
        c.save();
        c.translate(x, y);
        c.scale(unit, unit);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(0, -16);
        c.lineTo(12, -12);
        c.lineTo(0, -7);
        c.strokeStyle = "#152321";
        c.lineWidth = 3;
        c.stroke();
        c.fillStyle = "#ffac35";
        c.fill();
        c.restore();
      }
    if (!big || zoom > 1.7)
      for (const j of junctions) {
        const [x, y] = screen(j);
        if (x < 0 || x > w || y < 0 || y > h) continue;
        c.fillStyle = "#263327";
        c.strokeStyle = "#ffe4b9";
        c.lineWidth = 1.5 * unit;
        c.beginPath();
        c.arc(x, y, (big ? 2.65 : 3.35) * unit, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      }
    if (!big) {
      for (const [x, z, t] of landmarks)
        if (Math.hypot(x - d.position.x, z - d.position.z) < 60)
          queueLabel(t.toUpperCase(), { x, z }, 10, -10 * unit, 13);
      flushLabels();
    }
    if (big) {
      // Show all meaningful landmarks & major waterbodies at default zoom with
      // collision avoidance; reveal secondary trails, creeks, and fords as zoom increases.
      for (const [x, z, t] of landmarks)
        queueLabel(t.toUpperCase(), { x, z }, 94, -10 * unit, zoom < 1.8 ? 14 : 16);
      for (const [wx, wz, t, prio] of [
        [152, 72, "MIRROR LAKE", 88],
        [-42, -155, "FERNWOOD POND", 85],
        [46, 141, "WILLOW LAKE", 85],
        [-105, 0, "RIVER CROSSING", 78],
        [134, -58, "ALDER RIVER", 68],
        [-136, -64, "PINE CREEK", 66],
        [-104, 78, "CEDAR FORK", 60],
        [122, 112, "MOSS CREEK", 56],
        [54, -68, "FERN BROOK", 56],
        [266, 260, "WATER TEST", 50],
      ] as const)
        if (zoom >= 1.8 || prio >= 78)
          queueLabel(t, { x: wx, z: wz }, prio, 0, zoom < 1.8 ? 13 : 14);
      if (zoom < 2.2) {
        queueLabel("HIGHLAND FOREST", { x: -160, z: 30 }, 72, 0, 15);
      }
      if (zoom >= 1.0) {
        for (const [id, fraction, prio] of [
          [0, 0.69, 62],
          [1, 0.71, 60],
          [2, 0.71, 60],
          [4, 0.5, 58],
          [6, 0.47, 58],
          [10, 0.5, 58],
          [13, 0.46, 58],
          [17, 0.57, 58],
          [23, 0.42, 86],
          [25, 0.5, 80],
          [26, 0.5, 80],
        ]) {
          const t = trails[id];
          if (!t || !routeEnabled(t.id) || (zoom < 1.6 && prio < 78)) continue;
          const p = t.points[Math.floor(t.points.length * fraction)];
          queueLabel(t.name.toUpperCase(), p, prio, -8 * unit, zoom < 1.8 ? 13 : 14);
        }
      }
      if (zoom >= 2.0) {
        for (const { x } of bridges)
          queueLabel(
            x === 0 ? "MAIN BRIDGE" : x < 0 ? "TIMBER BRIDGE" : "TRUSS BRIDGE",
            { x, z: 0 },
            65,
            -13 * unit,
            14,
          );
      }
      if (zoom >= 2.8) {
        for (const x of [-226, -105, 110, 210])
          queueLabel("FORD", { x, z: stream(x) }, 35, -12 * unit, 13);
        for (const trail of trails.slice(3)) {
          if (!routeEnabled(trail.id) || [4, 6, 10, 13, 17, 19, 20, 23, 25, 26].includes(trail.id)) continue;
          const p = trail.points[Math.floor(trail.points.length * 0.5)];
          queueLabel(trail.name.toUpperCase(), p, 25, -8 * unit, 13);
        }
      }
      const length =
        [500, 200, 100, 50, 25, 10, 5].find((m) => m * scale < w * 0.26) ?? 5;
      const bar = get(".scaleBar");
      bar.style.width = length * scale + "px";
      bar.textContent = length + " m";
      get("#altitude").textContent =
        "Elevation " +
        Math.round(d.position.y + 296) +
        " m  ·  10–20 m contours";
      remove.disabled = !waypoint;
      get("#destination").textContent = !waypoint
        ? "No waypoint selected"
        : !path
          ? "No connected route available"
          : distance(guide.remaining) +
            " by road" +
            (path.end.d > path.end.link.road.width
              ? " + " + distance(path.end.d) + " off-road · check terrain"
              : "") +
            (distanceXZ(d.position, guide.cursor) > 5 ? " · rejoin trail" : "");
    }
    for (const checkpoint of progress?.points ?? []) {
      const [x,y] = screen(checkpoint);
      c.fillStyle = progress!.visited.has(checkpoint.id) ? "#b6d78c" : "#e6b265";
      c.strokeStyle = "#17271d"; c.lineWidth = 2;
      c.beginPath(); c.arc(x,y,4.5*unit,0,Math.PI*2); c.fill(); c.stroke();
      if(big) queueLabel(String(checkpoint.id+1),checkpoint,45,-8*unit,13);
    }
    const [sx, sy] = screen(spawn);
    c.fillStyle = "#fff";
    c.strokeStyle = "#17271d";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(sx, sy + 6 * unit);
    c.lineTo(sx, sy - 10 * unit);
    c.lineTo(sx + 12 * unit, sy - 6 * unit);
    c.lineTo(sx, sy - 2 * unit);
    c.fill();
    c.stroke();
    if (big) {
      queueLabel("START", spawn, 95, 22 * unit, 15);
      flushLabels();
    }
    if (waypoint) {
      let [a, b] = screen(waypoint);
      const dist = Math.hypot(
        waypoint.x - d.position.x,
        waypoint.z - d.position.z,
      );
      if (!big) {
        const f = Math.max(1, Math.hypot(a - px, b - py) / (w * 0.32));
        a = px + (a - px) / f;
        b = py + (b - py) / f;
        const off = path && path.end.d > path.end.link.road.width;
        const readout = !path
          ? "No connected route available"
          : off && guide.remaining < 6
            ? distance(dist) + " · Off-road · check terrain"
            : distance(guide.remaining) +
              " · " +
              (distanceXZ(d.position, guide.cursor) > 6
                ? "Rejoin trail"
                : guide.turn()) +
              (off ? " + " + distance(path.end.d) + " off-road" : "");
        if (range.lastElementChild!.textContent !== readout)
          range.lastElementChild!.textContent = readout;
      }
      c.save();
      c.translate(a, b);
      c.rotate(Math.PI / 4);
      c.fillStyle = "#ff8b16";
      c.strokeStyle = "#fff";
      c.lineWidth = 2;
      c.fillRect(-7 * unit, -7 * unit, 14 * unit, 14 * unit);
      c.strokeRect(-7 * unit, -7 * unit, 14 * unit, 14 * unit);
      c.restore();
    }
    range.hidden = !waypoint;
    const q = d.rotation;
    c.save();
    c.translate(px, py);
    c.rotate(
      Math.atan2(-2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)),
    );
    c.scale(unit, unit);
    c.lineWidth = 4;
    c.strokeStyle = "#132220";
    c.stroke(arrow);
    c.fillStyle = "#fff";
    c.fill(arrow);
    c.restore();
  }
  function move(p: Point) {
    center = {
      x: clamp(p.x, bounds.minX, bounds.maxX),
      z: clamp(p.z, bounds.minZ, bounds.maxZ),
    };
    draw(true);
  }
  full.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const old = dimensions().point(e.offsetX, e.offsetY);
      zoom = clamp(zoom * Math.exp(-e.deltaY * 0.0017), 1, 30);
      if (zoom === 1) return reset();
      const now = dimensions().point(e.offsetX, e.offsetY);
      move({ x: center.x + old.x - now.x, z: center.z + old.z - now.z });
    },
    { signal, passive: false },
  );
  full.onpointerdown = (e) => {
    if (e.button !== 0) return;
    full.setPointerCapture(e.pointerId);
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      origin: center,
      moved: false,
    };
  };
  full.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (drag.moved) {
      const { scale } = dimensions();
      move({ x: drag.origin.x - dx / scale, z: drag.origin.z - dy / scale });
    }
  };
  full.onpointerup = async (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moved) {
      const rect = full.getBoundingClientRect();
      const p = dimensions().point(
        (e.clientX - rect.left) * full.clientWidth / rect.width,
        (e.clientY - rect.top) * full.clientHeight / rect.height,
      );
      if (import.meta.env.DEV && godMode && teleport) {
        drag = undefined;
        if (full.hasPointerCapture(e.pointerId)) full.releasePointerCapture(e.pointerId);
        panel.inert = true;
        get("#destination").textContent = "Preparing teleport...";
        try { await teleport(p); get("#destination").textContent = "No waypoint selected"; }
        catch (error) { get("#destination").textContent = error instanceof Error ? error.message : "Teleport failed"; }
        finally { panel.inert = false; }
        return;
      }
      if (
        accessible(p.x,p.z) &&
        p.x >= bounds.minX &&
        p.x <= bounds.maxX &&
        p.z >= bounds.minZ &&
        p.z <= bounds.maxZ
      ) {
        waypoint = p;
        guide.set(d.position, p);
        draw(true);
      }
    }
    drag = undefined;
  };
  full.onpointercancel = full.onlostpointercapture = () => {
    drag = undefined;
  };
  window.addEventListener("resize", () => draw(!panel.hidden), { signal });
  signal.addEventListener(
    "abort",
    () => {
      panel.remove();
      mini.remove();
      range.remove();
    },
    { once: true },
  );
  let prev = -Infinity,
    place = "",
    bend = 0;
  return {
    relocate(clear: boolean) {
      if (clear) waypoint = undefined;
      guide.set(d.position, waypoint);
      prev = -Infinity;
    },
    get open() {
      return !panel.hidden;
    },
    show() {
      panel.hidden = false;
      reset();
    },
    hide() {
      drag = undefined;
      panel.hidden = true;
      prev = -Infinity;
    },
    tick(now: number) {
      if (now - prev >= 32) {
        const area = region(d.position.z);
        if (area !== place) {
          if (place) notify("Entering " + area);
          place = area;
          bend = 0;
        }
        if (area === "Valley Pass") {
          const i =
            bends.findIndex((b) => distanceXZ(d.position, pass[b.mid]) < 52) +
            1;
          if (i && bend !== i) {
            notify("Hairpin bend  0" + i + " / 0" + bends.length);
            bend = i;
          }
        }
        const message = guide.update(d.position, now);
        if (message) {
          notify(message);
          waypoint = guide.goal;
        }
        draw(false);
        prev = now;
      }
    },
  };
}
