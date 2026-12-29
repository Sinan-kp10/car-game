export function shifting(page) {
  let x = 500,
    y = 280;
  const position = (g) =>
    g === -1
      ? [1, 1]
      : g === 0
        ? [0, 0]
        : [Math.floor((g - 1) / 2) - 1, g % 2 ? -1 : 1];
  const push = async (dx, dy) => {
    x += dx;
    y += dy;
    await page.mouse.move(x, y, { steps: 16 });
  };
  const begin = async () => {
    x = 500;
    y = 280;
    await page.mouse.move(x, y);
    await page.keyboard.down("ShiftLeft");
  };
  const finish = async () => {
    await page.waitForTimeout(350);
    await page.keyboard.up("ShiftLeft");
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  };
  const select = async (g, blocked = false) => {
    const raw = await page.locator("#gear").textContent(),
      old = raw === "R" ? -1 : raw === "N" ? 0 : Number(raw);
    const [ox, oy] = position(old),
      [gx, gy] = position(g);
    await begin();
    if (oy) await push(0, -oy * 120);
    if (g !== 0 && gx !== ox)
      await push(Math.sign(gx - ox) * (Math.abs(gx - ox) * 90 + 12), 0);
    if (gy) await push(0, gy * (g === -1 ? 170 : 120));
    if (!blocked) await page.waitForSelector(`.h-shifter [data-gear="${g}"].candidate`, {timeout:5000}).catch(async error=>{console.log(await page.evaluate(()=>({gear:window.testDrive?.d.gear,selector:window.testDrive?.d.selector})));throw error;});
    await finish();
  };
  return { begin, push, finish, select };
}
