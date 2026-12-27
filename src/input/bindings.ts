export const controls = {
  parking: "Space",
  manual: "KeyM",
  drive: "KeyF",
  range: "KeyL",
  lights: "KeyH",
  down: "KeyQ",
  up: "KeyE",
};
export const label = (code: string) => code.replace(/^Key/, "");
