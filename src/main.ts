import { routeMaps, selectMap, selectedMap, accessible } from "./world/expeditions.ts";
import { mudMaps, loadMudMaps } from "./world/mud";
import { envPbrMaps, loadEnvPbrMaps } from "./rendering/surfaces";
import { vegetationAssets } from "./rendering/vegetation";
import { AdaptiveQuality, initialQuality } from "./rendering/quality";
import { loadWasmCore } from "./wasm/core";
import { challenges } from "./world/trials";
import { controls as bind } from "./input/bindings";
import { createDrivingControls, controlsMarkup } from "./ui/controls";
import { createShifter } from "./ui/shifter";
import { createHud } from "./ui/hud";
import "./ui/style.css";
import "./ui/hud.css";
import R from "@dimforge/rapier3d-compat";
import {
  createElement,
  Play,
  Settings,
  Gamepad2,
  Info,
  MapPin,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  ChevronsRight,
  RotateCcw,
  RefreshCw,
  LogOut,
  ArrowLeft,
  Check,
} from "lucide";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { Drive, dt } from "./vehicle/drive";
import { view } from "./rendering/view";
import { AudioBus } from "./audio/audio";
import { clamp } from "./world/map";
import { navigation } from "./navigation/navigation";
const lifetime = new AbortController(),
  { signal } = lifetime;
let map: ReturnType<typeof navigation>;
let pointer: number | undefined;
function endDrag() {
  const canvas = renderer?.domElement,
    id = pointer;
  pointer = undefined;
  if (game) game.state.dragging = false;
  if (id !== undefined && canvas?.hasPointerCapture(id))
    canvas.releasePointerCapture(id);
}
function input(canvas: HTMLCanvasElement) {
  canvas.tabIndex = -1;
  // Chrome can dispatch contextmenu to the window after capture ends outside the viewport.
  let released = -Infinity;
  window.addEventListener(
    "contextmenu",
    (e) => {
      if (
        playing &&
        (pointer !== undefined || performance.now() - released < 300)
      )
        e.preventDefault();
    },
    { signal, capture: true },
  );
  canvas.addEventListener(
    "pointerup",
    (e) => {
      if (e.button === 2 && pointer === e.pointerId)
        released = performance.now();
    },
    { signal },
  );
  canvas.addEventListener(
    "contextmenu",
    (e) => {
      if (playing) e.preventDefault();
    },
    { signal },
  );
  let skipCamDelta = false;
  document.addEventListener(
    "pointerlockchange",
    () => {
      skipCamDelta = true;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (
        !playing ||
        (game?.winches.open && e.button === 0) ||
        d.selecting ||
        ![0, 2].includes(e.button) ||
        pointer !== undefined
      )
        return;
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      const canLock =
        !document.pointerLockElement &&
        !game?.winches.open &&
        modal.hidden &&
        !map?.open &&
        document.getElementById("driving-controls-panel")?.hidden !== false;
      if (canLock) {
        try {
          Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
        } catch {}
      } else if (!document.pointerLockElement) {
        canvas.setPointerCapture(e.pointerId);
      }
      pointer = e.pointerId;
      game.state.dragging = true;
    },
    { signal },
  );
  // Listen on window during pointer lock because some browsers dispatch locked pointermove on document/window.
  window.addEventListener(
    "pointermove",
    (e) => {
      if (!playing || d.selecting) return;
      const locked = document.pointerLockElement === canvas;
      if (locked ? !(e.buttons & 3) && !game.state.dragging : e.pointerId !== pointer)
        return;
      if (!(e.buttons & 3)) return endDrag();
      if (skipCamDelta) {
        skipCamDelta = false;
        return;
      }
      const s = game.state,
        f = 0.001 + prefs.sensitivity * 0.000078;
      s.last = performance.now();
      if (s.mode) {
        s.orbit = clamp(s.orbit - e.movementX * f, -1.64, 1.64);
        s.pitch = clamp(s.pitch + e.movementY * f, -0.56, 1.32);
        return;
      }
      s.orbit -= e.movementX * f;
      s.pitch = clamp(s.pitch + e.movementY * f, -0.13, 1.14);
    },
    { signal },
  );
  for (const event of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const)
    window.addEventListener(
      event,
      (e) => {
        // Requesting pointer lock revokes pointer capture; never cancel an active drag during lock.
        if (event === "lostpointercapture" && document.pointerLockElement === canvas)
          return;
        if (
          pointer !== undefined &&
          (e.pointerId === pointer ||
            (event === "pointerup" && document.pointerLockElement === canvas))
        )
          endDrag();
      },
      { signal },
    );
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (playing) {
        e.preventDefault();
        if (!d.selecting && !game.state.mode)
          game.state.zoom = clamp(
            game.state.zoom + e.deltaY * 0.001,
            0.74,
            1.75,
          );
      }
    },
    { signal, passive: false },
  );
}
let teleporting = false;
function toggleMap(force = false) {
  if (!force && import.meta.env.DEV && teleporting) return;
  if (map.open) {
    map.hide();
    hud.hidden = false;
    playing = true;
    renderer.domElement.focus({ preventScroll: true });
    last = performance.now();
    fpsStart = frames = 0;
    animation = requestAnimationFrame(loop);
  } else if (playing) {
    endDrag();
    cancelAnimationFrame(animation);
    playing = false;
    audio.stop();
    clearInput();
    stats.hidden = hud.hidden = true;
    el("toast").textContent = "";
    map.show();
  }
  syncCursor();
}
function syncCursor() {
  const controlsOpen =
    document.getElementById("driving-controls-panel")?.hidden === false;
  const mapOpen =
    !!map?.open || document.getElementById("atlas")?.hidden === false;
  const hide =
    playing &&
    menu.hidden &&
    load.hidden &&
    modal.hidden &&
    !controlsOpen &&
    !game?.winches.open &&
    !mapOpen;
  if (!hide && document.pointerLockElement) document.exitPointerLock?.();
  document.body.classList.toggle("cursor-hidden", hide);
}
const el = (id: string) => document.getElementById(id)!;
const menu = el("menu"),
  load = el("load"),
  hud = el("hud"),
  modal = document.querySelector("aside")!,
  stats = el("fps");
