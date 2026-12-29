import { shifting } from "./shift-input.mjs";
import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";
const server = await createServer({
  configFile: false,
  server: {
    host: "127.0.0.1",
    port: 5473,
    watch: { ignored: ["**/artifacts/**", "**/*.zip"] },
  },
  plugins: [
    {
      name: "observe-shifter",
      enforce: "pre",
      transform(s, id) {
        if (id.endsWith("/src/main.ts"))
          return s.replace(
            "cluster(d, true);",
            "cluster(d, true); window.testDrive={d,game};",
          );
      },
    },
  ],
});
await server.listen();
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } }),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(server.resolvedUrls.local[0]);
  await p.getByRole("button", { name: "Play", exact: true }).click();
  await p.waitForSelector("#hud", { timeout: 60000 });
  const state = () =>
    p.evaluate(() => ({
      gear: testDrive.d.gear,
      selecting: testDrive.d.selecting,
      mode: testDrive.game.state.mode,
      drag: testDrive.game.state.dragging,
      orbit: testDrive.game.state.orbit,
    }));
  const { begin, push, finish, select } = shifting(p);
  await begin();
  assert(!(await state()).selecting);
  await p.keyboard.up("ShiftLeft");
  await p.keyboard.press("m");

  assert.equal(await p.locator(".vehicle-controls").count(), 0);
  assert.equal(await p.locator(".instruments .h-shifter").count(), 1);
  assert.equal(await p.locator("#shifts").count(), 0);
  await begin();
  for (let i = 0; i < 20; i++) {
    await push(2, 2);
    await push(-2, -2);
  }
  await finish();
  assert.equal((await state()).gear, 1, "Jitter cannot shift");
  await begin();
  await push(180, 0);
  await finish();
  assert.equal((await state()).gear, 1, "No sideways jump");
  await begin();
  await push(0, 40);
  await finish();
  assert.equal((await state()).gear, 1, "Partial exit retains gear");
  await begin();
  await push(0, 120);
  await push(102, 0);
  await push(0, -40);
  await finish();
  assert.equal(
    (await state()).gear,
    0,
    "Partial entry after neutral remains neutral",
  );
  for (const g of [1, 2, 3, 4, 5, 0]) {
    await select(g);
    assert.equal((await state()).gear, g);
  }
  await begin();
  await push(102, 0);
  await push(0, 115);
  await finish();
  assert.equal((await state()).gear, 0, "Reverse has extra resistance");
  await select(-1);
  assert.equal((await state()).gear, -1);
  await p.keyboard.press("q");
  await p.keyboard.press("e");
  assert.equal((await state()).gear, -1);
  await begin();
  await push(0, -120);
  await push(-192, 0);
  await push(0, -120);
  await p.keyboard.press("Tab");
  await p.keyboard.up("ShiftLeft");
  await p.keyboard.press("Tab");
  assert.equal((await state()).gear, -1);
  assert(!(await state()).selecting);
  await begin();
  await push(0, -120);
  await push(0, -120);
  await p.keyboard.press("Escape");
  await p.keyboard.up("ShiftLeft");
  await p.keyboard.press("Escape");
  assert.equal((await state()).gear, -1);
  await begin();
  await p.keyboard.press("m");
  assert(!(await state()).selecting);
  await p.keyboard.up("ShiftLeft");
  await p.keyboard.press("m");
  await begin();
  await push(0, -120);
  await push(-192, 0);
  await push(0, -120);
  await p.keyboard.press("r");
  assert(!(await state()).selecting);
  await p.keyboard.up("ShiftLeft");
  assert.equal((await state()).gear, -1);
  await p.keyboard.press("v");
  await begin();
  await push(0, -120);
  const before = (await state()).orbit;
  await p.mouse.down({ button: "right" });
  await push(0, -120);
  await p.mouse.up({ button: "right" });
  assert.equal((await state()).orbit, before);
  assert(!(await state()).drag);
  await p.waitForTimeout(400);
  await p.screenshot({ path: "artifacts/h-pattern-cockpit.png" });
  await p.keyboard.up("ShiftLeft");
  assert.equal((await state()).gear, 5);
  const canvas = p.locator("body > canvas");
  await canvas.hover({ position: { x: 600, y: 300 } });
  await p.mouse.down({ button: "right" });
  await p.mouse.move(700, 320, { steps: 4 });
  await p.mouse.up({ button: "right" });
  assert.notEqual((await state()).orbit, before);
  await begin();
  await p.evaluate(() => window.dispatchEvent(new Event("blur")));
  await p.keyboard.up("ShiftLeft");
  assert(!(await state()).selecting);
  await p.keyboard.press("Escape");
  await p.getByRole("button", { name: "Controls", exact: true }).click();
  await p.waitForSelector(".driving-controls-panel");
  await p.keyboard.press("k");
  for (const [width, height] of [
    [375, 667],
    [667, 375],
    [768, 600],
    [1280, 720],
    [1920, 1080],
  ]) {
    await p.setViewportSize({ width, height });
    for (let camera = 0; camera < 2; camera++) {
      assert(
        await p.evaluate(() => {
          const panel = document
            .querySelector(".instruments")
            .getBoundingClientRect();
          const elements = [
            ".velocity",
            ".shift",
            "#controls-button",
            ".signals",
            ".h-shifter",
          ];
          const rects = elements.map((s) =>
            document.querySelector(s).getBoundingClientRect(),
          );
          return (
            panel.left >= 0 &&
            panel.right <= innerWidth &&
            panel.top >= 0 &&
            panel.bottom <= innerHeight &&
            rects.every(
              (r) =>
                r.width > 0 &&
                r.height > 0 &&
                r.left >= panel.left &&
                r.right <= panel.right + 1 &&
                r.top >= panel.top &&
                r.bottom <= panel.bottom,
            ) &&
            rects[0].right <= rects[1].left
          );
        }),
        "HUD fits without overlaps at " + width + "x" + height,
      );
      await p.screenshot({
        path: "artifacts/hud-integrated-" + width + "-" + camera + ".png",
      });
      await p.keyboard.press("v");
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "Shift/mouse slots, obsolete keys, camera isolation/restoration, mode/pause/map/recovery/blur cancellation and responsive HUD passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
