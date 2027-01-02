import { routeEnabled, inMap } from "./expeditions.ts";
import { trails } from "./network.ts";
import type { Drive } from "../vehicle/drive.ts";
import { distanceXZ } from "../navigation/gps.ts";
// Gates are positions on the actual sampled trails, visited in order.
export const trials = [4, 6, 7, 9, 13, 19, 20].map((i) => {
  const { name, points } = trails[i],
    gates = points.filter(
      (_, j) => j >= 2 && j < points.length - 2 && (j - 2) % 4 === 0,
    );
  if (distanceXZ(gates.at(-1)!, points.at(-2)!) > 5) gates.push(points.at(-2)!);
  return { id:i, name, gates };
});
export function challenges(hud: HTMLElement, notify: (s: string) => void) {
  const card = document.createElement("div");
  card.id = "trial";
  card.hidden = true;
  hud.append(card);
  let active: (typeof trials)[number] | undefined,
    gate = 0,
    time = 0,
    delay = 0,
    previous = "";
  function reset() {
    active = undefined;
    card.hidden = true;
    delay = 1;
  }
  function tick(d: Drive, delta: number) {
    if (delay > 0) {
      delay -= delta;
      return;
    }
    if (!active) {
      active = trials.find((t) => routeEnabled(t.id) && inMap(t.gates[0].x,t.gates[0].z) && distanceXZ(t.gates[0], d.position) < 4.6);
      if (!active) return;
      gate = 1;
      time = 0;
    }
    const { name, gates } = active;
    time += delta;
    if (distanceXZ(d.position, gates[gate]) < 5.8) {
      if (++gate === gates.length) {
        let record = false;
        try {
          const key = "trailforge.best." + name;
          record = time < Number(localStorage.getItem(key) ?? Infinity);
          if (record) localStorage.setItem(key, String(time));
        } catch {}
        notify(
          name +
            " · " +
            time.toFixed(1) +
            " s" +
            (record ? " · New best" : " · Complete"),
        );
        reset();
        return;
      }
    }
    if (distanceXZ(d.position, gates[gate]) > 35) {
      reset();
      return;
    }
    const readout =
      name +
      "  ·  " +
      gate +
      "/" +
      gates.length +
      "  ·  " +
      time.toFixed(1) +
      " s";
    if (previous !== readout) {
      card.textContent = readout;
      card.hidden = false;
      previous = readout;
    }
  }
  return { reset, tick };
}
