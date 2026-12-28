import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  page.on("pageerror", console.error);
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text());
  });
  await page.goto(process.env.BENCH_URL ?? "http://localhost:4173", {
    waitUntil: "networkidle",
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Settings");
  await page
    .locator("select")
    .first()
    .selectOption(process.argv.includes("--low") ? "0" : "2");
  await click("Apply");
  await click("Play");
  await page.waitForSelector("#hud");
  if (process.argv.includes("--inside")) await page.keyboard.press("c");
  await page.keyboard.press("F3");
  await page.waitForTimeout(1000);
  const stats = () => page.locator("pre").innerText();
  console.log("Warm", await stats());
  const sample = page.evaluate(async () => {
    const g = document.querySelector("canvas").getContext("webgl2"),
      info = g.getExtension("WEBGL_debug_renderer_info");
    let total = 0,
      times = [],
      last = await new Promise(requestAnimationFrame);
    while (total < 30000) {
      const now = await new Promise(requestAnimationFrame);
      times.push(now - last);
      total += now - last;
      last = now;
    }
    times.sort((a, b) => a - b);
    return {
      gpu: info && g.getParameter(info.UNMASKED_RENDERER_WEBGL),
      count: times.length,
      total,
      fps: (1000 * times.length) / total,
      p95: times[Math.floor(0.95 * times.length)],
      p99: times[Math.floor(0.99 * times.length)],
      longest: times.at(-1),
    };
  });
  for (let i = 0; i < 5; i++) {
    await page.keyboard.down("w");
    await page.waitForTimeout(4200);
    await page.keyboard.up("w");

    await page.keyboard.down("s");
    await page.waitForTimeout(1600);
    await page.keyboard.up("s");
    await page.keyboard.press("Escape");
    await click("Restart drive");
    await click("Restart");
  }
  console.log(await sample);
  await page.waitForTimeout(1000);
  console.log("End", await stats());
} finally {
  await browser.close();
}
