import { chromium } from "playwright";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  p.on("console", (m) => console.log(m.type(), m.text().slice(0, 900)));
  p.on("pageerror", (e) => console.log(e));
  p.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url());
  });
  await p.addInitScript(() => {
    const Base = window.AudioContext;
    window.AudioContext = class extends Base {
      constructor() {
        super();
        window.mix = this.createAnalyser();
        window.mix.connect(this.destination);
        window.audio = this;
        const original = AudioNode.prototype.connect;
        AudioNode.prototype.connect = function (target, ...args) {
          return original.call(
            this,
            target === window.audio.destination && this !== window.mix
              ? window.mix
              : target,
            ...args,
          );
        };
      }
    };
  });
  await p.goto("http://localhost:4173", { waitUntil: "networkidle" });
  const snap = (name) =>
    p.screenshot({
      path: "artifacts/" + name + ".jpg",
      quality: 91,
      timeout: 20000,
    });
  const key = (k) => p.keyboard.press(k),
    wait = (n) => p.waitForTimeout(n),
    click = (name) =>
      p.getByRole("button", { name, exact: true }).click({ timeout: 6000 });
  async function measure() {
    console.log(
      await p.evaluate(async () => {
        const gl = document.querySelector("canvas").getContext("webgl2");
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        const times = [];
        for (let i = 0; i <= 120; i++)
          times.push(await new Promise(requestAnimationFrame));
        const sorted = times
          .slice(1)
          .map((t, i) => t - times[i])
          .sort((a, b) => a - b);
        return {
          fps: 120000 / (times[120] - times[0]),
          p95: sorted[113],
          width: gl.drawingBufferWidth,
          height: gl.drawingBufferHeight,
          renderer: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        };
      }),
    );
  }
  await snap("menu");
  await click("Controls");
  await click("Back");
  await click("About Game");
  await click("Back");
  await click("Toggle fullscreen");
  await wait(300);
  console.log(
    "fullscreen",
    await p.evaluate(() => !!document.fullscreenElement),
  );
  await click("Toggle fullscreen");
  await click("Settings");
  await p.locator("select").first().selectOption("0");
  await click("Apply");
  await click("Play");
  await p.waitForSelector("#hud", { timeout: 45000 });
  await wait(800);
  await snap("drive");
  await measure();
  await p.mouse.move(150, 360);
  await p.mouse.down();
  await p.mouse.move(667, 372, { steps: 8 });
  await p.mouse.up();
  await wait(700);
  await snap("front");
  await key("r");
  await key("F3");
  await p.keyboard.down("w");
  await wait(2500);
  await p.keyboard.up("w");
  console.log(
    await p.locator("#hud").innerText(),
    await p.locator("pre").innerText(),
  );
  await snap("road");
  console.log(
    "Audio",
    await p.evaluate(() => {
      const data = new Float32Array(1024);
      window.mix.getFloatTimeDomainData(data);
      return [window.audio.state, Math.max(...data)];
    }),
  );
  await key("Escape");
  await click("Settings");
  await snap("settings");
  await p.locator("select").nth(1).selectOption("2");
  await p.locator("select").nth(0).selectOption("1");
  await click("Apply");
  await click("Resume");
  await p.setViewportSize({ width: 1280, height: 720 });
  await key("c");
  await key("h");
  await key("f");
  await key("l");
  await key("m");
  await wait(1800);
  await snap("rain");
  await measure();
  console.log(
    await p.locator("#hud").innerText(),
    await p.locator("pre").innerText(),
  );
  await key("r");
  await key("c");
  await key("Escape");
  await click("Settings");
  await p.locator("select").nth(1).selectOption("3");
  await p.locator("select").nth(0).selectOption("2");
  await click("Apply");
  await click("Resume");
  await p.setViewportSize({ width: 1920, height: 1080 });
  await wait(1700);
  await snap("fog");
  await measure();
  console.log(await p.locator("pre").innerText());
  await key("Escape");
  await click("Restart drive");
  await click("Restart");
  await wait(500);
  await key("Escape");
  await click("Settings");
  await p.locator("select").nth(1).selectOption("1");
  await click("Apply");
  await click("Recover vehicle");
  await wait(1500);
  await snap("cloud");
  await key("Escape");
  await click("Main menu");
  await p.reload();
  await click("Settings");
  console.log(await p.evaluate(() => localStorage.trailforge));
} finally {
  await b.close();
}
