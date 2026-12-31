/*  Пробник Хоумлендера: лазер из глаз и облёт.
 *
 *  node tools/probe-homelander.mjs laser   — луч держит жертву и убивает её
 *  node tools/probe-homelander.mjs kill    — то же, но с разрезом тела
 *  node tools/probe-homelander.mjs miss    — жертва ушла с линии, луч жжёт пол
 *  node tools/probe-homelander.mjs slam    — облёт и удар о землю
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const mode = process.argv[2] || "laser";
const out = new URL("./.hl-bundle.mjs", import.meta.url);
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
const { startGame, Game, castAbility } = await import(out.href);

const api = startGame();
Game.autoSpawn = false;
const hl = api.spawn("homelander");
const foe = api.spawn("negan");
const by = api.spawn("walt");
Game.fighters = [hl, foe, by];
Game.findBestOpponent = f => (f === hl ? foe : f === foe ? hl : foe);

const raf = window.__raf;
let i = 0;
const HX = Math.round(Game.W * .22), FX = Math.round(Game.W * .78);
const flying = () => Game.abilities.some(a => a.id === 'slam' && a.phase !== 'crouch');
const pin = () => {
  if (!flying()) { hl.x = HX; hl.y = 0; hl.vy = 0; hl.vx = 0; }
  hl.gy = Game.gy;
  if (!dlg) { foe.x = FX; foe.y = 0; foe.vy = 0; foe.vx = 0; foe.gy = Game.gy; }
  by.x = FX + 60; by.y = 0; by.vy = 0; by.vx = 0; by.gy = Game.gy;
};
let dlg = false;   // отпускаем жертву, когда нужно проверить промах
const step = (n = 1) => { for (let k = 0; k < n; k += 1) { pin(); raf(i * 1000 / 60); i += 1; } };
const shot = name => {
  Game.render();
  writeFileSync(`/tmp/hl-${name}.png`, Game.cv.toBuffer("image/png"));
  const c = Game.abilities.find(a => a.id === "laser" || a.id === "slam");
  console.log(name, "t", Game.time.toFixed(2), "hl", hl.state, "y", hl.y.toFixed(0),
    "foe", foe.hp, foe.state, "walt", by.hp, by.state,
    c ? `[${c.id} ${c.phase} beam ${(c.beamT || 0).toFixed(2)}]` : "",
    "slice", foe.laserSlice ? foe.laserSlice.progress.toFixed(2) : "-",
    "pieces", foe.gorePieces ? foe.gorePieces.length : 0);
};

for (let k = 0; k < 400 && hl.state !== "idle"; k += 1) step();
step(6);
Game.abilities.length = 0;
for (const f of Game.fighters) f.acd = {};
hl.abilityCD = 0; hl.state = "idle"; hl.st = 0;
foe.hp = mode === "kill" ? 22 : 100;

if (mode === "slam") {
  const ok = castAbility(hl, foe, "slam");
  console.log("cast slam", ok, "dist", Math.abs(foe.x - hl.x));
  if (!ok) process.exit(1);
  const marks = [.1, .3, .45, .55, .8, 1.1, 1.4, 1.7, 1.9, 2.1, 2.4, 3.0];
  let t0 = Game.time;
  for (const m of marks) { while (Game.time - t0 < m) step(); shot(`slam-${String(m).padStart(4, "0")}`); }
} else {
  const ok = castAbility(hl, foe, "laser");
  console.log("cast laser", ok, "dist", Math.abs(foe.x - hl.x));
  if (!ok) process.exit(1);
  const marks = mode === "miss"
    ? [.2, .5, .7, 1.2, 2.0, 3.0, 4.0, 4.8]
    : [.2, .5, .6, .9, 1.5, 2.4, 3.2, 4.1, 4.4, 4.7, 5.2, 6.2, 8.0];
  let t0 = Game.time;
  for (const m of marks) {
    if (mode === "miss" && m > 1.15) dlg = true;   // жертва вышла из-под луча
    while (Game.time - t0 < m) step();
    shot(`${mode}-${String(m).padStart(4, "0")}`);
  }
}
console.log("done");
