import { Drive, maxRpm, torqueCutoff } from "../vehicle/drive";
import { controls, label } from "../input/bindings";

const hint = (code: string) => `<kbd>${label(code)}</kbd>`;
const scale = Math.max(7, Math.ceil(maxRpm / 1000));
const tachCount = scale * 4;
const redStart = Math.floor((torqueCutoff / (scale * 1000)) * tachCount);
const slipCount = 8;
const maxSpeedKmh = 180;

function speedoDial() {
  const cx = 90,
    cy = 90,
    rOuter = 78,
    rTickMaj = 67,
    rTickMin = 72,
    rText = 54;
  const ticks: string[] = [];
  for (let kmh = 0; kmh <= maxSpeedKmh; kmh += 5) {
    const deg = 135 + (kmh / maxSpeedKmh) * 270;
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad),
      sin = Math.sin(rad);
    const major = kmh % 20 === 0;
    const med = kmh % 10 === 0;
    const rIn = major ? rTickMaj : med ? rTickMin - 2 : rTickMin;
    const cls = kmh >= 160 ? ' class="red-tick"' : major ? ' class="maj"' : "";
    ticks.push(
      `<line${cls} x1="${(cx + rIn * cos).toFixed(1)}" y1="${(cy + rIn * sin).toFixed(1)}" x2="${(cx + rOuter * cos).toFixed(1)}" y2="${(cy + rOuter * sin).toFixed(1)}"/>`,
    );
    if (major) {
      ticks.push(
        `<text x="${(cx + rText * cos).toFixed(1)}" y="${(cy + rText * sin + 3.5).toFixed(1)}" text-anchor="middle">${kmh}</text>`,
      );
    }
  }
  const arc = (a0: number, a1: number, r: number) => {
    const r0 = (a0 * Math.PI) / 180,
      r1 = (a1 * Math.PI) / 180;
    const x0 = cx + r * Math.cos(r0),
      y0 = cy + r * Math.sin(r0);
    const x1 = cx + r * Math.cos(r1),
      y1 = cy + r * Math.sin(r1);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  return `<svg class="dial" viewBox="0 0 180 180" aria-hidden="true">
    <circle class="dial-bezel" cx="90" cy="90" r="85"/>
    <circle class="dial-face" cx="90" cy="90" r="80"/>
    <path class="dial-arc" d="${arc(135, 405, 78)}"/>
    <path class="dial-red" d="${arc(375, 405, 78)}"/>
    ${ticks.join("")}
    <g id="needle" transform="rotate(-135 90 90)">
      <polygon class="needle-body" points="88,96 90,22 92,96"/>
      <circle class="needle-cap" cx="90" cy="90" r="6"/>
    </g>
  </svg>`;
}

