import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Exercise the actual game loop with controlled browser/render timing.
const source = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
const loop = ts.transpileModule(source.slice(source.indexOf('let animation ='), source.indexOf('function activate(')), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
function harness() {
  let clock = 1000, ticks = 0, writes = 0, text = '';
  const renders = [], readings = [];
  const noop = () => {};
  const context = vm.createContext({
    performance: { now: () => clock }, playing: true, applyingSettings: false,
    prefs: { fps: true, quality: 1 }, dt: 1 / 120,
    syncWeather: noop, syncDay: noop, document: { hidden: false },
    game: { frameBudget: noop, render: () => renders.push(clock), winches: { open: false }, state: {} },
    d: { tick: () => ticks++, winches: { operate: noop } },
    keys: new Set(), bind: {}, audio: undefined, hud: { classList: { toggle: noop } },
    cluster: noop, shifter: { update: noop }, map: { tick: noop }, trials: { tick: noop },
    requestAnimationFrame: () => 1,
    stats: {
      hidden: false,
      get textContent() { return text; },
      set textContent(value) { text = value; writes++; readings.push({ value, time: clock, frame: renders.length }); },
    },
  });
  vm.runInContext(loop + '\nlast = 1000;', context);
  return {
    context, renders, readings,
    frame(time) { clock = time; context.loop(time); },
    get ticks() { return ticks; }, get writes() { return writes; },
  };
}
for (const hz of [30, 60, 120, 144, 165, 240]) {
  const h = harness();
  for (let i = 1; i <= hz * 3; i++) h.frame(1000 + i * 1000 / hz);
  assert.equal(h.renders.length, hz * 3, 'Every scheduled frame renders');
  assert.ok(Math.abs(h.ticks - 360) <= 1, 'Physics remains at 120 Hz');
  assert.deepEqual(h.readings.map(r => r.value), [`${hz} FPS`], 'Stable readings avoid redundant DOM writes');
  const independent = (h.renders.length - 1) * 1000 / (h.renders.at(-1) - h.renders[0]);
  assert.equal(Number.parseInt(h.readings[0].value), Math.round(independent));
}
// Quality changes skip renders and reset the simulation clock. The FPS window
// must still include that wall time, counting only frames actually rendered.
const h = harness();
for (let i = 0; i < 20; i++) h.frame(1000 + i * 10);
h.context.applyingSettings = true;
for (let i = 20; i < 45; i++) h.frame(1000 + i * 10);
h.context.applyingSettings = false;
vm.runInContext('last = 1450; acc = 0;', h.context);
for (let i = 45; i <= 50; i++) h.frame(1000 + i * 10);
assert.equal(h.readings[0].value, '50 FPS');
assert.equal(h.renders.length, 26);
h.context.prefs.fps = false;
h.frame(1510);
const writes = h.writes;
h.context.prefs.fps = true;
for (let i = 0; i <= 50; i++) h.frame(2000 + i * 10);
assert.equal(h.writes, writes + 1);
assert.equal(h.readings.at(-1).value, '100 FPS');
console.log('FPS: 30/60/120/144/165/240 Hz, independent intervals, fixed physics, skipped renders, toggle reset and DOM writes passed.');
