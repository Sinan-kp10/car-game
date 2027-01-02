import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  const errors = [],
    assets = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("request", (r) => {
    if (/models\/(tree|grass)\//.test(r.url())) assets.push(r.url());
  });
  await page.addInitScript(() => {
    localStorage.trailforge = JSON.stringify({
      quality: 1,
      day: 2,
      weather: 1,
      muted: true,
      fps: true,
    });
  });
  await page.goto("http://127.0.0.1:4173");
  await page.evaluate(async () => {
    const T = await import("/node_modules/.vite/deps/three.js");
    const { Drive } = await import("/src/vehicle/drive.ts");
    const reset = Drive.prototype.reset;
    Drive.prototype.reset = function (...args) {
      window.drive = this;
      return reset.apply(this, args);
    };
    const before = T.Scene.prototype.onBeforeRender;
    T.Scene.prototype.onBeforeRender = function (renderer, ...args) {
      before?.call(this, renderer, ...args);
      if (this.children.some((o) => o.name === "GLB trees")) {
        window.world = this;
        window.renderer = renderer;
      }
    };
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Play");
  await page.waitForSelector("#hud:not([hidden])", { timeout: 120000 });
  const move = async (x, z) => {
    await page.evaluate(
      ({ x, z }) => {
        const d = window.drive;
        d.safe = { x, z, yaw: 0 };
        d.reset();
        d.parking = true;
      },
      { x, z },
    );
    await page.waitForTimeout(3500);
  };
  await move(-4, 244);
  const results = [];
  for (const quality of [1, 2, 3, 0]) {
    if (quality !== 1) {
      await page.keyboard.press("Escape");
      await click("Settings");
      await page
        .locator("#fields select")
        .first()
        .selectOption(String(quality));
      await click("Apply");
      await click("Resume");
    }
    results.push(
      await page.evaluate(async (quality) => {
        const intervals = [],
          calls = [],
          triangles = [];
        let last = await new Promise(requestAnimationFrame),
          start = last;
        while (last - start < 2000) {
          const next = await new Promise(requestAnimationFrame);
          intervals.push(next - last);
          last = next;
          calls.push(window.renderer.info.render.calls);
          triangles.push(window.renderer.info.render.triangles);
        }
        const meshes = window.world.children.filter(
          (o) => o.name === "GLB trees" || o.name === "GLB grass",
        );
        const water = window.world.children.some(
          (o) => o.material?.name === "depth-water",
        );
        return {
          quality,
          fps: +((intervals.length * 1000) / (last - start)).toFixed(1),
          displayed: document.getElementById("fps").textContent,
          calls: Math.max(...calls),
          triangles: Math.max(...triangles),
          water,
          trees: meshes
            .filter((o) => o.name === "GLB trees")
            .reduce((n, o) => n + o.count, 0),
          grass: meshes
            .filter((o) => o.name === "GLB grass")
            .reduce((n, o) => n + o.count, 0),
          instanced: meshes.every((o) => o.isInstancedMesh),
          textures: window.renderer.info.memory.textures,
        };
      }, quality),
    );
    if (quality === 3 && process.env.VEGETATION_IMAGE)
      await page.screenshot({ path: process.env.VEGETATION_IMAGE });
  }
  await move(25, -664);
  await move(-4, 244);
  const integrity = await page.evaluate(() => {
    const meshes = window.world.children.filter((o) => o.name === "GLB trees");
    const keys = new Set();
    let duplicate = false;
    for (const mesh of meshes)
      for (let i = 0; i < mesh.count; i++) {
        const m = mesh.instanceMatrix.array,
          key = `${m[i * 16 + 12]},${m[i * 16 + 14]}`;
        if (keys.has(key)) duplicate = true;
        keys.add(key);
      }
    return {
      duplicate,
      anchors: window.drive.winches.anchors.filter((a) => a.name === "Tree")
        .length,
      textures: window.renderer.info.memory.textures,
      position: window.drive.position.toArray(),
    };
  });
  assert(
    results.every(
      (r) => r.trees > 100 && r.grass > 100 && r.instanced && r.water,
    ),
  );
  assert.equal(assets.length, 2, "Each prepared GLB loads exactly once");
  assert.equal(
    integrity.duplicate,
    false,
    "Reloading chunks never duplicates tree instances",
  );
  assert(integrity.position.every(Number.isFinite));
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ results, integrity, assets }, null, 2));
} finally {
  await browser.close();
}
