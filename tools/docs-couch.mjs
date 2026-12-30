/*  Кадр для docs: диван упал в середине обычной свалки и отбросил врага.
 *
 *  Сначала настоящая драка на четверых — она сама наносит кровь на пол, потом
 *  Джейн зовёт диван на выбранного врага, и снимаем момент, когда диван уже
 *  лежит, а жертву уносит в сторону. Так на кадре и диван, и живая арена.
 *
 *  node tools/docs-couch.mjs
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";
const out = new URL("./.docs-couch-bundle.mjs", import.meta.url);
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

// 1. живая драка: арена сама зарастает кровью
step(60 * 22);
Game.autoSpawn = false;                 // больше никто не влазит в кадр

// 2. ставим пару в середину, остальных — по краям, чтобы не мешали кадру
const mid = Math.round(Game.W / 2);
for (const f of Game.fighters) {
  if (f === jane || f === foe) continue;
  f.x = f.x < mid ? Game.minX + 90 + Math.random() * 40 : Game.maxX - 90 - Math.random() * 40;
}
jane.x = mid - 190; jane.dir = 1; jane.y = 0; jane.vy = 0; jane.vx = 0;
jane.state = "idle"; jane.st = 0; jane.hp = Math.max(jane.hp, 60);
foe.x = mid + 20; foe.dir = -1; foe.y = 0; foe.vy = 0; foe.vx = 0;
foe.state = "idle"; foe.st = 0; foe.hp = 74; foe.rag = null;
Game.abilities.length = 0;
jane.abilityCD = 0;
step(2);
Game.clinch = null;
console.log("before cast:", "jane", jane.state, Math.round(jane.hp), "foe", foe.state, Math.round(foe.hp),
  "dx", Math.round(Math.abs(foe.x - jane.x)), "clinched", !!Game.clinch, "casts", Game.abilities.length);
if (!castAbility(jane, foe, 'sofa')) { console.log("cast failed"); process.exit(1); }

// 3. держим пару на месте, пока диван падает
for (let k = 0; k < 60 * 2.6; k += 1) {
  const cc = Game.abilities[0];
  if (cc && cc.hit) break;
  if (jane.state === "idle" || jane.state === "run") jane.x = mid - 190;
  const c = Game.abilities[0];
  if (c && !c.hit) { foe.x = mid + 20; foe.y = 0; foe.vy = 0; foe.vx = 0; }
  // посторонние держатся краёв кадра: свалка живёт, но центр не загораживает
  for (const f of Game.fighters) {
    if (f === jane || f === foe) continue;
    const edge = f.x < mid ? Game.minX + 70 : Game.maxX - 70;
    // труп лежит там, где его уронили, и его x уже ничего не двигает: тело
    // тянется за точками регдолла, поэтому такого просто убираем из кадра
    if (Math.abs(f.x - mid) < 280) f.hideBody = true;
    else if (f.rag && Math.abs(f.rag.p.pel.x - mid) < 280) f.hideBody = true;
    f.x += (edge - f.x) * .12;
    f.vx = 0;
  }
  step();
}
// 4. диван лёг — отпускаем пару и ловим полёт жертвы
for (let k = 0; k < 20; k += 1) step();
const c0 = Game.abilities[0];
console.log("cast:", c0 && { hit: c0.hit, kind: c0.kind, y: Math.round(c0.y || 0) });
Game.render();
writeFileSync("docs/preview.png", Game.cv.toBuffer("image/png"));
console.log("кадр снят", "t", Game.time.toFixed(1), "foe hp", Math.round(foe.hp), "state", foe.state);