const presets = ["Auto", "Low", "Medium", "High"],
  weather = ["Automatic", "Sunny", "Cloudy", "Rainy", "Foggy"];
const adaptiveQuality = new AdaptiveQuality(initialQuality(navigator.hardwareConcurrency, (navigator as Navigator & { deviceMemory?: number }).deviceMemory));
let autoQuality = adaptiveQuality.level;
let autoWeather = 0,
  weatherTimer = 45 + Math.random() * 45;
const dayCycleSeconds = 15 * 60;
const days = ["Auto", "Morning", "Noon", "Night"];
const dayClocks = [9 / 24, 6.85 / 24, 12.2 / 24, 0];
let dayClock = dayClocks[0];
function syncDay(dt = 0) {
  if (!game) return;
  if (prefs.day === 0) {
    dayClock = (dayClock + dt / dayCycleSeconds) % 1;
  } else {
    dayClock = dayClocks[prefs.day] ?? dayClocks[0];
  }
  game.state.day = prefs.day;
  game.state.clock = dayClock;
}
function syncWeather(dt = 0) {
  if (!game) return;
  if (prefs.weather === 0) {
    weatherTimer -= dt;
    if (weatherTimer <= 0) {
      autoWeather = (autoWeather + 1 + Math.floor(Math.random() * 3)) % 4;
      weatherTimer = 45 + Math.random() * 45;
    }
    game.state.weather = autoWeather;
  } else {
    game.state.weather = prefs.weather - 1;
  }
}
const defaults = {
  quality: 0,
  weather: 0,
  day: 0,
  master: 70,
  engine: 75,
  environment: 65,
  sensitivity: 50,
  manual: false,
  fps: false,
  muted: false,
};
const prefs = { ...defaults };
try {
  Object.assign(prefs, JSON.parse(localStorage.trailforge));
  // Migrate removed Ultra preset (4) safely to High (3).
  if (prefs.quality >= 4) prefs.quality = 3;
  else if (prefs.quality < 0) prefs.quality = 0;
  if (prefs.day === 5) prefs.day = 3;
  else if (prefs.day < 0 || prefs.day > 3) prefs.day = 0;
} catch {}
let game: ReturnType<typeof view>,
  d: Drive,
  renderer: T.WebGLRenderer,
  audio: AudioBus,
  playing = false,
  paused = false,
  busy = false;
const cluster = createHud(hud, notify);
const shifter = createShifter(hud, () => d, signal);
const trials = challenges(hud, notify);
const drivingControls = createDrivingControls(hud, syncCursor);
let run = new AbortController();
let outsideRoute = 0;
let sharedAssets: Promise<{earth:T.Texture; vegetation:ReturnType<typeof vegetationAssets>; vehicle:T.Object3D; hdr?:T.DataTexture; resources:Set<{dispose():void}>}> | undefined;