export function createHud(
  root: HTMLElement,
  notify: (message: string) => void,
) {
  const k = controls;
  const tachNums = Array.from(
    { length: scale + 1 },
    (_, i) =>
      `<b${i >= scale - 1 ? ' class="red"' : ""} style="left:${(100 * i) / scale}%">${i}</b>`,
  ).join("");
  const tachSegs = Array.from(
    { length: tachCount },
    (_, i) => `<i${i >= redStart ? ' class="redzone"' : ""}></i>`,
  ).join("");
  const slipSegs = Array.from({ length: slipCount }, () => "<i></i>").join("");

  root.innerHTML = `
    <div class="instruments">
      <div class="cockpit-strip" aria-label="Cockpit indicators">
        <b id="cockpit-gear" class="cockpit-gear">1</b>
        <span class="cockpit-chip">${hint(k.manual)}<b id="cockpit-mode">AUTO</b></span>
        <span class="cockpit-chip">${hint(k.drive)}<b id="cockpit-drive">4H</b></span>
      </div>

      <div class="dash-top">
        <div class="rpm-scale">${tachNums}</div>
        <div class="tach-bar" id="tach-bar">${tachSegs}</div>
      </div>

      <div class="dash-main">
        <div class="speedo">
          ${speedoDial()}
          <div class="speedo-readout">
            <strong id="speed">0</strong>
            <span>KM/H</span>
          </div>
          <div class="speedo-rpm"><b id="rpm">850</b> <span>RPM</span></div>
        </div>

        <div class="shift">
          <div class="transmission-status">
            <span class="rule"></span>
            ${hint(k.manual)}
            <b id="mode">AUTO</b>
            <span class="rule"></span>
          </div>
          <div id="gear-selector"></div>
        </div>

        <div class="drivetrain-col">
          <div class="drive-box">
            <svg class="drive-svg" viewBox="0 0 88 94" aria-label="Drivetrain status">
              <g id="front-axle" class="axle">
                <line x1="18" y1="22" x2="70" y2="22"/>
                <line x1="44" y1="22" x2="44" y2="47"/>
                <circle class="diff" cx="44" cy="22" r="5"/>
                <rect class="tyre" x="6" y="8" width="15" height="28" rx="3.5"/>
                <rect class="tyre" x="67" y="8" width="15" height="28" rx="3.5"/>
              </g>
              <g id="rear-axle" class="axle">
                <line x1="18" y1="72" x2="70" y2="72"/>
                <line x1="44" y1="47" x2="44" y2="72"/>
                <circle class="diff" cx="44" cy="72" r="5"/>
                <rect class="tyre" x="6" y="58" width="15" height="28" rx="3.5"/>
                <rect class="tyre" x="67" y="58" width="15" height="28" rx="3.5"/>
              </g>
              <rect class="tcase" x="37" y="40" width="14" height="14" rx="2.5"/>
            </svg>
            <div class="drive-labels">
              <div class="drive-row">${hint(k.drive)}<b id="drive">4WD</b></div>
              <div class="range-row">
                ${hint(k.range)}
                <div class="range-stack">
                  <b id="range-hi">HIGH</b>
                  <b id="range-lo">LOW</b>
                </div>
              </div>
            </div>
          </div>

          <div class="slip-box" id="slip">
            <svg class="slip-icon" viewBox="0 0 32 30" aria-hidden="true">
              <path d="M9 11l2-5h10l2 5h2v5h-2v2h-3v-2H12v2H9v-2H7v-5Z"/>
              <path class="skid" d="M10 20c-3 3 3 4 0 8M22 20c-3 3 3 4 0 8"/>
            </svg>
            <div class="slip-meta">
              <span>WHEEL SLIP</span>
              <div class="slip-meter" id="slip-meter">${slipSegs}</div>
            </div>
          </div>
        </div>
      </div>

      <div class="signals">
        <div id="lights" class="sig-item">${hint(k.lights)}<svg viewBox="0 0 30 24"><path d="M13 3Q9 12 13 21C34 21 34 3 13 3ZM8 5L1 8M8 11L1 14M8 17L1 20"/></svg><span>LIGHTS</span></div>
        <div id="cam-hint" class="sig-item">${hint(k.camera)}<svg viewBox="0 0 24 24"><path d="M3 7h11v10H3Z M14 10l6-3v10l-6-3Z"/></svg><span>CHANGE CAMERA</span></div>
        <div id="parking" class="sig-item">${hint(k.parking)}<svg viewBox="0 0 30 24"><circle cx="15" cy="12" r="9"/><path d="M6 3Q-2 12 6 21M24 3Q32 12 24 21M13 17V8H16A2.5 2.5 0 0 1 16 13H13"/></svg><span>HANDBRAKE</span></div>
        <button id="controls-button" type="button" aria-label="Controls">${hint(k.panel)}</button>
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

  const speedEl = number("speed"),
    rpmEl = number("rpm"),
    needle = get("needle"),
    tachSegEls = Array.from(get("tach-bar").children) as HTMLElement[],
    slipSegEls = Array.from(get("slip-meter").children) as HTMLElement[],
    mode = get("mode"),
    drive = get("drive"),
    rangeHi = get("range-hi"),
    rangeLo = get("range-lo"),
    frontAxle = get("front-axle"),
    tyres = root.querySelectorAll(".drive-svg .tyre"),
    lights = get("lights"),
    parking = get("parking"),
    slip = get("slip"),
    cockpitGear = get("cockpit-gear"),
    cockpitMode = get("cockpit-mode"),
    cockpitDrive = get("cockpit-drive");

  let lastKmh = -1,
    lastRpm = -1,
    lastTachSegs = -1,
    lastSlipSegs = -1,
    lastGear = -99,
    flags = -1,
    slidingMask = -1;

  return (d: Drive, snap = false) => {
    const kmh = Math.round(Math.abs(d.speed) * 3.6);
    if (kmh !== lastKmh) {
      lastKmh = kmh;
      speedEl(kmh);
      const deg = -135 + Math.min(maxSpeedKmh, kmh) * (270 / maxSpeedKmh);
      needle.setAttribute("transform", `rotate(${deg.toFixed(1)} 90 90)`);
    }

    const revs = Math.round(d.rpm);
    if (revs !== lastRpm) {
      lastRpm = revs;
      rpmEl(revs);
      const active = Math.max(
        1,
        Math.min(
          tachCount,
          Math.round((revs / (scale * 1000)) * tachCount),
        ),
      );
      if (active !== lastTachSegs) {
        lastTachSegs = active;
        for (let i = 0; i < tachCount; i++) {
          tachSegEls[i].classList.toggle("on", i < active);
        }
      }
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
      drive.textContent = d.four ? "4WD" : "2WD";
      rangeHi.classList.toggle("active", !d.low);
      rangeLo.classList.toggle("active", d.low);
      frontAxle.classList.toggle("off", !d.four);
      lights.classList.toggle("active", d.lights);
      parking.classList.toggle("active", d.parking);
      cockpitMode.textContent = d.manual ? "MAN" : "AUTO";
      cockpitMode.classList.toggle("manual", d.manual);
      cockpitDrive.textContent = d.four ? (d.low ? "4L" : "4H") : "2H";
      cockpitDrive.classList.toggle("four", d.four);
      cockpitDrive.classList.toggle("low", d.low);
    }

    if (d.gear !== lastGear) {
      lastGear = d.gear;
      cockpitGear.textContent = d.gear < 0 ? "R" : d.gear === 0 ? "N" : String(d.gear);
      cockpitGear.classList.toggle("rev", d.gear < 0);
      cockpitGear.classList.toggle("neutral", d.gear === 0);
    }

    let maxSlip = 0,
      mask = 0;
    for (let i = 0; i < tyres.length; i++) {
      const s = d.justReset ? 0 : d.wheels[i].slip;
      if (s > maxSlip) maxSlip = s;
      if (s > 0.03) mask |= 1 << i;
    }
    const slipSegs = maxSlip > 0.03 ? Math.min(slipCount, Math.ceil(maxSlip * slipCount)) : 0;
    if (slipSegs !== lastSlipSegs) {
      lastSlipSegs = slipSegs;
      slip.classList.toggle("active", slipSegs > 0);
      for (let i = 0; i < slipCount; i++) {
        slipSegEls[i].classList.toggle("on", i < slipSegs);
      }
    }
    if (mask !== slidingMask) {
      slidingMask = mask;
      for (let i = 0; i < tyres.length; i++) {
        tyres[i].classList.toggle("sliding", !!(mask & (1 << i)));
      }
    }
  };
}
