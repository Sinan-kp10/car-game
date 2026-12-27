import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";
const server = await createServer({
  configFile: false,
  cacheDir: "node_modules/.vite-field",
  server: { host: "127.0.0.1", port: 5273 },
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
  if (process.argv.includes("--cabin")) {
    const key = (k) => p.keyboard.press(k);
    const read = () =>
      p.evaluate(() => {
        const { d, game, renderer } = window.field;
        return {
          mode: game.state.mode,
          z: d.position.z,
          distance: d.distance,
          gear: d.gear,
          manual: d.manual,
          low: d.low,
          up: d.rotation.w,
          steer: d.steer,
          ...renderer.info.memory,
        };
      });
    await key("c");
    await wait(1980);
    await snap("cabin");
    console.log(await read());
    await p.keyboard.down("a");
    await wait(550);
    await snap("turn");
    await p.keyboard.up("a");
    await wait(950);
    await p.mouse.move(640, 350);
    await p.mouse.down({ button: "right" });
    await p.mouse.move(413, 510, { steps: 6 });
    await p.mouse.up({ button: "right" });
    await key("m");
    await wait(180);
    await key("e");
    await wait(278);
    await snap("shift");
    assert.equal((await read()).gear, 2);
    await key("q");
    await key("q");
    await key("q");
    await wait(900);
    await snap("console");
    await key("e");
    await key("e");
    await key("m");
    await p.keyboard.down("w");
    await wait(5300);
    await p.keyboard.up("w");
    await key("Tab");
    const box = await p.locator(".chart canvas").boundingBox();
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await key("Tab");
    await key("m");
    await key("l");
    await p.evaluate(() => {
      const { d } = window.field;
      d.body.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true);
    });
    await wait(200);
    let before = await read();
    console.log("overturned", before);
    assert.ok(before.z < 2224 && Math.abs(before.up) < 0.5);
    await key("r");
    await wait(700);
    let after = await read();
    console.log("recovered", after);
    assert.ok(
      after.gear === 1 &&
        after.mode === 1 &&
        after.manual &&
        after.low &&
        after.up > 0.9 &&
        Math.abs(after.z - before.z) < 25 &&
        after.distance >= before.distance,
    );
    assert.ok(await p.locator(".way").isVisible());
    await key("Escape");
    await click("Recover vehicle");
    await wait(300);
    assert.ok(await p.locator(".way").isVisible());
    await key("Escape");
    await click("Restart drive");
    await click("Cancel");
    assert.ok((await read()).z < 2240);
    await click("Restart drive");
    await click("Restart");
    await wait(350);
    const restarted = await read();
    console.log("restart", restarted);
    assert.ok(
      Math.abs(restarted.z - 2260) < 1 &&
        restarted.distance < 1 &&
        restarted.manual &&
        !restarted.low,
    );
    assert.ok(await p.locator(".way").isHidden());
    for (let i = 0; i < 24; i++) {
      await key("c");
      await wait(60);
      assert.equal((await read()).mode, i % 2);
    }
    console.log("after switches", await read());
    await key("F3");
    for (let q = 0; q < 3; q++) {
      await p.evaluate((q) => {
        const { game } = window.field;
        window.field.prefs.quality = q;
        game.quality(q);
        game.state.weather = 2;
      }, q);
      await pose(-303, 192, -1.3);
      await p.keyboard.down("w");
      await wait(1800);
      await p.keyboard.up("w");
      await snap("rain" + q);
      console.log(q, await p.locator("pre").innerText());
    }
    assert.deepEqual(errors, []);
  } else {
    for (const [name, x, z, yaw] of [
      ["yard", 256, 303, 0],
      ["ramp", 278, 303, 0],
      ["truss", 324, 17, 0],
      ["timber", -318, 17, 0],
      ["pit", -314, -103, -1.94],
      ["mud", -290, 193, -1.22],
      ["summit", -256, -351, -1.6],
    ]) {
      await pose(x, z, yaw);
      await snap(name);
    }
    await pose(278, 306);
    await p.keyboard.press("l");
    await p.keyboard.down("w");
    await wait(2600);
    await p.keyboard.up("w");
    console.log("trial", await p.locator("#trial").innerText());
    await snap("trial");
    await p.keyboard.press("Tab");
    const rect = await p.locator(".chart canvas").boundingBox();
    for (let i = 0; i < 40; i++)
      await p.mouse.click(
        rect.x + rect.width * (0.15 + (0.7 * (i % 8)) / 7),
        rect.y + rect.height * (0.12 + (0.72 * (i % 5)) / 4),
      );
    console.log(await p.locator("#destination").innerText());
    await snap("forestGPS");
    await p.keyboard.press("Tab");
    await p.keyboard.press("F3");
    for (let q = 0; q < 3; q++) {
      await p.evaluate((q) => {
        const { game } = window.field;
        window.field.prefs.quality = q;
        game.quality(q);
        game.state.weather = q;
      }, q);
      await pose(-303, 192, -1.3);
      await wait(1000);
      console.log(q, await p.locator("pre").innerText());
    }
    if (process.argv.includes("--stress")) {
      const cdp = await p.context().newCDPSession(p);
      for (let lap = 0; lap < 4; lap++) {
        for (const [x, z] of [
          [-318, 17],
          [-2.55, 2260],
          [0, 1300],
          [331, -288],
          [278, 306],
          [-303, 192],
          [0, 334],
        ])
          await pose(x, z);
        await p.evaluate(() =>
          window.field.d.body.setLinvel({ x: 0, y: 0, z: -24 }, true),
        );
        await p.keyboard.down("w");
        await wait(3500);
        await p.keyboard.up("w");
        await cdp.send("HeapProfiler.collectGarbage");
        console.log(
          "lap",
          lap,
          await p.evaluate(() => window.field.d.position.z),
          await cdp.send("Runtime.getHeapUsage"),
          await p.locator("pre").innerText(),
        );
      }
    }
    assert.deepEqual(errors, []);
  }
} finally {
  await b.close();
  await server.close();
}