let timeout = 0;
const keys = new Set<string>();
const keyboardKeys = new Set<string>();
function syncHeld(code: string) {
  const held = keyboardKeys.has(code);
  if (held) keys.add(code);
  else keys.delete(code);
  if (code === bind.winchPull || code === bind.winchPay)
    d?.winches.operate(playing && keys.has(bind.winchPull) && !game?.winches.open, playing && keys.has(bind.winchPay) && !game?.winches.open);
  if (code === bind.horn)
    audio?.setHorn(held, prefs.engine * 0.01, !!game?.state.mode);
}
function clearInput() {
  d?.winches.stop();
  game?.winches.close();
  d?.endSelection(false);
  shifter.update();
  keys.clear();
  keyboardKeys.clear();
  audio?.setHorn(false);
}
function notify(msg: string) {
  const toast = el("toast");
  toast.textContent = msg;
  toast.getAnimations().forEach((a) => a.cancel());
  toast.animate(
    [
      { opacity: 0, translate: "0 5px" },
      { opacity: 1, translate: "0 0", offset: 0.09 },
      { opacity: 1, offset: 0.8 },
      { opacity: 0 },
    ],
    1750,
  );
  clearTimeout(timeout);
  timeout = window.setTimeout(() => (el("toast").textContent = ""), 1750);
}
function icons() {
  el("sound").replaceChildren(createElement(prefs.muted ? VolumeX : Volume2));
  el("full").replaceChildren(
    createElement(document.fullscreenElement ? Minimize : Maximize),
  );
  if (audio) audio.master.gain.value = prefs.muted ? 0 : prefs.master / 100;
}
function save(skipQuality = false) {
  try {
    localStorage.trailforge = JSON.stringify(prefs);
  } catch {
    notify("Storage unavailable");
  }
  icons();
  if (game) {
    syncWeather();
    syncDay();
    d.setManual(prefs.manual);
    if (!skipQuality) {
      const targetQ =
        prefs.quality === 0 ? autoQuality : Math.max(0, prefs.quality - 1);
      if (game.state.quality !== targetQ) game.quality(targetQ);
    }
  }
}
function fullscreen(on: boolean) {
  if (on !== !!document.fullscreenElement)
    (on
      ? document.documentElement.requestFullscreen()
      : document.exitFullscreen()
    ).catch(() => notify("Fullscreen unavailable"));
}
document.addEventListener("fullscreenchange", icons, { signal });
document.addEventListener(
  "click",
  () => {
    if (!audio) {
      audio = new AudioBus();
      icons();
    }
    audio.ctx.resume();
    audio.tone();
  },
  { capture: true, signal },
);
el("sound").onclick = () => {
  prefs.muted = !prefs.muted;
  save();
};
el("full").onclick = () => fullscreen(!document.fullscreenElement);
document.querySelector("#where i")!.replaceWith(createElement(MapPin));
function close() {
  modal.hidden = true;
  menu.inert = false;
  syncCursor();
}
function panel(title: string, body: string) {
  menu.inert = true;
  modal.hidden = false;
  syncCursor();
  modal.innerHTML =
    "<article><h2>" +
    title +
    "</h2>" +
    body +
    '<nav><button id="back">Back</button></nav></article>';
  el("back").onclick = close;
}
let applyingSettings = false;
function createStatusOverlay(titleText: string, subText: string, routeText?: string) {
  const overlay = document.createElement("div");
  overlay.className = "apply-overlay";
  overlay.setAttribute("role", "status");
  overlay.setAttribute("aria-live", "polite");
  overlay.innerHTML = `<div class="apply-card">
    <div class="apply-head">
      <span class="apply-spinner" aria-hidden="true"></span>
      <strong class="apply-title">${titleText}</strong>
    </div>
    <p class="apply-sub">${subText}</p>
    ${routeText ? `<div class="apply-route">${routeText}</div>` : ""}
    <div class="apply-track"><div class="apply-fill"></div></div>
  </div>`;
  document.body.append(overlay);
  const fill = overlay.querySelector<HTMLElement>(".apply-fill")!;
  return {
    progress(p: number) {
      fill.style.width = `${Math.max(4, Math.min(100, Math.round(p * 100)))}%`;
    },
    dismiss() {
      overlay.remove();
    },
    remove() {
      overlay.remove();
    },
  };
}
function settings() {
  const appliedFullscreen = !!document.fullscreenElement;
  const draft = { ...prefs, fullscreen: appliedFullscreen };
  panel("Settings", '<section id="fields"></section>');
  let applyBtn!: HTMLButtonElement;
  const hasChanges = () =>
    draft.fullscreen !== appliedFullscreen ||
    (Object.keys(prefs) as (keyof typeof prefs)[]).some(
      (k) => draft[k] !== prefs[k],
    );
  const syncApplyState = () => {
    if (applyBtn) applyBtn.disabled = applyingSettings || !hasChanges();
  };
  function field(name: keyof typeof draft, label: string, opts?: string[]) {
    const item = document.createElement("label"),
      v = draft[name];
    item.textContent = label;
    const input = document.createElement(opts ? "select" : "input");
    if (opts) {
      input.innerHTML = opts
        .map((o, i) => '<option value="' + i + '">' + o + "</option>")
        .join("");
      input.value = String(+v);
    } else if (input instanceof HTMLInputElement) {
      input.type = typeof v === "boolean" ? "checkbox" : "range";
      input.checked = !!v;
      input.value = String(v);
    }
    input.oninput = () => {
      Object.assign(draft, {
        [name]:
          typeof v === "boolean"
            ? opts
              ? !!+input.value
              : (input as HTMLInputElement).checked
            : +input.value,
      });
      syncApplyState();
    };
    item.append(input);
    el("fields").append(item);
  }
  function populate() {
    el("fields").replaceChildren();
    field("quality", "Graphics", presets);
    field("weather", "Weather", weather);
    field("master", "Master volume");
    field("engine", "Engine volume");
    field("environment", "Environment volume");
    field("fullscreen", "Fullscreen");
    field("fps", "Show FPS");
    field("sensitivity", "Camera sensitivity");
    field("manual", "Transmission", ["Automatic", "Manual"]);
    field("day", "Time of day", days);
  }
  populate();
  modal
    .querySelector("nav")!
    .insertAdjacentHTML(
      "beforeend",
      '<button id="reset">Reset to defaults</button><button class="primary" id="apply" disabled>Apply</button>',
    );
  applyBtn = el("apply") as HTMLButtonElement;
  syncApplyState();
  const setDisabled = (disabled: boolean) => {
    modal
      .querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>(
        "button, input, select",
      )
      .forEach((node) => {
        node.disabled = disabled;
      });
    if (!disabled) syncApplyState();
  };
  el("back").onclick = () => {
    if (!applyingSettings) close();
  };
  el("reset").onclick = () => {
    if (applyingSettings) return;
    Object.assign(draft, defaults, { fullscreen: false });
    populate();
    syncApplyState();
  };
  applyBtn.onclick = async () => {
    if (applyingSettings || !hasChanges()) return;
    const { fullscreen: on, ...rest } = draft;
    const prevPrefs = { ...prefs };
    const prevQ = game ? game.state.quality : Math.max(0, prevPrefs.quality - 1);
    const nextQ =
      rest.quality === 0 ? autoQuality : Math.max(0, Math.min(2, rest.quality - 1));
    const tierNames = ["Low", "Medium", "High"];
    const needsGraphicsSwitch = !!game && prevQ !== nextQ;
    const weatherChanged = rest.weather !== prevPrefs.weather;
    const dayChanged = rest.day !== prevPrefs.day;
    const fullscreenChanged = on !== appliedFullscreen;

    applyingSettings = true;
    setDisabled(true);
    const routeLabel = needsGraphicsSwitch
      ? `${prevPrefs.quality === 0 ? `Auto (${tierNames[prevQ]})` : tierNames[prevQ]} <span aria-hidden="true">&rarr;</span> ${rest.quality === 0 ? `Auto (${tierNames[nextQ]})` : tierNames[nextQ]}`
      : undefined;
    const overlay = createStatusOverlay(
      "Applying settings...",
      needsGraphicsSwitch ? "Updating graphics quality" : "Saving preferences",
      routeLabel,
    );
    try {
      // Yield one frame so the spinner renders before synchronous updates.
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      if (fullscreenChanged) fullscreen(on);
      Object.assign(prefs, rest);
      if (needsGraphicsSwitch) {
        await game.applyQuality(nextQ, (p) => overlay.progress(p));
      } else {
        overlay.progress(0.6);
      }
      if (game && weatherChanged) syncWeather(0);
      if (game && dayChanged) syncDay(0);
      save(needsGraphicsSwitch);
      overlay.progress(1);
      overlay.dismiss();
      // Return directly to the pause menu while keeping the game paused.
      close();
    } catch {
      Object.assign(prefs, prevPrefs);
      overlay.remove();
      notify("Could not apply settings");
    } finally {
      applyingSettings = false;
      setDisabled(false);
    }
  };
}
function controls() {
  panel("Controls", controlsMarkup());
}
function recover(full = false) {
  audio?.setHorn(false);
  if (full) {
    d.reset(true);
    trials.reset();
    game.restart();
  } else d.recover();
  map.relocate(full);
  acc = 0;
  Object.assign(game.state, { snap: true, pitch: 0.234, orbit: 0 });
  clearInput();
  notify(full ? "Drive restarted" : "VEHICLE RECOVERED");
}
function showMenu(pause: boolean) {
  endDrag();
  cancelAnimationFrame(animation);
  paused = pause;
  playing = false;
  syncCursor();
  audio?.stop();
  clearInput();
  stats.hidden = hud.hidden = true;
  el("toast").textContent = "";
  el("art").hidden = pause;
  menu.hidden = false;
  menu.classList.toggle("paused", pause);
  menu.querySelector(".brand")!.toggleAttribute("hidden", pause);
  el("items").innerHTML = pause ? "<h2>Paused</h2>" : "";
  function button(name: string, icon: typeof Play, fn: () => void) {
    const b = document.createElement("button");
    b.append(createElement(icon), name);
    if (name === "Play" || name === "Resume")
      b.append(createElement(ChevronsRight));
    b.onclick = fn;
    el("items").append(b);
  }
  menu.classList.remove("selecting-map");
  button(pause ? "Resume" : "Play", Play, pause ? start : showMapSelection);
  button("Settings", Settings, settings);
  button("Controls", Gamepad2, controls);
  if (pause) {
    button("Recover vehicle", RotateCcw, () => {
      recover();
      start();
    });
    button("Restart Map", RefreshCw, () => { void restartMap(true); });
    button("Return to Map Selection", LogOut, showMapSelection);
  } else
    button("About Game", Info, () =>
      panel(
        "TRAILFORGE",
        `<section class="about"><strong>OFF-ROAD DRIVING SIMULATOR</strong><p>TrailForge is an immersive off-road driving simulator built around exploration, realistic vehicle handling and challenging terrain. Navigate dense forests, conquer steep mountain trails, cross rivers and overcome demanding obstacles using different drivetrain configurations and driving techniques.</p><p>Every trail presents a different challenge. Choose your route, control your vehicle and explore the wilderness at your own pace.</p></section>`,
      ),
    );
}
function disposeRun() {
  cancelAnimationFrame(animation); playing = paused = false;
  audio?.stop(); clearInput(); run.abort();
  trials.reset(); game?.dispose(); d?.world.free();
  game = undefined!; d = undefined!; map = undefined!;
  hud.hidden = stats.hidden = true; outsideRoute = 0;
  syncCursor();
}
function showMapSelection() {
  if (busy) return;
  if (game) disposeRun();
  showMenu(false); menu.classList.add("selecting-map");
  menu.querySelector(".brand")!.setAttribute("hidden", "");
  const items = el("items");
  items.innerHTML = "";
  let chosen = selectedMap?.id ?? routeMaps[0].id;

  const header = document.createElement("header");
  header.className = "map-header";
  header.innerHTML = '<h2>Select Route</h2><p class="map-intro">Three landscapes built for free-roam exploration.</p>';

  const grid = document.createElement("div");
  grid.className = "map-grid";
  grid.setAttribute("role", "listbox");
  grid.setAttribute("aria-label", "Available maps");

  const startBtn = document.createElement("button");
  startBtn.className = "map-start primary";
  startBtn.type = "button";
  const updateSelection = (id: string) => {
    chosen = id;
    const route = routeMaps.find((r) => r.id === id) ?? routeMaps[0];
    for (const card of grid.querySelectorAll<HTMLButtonElement>(".map-card")) {
      const active = card.dataset.map === route.id;
      card.classList.toggle("selected", active);
      card.setAttribute("aria-selected", String(active));
    }
    startBtn.replaceChildren(createElement(Play), `Start ${route.name}`, createElement(ChevronsRight));
  };

  for (const route of routeMaps) {
    const card = document.createElement("button");
    card.className = "map-card";
    card.type = "button";
    card.dataset.map = route.id;
    card.setAttribute("role", "option");

    const thumb = document.createElement("div");
    thumb.className = "map-thumb";
    const img = document.createElement("img");
    img.src = `./assets/maps/${route.id}.webp`;
    img.alt = `${route.name} in-game preview`;
    img.loading = "lazy";
    img.decoding = "async";
    const badge = document.createElement("span");
    badge.className = "map-badge";
    badge.textContent = route.difficulty;
    const check = document.createElement("span");
    check.className = "map-check";
    check.setAttribute("aria-hidden", "true");
    check.append(createElement(Check));
    thumb.append(img, badge, check);

    const body = document.createElement("div");
    body.className = "map-body";
    const title = document.createElement("strong");
    title.textContent = route.name;
    const desc = document.createElement("p");
    desc.textContent = route.description;
    const tags = document.createElement("div");
    tags.className = "map-tags";
    for (const tag of route.tags) {
      const chip = document.createElement("span");
      chip.className = "map-tag";
      chip.textContent = tag;
      tags.append(chip);
    }
    body.append(title, desc, tags);
    card.append(thumb, body);

    card.onclick = () => updateSelection(route.id);
    card.ondblclick = () => {
      updateSelection(route.id);
      selectMap(route.id);
      void start();
    };
    grid.append(card);
  }

  const actions = document.createElement("div");
  actions.className = "map-actions";
  const back = document.createElement("button");
  back.className = "map-back";
  back.type = "button";
  back.append(createElement(ArrowLeft), "Back");
  back.onclick = () => showMenu(false);
  startBtn.onclick = () => {
    selectMap(chosen);
    void start();
  };
  actions.append(back, startBtn);

  items.append(header, grid, actions);
  updateSelection(chosen);
}
async function restartMap(full: boolean) {
  if (busy || !selectedMap || !game) return;
  busy = true; playing = false; cancelAnimationFrame(animation); clearInput(); audio?.stop();
  menu.inert = true; load.hidden = false; load.classList.remove("fade-out");
  try {
    const target = selectedMap.spawn;
    await game.prepareTeleport(new T.Vector3(target.x,0,target.z));
    d.safe = { x:target.x,z:target.z,yaw:target.yaw }; d.reset(full);
    d.parking = true; trials.reset(); game.restart(); map.relocate(full);
    for (let i=0;i<30;i++) d.tick(keys);
    d.body.setLinvel({x:0,y:0,z:0},true); d.body.setAngvel({x:0,y:0,z:0},true);
    d.prev.copy(d.position); d.oldQ.copy(d.rotation);
    game.state.snap = true; game.render(0,1); acc = 0; outsideRoute = 0;
    paused = true; busy = false; menu.inert = false; await start();
    notify(full ? "Map restarted · parking brake on" : "Returned to map start · parking brake on");
  } catch (error) {
    busy = false; menu.inert = false; load.hidden = true; showMenu(true);
    notify(error instanceof Error ? error.message : "Could not restart map");
  }
}
const frame = () => new Promise(requestAnimationFrame);
let shownProgress = 1;
function setProgress(pct: number) {
  const clamped = Math.max(shownProgress, Math.min(100, Math.round(pct)));
  shownProgress = clamped;
  const bar = load.querySelector("progress");
  const pctEl = load.querySelector(".load-pct");
  if (bar) bar.value = clamped;
  if (pctEl) pctEl.textContent = `${clamped}%`;
}
async function stage(pct: number) {
  setProgress(pct);
  await frame();
}
// Initial website loading: keep #boot visible until menu background, fonts, and UI are ready.
(async () => {
  const boot = document.getElementById("boot");
  if (!boot) return;
  const bar = boot.querySelector("progress");
  const status = boot.querySelector("div");
  const setBoot = (pct: number, msg: string) => {
    if (bar) bar.value = pct;
    if (status) status.textContent = `${msg} · ${pct}%`;
  };
  const preloadImage = (src: string) =>
    new Promise<void>((resolve) => {
      const img = new Image();
      img.onload = () => resolve();
      img.onerror = () => resolve();
      img.src = src;
    });
  try {
    setBoot(35, "Loading menu assets");
    await preloadImage("./assets/menu.png");
    setBoot(75, "Loading typography");
    await document.fonts.ready;
    setBoot(100, "Ready");
  } catch {
    setBoot(100, "Ready");
  }
  await frame();
  boot.classList.add("done");
  setTimeout(() => boot.remove(), 450);
})();
async function start() {
  if (busy || playing) return;
  busy = true;
  try {
    if (!game) {
      shownProgress = 1;
      menu.inert = true;
      load.classList.remove("fade-out");
      load.hidden = false;
      const bar = load.querySelector("progress");
      const pctEl = load.querySelector(".load-pct");
      if (bar) bar.value = 1;
      if (pctEl) pctEl.textContent = "1%";
      await frame();
      await stage(6);

      await R.init();
      run = new AbortController();
      if (!renderer) {
      const canvas = document.createElement("canvas");
      if (!canvas.getContext("webgl2", { antialias: true }))
        throw Error("WebGL 2 is required. Enable hardware acceleration.");
      renderer = new T.WebGLRenderer({ canvas, antialias: true });
      document.body.prepend(canvas);
      input(canvas);
      }
      await stage(14);
      sharedAssets ??= (async () => {

      const loader = new T.TextureLoader();
      const gltfLoader = new GLTFLoader();
      const rgbeLoader = new RGBELoader();
      let doneAssets = 0;
      const totalAssets = 8;
      const track = <V>(p: Promise<V>) =>
        p.then((v) => {
          doneAssets++;
          setProgress(14 + Math.round((doneAssets / totalAssets) * 28));
          return v;
        });
      const [earth, treeModel, grassModel, vehicleModel, hdrEnv] = await Promise.all([
        track(loader.loadAsync("./assets/earth.png")),
        track(gltfLoader.loadAsync("./models/tree/low_poly_forest_tree_pack.glb")),
        track(gltfLoader.loadAsync("./models/grass/cover.glb")),
        track(gltfLoader.loadAsync("./models/vehicles/player-vehicle.glb")),
        track(rgbeLoader.loadAsync("./assets/env/sky_1k.hdr").catch(() => undefined)),
        track(loadMudMaps()),
        track(loadEnvPbrMaps()),
        track(loadWasmCore()),
      ]);
      const vegetation = vegetationAssets(treeModel, grassModel);
      const resources = new Set<{dispose():void}>([earth, ...Object.values(mudMaps), ...Object.values(envPbrMaps), ...vegetation.trees.flat(), ...vegetation.cover, vegetation.treeMaterial, vegetation.grassMaterial]);
      for(const mat of [vegetation.treeMaterial,vegetation.grassMaterial]) if(mat.map) resources.add(mat.map);
      vehicleModel.scene.traverse(o => { if(o instanceof T.Mesh) { resources.add(o.geometry); for(const mat of Array.isArray(o.material)?o.material:[o.material]) { resources.add(mat); for(const v of Object.values(mat)) if(v instanceof T.Texture) resources.add(v); } } });
      if(hdrEnv) resources.add(hdrEnv);
      return {earth,vegetation,vehicle:vehicleModel.scene,hdr:hdrEnv,resources};
      })();
      const shared = await sharedAssets;
      await document.fonts.ready;
      await stage(46);

      d = new Drive();
      el("where").lastElementChild!.textContent = selectedMap!.name;
      await stage(58);

      // Dynamically import the panoramic valley module only for Highland Ascent.
      const panoramaMod =
        selectedMap?.id === "highland" ? await import("./world/panorama") : undefined;
      game = view(
        renderer,
        d,
        shared.earth,
        shared.vegetation,
        run.signal,
        shared.vehicle,
        shared.hdr,
        syncCursor,
        shared.resources,
        panoramaMod?.buildPanorama,
      );
      await stage(70);

      const devTeleport = import.meta.env.DEV
        ? await import("./dev/god-mode")
        : undefined;
      map = navigation(hud, game.base, d, toggleMap, run.signal, notify,
        import.meta.env.DEV ? async (point) => {
          if (teleporting) return;
          teleporting = true;
          const overlay = createStatusOverlay(
            "Preparing teleport...",
            "Loading terrain and collision data",
          );
          try {
            overlay.progress(0.2);
            await new Promise<void>((r) => requestAnimationFrame(() => r()));
            await devTeleport!.teleport(d, point.x, point.z, async target => {
              overlay.progress(0.5);
              await game.prepareTeleport!(target);
              if (signal.aborted) throw Error("Teleport cancelled");
            });
            overlay.progress(0.85);
            clearInput();
            acc = 0;
            map.relocate(false);
            game.restart();
            Object.assign(game.state, { snap: true, pitch: 0.234, orbit: 0 });
            game.render(0, 1);
            overlay.progress(1);
            toggleMap(true);
            notify("God Mode: vehicle teleported");
          } catch (error) {
            notify(error instanceof Error ? error.message : "Teleport failed");
          } finally {
            overlay.remove();
            teleporting = false;
          }
        } : undefined,
      );
      // Apply graphics preset, weather, and exact time-of-day BEFORE warm-up so shaders & sky match frame 1.
      game.quality(prefs.quality === 0 ? autoQuality : prefs.quality - 1);
      syncWeather();
      syncDay(0);
      await stage(74);

      await game.prepare((done, total) => {
        setProgress(74 + Math.round((done / Math.max(1, total)) * 20));
      });
      await stage(95);

      // Settle vehicle suspension & terrain collision completely before revealing the world.
      for (let i = 0; i < 120; i++) d.tick(keys);
      d.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      d.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      d.prev.copy(d.position);
      d.oldQ.copy(d.rotation);

      // Pre-compile both cockpit and exterior camera paths and shadows.
      game.state.mode = 1;
      game.state.snap = true;
      game.render(0.016, 1);
      game.state.mode = 0;
      game.state.snap = true;
      game.render(0.016, 1);
      await stage(99);

      // Run GPU warm-up frames and finalize auto-quality BEFORE leaving the loading screen.
      const begin = performance.now();
      for (let i = 0; i < 4; i++) {
        game.render(0.016, 1);
        await frame();
      }
      if (
        prefs.quality === 0 &&
        (renderer.capabilities.maxTextureSize < 8192 ||
          performance.now() - begin > 130)
      ) {
        autoQuality = 0;
        adaptiveQuality.reset(0);
        game.quality(0);
        game.state.snap = true;
        game.render(0.016, 1);
        await frame();
      }
      // Flush pending shadow/texture uploads behind the loading screen so frame 1 is stutter-free.
      renderer.getContext().finish();
      save();
      cluster(d, true);
      setProgress(100);
      await frame();
    } else if (!paused) {
      recover(true);
      game.state.mode = 0;
      game.state.zoom = 1;
    }
    menu.inert = false;
    menu.hidden = el("art").hidden = true;
    hud.hidden = false;
    playing = true;
    paused = false;
    busy = false;
    syncCursor();
    renderer.domElement.focus({ preventScroll: true });
    last = performance.now();
    frames = fpsStart = acc = 0;
    animation = requestAnimationFrame(loop);
    if (!load.hidden) {
      load.classList.add("fade-out");
      setTimeout(() => {
        if (playing) load.hidden = true;
      }, 440);
    }
  } catch (err) {
    console.error(err);
    busy = false;
    load.classList.remove("fade-out");
    load.hidden = false;
    load.innerHTML = '<div class="load-error"><div></div><button type="button">Retry</button></div>';
    load.querySelector(".load-error div")!.textContent =
      err instanceof Error ? err.message : "Could not load the game resources.";
    load.querySelector(".load-error button")!.addEventListener("click", () => location.reload());
  }
}
let animation = 0,
  last = 0,
  acc = 0,
  frames = 0,
  fpsStart = 0;
