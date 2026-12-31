/*  Кадр для docs: кружка разбилась о врага посреди драки.
 *
 *  Сначала настоящая драка на четверых, потом Джейн отходит и швыряет кружку —
 *  снимаем момент, когда осколки ещё в воздухе, а врага уже повело назад.
 *
 *  node tools/docs-mug.mjs
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";
const out = new URL("./.docs-mug-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: {
    contents: `export { startGame } from '${process.cwd()}/src/core/game';
      export { Game } from '${process.cwd()}/src/core/world';
      export { castAbility } from '${process.cwd()}/src/core/abilities';`,
    resolveDir: process.cwd(), loader: "ts",
  },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  external: ["@napi-rs/canvas"], logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { startGame, Game, castAbility } = await import(out.href + "?" + Date.now());
const api = startGame();

const jane = api.spawn("jane");
const foe = api.spawn("negan");
for (const s of ["walt", "saul"]) api.spawn(s);

const raf = window.__raf;
let i = 0;
const step = (n = 1) => { for (let k = 0; k < n; k += 1) { raf(i * 1000 / 60); i += 1; } };

step(60 * 20);
Game.autoSpawn = false;

const mid = Math.round(Game.W / 2);
// Посторонние уходят за края кадра: драка нужна была только ради крови на
// полу, а в кадре — бросок и осколки. Тела убираем, тени от крови остаются.
for (const f of Game.fighters) {
  if (f === jane || f === foe) continue;
  f.x = f.x < mid ? Game.minX + 30 : Game.maxX - 30;
  f.hideBody = true;
  f.vx = 0;
}
// Сцена ставится руками: оба на ногах, без остатков прошлой драки.
for (const f of [jane, foe]) {
  f.rag = null; f.vx = 0; f.vy = 0; f.y = 0; f.st = 0; f.state = "idle";
  f.invT = 0; f.attackWait = .4; f.boxing = false; f.dive = false; f.bodyJump = false;
  f.breakChoke(); f.breakAssist();
}
jane.x = mid - 210; jane.dir = 1; jane.hp = Math.max(jane.hp, 60);
foe.x = mid + 40; foe.dir = -1; foe.hp = 74;
Game.abilities.length = 0;
jane.acd = {}; jane.abilityCD = 0;
step(2);
if (!castAbility(jane, foe, "mug")) { console.log("cast failed"); process.exit(1); }

// ждём, пока кружка подлетит к врагу: в кадре нужна она сама, пар за ней и
// замах Джейн, а не уже разлетевшиеся осколки
for (let k = 0; k < 60 * 2.; k += 1) {
  const c = Game.abilities.find(a => a.id === "mug");
  if (c && c.proj && Math.abs(c.proj.x - jane.x) > 96) break;
  if (jane.state === "idle" || jane.state === "run" || jane.state === "air") jane.x = mid - 210;
  for (const f of Game.fighters) {
    if (f === jane || f === foe) continue;
    f.x = f.x < mid ? Game.minX + 30 : Game.maxX - 30;
    f.hideBody = true;
  }
  if (c && !c.impact) { foe.x = mid + 40; foe.y = 0; foe.vy = 0; foe.vx = 0; foe.state = "idle"; foe.st = 0; }
  step();
}
for (let k = 0; k < 1; k += 1) step();
console.log("кадр снят", "t", Game.time.toFixed(1), "foe hp", Math.round(foe.hp), "state", foe.state,
  "abilities", (Game.abilities || []).map(a => `${a.id}@${a.t.toFixed(2)}${a.proj ? ` p${Math.round(a.proj.x)},${Math.round(a.proj.y)}` : ""}`));
Game.render();
writeFileSync("docs/mug.png", Game.cv.toBuffer("image/png"));
