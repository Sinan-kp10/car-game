export const controls = {
  parking: "Space",
  manual: "KeyM",
  drive: "KeyF",
  range: "KeyL",
  lights: "KeyH",
  horn: "KeyB",
  down: "KeyQ",
  up: "KeyE",
};
export const label = (code: string) => code.replace(/^Key/, "");
