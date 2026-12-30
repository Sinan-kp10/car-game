export const controls = {
  accelerate: "KeyW",
  brake: "KeyS",
  left: "KeyA",
  right: "KeyD",
  winches: "KeyC",
  winchPull: "KeyZ",
  winchPay: "KeyX",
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
  selector: "ShiftLeft",
} as const;
export type Action = keyof typeof controls;
export const label = (code: string) =>
  code === "ShiftLeft" ? "Left Shift" : code.replace(/^Key/, "");
