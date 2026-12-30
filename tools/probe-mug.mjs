/*  Пробник кружки: Джейн отходит, достаёт кружку из-за спины и швыряет.
 *  Снимаем фазы — достал, замах, бросок, полёт (с паром), удар и осколки.
 *
 *  node tools/probe-mug.mjs [near|far|floor]
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const mode = process.argv[2] || "far";
const out = new URL("./.mug-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: {
    contents: `export { startGame } from '${process.cwd()}/src/core/game';
      export { Game } from '${process.cwd()}/src/core/world';
      export { castAbility, resetAbilities } from '${process.cwd()}/src/core/abilities';`,
    resolveDir: process.cwd(), loader: "ts",
  },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  external: ["@napi-rs/canvas"], logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { startGame, Game, castAbility, resetAbilities } = await import(out.href);

const api = startGame();
Game.autoSpawn = false;
const jane = api.spawn("jane");
const foe = api.spawn("negan");
Game.fighters = [jane, foe];
Game.findBestOpponent = f => (f === jane ? foe : jane);

const raf = window.__raf;
const JX = Math.round(Game.W * .30);
const D = mode === "near" ? 190 : 300;
const FX = JX + D;
let foeOff = null;
const pin = () => {
  jane.x = JX; jane.vx = 0;
  const fx = foeOff === null ? FX : JX + foeOff;
  foe.x = fx; foe.y = 0; foe.vy = 0; foe.vx = 0;
  jane.gy = Game.gy; foe.gy = Game.gy;
};
let i = 0;
const step = (n = 1) => { for (let k = 0; k < n; k += 1) { pin(); raf(i * 1000 / 60); i += 1; } };
const shot = (name) => {
  Game.render();
  writeFileSync(`/tmp/mug-${name}.png`, Game.cv.toBuffer("image/png"));
  console.log(name, "t", Game.time.toFixed(2), "jane", jane.state, "foe", foe.state,
    "hp", foe.hp, "mugs", (Game.abilities || []).filter(a => a.id === "mug").length,
    "list", (Game.abilities || []).map(a => a.id + ":" + a.t.toFixed(2)).join(","), "janecd", jane.abilityCD.toFixed(2),
    "proj", (() => { const m = (Game.abilities||[]).find(a => a.id === "mug"); if (!m || !m.proj) return "-"; const p = m.proj; return `${p.x|0},${p.y|0} v${p.vx|0},${p.vy|0}`; })(), "gy", Game.gy|0, "foegy", foe.gy|0);
};

for (let k = 0; k < 300 && (jane.state !== "idle" || foe.state !== "idle"); k += 1) step();
step(6);
shot("00-before");

Game.abilities.length = 0;
resetAbilities();
jane.abilityCD = 0; jane.abilityCDs = { sofa: 999 };
jane.state = "idle"; jane.st = 0;
const ok = castAbility(jane, foe, "mug");
console.log("cd", jane.abilityCD, "clinch", !!Game.clinch, "cast", ok, "range", Math.abs(foe.x - jane.x), "mode", mode);
if (!ok) process.exit(1);

const marks = [.10, .20, .28, .34, .40, .46, .55, .70, .85, .98, 1.04, 1.10, 1.20, 1.32, 1.55, 1.9];
let t0 = Game.time;
for (const m of marks) {
  // мимо: уводим жертву уже после броска — кружка летит в пол
  if (mode === "floor" && foeOff === null && m >= .5) foeOff = -190;
  while (Game.time - t0 < m) step();
  shot("t" + m.toFixed(2).replace(".", ""));
}
