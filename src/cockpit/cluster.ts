import * as T from "three";
import type { Drive } from "../vehicle/drive";
// Render only when a displayed value changes. The gauge face is a physical inset in the dash.
export function instruments(root: T.Group) {
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d")!;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  const screen = new T.Mesh(
    new T.PlaneGeometry(0.354, 0.123),
    new T.MeshBasicMaterial({ map, toneMapped: false }),
  );
  screen.position.set(0.44, 0.68, -0.668);
  screen.rotation.x = -0.28;
  root.add(screen);
  let last = "",
    next = 0,
    preset = -1;
  return (d: Drive, t: number, q: number) => {
    if (t < next && preset === q) return;
    next = t + 1 / [14, 20, 28][q];
    if (q !== preset) {
      preset = q;
      map.dispose();
      canvas.width = [512, 768, 1024][q];
      canvas.height = canvas.width * 0.35;
      ctx.scale(canvas.width / 800, canvas.width / 800);
      last = "";
    }
    const v = Math.round(Math.abs(d.speed) * 3.6),
      rpm = Math.round(d.rpm),
      gear = d.gear < 0 ? "R" : d.gear || "N",
      slip = d.wheels.some((w) => w.slip > 0.01);
    const key = [
      v,
      rpm,
      gear,
      d.manual,
      d.low,
      d.four,
      d.lights,
      d.parking,
      slip,
    ].join();
    if (last === key) return;
    last = key;
    const ice = "#ecf8ff",
      amber = "#ffac35";
    ctx.fillStyle = "#091017";
    ctx.fillRect(0, 0, 800, 280);
    function print(
      str: string | number,
      x: number,
      y: number,
      sz: number,
      ink = ice,
    ) {
      ctx.font = "bold " + sz + 'px "Barlow Condensed",sans-serif';
      ctx.textAlign = "center";
      ctx.fillStyle = ink;
      ctx.fillText(String(str), x, y);
    }
    for (const [cx, value, max] of [
      [144, rpm, 7000],
      [656, v, 160],
    ]) {
      const a = (v: number) => Math.PI * (0.78 + v * 1.44);
      for (let i = 0; i < 56; i++) {
        ctx.beginPath();
        ctx.arc(cx, 146, 119, a(i / 56), a((i + 0.75) / 56));
        ctx.lineWidth = i % 4 ? 8 : 15;
        ctx.strokeStyle =
          i / 56 < value / max ? (i > 46 ? "#ff5320" : amber) : "#51606a";
        ctx.stroke();
      }
      print(value, cx, 164, cx === 144 ? 72 : 92);
      print(cx === 144 ? "RPM" : "KM/H", cx, 210, 32, "#a8bfc8");
    }
    print((d.manual ? "M " : "A ") + gear, 400, 115, 105, amber);
    print(
      (d.four ? "4WD" : "2WD") + (d.low ? "   LOW" : "   HIGH"),
      400,
      174,
      40,
    );
    if (d.lights) print("LIGHTS", 252, 259, 32, "#57eda0");
    if (d.parking) print("BRAKE", 400, 259, 36, "#ff5134");
    if (slip) print("SLIP", 550, 259, 35, amber);
    map.needsUpdate = true;
  };
}
