// Смоук-тест: собирает движок без браузера (канвас-заглушка) и гоняет бои.
// Запуск: node tests/smoke.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeCanvas(width = 960, height = 540) {
  const canvas = { width, height, style: {}, classList: { add() {}, remove() {} } };
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = {
    canvas, fillStyle: '#000', strokeStyle: '#000', font: '', globalAlpha: 1, filter: 'none',
    globalCompositeOperation: 'source-over', imageSmoothingEnabled: false, lineWidth: 1,
    save: noop, restore: noop, setTransform: noop, transform: noop, translate: noop, rotate: noop,
    scale: noop, clearRect: noop, beginPath: noop, closePath: noop, rect: noop, clip: noop,
    moveTo: noop, lineTo: noop, quadraticCurveTo: noop, bezierCurveTo: noop, ellipse: noop,
    fill: noop, fillText: noop, strokeText: noop, setLineDash: noop, fillRect: noop,
    strokeRect: noop, stroke: noop, arc: noop, drawImage: noop, putImageData: noop,
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h }),
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => null,
    getContext() { return this; },
  };
  canvas.getContext = () => ctx;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width, height });
  canvas.addEventListener = noop; canvas.removeEventListener = noop;
  canvas.setPointerCapture = noop;
  return canvas;
}

const gameCanvas = makeCanvas(960, 540);
const rafQueue = [];
globalThis.window = globalThis;
globalThis.Image = class { constructor() { this.complete = false; this.naturalWidth = 0; } set src(_v) {} };
globalThis.innerWidth = 1280;
globalThis.innerHeight = 720;
globalThis.devicePixelRatio = 1;
globalThis.requestAnimationFrame = (cb) => { rafQueue.push(cb); return rafQueue.length; };
globalThis.cancelAnimationFrame = () => {};
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.document = {
  createElement: (tag) => tag === 'canvas' ? makeCanvas(300, 150) : { style: {}, classList: { add() {}, remove() {} }, appendChild() {} },
  querySelector: (sel) => (sel === '#gameCv' ? gameCanvas : null),
  getElementById: () => null,
  fonts: null,
};

// Собираем движок тем же esbuild, что и тесты прежней версии.
const bundled = await build({
  entryPoints: [path.join(root, 'src/game/engine.ts')],
  bundle: true, write: false, format: 'esm', platform: 'neutral', loader: { '.ts': 'ts' }, logLevel: 'silent',
});
const code = bundled.outputFiles[0].text;
const tmp = path.join(os.tmpdir(), `dummy-fury-engine-${process.pid}.mjs`);
await writeFile(tmp, code);
const mod = await import(pathToFileURL(tmp).href);

// Один кадр симуляции: вызываем зарегистрированный rAF-колбэк.
let t = 0;
function frame(dtSec = 1 / 60) {
  t += dtSec * 1000;
  const queue = rafQueue.splice(0);
  for (const cb of queue) cb(t);
}

const api = mod.startGame();
assert.ok(api && typeof api.selectSkin === 'function', 'startGame возвращает API');
assert.ok(api && typeof api.selectSkin === 'function');

const SKINS = ['jane', 'negan', 'homelander', 'walt', 'saul', 'chester', 'tubtrooper', 'hector'];
// Прямой путь через Game: тот же spawnAt, что вызывает клик.
const Game = mod.__GameForTest;
assert.ok(Game, 'экспорт Game для теста');
assert.equal(Game.fighters.length, 0, 'карта стартует пустой');
const made = [];
for (const [i, skin] of SKINS.entries()) {
  const f = Game.spawnAt(120 + i * 95, 200, skin, 'passive');
  assert.ok(f, `spawnAt вернул бойца для ${skin}`);
  made.push(f);
}
assert.equal(Game.fighters.length, SKINS.length);

// Длинный прогон: бои, падения, кровь.
const bloodBefore = Game.fx.bloodField.version ?? 0;
let abilityFrames = 0;
for (let k = 0; k < 60 * 45; k++) {
  frame(1 / 60);
  for (const f of Game.fighters) if (f.atk?.laser || f.state === 'duck_throw' || f.carriedProp) abilityFrames++;
  if (k % 600 === 0) {
    // Ставим пару бойцов рядом, чтобы они начали драку.
    Game.fighters.forEach((f, idx) => { if (f.hp > 0 && idx % 2 === 0) f.x = Math.max(f.minX, Math.min(f.maxX, f.x)); });
  }
}
const alive = Game.fighters.filter(f => f.hp > 0).length;
const hurt = Game.fighters.filter(f => f.hp < 100).length;
assert.ok(hurt > 0, 'кто-то получил урон в бою');
assert.equal(abilityFrames, 0, 'способности и предметы не используются');
assert.ok(Game.fighters.every(f => Number.isFinite(f.x) && Number.isFinite(f.hp)), 'все координаты конечны');
assert.ok(Game.fighters.every(f => f.x >= f.minX - 1 && f.x <= f.maxX + 1), 'бойцы не покидают карту');
assert.equal(Game.camera.y, 270, 'камера не сдвинулась');
assert.equal(Game.camera.zoom, 1, 'камера не масштабируется');
assert.equal(Game.W, 960, 'мир фиксированной ширины');
assert.equal(Game.props.length, 0, 'предметов нет');
assert.equal(Game.lamps.length, 0, 'ламп/декораций нет');
console.log(`ok: бойцов ${Game.fighters.length}, живых ${alive}, раненых ${hurt}, кровь v${bloodBefore}->${Game.fx.bloodField.version}`);