function loop(now: number) {
  if (!playing) return;
  if (applyingSettings) {
    last = now;
    animation = requestAnimationFrame(loop);
    return;
  }
  const raw = Math.max(0, (now - last) * 0.001),
    delta = Math.min(raw, 0.15);
  last = now;
  syncWeather(delta);
  syncDay(delta);
  if (prefs.quality === 0 && !document.hidden) {
    const next = adaptiveQuality.sample(raw);
    if (next !== null) {
      autoQuality = next;
      applyingSettings = true;
      void game.applyQuality(next).catch(() => {
        autoQuality = game.state.quality;
        adaptiveQuality.reset(autoQuality);
      }).finally(() => { applyingSettings = false; last = performance.now(); acc = 0; });
      animation = requestAnimationFrame(loop);
      return;
    }
  }
  game.frameBudget(raw);
  d.winches.operate(keys.has(bind.winchPull) && !game.winches.open, keys.has(bind.winchPay) && !game.winches.open);
  acc += delta;
  while (acc >= dt) {
    d.tick(keys);
    acc -= dt;
  }
  game.render(delta, acc / dt);
  audio?.mix(
    d,
    prefs.engine * 0.01,
    prefs.environment * 0.01,
    !!game.state.mode,
  );
  hud.classList.toggle("inside", !!game.state.mode);
  cluster(d);
  shifter.update();
  map.tick(now);
  trials.tick(d, delta);
  if (selectedMap) {
    outsideRoute = accessible(d.position.x,d.position.z,28) ? 0 : outsideRoute+delta;
    if(outsideRoute>2) { void restartMap(false); return; }
  }
  if (stats.hidden === prefs.fps) stats.hidden = !prefs.fps;
  if (prefs.fps) {
    // Count completed game renders against wall time, independently of the
    // simulation clock (which can reset while quality changes skip frames).
    const renderedAt = performance.now();
    if (fpsStart === 0) fpsStart = renderedAt;
    else frames++;
    const elapsed = renderedAt - fpsStart;
    if (elapsed >= 500) {
      const text = Math.round(frames * 1000 / elapsed) + " FPS";
      if (stats.textContent !== text) stats.textContent = text;
      frames = 0;
      fpsStart = renderedAt;
    }
  } else frames = fpsStart = 0;
  animation = requestAnimationFrame(loop);
}
function activate(k: string) {
  if (!playing) return;
  switch (k) {
    case bind.winches:
      if (d.selecting && d.winches.active < 0) break;
      endDrag();
      game.winches.toggle();
      break;
    case bind.parking:
      d.parking = !d.parking;
      break;
    case bind.panel:
      drivingControls.toggle();
      break;
    case bind.map:
      toggleMap();
      break;
    case bind.manual:
      prefs.manual = !d.manual;
      save();
      notify(d.manual ? "Manual transmission" : "Automatic transmission");
      break;
    case bind.drive:
      d.four = !d.four;
      notify(d.four ? "4WD engaged" : "2WD engaged");
      break;
    case bind.range:
      d.low = !d.low;
      notify(d.low ? "Low range engaged" : "High range engaged");
      break;
    case bind.lights:
      d.lights = !d.lights;
      notify(d.lights ? "Headlights on" : "Headlights off");
      break;
    case bind.recover:
      recover();
      break;
    case bind.selector:
      if (game.winches.open) break;
      if (d.beginSelection()) {
        endDrag();
        shifter.update();
      }
      break;
    case bind.camera:
      if (d.selecting || game.winches.open) break;
      game.state.mode = (game.state.mode + 1) % 2;
      if (audio?.hornHeld)
        audio.setHorn(true, prefs.engine * 0.01, !!game.state.mode);
      Object.assign(game.state, { snap: true, orbit: 0, pitch: 0.234 });
      notify(["Chase camera", "Cockpit camera"][game.state.mode]);
      break;
  }
}
window.addEventListener(
  "keydown",
  (e) => {
    const k = e.code;
    if (
      (k === bind.map && (playing || map?.open)) ||
      (k === bind.pause && map?.open)
    ) {
      e.preventDefault();
      if (!e.repeat) toggleMap();
      return;
    }
    if (k === bind.pause && !e.repeat) {
      if (game?.winches.open) game.winches.close();
      else if (!modal.hidden) close();
      else if (playing) showMenu(true);
      else if (paused) start();
      return;
    }
    if (!playing) return;
    if ((Object.values(bind) as string[]).includes(k)) e.preventDefault();
    if (e.repeat || keyboardKeys.has(k)) return;
    keyboardKeys.add(k);
    syncHeld(k);
    activate(k);
  },
  { signal },
);
window.addEventListener(
  "keyup",
  (e) => {
    if (e.code === bind.selector && d?.selecting) {
      const reason = d.endSelection(playing);
      if (reason) notify(reason);
      shifter.update();
    }
    keyboardKeys.delete(e.code);
    syncHeld(e.code);
  },
  { signal },
);
function blur() {
  endDrag();
  clearInput();
  if (playing) showMenu(true);
}
window.addEventListener("blur", blur, { signal });
window.addEventListener("focus", syncCursor, { signal });
document.addEventListener("fullscreenchange", syncCursor, { signal });
document.addEventListener("pointerlockchange", syncCursor, { signal });
document.addEventListener("pointerlockerror", syncCursor, { signal });
document.addEventListener(
  "visibilitychange",
  () => {
    if (document.hidden) blur();
  },
  { signal },
);
window.addEventListener(
  "pagehide",
  (e) => {
    if (e.persisted) return;
    endDrag();
    cancelAnimationFrame(animation);
    clearTimeout(timeout);
    run.abort();
    lifetime.abort();
    game?.dispose();
    renderer?.dispose();
    d?.world.free();
    audio?.ctx.close();
    void sharedAssets?.then(s => { s.vegetation.dispose(); for(const resource of s.resources) resource.dispose(); });
  },
  { signal },
);
load.hidden = true;
icons();
showMenu(false);
