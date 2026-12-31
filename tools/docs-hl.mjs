/*  Кадры для docs: лазер из глаз и облёт Хоумлендера.
 *
 *  Сначала настоящая драка — арена сама зарастает кровью, — потом Хоумлендер
 *  снимает врага лучом и уходит в небо, чтобы упасть сверху.
 *
 *  node tools/docs-hl.mjs
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";
const out = new URL("./.docs-hl-bundle.mjs", import.meta.url);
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

Game.autoSpawn = false;
const hl = api.spawn("homelander");
const foe = api.spawn("negan");
for (const s of ["walt", "saul"]) api.spawn(s);

const raf = window.__raf;
let i = 0;
const step = (n = 1) => { for (let k = 0; k < n; k += 1) { raf(i * 1000 / 60); i += 1; } };
const shoot = name => {
  Game.render();
  writeFileSync(new URL(`../docs/${name}.png`, import.meta.url), Game.cv.toBuffer("image/png"));
  console.log("снят", name);
};

// 1. живая драка: арена сама зарастает кровью
step(60 * 20);
Game.autoSpawn = false;

const mid = Math.round(Game.W / 2);
const park = () => {
  for (const f of Game.fighters) {
    if (f === hl || f === foe) continue;
    if (Math.abs(f.x - mid) < 260) { f.hideBody = true; continue; }
    f.x += ((f.x < mid ? Game.minX + 80 : Game.maxX - 80) - f.x) * .12;
    f.vx = 0;
  }
};

// 2. лазер: Хоумлендер слева, враг справа, между ними пусто
hl.x = mid - 330; hl.dir = 1; hl.y = 0; hl.vy = 0; hl.vx = 0;
hl.state = "idle"; hl.st = 0; hl.hp = Math.max(hl.hp, 70); hl.rag = null;
foe.x = mid + 150; foe.dir = -1; foe.y = 0; foe.vy = 0; foe.vx = 0;
foe.state = "idle"; foe.st = 0; foe.hp = 88; foe.rag = null;
Game.abilities.length = 0;
hl.abilityCD = 0;
step(2);
console.log("дистанция", Math.round(Math.abs(foe.x - hl.x)));
if (!castAbility(hl, foe, "laser")) { console.log("cast failed"); process.exit(1); }

for (let k = 0; k < 60 * 4; k += 1) {
  const c = Game.abilities[0];
  if (c && c.phase === "beam" && c.beamT > 1.0) break;
  if (!c) { console.log("луч не дожил до кадра"); break; }
  // жертву держим в луче: кадр про луч, а не про то, как он увернулся
  foe.x = mid + 150; foe.y = 0; foe.vy = 0; foe.vx = 0;
  park();
  step();
}
shoot("laser");

// 3. облёт: отпускаем луч, ждём, пока спадёт кулдаун, и уходим в небо
for (let k = 0; k < 60 * 1.2; k += 1) { park(); step(); }
Game.abilities.length = 0;
hl.x = mid - 200; hl.dir = 1; hl.y = 0; hl.vy = 0; hl.vx = 0;
hl.state = "idle"; hl.st = 0; hl.rag = null; hl.hp = Math.max(hl.hp, 70);
hl.acd = {};
foe.x = mid + 180; foe.dir = -1; foe.y = 0; foe.vy = 0; foe.vx = 0;
foe.state = "idle"; foe.st = 0; foe.hp = Math.max(30, foe.hp); foe.rag = null;
step(2);
if (!castAbility(hl, foe, "slam")) { console.log("slam cast failed"); process.exit(1); }
// присед и отрыв
for (let k = 0; k < 60 * 3; k += 1) {
  const c = Game.abilities.find(a => a.id === "slam");
  if (!c || c.phase !== "crouch") break;
  foe.x = mid + 180; foe.y = 0; foe.vy = 0; foe.vx = 0;
  park();
  step();
}
// полёт: жертва стоит там, куда он падает
for (let k = 0; k < 60 * 4; k += 1) {
  const c = Game.abilities.find(a => a.id === "slam");
  if (!c || c.phase === "land") break;
  foe.x = mid + 180; foe.y = 0; foe.vy = 0; foe.vx = 0;
  park();
  step();
}
// первые кадры после удара: пыль ещё стоит, тело уже отлетает
for (let k = 0; k < 5; k += 1) step();
shoot("slam");
console.log("готово");
