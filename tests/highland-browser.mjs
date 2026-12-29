import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5274 },
  plugins: [
    {
      name: "highland-observer",
      enforce: "pre",
      transform(s, id) {
        if (id.endsWith("/src/main.ts"))
          return s.replace(
            "cluster(d, true);",
            "cluster(d, true);window.highland={d,game,renderer,prefs,audio,setClock:(hour)=>{prefs.day=0;dayClock=hour/24;syncDay();}};",
          );
      },
    },
  ],
});
await server.listen();
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.evaluate(
    () => (localStorage.trailforge = JSON.stringify({ quality: 0 })),
  );
  await page.reload();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForSelector("#hud", { timeout: 90000 });
  await page.waitForFunction(() => !!window.highland, { timeout: 10000 });
  await page.evaluate(async () => {
    const { d, game } = window.highland;
    d.safe = { x: 170, z: -960, yaw: Math.PI };
    d.reset();
    game.state.snap = true;
    await game.prepare(() => {});
  });
  const reports = [];
  for (const [weather, hour] of [
    [1, 6],
    [1, 12],
    [1, 18],
    [1, 0],
    [3, 12],
    [4, 12],
  ]) {
    await page.evaluate(
      ([weather, hour]) => {
        const { prefs, setClock } = window.highland;
        prefs.weather = weather;
        setClock(hour);
      },
      [weather, hour],
    );
    await page.waitForTimeout(1500);
    reports.push(
      await page.evaluate(() => {
        const { d, game, renderer } = window.highland;
        return {
          weather: game.state.weather,
          clock: game.state.clock,
          height: Math.round(d.position.y),
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
        };
      }),
    );
  }
  await page.keyboard.press("Tab");
  await page.waitForTimeout(200);
  assert(
    await page
      .getByRole("option")
      .filter({ hasText: "HIGHLAND VIEWPOINT" })
      .count(),
  );
  await page.keyboard.press("Tab");
  for (const quality of [0, 1, 2]) {
    await page.evaluate(async (quality) => {
      const { d, game, prefs } = window.highland;
      prefs.quality = quality;
      game.state.quality = quality;
      d.safe = { x: 0, z: 3, yaw: 0 };
      d.reset();
      game.state.snap = true;
      await game.prepare(() => {});
    }, quality);
    await page.waitForTimeout(250);
  }
  await page.evaluate(async () => {
    const { d, game } = window.highland;
    d.safe = { x: -1.4, z: 292, yaw: 0 };
    d.reset();
    game.state.snap = true;
    await game.prepare(() => {});
  });
  const audioResult = await page.evaluate(async () => {
    const { AudioBus } = await import("/src/audio/audio.ts");
    const bus = new AudioBus();
    await bus.ctx.resume();
    for (let i = 0; i < 100 && bus.engLayers.length !== 6; i++)
      await new Promise((r) => setTimeout(r, 25));
    const { d } = window.highland;
    for (const rpm of [850, 1800, 3500, 6000])
      for (let i = 0; i < 12; i++) {
        d.rpm = rpm;
        d.throttle = rpm > 850 ? 0.8 : 0;
        bus.mix(d, 1, 1, false);
        await new Promise((r) => setTimeout(r, 25));
      }
    const layers = bus.engLayers.map((l) => ({
      seconds: l.src.buffer.duration,
      rate: l.src.playbackRate.value,
    }));
    await bus.ctx.close();
    return layers;
  });
  assert.equal(audioResult.length, 6);
  assert(audioResult.every((l) => l.rate >= 0.85 && l.rate <= 1.17));
  if (process.env.HIGHLAND_SCREENSHOT)
    await page.screenshot({ path: process.env.HIGHLAND_SCREENSHOT });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ reports, audioResult, errors }));
} finally {
  await browser.close();
  await server.close();
}
