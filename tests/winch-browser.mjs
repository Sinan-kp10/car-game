import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } }),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("http://127.0.0.1:4173");
  await p.getByRole("button", { name: "Play", exact: true }).click();
  await p.waitForSelector("#hud:not([hidden])", { timeout: 120000 });
  await p.keyboard.press("b");
  assert(await p.locator("#winches > div").isVisible());
  assert.equal(
    await p.evaluate(() => document.body.classList.contains("cursor-hidden")),
    false,
  );
  assert.equal(await p.evaluate(() => !!document.pointerLockElement), false);
  await p
    .locator("#winches button")
    .filter({ hasText: /^Attach$/ })
    .first()
    .click();
  await p.waitForFunction(
    () => document.querySelector(".winch-anchors").textContent.length > 0,
  );
  for (const name of ["Pull in", "Pay out", "Stop", "Detach"])
    await p.getByRole("button", { name, exact: true }).first().click();
  await p.keyboard.press("Escape");
  assert.equal(await p.locator("#winches > div").isVisible(), false);
  assert(await p.locator("#hud").isVisible());
  await p.keyboard.press("b");
  await p.keyboard.press("Tab");
  assert.equal(await p.locator("#winches > div").isVisible(), false);
  await p.keyboard.press("Tab");
  assert(await p.locator("#hud").isVisible());
  assert.deepEqual(errors, []);
  console.log(
    "Winch HUD, anchor selection, cursor, Escape and map cleanup PASS",
  );
} finally {
  await browser.close();
}
