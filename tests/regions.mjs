import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";
import {
  pass,
  bends,
  highway,
  highwayStart,
  bays,
  country,
} from "../src/world/valley.ts";
import { frame } from "../src/world/infrastructure.ts";
const server = await createServer({
  configFile: false,
  cacheDir: "node_modules/.vite-field",
  server: {
    host: "127.0.0.1",
    port: 5273,
    watch: { ignored: ["**/*.zip", "**/.archive-check/**", "**/artifacts/**"] },
  },
  plugins: [
    {
      name: "field-observer",
      enforce: "pre",
      transform(s, id) {
        if (id.endsWith("/src/main.ts"))
          return s.replace(
            "cluster(d, true);",
            "cluster(d,true);window.field={d,game,renderer,prefs};",
          );
      },
    },
  ],
});
await server.listen();
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  p.on("console", (m) => {
    if (m.type() === "error")
      (errors.push(m.text()), console.log(m.text().slice(0, 500)));
  });
  p.on("pageerror", (e) => (errors.push(e.message), console.log(e.message)));
  await p.goto(server.resolvedUrls.local[0]);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).click({ timeout: 12000 });
  const snap = (name) =>
    p.screenshot({ path: "artifacts/" + name + ".jpg", quality: 92 });
  await click("About Game");
  assert.equal(await p.locator(".about a").count(), 0);
  await snap("about");
  await click("Back");
  await snap("launch");
  await p.evaluate(
    () => (localStorage.trailforge = JSON.stringify({ quality: 2 })),
  );
  await p.reload();
  const t = Date.now();
  await click("Play");
  await p.waitForSelector("#hud", { timeout: 40000 });
  console.log("dev launch", Date.now() - t, "ms");
  const wait = (n) => p.waitForTimeout(n);
  const pose = async (x, z, yaw = 0) => {
    await p.evaluate(
      ([x, z, yaw]) => {
        const { d, game } = window.field;
        d.safe = { x, z, yaw };
        d.reset();
        game.state.snap = true;
      },
      [x, z, yaw],
    );
    await wait(650);
  };

  const key = (k) => p.keyboard.press(k);
  await snap("depot");
  await key("Tab");
  await p.locator("#mapActions select").selectOption({ label: "NORTH GATE" });
  await snap("valleyMap");
  console.log("GPS", await p.locator("#destination").innerText());
  await key("Tab");
  const places = [
    ["town", { x: -2.5, z: 2260, angle: 0 }],
    ["market", { x: -2.5, z: 2108, angle: 0 }],
    ["orchard", frame(country, 99, -2.6)],
    ["gate", frame(country, 257, -2.4)],
    ["curve", frame(pass, bends[1].start - 22, -2.52)],
    ["bend", frame(pass, bends[3].mid, -2.7)],
    ["concrete", frame(pass, bends[2].mid, -2.7)],
    ["tea", frame(pass, bays[0], -2.7)],
    ["viewpoint", frame(pass, bays[2], -2)],
    ["summit", frame(pass, pass.length - 117, -2)],
    ["forest", { x: 0, z: 285, angle: 0 }],
    ["storm", frame(highway, highwayStart + bends[4].start, -2)],
    ["inside", { x: -2.5, z: 2167, angle: 0 }],
  ];
  for (const q of process.argv.includes("--low")
    ? [0]
    : process.argv.includes("--profile")
      ? [0, 1, 2]
      : [2]) {
    await p.evaluate((q) => {
      const { game, prefs } = window.field;
      prefs.quality = q;
      game.quality(q);
    }, q);
    for (const [name, { x, z, angle }] of places) {
      if (name === "inside") await key("c");
      await p.evaluate(
        (n) => (window.field.game.state.weather = n === "storm" ? 2 : 0),
        name,
      );
      await pose(x, z, angle);
      if (q === 2) await snap(name);
      if (process.argv.includes("--profile")) {
        const result = await p.evaluate(async () => {
          const a = [];
          let prev = await new Promise(requestAnimationFrame);
          for (let i = 0; i < 90; i++) {
            let t = await new Promise(requestAnimationFrame);
            a.push(t - prev);
            prev = t;
          }
          const { renderer: r } = window.field;
          a.sort((a, b) => a - b);
          return [
            Math.round(900000 / a.reduce((a, b) => a + b)) / 10,
            +a[85].toFixed(1),
            +a.at(-1).toFixed(1),
            r.info.render.calls,
            r.info.render.triangles,
            r.info.memory.geometries,
            r.info.memory.textures,
          ];
        });
        console.log(q, name, result.join(" "));
      }
      if (name === "inside") await key("c");
    }
  }
  await p.evaluate(() => {
    const { game, d } = window.field;
    game.state.day = 3;
    d.lights = true;
  });
  await pose(-2, 2108);
  await wait(1800);
  await snap("evening");
  await p.evaluate(() => {
    window.field.game.state.day = 1;
    window.field.d.traffic.clock = 27;
    window.field.d.traffic.next = 0;
  });
  await pose(-2, 2106);
  await wait(500);
  await snap("crosswalk");
  const farm = frame(country, 119, -2.46);
  await pose(farm.x, farm.z, farm.angle);
  await snap("farm");
  const vista = frame(pass, bays[1], -2.4);
  await pose(vista.x, vista.z, 0);
  await snap("cascade");
  await pose(vista.x, vista.z, Math.PI);
  await snap("vista");
  await key("r");
  await wait(900);
  assert.ok(
    await p.evaluate(() => {
      const d = window.field.d;
      return (
        d.position.z < 1300 &&
        d.position.z > 550 &&
        d.wheels.every((w) => w.contact)
      );
    }),
  );
  await key("Escape");
  await click("Settings");
  await snap("regionalSettings");
  assert.deepEqual(errors, []);
} finally {
  await b.close();
  await server.close();
}
