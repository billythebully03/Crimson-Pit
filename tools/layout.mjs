/*  Проверка кадра на разных экранах: буфер должен совпадать с окном по
 *  пропорциям, пол — доходить до низа, верх плейграунда — не резаться.
 *  Пишет PNG в /tmp и печатает размеры мира.
 *
 *  node tools/layout.mjs
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";

const cases = [
  ["wide", 1920, 1080],
  ["ultra", 2560, 1080],
  ["square", 900, 900],
  ["phone", 390, 844],
  ["small", 800, 600],
];

const { startGame, Game } = await import("./.sim-bundle.mjs");
let bad = 0;

for (const [name, w, h] of cases) {
  globalThis.innerWidth = w;
  globalThis.innerHeight = h;
  window.innerWidth = w;
  window.innerHeight = h;
  const api = startGame();
  for (const skin of ["jane", "negan", "homelander", "walt", "saul"]) api.spawn(skin);
  let t = 0;
  const raf = window.__raf;
  for (let i = 0; i < 60 * 8; i += 1) { t += 1000 / 60; raf(t); }
  Game.render();
  writeFileSync(`/tmp/layout-${name}.png`, Game.cv.toBuffer("image/png"));
  const ok = Math.abs(Game.cv.width / Game.cv.height - w / h) < 0.02;
  if (!ok) bad += 1;
  console.log(`${name.padEnd(7)} окно ${w}x${h}  мир ${Game.W}x${Game.H}  пол y=${Game.gy}  масштаб ${Game.S.toFixed(2)}  буфер ${Game.cv.width}x${Game.cv.height}  ${ok ? "ok" : "ПРОПОРЦИИ НЕ СОВПАЛИ"}`);
  api.destroy();
}
if (bad) process.exit(1);
