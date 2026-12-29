import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await p.goto("http://localhost:4173");
  await p.evaluate(
    () => (localStorage.trailforge = JSON.stringify({ quality: 0 })),
  );
  await p.reload();
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const key = (k) => p.keyboard.press(k);
  const check = async (id, value) => {
    await p.waitForFunction(
      ([id, value]) => document.getElementById(id).textContent === value,
      [id, value],
      { timeout: 12000 },
    );
    console.log(id, value);
  };
  const active = (id, on) =>
    p.waitForFunction(
      ([id, on]) =>
        document.getElementById(id).classList.contains("active") === on,
      [id, on],
    );
  await click("Play");
  await p.waitForSelector("#hud", { timeout: 60000 });
  await check("mode", "AUTO");
  await check("code", "4H");
  await p.screenshot({ path: "artifacts/hud.jpg", quality: 91 });
  await key("f");
  await check("code", "2H");
  assert.equal(await p.locator(".tyre.off").count(), 2);
  await key("g");
  await check("code", "2L");
  await key("l");
  await active("lights", true);
  await key("m");
  await check("mode", "MANUAL");
  await key("q");
  await check("gear", "N");
  await key("q");
  await check("gear", "R");
  await p.keyboard.down("Space");
  await active("parking", true);
  await check("toast", "Handbrake engaged");
  await p.waitForTimeout(220);
  await p.screenshot({ path: "artifacts/hud-active.jpg", quality: 92 });
  await p.keyboard.down("Space");
  await active("parking", true);
  await p.keyboard.up("Space");
  await active("parking", true);
  await p.keyboard.down("w");
  await p.waitForTimeout(150);
  await p.keyboard.up("w");
  await active("parking", true);
  await key("Space");
  await active("parking", false);
  await key("v");
  await p.waitForSelector("#hud.inside");
  await key("c");
  assert(
    await p.locator("#hud").evaluate((e) => e.classList.contains("inside")),
  );
  await key("v");
  await key("k");
  await p.waitForSelector(".driving-controls-panel");
  await click("Close controls");
  await click("Controls");
  await key("k");
  for (const [name, id] of [
    ["Headlights", "lights"],
    ["Handbrake", "parking"],
  ]) {
    await click(name);
    await active(id, name === "Handbrake");
    await click(name);
    await active(id, name === "Headlights");
  }
  for (const name of ["Horn", "Brake"]) {
    const button = p.getByRole("button", { name, exact: true });
    await button.hover();
    await p.mouse.down();
    await p.waitForFunction(
      (name) =>
        document
          .querySelector('[aria-label="' + name + '"]')
          .classList.contains("active"),
      name,
    );
    await p.mouse.up();
    await p.waitForFunction(
      (name) =>
        !document
          .querySelector('[aria-label="' + name + '"]')
          .classList.contains("active"),
      name,
    );
  }
  await p.keyboard.down("h");
  await p.waitForFunction(() =>
    document.querySelector('[data-action="horn"]').classList.contains("active"),
  );
  await p.keyboard.up("h");
  for (const name of ["Drivetrain", "Range", "Transmission", "Camera"]) {
    await click(name); await click(name);
  }
  await click("Map");
  await p.waitForSelector("#atlas");
  await key("Tab");
  for (const g of ["N", "1", "2", "3", "4", "5", "6"]) {
    await key("e");
    await check("gear", g);
  }
  await key("e");
  await check("toast", "Already in top gear");
  await key("r");
  await check("gear", "1");
  await check("code", "2L");
  await key("f");
  await check("code", "4L");
  assert.equal(await p.locator(".tyre.off").count(), 0);
  await key("m");
  await check("mode", "AUTO");
  await p.evaluate(() => {
    window.slipped = false;
    new MutationObserver(() => {
      if (document.querySelector(".sliding")) window.slipped = true;
    }).observe(document.querySelector(".transfer"), {
      subtree: true,
      attributes: true,
    });
  });
  await p.keyboard.down("w");
  await check("gear", "2");
  console.log(
    await p.locator("#hud").innerText(),
    "slip",
    await p.evaluate(() => window.slipped),
  );
  assert(
    await p.evaluate(
      () =>
        window.slipped &&
        Number(document.querySelector("#speed").textContent) > 0 &&
        Number(document.querySelector("#rpm").textContent) > 850,
    ),
  );
  await p.keyboard.up("w");
  await key("m");
  await check("mode", "MANUAL");
  await p.evaluate(() => {
    for (let i = 0; i < 7; i++) {
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyQ" }));
      window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyQ" }));
    }
  });
  await check("toast", "Slow down to change direction");
  await check("gear", "N");
  await key("m");
  await key("g");
  await check("range", "HIGH");
  await key("g");
  await check("range", "LOW");
  await key("Escape");
  await click("Resume");
  await check("code", "4L");
  await key("Escape");
  await click("Restart drive");
  await click("Restart");
  await check("code", "4H");
  await active("lights", false);
  await p.keyboard.down("s");
  await check("gear", "R");
  await p.keyboard.up("s");
  await check("toast", "");
  await key("Escape");
  await click("Main menu");
  await click("Play");
  await check("gear", "1");
  await check("code", "4H");
  await check("speed", "0");
  await check("mode", "AUTO");
  for (const [width, height] of [
    [1280, 720],
    [1366, 768],
    [1920, 1080],
    [2560, 1440],
    [3840, 2160],
  ]) {
    await p.setViewportSize({ width, height });
    assert(
      await p.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect(),
          left = box(".transfer"),
          right = box(".instruments");
        return (
          left.right < right.left &&
          right.right <= innerWidth &&
          right.bottom <= innerHeight &&
          box(".velocity").right <= box(".shift").left &&
          box("#parking").right <= right.right
        );
      }),
    );
    console.log(width, "OK");
  }
  for (const [width, height] of [[375, 667], [768, 600], [1920, 1080]]) {
    await p.setViewportSize({width, height});
    await click('Controls');
    await p.waitForSelector('.driving-controls-panel');
    assert(await p.evaluate(() => [...document.querySelectorAll('.vehicle-controls button, .driving-controls-panel')].every(e => {
      const r=e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    })));
    await key('k');
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
