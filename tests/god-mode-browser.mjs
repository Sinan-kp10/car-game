import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1.5,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:4173");
  // Observe the actual driver and final vehicle-arrow projection; no application debug API.
  await page.evaluate(async () => {
    const { Drive } = await import("/src/vehicle/drive.ts");
    const reset = Drive.prototype.reset;
    Drive.prototype.reset = function (...args) {
      window.testDrive = this;
      return reset.apply(this, args);
    };
    const translate = CanvasRenderingContext2D.prototype.translate;
    CanvasRenderingContext2D.prototype.translate = function (x, y) {
      if (this.canvas.closest("#atlas")) window.mapArrow = { x, y };
      return translate.call(this, x, y);
    };
  });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForSelector("#hud:not([hidden])", { timeout: 120000 });
  await page.keyboard.press("Tab");
  const god = page.getByRole("button", { name: "God Mode: OFF", exact: true });
  assert(await god.isVisible());
  async function clickWorld(x, z) {
    const point = await page.evaluate(
      ({ x, z }) => {
        const canvas = document.querySelector("#atlas canvas"),
          r = canvas.getBoundingClientRect();
        const bar = document.querySelector(".scaleBar"),
          scale = parseFloat(bar.style.width) / parseFloat(bar.textContent);
        const d = window.testDrive;
        return {
          x: r.left + window.mapArrow.x + (x - d.position.x) * scale,
          y: r.top + window.mapArrow.y + (z - d.position.z) * scale,
        };
      },
      { x, z },
    );
    await page.mouse.click(point.x, point.y);
  }
  const before = await page.evaluate(() => ({
    x: window.testDrive.position.x,
    z: window.testDrive.position.z,
  }));
  await clickWorld(267, 282);
  assert(await page.locator("#atlas").isVisible());
  assert.equal(
    await page.evaluate(() => window.testDrive.position.x),
    before.x,
  );
  assert.notEqual(
    await page.locator("#destination").textContent(),
    "No waypoint selected",
  );
  await god.click();
  await clickWorld(267, 282);
  await page.waitForSelector("#atlas[hidden]", {
    state: "attached",
    timeout: 30000,
  });
  let pose = await page.evaluate(() => ({
    x: window.testDrive.position.x,
    z: window.testDrive.position.z,
  }));
  // At fit-world zoom, one CSS pixel spans several world metres.
  assert(Math.hypot(pose.x - 267, pose.z - 282) < 4);
  assert(await page.locator("#hud").isVisible());
  assert(
    await page.evaluate(() =>
      document.body.classList.contains("cursor-hidden"),
    ),
  );
  assert.equal(await page.evaluate(() => document.pointerLockElement), null);
  await page.keyboard.press("Tab");
  // Exercise projection after zoom and pan, with God Mode still enabled.
  await page
    .getByRole("button", { name: "Center vehicle", exact: true })
    .click();
  const canvas = page.locator("#atlas canvas"),
    box = await canvas.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -200);
  await page.mouse.down();
  await page.mouse.move(x + 35, y + 25, { steps: 5 });
  await page.mouse.up();
  assert(await page.locator("#atlas").isVisible(), "drag does not teleport");
  await clickWorld(267, 275);
  await page.waitForSelector("#atlas[hidden]", {
    state: "attached",
    timeout: 30000,
  });
  pose = await page.evaluate(() => ({
    x: window.testDrive.position.x,
    z: window.testDrive.position.z,
  }));
  assert(Math.hypot(pose.x - 267, pose.z - 275) < 1);
  await page.keyboard.press("Tab");
  await page.getByRole("button", { name: "Fit world", exact: true }).click();
  await clickWorld(435, 282);
  await page.waitForFunction(() =>
    document.querySelector("#destination").textContent.includes("boundary"),
  );
  assert(await page.locator("#atlas").isVisible());
  await page.getByRole("button", { name: /God Mode: ON/ }).click();
  assert.equal(
    await page
      .getByRole("button", { name: "God Mode: OFF", exact: true })
      .getAttribute("aria-pressed"),
    "false",
  );
  await page.keyboard.press("Tab");
  assert.deepEqual(errors, []);
  console.log(
    "DEV toggle, waypoint preservation, map projection at high DPI/zoom/pan, teleport, bounds, cursor and resume PASS",
  );
} finally {
  await browser.close();
}
