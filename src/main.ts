import { challenges } from "./world/trials";
import { controls as bind, label } from "./input/bindings";
import { createDrivingControls, controlsMarkup } from "./ui/controls";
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
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (!playing || ![0, 2].includes(e.button) || pointer !== undefined)
        return;
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(e.pointerId);
      pointer = e.pointerId;
      game.state.dragging = true;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (!playing || e.pointerId !== pointer) return;
      if (!(e.buttons & 3)) return endDrag();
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
    canvas.addEventListener(
      event,
      (e) => {
        if (e.pointerId === pointer) endDrag();
      },
      { signal },
    );
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (playing) {
        e.preventDefault();
        if (!game.state.mode)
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
function toggleMap() {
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
}
const el = (id: string) => document.getElementById(id)!;
const menu = el("menu"),
  load = el("load"),
  hud = el("hud"),
  modal = document.querySelector("aside")!,
  stats = document.querySelector("pre")!;
const presets = ["Low", "Medium", "High"],
  weather = ["Sunny", "Cloudy", "Rainy", "Foggy"];
const defaults = {
  quality: 1,
  weather: 0,
  day: 1,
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
const trials = challenges(hud, notify);
const drivingControls = createDrivingControls(hud, (action, held) => {
  const code = bind[action];
  if (held === undefined) activate(code);
  else {
    if (!playing && held) return;
    if (held) pointerKeys.add(code);
    else pointerKeys.delete(code);
    syncHeld(code);
  }
});
let timeout = 0;
const keys = new Set<string>();
const keyboardKeys = new Set<string>(),
  pointerKeys = new Set<string>();
function syncHeld(code: string) {
  const held = keyboardKeys.has(code) || pointerKeys.has(code);
  if (held) keys.add(code);
  else keys.delete(code);
  if (code === bind.horn)
    audio?.setHorn(held, prefs.engine * 0.01, !!game?.state.mode);
}
function clearInput() {
  keys.clear();
  keyboardKeys.clear();
  pointerKeys.clear();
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
    game.state.weather = prefs.weather;
    game.state.day = prefs.day;
    d.manual = prefs.manual;
    if (game.state.quality !== prefs.quality) game.quality(prefs.quality);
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
}
function panel(title: string, body: string) {
  menu.inert = true;
  modal.hidden = false;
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
    field("day", "Time of day", ["Morning", "Afternoon", "Evening", "Night"]);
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
async function stage(i: number, msg: string) {
  load.querySelector("progress")!.value = i;
  load.querySelector("div")!.textContent = msg;
  await frame();
}
async function start() {
  if (busy || playing) return;
  busy = true;
  try {
    if (!game) {
      menu.inert = true;
      load.hidden = false;
      await stage(0, "Initializing physics");

      await R.init();
      const canvas = document.createElement("canvas");
      if (!canvas.getContext("webgl2", { antialias: true }))
        throw Error("WebGL 2 is required. Enable hardware acceleration.");
      renderer = new T.WebGLRenderer({ canvas, antialias: true });
      document.body.prepend(canvas);
      input(canvas);
      await stage(1, "Loading forest and ground textures");
      const loader = new T.TextureLoader();
      const [earth, plants] = await Promise.all(
        ["earth", "plants"].map((name) =>
          loader.loadAsync("./assets/" + name + ".png"),
        ),
      );
      await document.fonts.ready;
      await stage(2, "Generating the mountain trails");
      d = new Drive();
      await stage(3, "Building the forest and vehicle");
      game = view(renderer, d, earth, plants, signal);
      map = navigation(hud, game.base, d, toggleMap, signal, notify);
      game.quality(prefs.quality);
      game.state.weather = prefs.weather;
      game.state.day = prefs.day;
      await stage(4, "Preparing shaders");
      await game.prepare((done, total) => {
        load.querySelector("div")!.textContent =
          `Preparing essential resources ${done}/${total}`;
      });
      for (let i = 0; i < 100; i++) d.tick(keys);
      // Compile the cockpit and initialize the mirror target behind the loading screen.
      game.state.mode = 1;
      game.render(0.016, 1);
      game.state.mode = 0;
      game.state.snap = true;
      game.render(0.016, 1);
      await stage(5, "Finishing cockpit and rendering checks");
      const begin = performance.now();
      for (let i = 0; i < 3; i++) {
        game.render(0.016, 1);
        await frame();
      }
      if (
        !hasPrefs &&
        (renderer.capabilities.maxTextureSize < 8192 ||
          performance.now() - begin > 115)
      ) {
        prefs.quality = defaults.quality = 0;
        game.quality(0);
      }
      save();
      await stage(6, "Ready to drive");
    } else if (!paused) {
      recover(true);
      game.state.mode = 0;
      game.state.zoom = 1;
    }
    menu.inert = false;
    menu.hidden = load.hidden = el("art").hidden = true;
    renderer.domElement.focus({ preventScroll: true });
    cluster(d, true);
    hud.hidden = false;
    playing = true;
    paused = false;
    busy = false;
    last = performance.now();
    frames = elapsed = acc = 0;
    animation = requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    load.innerHTML = "<div></div><button>Retry</button>";
    load.querySelector("div")!.textContent =
      err instanceof Error ? err.message : "Could not load the local assets.";
    load.querySelector("button")!.onclick = () => location.reload();
  }
}
let animation = 0,
  last = 0,
  acc = 0,
  frames = 0,
  elapsed = 0;
function loop(now: number) {
  if (!playing) return;
  const raw = Math.max(0, (now - last) * 0.001),
    delta = Math.min(raw, 0.15);
  last = now;
  game.frameBudget(raw);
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
  drivingControls.update(d, !!game.state.mode, !!audio?.hornHeld);
  map.tick(now);
  trials.tick(d, delta);
  frames++;
  elapsed += raw;
  stats.hidden = !debug && !prefs.fps;
  if (elapsed > 0.48) {
    const { render: r, memory: m } = renderer.info;
    stats.textContent =
      Math.round(frames / elapsed) +
      " FPS" +
      (debug
        ? "   " +
          ((elapsed * 1000) / frames).toFixed(1) +
          " ms\n" +
          r.calls +
          " draws · " +
          r.triangles +
          " triangles\n" +
          d.world.bodies.len() +
          " bodies · " +
          presets[prefs.quality] +
          "\n" +
          renderer.domElement.width +
          " × " +
          renderer.domElement.height +
          "\n" +
          m.geometries +
          " geometries · " +
          m.textures +
          " textures · " +
          game.visible() +
          " visible roots · " +
          d.world.colliders.len() +
          " colliders · " +
          (d.traffic?.active.length ?? 0) +
          " nearby vehicles"
        : "");
    frames = elapsed = 0;
  }
  animation = requestAnimationFrame(loop);
}
function activate(k: string) {
  if (!playing) return;
  switch (k) {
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
    case bind.down:
    case bind.up:
      if (d.manual) {
        const reason = d.change(d.gear + (k === bind.down ? -1 : 1));
        notify(
          reason ??
            (d.gear < 0 ? "Reverse" : d.gear ? "Gear " + d.gear : "Neutral"),
        );
      } else notify("Press " + label(bind.manual) + " for manual shifting");
      break;
    case bind.camera:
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
      if (!modal.hidden) close();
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
