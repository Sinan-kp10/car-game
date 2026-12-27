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
  await key("l");
  await check("code", "2L");
  await key("h");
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
  await p.keyboard.up("Space");
  await active("parking", false);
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
  await key("l");
  await check("range", "HIGH");
  await key("l");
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
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
