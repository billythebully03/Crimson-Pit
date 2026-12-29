/*  Headless-прогон настоящего игрового цикла: спавн, бой, рендер в PNG.
 *  Нужен, чтобы ловить исключения в физике/отрисовке без браузера.
 *
 *  node tools/sim.mjs [seconds] [outPrefix]
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const seconds = Number(process.argv[2] || 30);
const prefix = process.argv[3] || "/tmp/sim";
const FPS = 60;

const bundle = await build({
  stdin: {
    contents: `export { startGame } from '${process.cwd()}/src/core/game';
               export { Game } from '${process.cwd()}/src/core/world';`,
    resolveDir: process.cwd(),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  write: false,
  platform: "browser",
  target: "es2020",
  external: ["@napi-rs/canvas"],
  logLevel: "silent",
});

const out = new URL("./.sim-bundle.mjs", import.meta.url);
writeFileSync(out, bundle.outputFiles[0].text);
if (process.env.SIM_BUILD_ONLY) process.exit(0);
const mod = await import(out.href);

const { startGame, Game } = mod;
const problems = [];
const origWarn = console.warn;
console.warn = (...args) => { problems.push(args.join(" ")); };

const api = startGame();
const draw = Game.render.bind(Game);
if (process.env.SIM_NO_RENDER) Game.render = () => {};
const roster = ["jane", "negan", "homelander", "walt", "saul", "chester", "tubtrooper", "hector"];
for (const skin of roster) api.spawn(skin);
for (let i = 0; i < 2; i += 1) api.spawn(roster[i]);

const raf = globalThis.window.__raf;
const total = seconds * FPS;
const timings = [];
let t = 0;
for (let frame = 0; frame < total; frame += 1) {
  t += 1000 / FPS;
  const started = performance.now();
  try {
    raf(t);
  } catch (error) {
    problems.push(`frame ${frame}: ${error?.stack || error}`);
    break;
  }
  timings.push(performance.now() - started);
  if (process.env.SIM_NO_RENDER && frame % 600 === 0) draw();
  if (frame === Math.floor(total / 2) || frame === total - 1) {
    if (process.env.SIM_NO_RENDER) draw();
    writeFileSync(`${prefix}-${frame}.png`, Game.cv.toBuffer("image/png"));
  }
}
const avg = timings.reduce((a, b) => a + b, 0) / Math.max(1, timings.length);
const worst = Math.max(0, ...timings);
const states = {};
for (const f of Game.fighters) states[f.state] = (states[f.state] || 0) + 1;

console.log(JSON.stringify({
  frames: timings.length,
  fighters: Game.fighters.length,
  alive: Game.fighters.filter(f => f.hp > 0).length,
  states,
  bloodVersion: Game.fx.bloodField.version,
  avgFrameMs: +avg.toFixed(2),
  worstFrameMs: +worst.toFixed(2),
  problems: problems.slice(0, 8),
  problemCount: problems.length,
}, null, 2));
console.warn = origWarn;
