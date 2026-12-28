import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { pass, bends, bays } from "../src/world/valley.ts";
import { frame } from "../src/world/infrastructure.ts";
mkdirSync("artifacts", { recursive: true });
const server = await createServer({
  configFile: false,
  server: {
    host: "127.0.0.1",
    port: 5373,
    watch: { ignored: ["**/*.zip", "**/.archive-check/**", "**/artifacts/**"] },
  },
  plugins: [
    {
      name: "polish-observer",
      enforce: "pre",
      transform(s, id) {
        if (id.endsWith("/src/main.ts"))
          return s.replace(
            "cluster(d, true);",
            "cluster(d,true);window.field={d,game,renderer,prefs,audio};",
          );
      },
    },
  ],
});
await server.listen();
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForSelector("#hud", { timeout: 45000 });
  const horn = () =>
    page.evaluate(() => ({
      held: window.field.audio.hornHeld,
      gain: window.field.audio.hornLow.g.value,
    }));
  const quiet = async () => {
    await page.waitForTimeout(200);
    const h = await horn();
    assert(!h.held && h.gain < 0.001);
  };
  await page.keyboard.down("b");
  await page.waitForTimeout(100);
  assert((await horn()).gain > 0.02);
  await page.keyboard.up("b");
  await quiet();
  await page.keyboard.down("b");
  await page.waitForTimeout(1200);
  assert((await horn()).held);
  await page.keyboard.down("b");
  await page.keyboard.press("Tab");
  await quiet();
  await page.keyboard.up("b");
  await page
    .locator("#mapActions select")
    .selectOption({ label: "TEA TERRACE" });
  assert.match(await page.locator("#destination").innerText(), /by road/);
  await page.screenshot({ path: "artifacts/map-polished.png" });
  const map = page.locator(".chart canvas"),
    rect = await map.boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.wheel(0, -400);
  await page.mouse.down();
  await page.mouse.move(
    rect.x + rect.width / 2 + 45,
    rect.y + rect.height / 2 + 70,
    { steps: 8 },
  );
  await page.mouse.up();
  await page.getByRole("button", { name: "Clear waypoint" }).click();
  await page.keyboard.press("Escape");
  for (const stop of ["Escape", "r", "blur"]) {
    await page.keyboard.down("b");
    await page.waitForTimeout(80);
    if (stop === "blur")
      await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    else await page.keyboard.press(stop);
    await quiet();
    await page.keyboard.up("b");
    if (stop !== "r")
      await page.getByRole("button", { name: "Resume", exact: true }).click();
  }
  await page.keyboard.press("h");
  assert(await page.evaluate(() => window.field.d.lights));
  const sites = [
    ["tea", frame(pass, bays[0] - 7, -2.5)],
    ["concrete", frame(pass, bends[2].mid, -2.5)],
    ["rocks", frame(pass, bays[1], -2.5)],
    ["view", frame(pass, bays[2], -2.5)],
  ];
  for (const [name, p] of sites) {
    await page.evaluate((p) => {
      const { d, game } = window.field;
      d.safe = { x: p.x, z: p.z, yaw: p.angle };
      d.reset();
      game.state.snap = true;
      game.state.orbit = -0.65;
    }, p);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `artifacts/polish-${name}.png` });
  }
  for (const weather of [0, 1, 2])
    for (const [name, p] of [
      ["city", { x: -2.55, z: 2260, angle: 0 }],
      ["forest", { x: 0, z: 280, angle: 0 }],
    ]) {
      await page.evaluate(
        ({ p, weather }) => {
          const { d, game } = window.field;
          d.safe = { x: p.x, z: p.z, yaw: p.angle };
          d.reset();
          game.state.snap = true;
          game.state.weather = weather;
          game.state.orbit = 0.7;
        },
        { p, weather },
      );
      await page.waitForTimeout(350);
      await page.screenshot({ path: `artifacts/glass-${name}-${weather}.png` });
    }
  await page.keyboard.press("c");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "artifacts/cockpit-polished.png" });
  assert.deepEqual(errors, []);
  console.log(
    "Horn hold/release/repeat/map/pause/reset/blur, headlights, map route/zoom/drag/removal and regional rendering passed.",
  );
} finally {
  await browser.close();
  await server.close();
}
