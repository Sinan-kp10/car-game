import type { Drive } from "../vehicle/drive";
import { controls, label } from "../input/bindings";
import { gearPosition } from "../input/h-pattern";
export function createShifter(
  root: HTMLElement,
  drive: () => Drive | undefined,
  signal: AbortSignal,
) {
  const panel = document.createElement("section");
  panel.className = "h-shifter";
  panel.setAttribute("aria-label", "H-pattern transmission");
  panel.title = `${label(controls.selector)}: move along the gate; release to engage`;
  panel.innerHTML = `<svg viewBox="0 0 180 120" aria-label="Five-speed gear gate"><path class="gate-shadow" d="M30 25V95M90 25V95M150 25V95M30 60H150"/><path class="gate-track" d="M30 25V95M90 25V95M150 25V95M30 60H150"/>${[
    1, 2, 3, 4, 5, -1, 0,
  ]
    .map((g) => {
      const [x, y] = gearPosition(g);
      return `<g data-gear="${g}" transform="translate(${90 + x * 60} ${60 + y * 35})"><circle r="13"/><text text-anchor="middle" dy="4">${g === -1 ? "R" : g === 0 ? "N" : g}</text></g>`;
    })
    .join("")}<circle class="gear-knob" r="8" cx="0" cy="0"/></svg>`;
  root.querySelector("#gear-selector")!.append(panel);
  const knob = panel.querySelector<SVGCircleElement>(".gear-knob")!;
  const slots = Array.from(panel.querySelectorAll<SVGGElement>("[data-gear]"));
  let signature = "",
    position = "",
    previousX = 0,
    previousY = 0,
    hasPosition = false,
    skipDelta = false;
  const resetTracking = () => {
    hasPosition = false;
    skipDelta = true;
  };
  window.addEventListener("resize", resetTracking, { signal });
  document.addEventListener("pointerlockchange", resetTracking, { signal });
  document.addEventListener("pointerlockerror", resetTracking, { signal });
  window.addEventListener(
    "pointermove",
    (e) => {
      const locked = !!document.pointerLockElement;
      const dx = locked
        ? skipDelta
          ? 0
          : e.movementX
        : hasPosition
          ? e.clientX - previousX
          : 0;
      const dy = locked
        ? skipDelta
          ? 0
          : e.movementY
        : hasPosition
          ? e.clientY - previousY
          : 0;
      skipDelta = false;
      if (!locked) {
        previousX = e.clientX;
        previousY = e.clientY;
        hasPosition = true;
      }
      const d = drive();
      if (!d?.selecting) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (dx === 0 && dy === 0) return;
      d.selector.move(dx, dy, d.speed <= 1);
    },
    { signal, capture: true, passive: false },
  );
  for (const name of [
    "pointerdown",
    "pointerup",
    "click",
    "dblclick",
    "contextmenu",
    "wheel",
  ] as const)
    window.addEventListener(
      name,
      (e) => {
        if (!drive()?.selecting) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      { signal, capture: true, passive: false },
    );
  return {
    update() {
      const d = drive();
      if (!d) return;
      const next = `${d.manual}/${d.selecting}/${d.gear}/${d.selector.gear}`;
      if (next !== signature) {
        signature = next;
        panel.classList.toggle("selecting", d.selecting);
        panel.classList.toggle("automatic", !d.manual);
        panel.setAttribute("aria-disabled", String(!d.manual));
        for (const slot of slots) {
          slot.classList.toggle(
            "engaged",
            Number(slot.dataset.gear) === d.gear,
          );
          slot.classList.toggle(
            "candidate",
            d.selecting && Number(slot.dataset.gear) === d.selector.gear,
          );
        }
      }
      const xy = `${(90 + d.selector.x * 60).toFixed(2)} ${(60 + d.selector.y * 35).toFixed(2)}`;
      if (xy !== position) {
        position = xy;
        knob.setAttribute("transform", `translate(${xy})`);
      }
    },
  };
}
