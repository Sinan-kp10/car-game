import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const context = await b.newContext({
    viewport: { width: 1366, height: 768 },
  });
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (e) => {
    console.log(e);
    errors.push(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") {
      errors.push(m.text());
      console.log(m.text().slice(0, 850));
    }
  });
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).click({ timeout: 4000 });
  const key = (k) => p.keyboard.press(k),
    wait = (n) => p.waitForTimeout(n),
    snap = (name) =>
      p.screenshot({ path: "artifacts/" + name + ".jpg", quality: 94 });
  await p.goto("http://localhost:4173");
  await p.evaluate(() => {
    localStorage.trailforge = JSON.stringify({ quality: 2 });
  });
  await p.reload();
  await click("Play");
  await p.waitForSelector("#hud", { timeout: 25000 });
  await p.evaluate(() => {
    window.menus = [];
    window.addEventListener("contextmenu", (e) =>
      window.menus.push(e.defaultPrevented),
    );
  });
  await wait(800);
  await snap("rear");
  async function drag(x, y, dx, dy, button = "right") {
    await p.mouse.move(x, y);
    await p.mouse.down({ button });
    await p.mouse.move(x + dx, y + dy, { steps: 10 });
    await p.mouse.up({ button });
    await wait(420);
  }
  await drag(300, 340, 510, -4);
  await snap("quarter");
  await drag(300, 340, 131, -5);
  await snap("nose");
  await p.mouse.wheel(0, -215);
  await drag(540, 340, -321, -4);
  await snap("profile");
  await p.mouse.wheel(0, 215);
  await key("Tab");
  await wait(160);
  await snap("world");
  const map = p.locator(".chart canvas");
  const box = await map.boundingBox();
  const x = box.x + box.width / 2,
    y =
      box.y +
      box.height / 2 -
      1024 * Math.min(box.width / 896, box.height / 2944) * 0.94;
  await p.mouse.click(x, y);
  console.log("Bridge distance", await p.locator("#destination").innerText());
  assert.match(
    await p.locator("#destination").innerText(),
    /4\.[0-9]{2} km by road/,
  );
  await snap("gps");
  await p.mouse.wheel(0, -500);
  await wait(200);
  await drag(x, y, -128, 73, "left");
  await snap("zoom");
  await click("Center vehicle");
  await click("Fit world");
  await key("Escape");
  await key("r");
  await wait(600);
  await snap("waypoint");
  await p.keyboard.down("w");
  await drag(115, 650, 110, -20);
  await p.keyboard.down("a");
  await drag(620, 370, -72, 16);
  await p.keyboard.up("a");
  await drag(1160, 260, 260, 52);
  assert.ok(Number(await p.locator("#speed").textContent()) > 4);
  await p.keyboard.up("w");
  console.log(
    "Input",
    await p.evaluate(() => [window.menus, document.activeElement.tagName]),
    await p.locator(".way").innerText(),
  );
  assert.ok(
    await p.evaluate(
      () =>
        window.menus.length >= 6 &&
        window.menus.every(Boolean) &&
        document.activeElement === document.querySelector("body>canvas"),
    ),
  );
  await key("Tab");
  const speed = await p.locator("#speed").textContent();
  await wait(400);
  assert.equal(await p.locator("#speed").textContent(), speed);
  await click("Clear waypoint");
  await key("Tab");
  await key("m");
  await p.waitForFunction(
    () => document.querySelector("#mode").textContent === "MANUAL",
    {},
    { timeout: 2000 },
  );
  assert.equal(await p.locator("#mode").textContent(), "MANUAL");
  await key("Escape");
  await p.mouse.click(1040, 530, { button: "right" });
  assert.equal(await p.evaluate(() => window.menus.at(-1)), false);
  await click("Settings");
  await p.locator("select").nth(1).selectOption("2");
  await click("Apply");
  await click("Restart drive");
  await click("Restart");
  await drag(200, 220, 540, 12);
  await wait(1600);
  await snap("wet");
  await key("h");
  await snap("lit");
  await p.mouse.move(340, 250);
  await p.mouse.down({ button: "right" });
  await p.evaluate(() => window.dispatchEvent(new Event("blur")));
  await p.mouse.up({ button: "right" });
  await click("Resume");
  const other = await p.context().newPage();
  await other.bringToFront();
  await wait(200);
  await p.bringToFront();
  await other.close();
  if (await p.locator("#menu").isVisible()) await click("Resume");
  await p.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
  });
  await click("Resume");
  await key("Escape");
  await click("Settings");
  await p.locator("select").first().selectOption("0");
  await click("Apply");
  await click("Resume");
  await wait(500);
  await snap("budget");
  await key("Escape");
  await click("Settings");
  await p.locator("select").first().selectOption("1");
  await click("Apply");
  await click("Resume");
  await wait(500);
  for (const [width, height] of [
    [1280, 720],
    [1366, 768],
    [1920, 1080],
    [2560, 1440],
    [3840, 2160],
  ]) {
    await p.setViewportSize({ width, height });
    assert.ok(
      await p.evaluate(() => {
        const rect = (s) => document.querySelector(s).getBoundingClientRect();
        return (
          rect(".mini").right < rect(".transfer").left &&
          rect(".transfer").right < rect(".instruments").left &&
          rect(".instruments").right < innerWidth &&
          rect("#parking").right < rect(".instruments").right &&
          rect(".mini").bottom < innerHeight
        );
      }),
    );
    await key("Tab");
    assert.ok(
      await p.evaluate(() => {
        const chart = document.querySelector(".chart").getBoundingClientRect(),
          side = document
            .querySelector("#atlas section")
            .getBoundingClientRect();
        return (
          side.top >= 0 &&
          chart.left > side.right &&
          chart.bottom <= innerHeight &&
          side.bottom <= innerHeight
        );
      }),
    );
    await key("Tab");
    console.log(width, "OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
