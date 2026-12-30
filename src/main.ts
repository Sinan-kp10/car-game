import { loadSurfaceMaps } from "./rendering/surfaces";
import { loadMudMaps } from "./world/mud";
import { loadRockMaps } from "./world/rocks";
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
function toggleMap() {
  if (import.meta.env.DEV && teleporting) return;
  if (map.open) {
    map.hide();
    hud.hidden = false;
    playing = true;
    renderer.domElement.focus({ preventScroll: true });
    last = performance.now();
    elapsed = frames = 0;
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
  stats = document.querySelector("pre")!;
const presets = ["Auto", "Low", "Medium", "High"],
  weather = ["Automatic", "Sunny", "Cloudy", "Rainy", "Foggy"];
let autoQuality = 2,
  autoBudgetTime = 0,
  autoBudgetFrames = 0,
  autoCooldown = 0;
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
let hasPrefs = false;
try {
  Object.assign(prefs, JSON.parse(localStorage.trailforge));
  if (prefs.quality > 3) prefs.quality = 3;
  if (prefs.day === 5) prefs.day = 3;
  else if (prefs.day < 0 || prefs.day > 3) prefs.day = 0;
  hasPrefs = true;
} catch {}
let game: ReturnType<typeof view>,
  d: Drive,
  renderer: T.WebGLRenderer,
  audio: AudioBus,
  playing = false,
  paused = false,
  debug = false,
  busy = false;
const cluster = createHud(hud, notify);
const shifter = createShifter(hud, () => d, signal);
const trials = challenges(hud, notify);
const drivingControls = createDrivingControls(hud, syncCursor);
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
function save() {
  hasPrefs = true;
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
    const targetQ =
      prefs.quality === 0 ? autoQuality : Math.max(0, prefs.quality - 1);
    if (game.state.quality !== targetQ) game.quality(targetQ);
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
function settings() {
  const draft = { ...prefs, fullscreen: !!document.fullscreenElement };
  panel("Settings", '<section id="fields"></section>');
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
    input.oninput = () =>
      Object.assign(draft, {
        [name]:
          typeof v === "boolean"
            ? opts
              ? !!+input.value
              : (input as HTMLInputElement).checked
            : +input.value,
      });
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
      '<button id="reset">Reset to defaults</button><button class="primary" id="apply">Apply</button>',
    );
  el("reset").onclick = () => {
    Object.assign(draft, defaults, { fullscreen: false });
    populate();
  };
  el("apply").onclick = () => {
    const { fullscreen: on, ...rest } = draft;
    fullscreen(on);
    Object.assign(prefs, rest);
    save();
    close();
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
  button(pause ? "Resume" : "Play", Play, start);
  button("Settings", Settings, settings);
  button("Controls", Gamepad2, controls);
  if (pause) {
    button("Recover vehicle", RotateCcw, () => {
      recover();
      start();
    });
    button("Restart drive", RefreshCw, () => {
      panel(
        "Restart Drive?",
        "<p>Your vehicle will return to the starting point. Current driving progress and active navigation will be reset.</p>",
      );
      el("back").textContent = "Cancel";
      el("back").insertAdjacentHTML(
        "afterend",
        '<button class="primary" id="confirm">Restart</button>',
      );
      el("confirm").onclick = () => {
        close();
        recover(true);
        start();
      };
      el("back").focus();
    });
    button("Main menu", LogOut, () => showMenu(false));
  } else
    button("About Game", Info, () =>
      panel(
        "TRAILFORGE",
        `<section class="about"><strong>OFF-ROAD DRIVING SIMULATOR</strong><p>TrailForge is an immersive off-road driving simulator built around exploration, realistic vehicle handling and challenging terrain. Navigate dense forests, conquer steep mountain trails, cross rivers and overcome demanding obstacles using different drivetrain configurations and driving techniques.</p><p>Every trail presents a different challenge. Choose your route, control your vehicle and explore the wilderness at your own pace.</p></section>`,
      ),
    );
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
      const canvas = document.createElement("canvas");
      if (!canvas.getContext("webgl2", { antialias: true }))
        throw Error("WebGL 2 is required. Enable hardware acceleration.");
      renderer = new T.WebGLRenderer({ canvas, antialias: true });
      document.body.prepend(canvas);
      input(canvas);
      await stage(14);

      const loader = new T.TextureLoader();
      const gltfLoader = new GLTFLoader();
      const rgbeLoader = new RGBELoader();
      let doneAssets = 0;
      const totalAssets = 7;
      const track = <V>(p: Promise<V>) =>
        p.then((v) => {
          doneAssets++;
          setProgress(14 + Math.round((doneAssets / totalAssets) * 28));
          return v;
        });
      const [earth, plants, vehicleModel, hdrEnv] = await Promise.all([
        track(loader.loadAsync("./assets/earth.png")),
        track(loader.loadAsync("./assets/plants.png")),
        track(gltfLoader.loadAsync("./models/vehicles/player-vehicle.glb")),
        track(rgbeLoader.loadAsync("./assets/env/sky_1k.hdr").catch(() => undefined)),
        track(loadSurfaceMaps()),
        track(loadMudMaps()),
        track(loadRockMaps()),
      ]);
      await document.fonts.ready;
      await stage(46);

      d = new Drive();
      await stage(58);

      game = view(
        renderer,
        d,
        earth,
        plants,
        signal,
        vehicleModel.scene,
        hdrEnv,
        syncCursor,
      );
      await stage(70);

      const devTeleport = import.meta.env.DEV
        ? await import("./dev/god-mode")
        : undefined;
      map = navigation(hud, game.base, d, toggleMap, signal, notify,
        import.meta.env.DEV ? async (point) => {
          if (teleporting) return;
          teleporting = true;
          try {
            await devTeleport!.teleport(d, point.x, point.z, async target => {
              await game.prepareTeleport!(target);
              if (signal.aborted) throw Error("Teleport cancelled");
            });
            clearInput();
            acc = 0;
            map.relocate(false);
            game.restart();
            Object.assign(game.state, { snap: true, pitch: 0.234, orbit: 0 });
            game.render(0, 1);
            teleporting = false;
            toggleMap();
            notify("God Mode: vehicle teleported");
          } finally { teleporting = false; }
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

      // Pre-compile both cockpit and exterior camera paths, shadows, water reflections, and post-processing.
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
        !hasPrefs &&
        (renderer.capabilities.maxTextureSize < 8192 ||
          performance.now() - begin > 130)
      ) {
        autoQuality = 0;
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
    frames = elapsed = acc = 0;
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
  elapsed = 0,
  cpuSum = 0,
  gpuSum = 0,
  gpuFrames = 0,
  gpuExt: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null | undefined = undefined,
  gpuPending: WebGLQuery[] = [],
  gpuActive = false;
function pollGpuTimer(gl: WebGL2RenderingContext) {
  if (gpuExt === undefined) {
    gpuExt = gl.getExtension("EXT_disjoint_timer_query_webgl2") as typeof gpuExt;
  }
  if (!gpuExt) return false;
  while (gpuPending.length) {
    const q = gpuPending[0];
    if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
    const disjoint = gl.getParameter(gpuExt.GPU_DISJOINT_EXT);
    const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
    gl.deleteQuery(q);
    gpuPending.shift();
    if (!disjoint && Number.isFinite(ns) && ns > 0) {
      gpuSum += ns * 1e-6;
      gpuFrames++;
    }
  }
  return true;
}
function clearGpuQueries() {
  const gl = renderer?.getContext() as WebGL2RenderingContext | undefined;
  if (gl && gpuPending.length) {
    for (const q of gpuPending) gl.deleteQuery(q);
    gpuPending = [];
  }
  gpuActive = false;
  cpuSum = gpuSum = gpuFrames = 0;
}
function loop(now: number) {
  if (!playing) return;
  const monitor = debug || prefs.fps;
  const cpuStart = debug ? performance.now() : 0;
  const raw = Math.max(0, (now - last) * 0.001),
    delta = Math.min(raw, 0.15);
  last = now;
  syncWeather(delta);
  syncDay(delta);
  if (prefs.quality === 0 && raw < 0.25) {
    autoBudgetTime += raw;
    autoBudgetFrames++;
    autoCooldown = Math.max(0, autoCooldown - raw);
    if (autoBudgetTime >= 4.0 && autoCooldown <= 0) {
      const avgFps = autoBudgetFrames / autoBudgetTime;
      if (avgFps < 38 && autoQuality > 0) {
        autoQuality--;
        game.quality(autoQuality);
        autoCooldown = 16;
      } else if (avgFps > 57 && autoQuality < 2) {
        autoQuality++;
        game.quality(autoQuality);
        autoCooldown = 24;
      }
      autoBudgetTime = autoBudgetFrames = 0;
    }
  }
  game.frameBudget(raw);
  d.winches.operate(keys.has(bind.winchPull) && !game.winches.open, keys.has(bind.winchPay) && !game.winches.open);
  acc += delta;
  while (acc >= dt) {
    d.tick(keys);
    acc -= dt;
  }
  const gl = debug ? (renderer.getContext() as WebGL2RenderingContext) : undefined;
  let frameQuery: WebGLQuery | null = null;
  if (gl && pollGpuTimer(gl) && gpuExt && !gpuActive && gpuPending.length < 4) {
    frameQuery = gl.createQuery();
    if (frameQuery) {
      gl.beginQuery(gpuExt.TIME_ELAPSED_EXT, frameQuery);
      gpuActive = true;
    }
  }
  game.render(delta, acc / dt);
  if (gl && gpuExt && frameQuery && gpuActive) {
    gl.endQuery(gpuExt.TIME_ELAPSED_EXT);
    gpuPending.push(frameQuery);
    gpuActive = false;
  }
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
  if (!monitor) {
    if (!stats.hidden) stats.hidden = true;
    frames = elapsed = 0;
    animation = requestAnimationFrame(loop);
    return;
  }
  stats.hidden = false;
  stats.classList.toggle("compact", !debug);
  frames++;
  elapsed += raw;
  if (debug) cpuSum += performance.now() - cpuStart;
  if (elapsed > 0.48) {
    const fps = Math.round(frames / elapsed);
    if (!debug) {
      stats.textContent = `${fps} FPS`;
    } else {
      const frameMs = (elapsed * 1000) / frames;
      const cpuMs = cpuSum / frames;
      const draws = renderer.info.render.calls;
      const lines = [
        `FPS      ${fps}`,
        `Frame    ${frameMs.toFixed(1)} ms`,
        `CPU      ${cpuMs.toFixed(1)} ms`,
      ];
      if (gpuFrames > 0)
        lines.push(`GPU      ${(gpuSum / gpuFrames).toFixed(1)} ms`);
      lines.push(`Draws    ${draws}`);
      const mem = (
        performance as Performance & { memory?: { usedJSHeapSize: number } }
      ).memory;
      if (mem?.usedJSHeapSize)
        lines.push(`Memory   ${(mem.usedJSHeapSize / 1048576).toFixed(1)} MB`);
      stats.textContent = lines.join("\n");
    }
    frames = elapsed = cpuSum = gpuSum = gpuFrames = 0;
  }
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
    case bind.debug:
      debug = !debug;
      elapsed = 0;
      frames = 0;
      clearGpuQueries();
      stats.hidden = !debug && !prefs.fps;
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
    lifetime.abort();
    game?.dispose();
    renderer?.dispose();
    d?.world.free();
    audio?.ctx.close();
  },
  { signal },
);
load.hidden = true;
icons();
showMenu(false);
