import { controls, label, type Action } from "../input/bindings";
import type { Drive } from "../vehicle/drive";
const paths = {
  camera: "M3 7h4l2-3h6l2 3h4v13H3Z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  lights: "M12 5v14c12 0 12-14 0-14 M8 6H2 M8 12H2 M8 18H2",
  horn: "M4 9h5l9-5v16l-9-5H4Z M9 15v6",
  parking: "M5 3C0 8 0 16 5 21 M19 3c5 5 5 13 0 18 M10 17V7h3a3 3 0 0 1 0 6h-3",
  brake: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v6 M12 16v1",
  drive: "M5 3v6 M19 3v6 M5 15v6 M19 15v6 M5 6h14 M5 18h14 M12 6v12",
  range: "M4 18V6h6v12h10V6 M16 10l4-4 3 4",
  manual: "M5 4v16 M5 12h14 M12 4v16 M19 4v8",
  map: "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2Z M9 3v16 M15 5v16",
  panel: "M3 5h18v14H3Z M6 9h2 M11 9h2 M16 9h2 M6 14h12",
};
type Icon = keyof typeof paths;
const icon = (name: Icon) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const cap = (action: Action) => `<kbd>${label(controls[action])}</kbd>`;
const groups: [string, Icon, [string, Action[] | string][]][] = [
  [
    "Driving",
    "brake",
    [
      ["Accelerate", ["accelerate"]],
      ["Brake / reverse", ["brake"]],
      ["Steer", ["left", "right"]],
      ["Toggle handbrake", ["parking"]],
      ["Gear down / up (manual)", ["down", "up"]],
    ],
  ],
  [
    "Vehicle",
    "drive",
    [
      ["Headlights", ["lights"]],
      ["Horn (hold)", ["horn"]],
      ["2WD / 4WD", ["drive"]],
      ["High / low range", ["range"]],
      ["Automatic / manual", ["manual"]],
      ["Recover", ["recover"]],
    ],
  ],
  [
    "Camera",
    "camera",
    [
      ["Change camera", ["camera"]],
      ["Look around", "Left / right drag"],
      ["Chase zoom", "Scroll"],
    ],
  ],
  [
    "Navigation",
    "map",
    [
      ["Map", ["map"]],
      ["Controls panel", ["panel"]],
      ["Pause / resume", ["pause"]],
      ["Performance", ["debug"]],
    ],
  ],
];
export const controlsMarkup = () =>
  `<div class="control-groups">${groups.map(([name, glyph, rows]) => `<section><h3>${icon(glyph)}${name}</h3>${rows.map(([text, actions]) => `<div class="control-row"><span>${text}</span><span>${typeof actions === "string" ? `<kbd>${actions}</kbd>` : actions.map(cap).join(" ")}</span></div>`).join("")}</section>`).join("")}</div>`;
export function createDrivingControls(
  root: HTMLElement,
  action: (name: Action, held?: boolean) => void,
) {
  const bar = document.createElement("nav");
  bar.className = "vehicle-controls";
  bar.setAttribute("aria-label", "Vehicle controls");
  const names: [Icon, string][] = [
    ["camera", "Camera"],
    ["lights", "Headlights"],
    ["horn", "Horn"],
    ["parking", "Handbrake"],
    ["brake", "Brake"],
    ["drive", "Drivetrain"],
    ["range", "Range"],
    ["manual", "Transmission"],
    ["map", "Map"],
    ["panel", "Controls"],
  ];
  bar.innerHTML = names
    .map(
      ([key, name]) =>
        `<button type="button" data-action="${key}" title="${name} [${label(controls[key])}]${key === "horn" || key === "brake" ? " � hold" : ""}" aria-label="${name}">${icon(key)}<span>${name}</span>${cap(key)}</button>`,
    )
    .join("");
  const panel = document.createElement("section");
  panel.className = "driving-controls-panel";
  panel.id = "driving-controls-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Driving controls");
  panel.innerHTML = `<header><strong>CONTROLS</strong><button type="button" aria-label="Close controls">Close ${cap("panel")}</button></header>${controlsMarkup()}`;
  root.append(bar, panel);
  const buttons = Array.from(bar.querySelectorAll("button"));
  const panelButton = buttons[9];
  panelButton.setAttribute("aria-controls", panel.id);
  panelButton.setAttribute("aria-expanded", "false");
  function toggle() {
    panel.hidden = !panel.hidden;
    panelButton.setAttribute("aria-expanded", String(!panel.hidden));
    panelButton.classList.toggle("active", !panel.hidden);
  }
  panel.querySelector("button")!.onclick = toggle;
  for (const element of [bar, panel])
    element.addEventListener("pointerdown", (e) => e.stopPropagation());
  buttons.forEach((button) => {
    const key = button.dataset.action as Icon;
    if (key === "horn" || key === "brake") {
      let pointer: number | undefined;
      button.onpointerdown = (e) => {
        if (e.button !== 0 || pointer !== undefined) return;
        e.preventDefault();
        pointer = e.pointerId;
        button.setPointerCapture(pointer);
        action(key, true);
      };
      const release = () => {
        if (pointer === undefined) return;
        pointer = undefined;
        action(key, false);
      };
      button.onpointerup =
        button.onpointercancel =
        button.onlostpointercapture =
          release;
      button.onkeydown = (e) => {
        if (e.code === "Enter" && !e.repeat) action(key, true);
      };
      button.onkeyup = (e) => {
        if (e.code === "Enter") action(key, false);
      };
      button.onblur = () => {
        release();
        action(key, false);
      };
    } else button.onclick = () => action(key);
  });
  let previous = "";
  return {
    toggle,
    update(d: Drive, cockpit: boolean, horn: boolean) {
      const active = [
        cockpit,
        d.lights,
        horn,
        d.parking,
        d.braking,
        d.four,
        d.low,
        d.manual,
        false,
      ];
      const signature = active.join();
      if (signature === previous) return;
      previous = signature;
      active.forEach((on, i) => {
        buttons[i].classList.toggle("active", on);
        buttons[i].setAttribute("aria-pressed", String(on));
      });
      buttons[5].querySelector("span")!.textContent = d.four ? "4WD" : "2WD";
      buttons[6].querySelector("span")!.textContent = d.low
        ? "Low range"
        : "High range";
      buttons[7].querySelector("span")!.textContent = d.manual
        ? "Manual"
        : "Auto";
    },
  };
}
