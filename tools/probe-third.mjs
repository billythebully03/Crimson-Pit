/*  Третий лишний: что делает боец, когда двое дерутся без него.
 *
 *  Сцена ставится прямо: А и Б дерутся только друг с другом, третий (В)
 *  стоит в стороне. Дальше он живёт своим умом — ждать, лезть в свалку или
 *  работать из-за спины. Считаем, сколько времени он проводит в стороне,
 *  сколько в драке, сколько ударов и способностей.
 *
 *  node tools/probe-third.mjs [seconds] [third] [a] [b]
 *  node tools/probe-third.mjs 40 jane negan walt
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const seconds = Number(process.argv[2] || 40);
const [thirdSkin, aSkin, bSkin] = [
  process.argv[3] || "jane",
  process.argv[4] || "negan",
  process.argv[5] || "walt",
];
const FPS = 60;

const out = new URL("./.third-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: {
    contents: `export { startGame } from '${process.cwd()}/src/core/game';
      export { Game } from '${process.cwd()}/src/core/world';`,
    resolveDir: process.cwd(), loader: "ts",
  },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  external: ["@napi-rs/canvas"], logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { startGame, Game } = await import(out.href + "?" + Date.now());

const api = startGame();
Game.autoSpawn = false;
const third = api.spawn(thirdSkin);
const A = api.spawn(aSkin);
const B = api.spawn(bSkin);
Game.fighters = [third, A, B];
// А и Б заняты только друг другом. Третий выбирает цель сам — и это
// единственное, что решает, полезет он или нет.
const realFind = Game.findBestOpponent.bind(Game);
Game.findBestOpponent = f => {
  if (f === A) return B;
  if (f === B) return A;
  return realFind(f);
};

const raf = window.__raf;
let i = 0;
const step = (n = 1) => { for (let k = 0; k < n; k += 1) { raf((i * 1000) / 60); i += 1; } };
for (let k = 0; k < 300 && [third, A, B].some(f => f.state !== "idle"); k += 1) step();

third.x = 250; A.x = 610; B.x = 700;
for (const f of [third, A, B]) { f.vx = 0; f.hp = 320; f.maxHp = 320; }

const seenCasts = new Set();
let aside = 0, inside = 0, watchFrames = 0, decisions = { watch: 0, join: 0 }, hits = 0, casts = 0;
let lastThird = null;
const log = [];
for (let frame = 0; frame < seconds * FPS; frame += 1) {
  const before = (third.hits?.torso || 0) + (third.hits?.head || 0);
  step();
  const hpBefore = Math.max(third.hp, 0);
  for (const c of Game.abilities) if (!seenCasts.has(c)) { seenCasts.add(c); if (c.caster === third) casts += 1; }
  const h = (third.hits?.torso || 0) + (third.hits?.head || 0);
  if (h > before) hits += h - before;
  const cx = (A.x + B.x) / 2;
  const d = Math.abs(cx - third.x);
  if (d > 250) aside += 1; else if (d < 200) inside += 1;
  if (third.mindAct === "watch") watchFrames += 1;
  const t = third.mind?.third;
  if (t && t !== lastThird) { decisions[t] += 1; lastThird = t; }
  if (frame % 60 === 0) {
    log.push(`${(frame / FPS).toFixed(0).padStart(2)}s x ${String(Math.round(third.x)).padStart(4)} ` +
      `dist ${String(Math.round(d)).padStart(4)} hp ${String(Math.round(third.hp)).padStart(3)} ` +
      `state ${third.state.padEnd(9)} act ${String(third.mindAct).padEnd(7)} third ${String(t).padEnd(5)} ` +
      `| A ${A.state} hp ${Math.round(A.hp)} B ${B.state} hp ${Math.round(B.hp)}`);
  }
}
console.log(log.join("\n"));
const total = aside + inside || 1;
console.log(JSON.stringify({
  seconds, third: thirdSkin,
  asidePct: Math.round((aside / total) * 100),
  insidePct: Math.round((inside / total) * 100),
  watchPct: Math.round((watchFrames / (seconds * FPS)) * 100),
  decisions, hits, casts,
  hps: { third: Math.round(third.hp), a: Math.round(A.hp), b: Math.round(B.hp) },
}, null, 1));
