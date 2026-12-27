import {
  Drive,
  forwardGears,
  maxRpm,
  torqueCutoff,
  powered,
} from "../vehicle/drive";
import { controls, label } from "../input/bindings";

const hint = (code: string) => `<kbd>${label(code)}</kbd>`;
const scale = Math.ceil(maxRpm / 1000);
const red = (100 * torqueCutoff) / (scale * 1000);

export function createHud(
  root: HTMLElement,
  notify: (message: string) => void,
) {
  const k = controls;
  root.innerHTML = `
    <div class="transfer">
      <svg viewBox="0 0 64 88" aria-label="Powered wheels">
        <path d="M27 5l5-4 5 4" fill="none" stroke="white" stroke-width="2"/>
        <g id="front"><path d="M10 21H54M32 21V45" stroke="currentColor" stroke-width="4"/><circle cx="32" cy="21" r="6"/></g>
        <path d="M10 70H54M32 45V70" stroke="currentColor" stroke-width="4"/>
        <circle cx="32" cy="70" r="6"/><rect x="26" y="39" width="12" height="12" rx="2"/>
        ${[0, 1, 2, 3].map((i) => `<rect class="tyre" x="${i % 2 ? 48 : 2}" y="${i < 2 ? 9 : 58}" width="14" height="24" rx="3"/>`).join("")}
      </svg>
      <div class="drive-data">
        <div>${hint(k.drive)}<b id="drive"></b><b id="code"></b></div>
        <div>${hint(k.range)}<b id="range"></b></div>
        <div id="slip"><svg viewBox="0 0 24 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 1C-6 7 18 8 5 15M18 1C6 7 30 8 17 15"/></svg>WHEEL SLIP</div>
      </div>
    </div>
    <div class="instruments">
      <div class="scale">${Array.from({ length: scale + 1 }, (_, i) => `<b style="left:${(100 * i) / scale}%">${i}</b>`).join("")}</div>
      <div class="tach" style="--red:${red}%"><div id="fill"></div></div>
      <div class="readings">
        <div class="velocity"><strong id="speed"></strong><div>KM/H<br><b id="rpm"></b> RPM</div></div>
        <div class="shift"><strong id="gear"></strong><div><div>${hint(k.manual)} <b id="mode"></b></div>
        <div id="shifts">${hint(k.down)} − &nbsp; ${hint(k.up)} +</div></div></div>
      </div>
      <div class="signals">
        <div id="lights">${hint(k.lights)}<svg viewBox="0 0 30 24"><path d="M13 3Q9 12 13 21C34 21 34 3 13 3ZM8 5L1 8M8 11L1 14M8 17L1 20"/></svg>LIGHTS</div>
        <div id="parking">${hint(k.parking)}<svg viewBox="0 0 30 24"><circle cx="15" cy="12" r="9"/><path d="M6 3Q-2 12 6 21M24 3Q32 12 24 21M13 17V8H16A2.5 2.5 0 0 1 16 13H13"/></svg>HANDBRAKE</div>
      </div>
    </div>`;
  const get = (id: string) => root.querySelector<HTMLElement>("#" + id)!;
  function number(id: string) {
    const element = get(id);
    let previous = NaN;
    return (value: number) => {
      if (value !== previous) element.textContent = String((previous = value));
    };
  }
  const speed = number("speed"),
    rpm = number("rpm"),
    fill = get("fill"),
    gear = get("gear"),
    mode = get("mode"),
    shifts = get("shifts"),
    drive = get("drive"),
    range = get("range"),
    code = get("code"),
    front = get("front"),
    tyres = root.querySelectorAll(".tyre"),
    lights = get("lights"),
    parking = get("parking"),
    slip = get("slip");
  let lastGear = NaN,
    lastRpm = NaN,
    flags = -1,
    slipping = -1;

  return (d: Drive, snap = false) => {
    speed(Math.round(Math.abs(d.speed) * 3.6));
    const revs = Math.round(d.rpm);
    if (snap || d.justReset) fill.style.transition = "none";
    else if (fill.style.transition) fill.style.removeProperty("transition");
    if (revs !== lastRpm) {
      lastRpm = revs;
      rpm(revs);
      fill.style.transform = "scaleX(" + revs / (scale * 1000) + ")";
      fill.classList.toggle("limit", revs >= torqueCutoff);
    }
    if (lastGear !== d.gear) {
      lastGear = d.gear;
      gear.textContent = d.gear < 0 ? "R" : d.gear === 0 ? "N" : String(d.gear);
      shifts.classList.toggle("top", d.gear === forwardGears);
      shifts.classList.toggle("reverse", d.gear === -1);
    }
    const state =
      +d.manual |
      (+d.four << 1) |
      (+d.low << 2) |
      (+d.lights << 3) |
      (+d.parking << 4);
    if (flags !== state) {
      if (flags >= 0 && !snap && !d.justReset && (flags ^ state) & 16)
        notify(d.parking ? "Handbrake engaged" : "Handbrake released");
      flags = state;
      mode.textContent = d.manual ? "MANUAL" : "AUTO";
      shifts.classList.toggle("enabled", d.manual);
      drive.textContent = d.four ? "4WD" : "2WD";
      range.textContent = d.low ? "LOW" : "HIGH";
      range.classList.toggle("low", d.low);
      code.textContent = (d.four ? "4" : "2") + (d.low ? "L" : "H");
      front.classList.toggle("off", !d.four);
      for (let i = 0; i < tyres.length; i++)
        tyres[i].classList.toggle("off", !powered(d.wheels[i].z, d.four));
      lights.classList.toggle("active", d.lights);
      parking.classList.toggle("active", d.parking);
    }
    let mask = 0;
    for (let i = 0; i < tyres.length; i++)
      if (!d.justReset && d.wheels[i].slip > 0.01) mask |= 1 << i;
    if (mask !== slipping) {
      slipping = mask;
      slip.classList.toggle("active", !!mask);
      for (let i = 0; i < tyres.length; i++)
        tyres[i].classList.toggle("sliding", !!(mask & (1 << i)));
    }
  };
}
