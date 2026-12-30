import { controls, label, type Action } from "../input/bindings";
const paths = {
  camera: "M3 7h4l2-3h6l2 3h4v13H3Z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  brake: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v6 M12 16v1",
  drive: "M5 3v6 M19 3v6 M5 15v6 M19 15v6 M5 6h14 M5 18h14 M12 6v12",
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
      ["Select gear (manual)", `${label(controls.selector)} + Mouse`],
      ["Confirm gear", "Release Left Shift"],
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
      ["Select winch / detach", ["winches"]],
      ["Winch pull in (hold)", ["winchPull"]],
      ["Winch pay out (hold)", ["winchPay"]],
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
  onToggle?: (open: boolean) => void,
) {
  const panelButton =
    root.querySelector<HTMLButtonElement>("#controls-button")!;
  const panel = document.createElement("section");
  panel.className = "driving-controls-panel";
  panel.id = "driving-controls-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Driving controls");
  panel.innerHTML = `<header><strong>CONTROLS</strong><button type="button" aria-label="Close controls">Close ${cap("panel")}</button></header>${controlsMarkup()}<p>Manual: hold Left Shift, move deliberately along the gate, then release. Cross the center channel before moving sideways. Reverse needs an extra push.</p>`;
  root.querySelector(".instruments")!.append(panel);
  panelButton.setAttribute("aria-controls", panel.id);
  panelButton.setAttribute("aria-expanded", "false");
  function toggle() {
    panel.hidden = !panel.hidden;
    panelButton.setAttribute("aria-expanded", String(!panel.hidden));
    onToggle?.(!panel.hidden);
  }
  panelButton.onclick = toggle;
  panel.querySelector("button")!.onclick = toggle;
  for (const element of [panelButton, panel])
    element.addEventListener("pointerdown", (e) => e.stopPropagation());
  return { toggle };
}
