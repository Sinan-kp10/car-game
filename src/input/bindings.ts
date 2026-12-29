export const controls = {
  accelerate: "KeyW",
  brake: "KeyS",
  left: "KeyA",
  right: "KeyD",
  parking: "Space",
  camera: "KeyV",
  manual: "KeyM",
  drive: "KeyF",
  range: "KeyG",
  lights: "KeyL",
  horn: "KeyH",
  recover: "KeyR",
  map: "Tab",
  panel: "KeyK",
  pause: "Escape",
  debug: "F3",
  down: "KeyQ",
  up: "KeyE",
} as const;
export type Action = keyof typeof controls;
export const label = (code: string) => code.replace(/^Key/, "");
