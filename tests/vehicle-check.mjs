import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("artifacts", { recursive: true });
const server = await createServer({
  configFile: false,
  server: { host: "127.0.0.1", port: 5379, watch: null },
  plugins: [
    {
      name: "vehicle-observer",
      enforce: "pre",
      transform(s, id) {
        if (id.endsWith("/src/main.ts"))
          return s.replace(
            "cluster(d, true);",
            "cluster(d,true);window.field={d,game,renderer,prefs};",
          );
        if (id.endsWith("/src/rendering/view.ts"))
          return s.replace(
            "    render,",
            "    scene, camera, particles, car, driver, render,",
          );
      },
    },
  ],
});
await server.listen();
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForFunction(() => window.field, { timeout: 120000 });
  await page.evaluate(() => {
    const f = window.field;
    f.prefs.quality = 2;
    f.game.quality(1);
  });
  await page.keyboard.down("w");
  await page.waitForTimeout(1800);
  await page.keyboard.up("w");
  assert(
    await page.evaluate(() => window.field.d.speed > 2),
    "W drives forward",
  );
  assert(
    await page.evaluate(() => {
      const { d, game: g } = window.field;
      return d.wheels.every((w, i) => {
        const v = g.car.getObjectByName("wheel-" + i),
          r = v.getObjectByName("roll");
        return (
          w.spin < 0 &&
          Math.abs(w.spin - r.rotation.x) < 0.3 &&
          Math.abs(v.position.y + w.travel) < 0.03
        );
      });
    }),
    "All wheels roll and suspend with physics",
  );
  assert.equal(
    await page.evaluate(
      () => window.field.game.particles.filter((p) => p.life > 0).length,
    ),
    0,
    "No dust on dry asphalt",
  );
  await page.evaluate(() => {
    const f = window.field;
    f.d.reset();
    f.game.state.snap = true;
  });
  await page.keyboard.down("s");
  await page.waitForTimeout(1400);
  await page.keyboard.up("s");
  assert(
    await page.evaluate(
      () =>
        window.field.d.speed < 0 &&
        window.field.d.wheels.every((w) => w.spin > 0),
    ),
    "Reverse reverses wheel roll",
  );
  await page.keyboard.down("a");
  await page.waitForTimeout(300);
  assert(
    await page.evaluate(() => {
      const g = window.field.game;
      return (
        g.car.getObjectByName("wheel-0").rotation.y > 0 &&
        Math.abs(g.car.getObjectByName("steering-wheel").quaternion.z) > 0.01
      );
    }),
    "Original steering wheel follows steering",
  );
  await page.keyboard.up("a");
  await page.keyboard.press("v");
  assert.equal(await page.evaluate(() => window.field.game.state.mode), 1);
  await page.keyboard.press("l");
  assert(await page.evaluate(() => window.field.d.lights));
  // Pause the normal loop for reproducible renders and effect-gating assertions.
  await page.keyboard.press("Escape");
  await page.addStyleTag({
    content: "#menu,#hud,#toast,#art{display:none!important}",
  });
  const renderScenario = async ({
    mode = 0,
    wet = 0,
    weather = 0,
    day = 1,
    x = -2.55,
    z = 2260,
    orbit = 0.65,
  } = {}) =>
    page.evaluate(
      (o) => {
        const { d, game: g } = window.field;
        d.safe = { x: o.x, z: o.z, yaw: 0 };
        d.reset();
        for (let i = 0; i < 240; i++) d.tick(new Set());
        Object.assign(g.state, {
          mode: o.mode,
          weather: o.weather,
          day: o.day,
          orbit: o.mode ? 0 : o.orbit,
          pitch: 0.234,
          snap: true,
        });
        d.wet = o.wet;
        g.restart();
        for (let i = 0; i < 12; i++) g.render(0.25, 1);
        g.state.snap = true;
        g.render(0, 1);
      },
      { mode, wet, weather, day, x, z, orbit },
    );
  await renderScenario({});
  await page.screenshot({ path: "artifacts/vehicle-exterior.png" });
  await renderScenario({ mode: 1 });
  await page.screenshot({ path: "artifacts/vehicle-interior.png" });
  // Matched reconstruction of the previous camera/material setup, same world and lighting.
  await page.evaluate(() => {
    const { game: g } = window.field;
    window.restoreCabin = { driver: g.driver.clone(), materials: [] };
    g.driver.set(
      -0.43 * (0.483 / 0.4155),
      -0.4 - 0.3945 * (0.483 / 0.4155) + 1.47 * (0.483 / 0.4155),
      (0.125 - 0.2) * (0.483 / 0.4155),
    );
    g.car.traverse((o) => {
      if (o.isMesh && o.material.name === "interior_part" &&
          !window.restoreCabin.materials.some(([m]) => m === o.material)) {
        window.restoreCabin.materials.push([
          o.material,
          o.material.color.clone(),
        ]);
        o.material.color.setScalar(0.0466651);
      }
    });
    g.render(0, 1);
  });
  await page.screenshot({ path: "artifacts/interior-matched-before.png" });
  await page.evaluate(() => {
    const { game: g } = window.field;
    g.driver.copy(window.restoreCabin.driver);
    for (const [m, c] of window.restoreCabin.materials) m.color.copy(c);
    g.render(0, 1);
  });
  await page.screenshot({ path: "artifacts/interior-matched-after.png" });
  await renderScenario({ wet: 1, weather: 2 });
  await page.screenshot({ path: "artifacts/vehicle-wet.png" });
  await renderScenario({ day: 3 });
  const lights = await page.evaluate(() => {
    const { d, game: g } = window.field;
    d.lights = true;
    d.braking = true;
    d.gear = -1;
    g.render(0, 1);
    const spots = g.car.children.filter((o) => o.isSpotLight);
    const result = {
      front: spots
        .filter((o) => o.position.z < 0)
        .every((o) => o.intensity > 0 && o.target.position.z < o.position.z),
      rear: spots.find((o) => o.position.z > 0).intensity > 0,
      brake: g.car.getObjectByName("Object_68").material.emissiveIntensity,
    };
    return result;
  });
  assert(lights.front && lights.rear && lights.brake > 2);
  await page.screenshot({ path: "artifacts/vehicle-lights.png" });
  const effects = await page.evaluate(() => {
    const { d, game: g } = window.field,
      result = {};
    const random = Math.random;
    Math.random = () => 0;
    try {
      for (const [kind, wet] of [
        ["asphalt", 0],
        ["concrete", 0],
        ["dirt", 0],
        ["gravel", 0],
        ["mud", 0],
        ["water", 0],
        ["asphalt", 1],
      ]) {
        g.restart();
        d.speed = 8;
        d.wet = wet;
        for (const w of d.wheels) {
          w.kind = kind;
          w.contact = true;
          w.slip = 0;
        }
        g.render(0.016, 1);
        result[kind + wet] = g.particles
          .filter((p) => p.life > 0)
          .map((p) => ({
            splash: p.splash,
            color: p.sprite.material.color.getHex(),
          }));
      }
    } finally {
      Math.random = random;
    }
    return result;
  });
  assert.equal(effects.asphalt0.length, 0);
  assert.equal(effects.concrete0.length, 0);
  for (const name of ["dirt0", "gravel0", "mud0", "water0", "asphalt1"])
    assert(effects[name].length > 0, name);
  assert(effects.mud0.every((p) => p.splash));
  assert(effects.water0.every((p) => p.splash));
  await renderScenario({ x: 15, z: 0 });
  await page.screenshot({ path: "artifacts/vehicle-water.png" });
  await renderScenario({ x: -100, z: 180 });
  await page.screenshot({ path: "artifacts/vehicle-trail.png" });
  await renderScenario({});
  // Resume normal physics/rendering for frame-time measurements.
  await page
    .getByRole("button", { name: "Resume", exact: true, includeHidden: true })
    .evaluate((b) => b.click());
  const performance = [];
  for (const quality of [0, 1, 2]) {
    await page.evaluate((q) => {
      const f = window.field;
      f.prefs.quality = q + 1;
      f.game.quality(q);
    }, quality);
    await page.waitForTimeout(700);
    performance.push(
      await page.evaluate(async (q) => {
        const times = [];
        let last = await new Promise(requestAnimationFrame);
        for (let i = 0; i < 90; i++) {
          const now = await new Promise(requestAnimationFrame);
          times.push(now - last);
          last = now;
        }
        times.sort((a, b) => a - b);
        const { renderer: r } = window.field;
        return {
          quality: q,
          fps: 90000 / times.reduce((a, b) => a + b),
          p95: times[Math.floor(times.length * 0.95)],
          calls: r.info.render.calls,
          triangles: r.info.render.triangles,
          textures: r.info.memory.textures,
          geometries: r.info.memory.geometries,
        };
      }, quality),
    );
  }
  await page.evaluate(() => {
    window.field.prefs.quality = 0;
  });
  await page.waitForTimeout(2500);
  assert(
    await page.evaluate(() =>
      [0, 1, 2].includes(window.field.game.state.quality),
    ),
  );
  assert.deepEqual(errors, []);
  writeFileSync(
    "artifacts/vehicle-performance.json",
    JSON.stringify(performance, null, 2),
  );
  console.table(performance);
  console.log(
    "Forward/reverse, four animated wheels, suspension, original steering wheel, camera, lights, surface effects, shader compilation and all presets passed.",
  );
} finally {
  await browser?.close();
  await server.close();
}
