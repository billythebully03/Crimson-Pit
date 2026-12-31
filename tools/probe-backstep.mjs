/*  Кадры отхода: враг сбит, Джейн пятится лицом к нему и бросает с дистанции.
 *
 *  Сцена ставится руками: жертву держим в длинном стаггере, кружку разряжаем,
 *  а дальше всё решает боевой ИИ. Пишем три кадра в /tmp/back-*.png.
 *
 *  node tools/probe-backstep.mjs
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const out = new URL("./.backstep-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: {
    contents: `export { startGame } from '${process.cwd()}/src/core/game';
      export { Game } from '${process.cwd()}/src/core/world';
      export { abilityReady, abilitiesOf, abilityCdLeft } from '${process.cwd()}/src/core/abilities';`,
    resolveDir: process.cwd(), loader: "ts",
  },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  external: ["@napi-rs/canvas"], logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { startGame, Game, abilityReady, abilitiesOf, abilityCdLeft } = await import(out.href + "?" + Date.now());

const api = startGame();
Game.autoSpawn = false;
const jane = api.spawn("jane");
const foe = api.spawn("negan");
Game.fighters = [jane, foe];
Game.findBestOpponent = f => (f === jane ? foe : jane);

const raf = window.__raf;
let i = 0;
const step = (n = 1) => { for (let k = 0; k < n; k += 1) { raf((i * 1000) / 60); i += 1; } };
const shot = name => {
  Game.render();
  writeFileSync(`/tmp/back-${name}.png`, Game.cv.toBuffer("image/png"));
  console.log(name, "t", Game.time.toFixed(2), "jane", jane.state, "act", jane.mindAct,
    "vx", Math.round(jane.vx), "dir", jane.dir, "x", Math.round(jane.x),
    "| foe", foe.state, "x", Math.round(foe.x), "дистанция", Math.round(Math.abs(foe.x - jane.x)),
    "| способности", (Game.abilities || []).map(a => `${a.id}@${a.t.toFixed(2)}`).join(",") || "нет");
};

for (let k = 0; k < 400 && (jane.state !== "idle" || foe.state !== "idle"); k += 1) step();
const mid = Math.round(Game.W / 2);
jane.x = mid - 60; jane.vx = 0; jane.hp = 80;
foe.x = mid + 40; foe.vx = 0; foe.hp = 100;
jane.acd = {}; jane.abilityCD = 0; jane.abilityCDs = {};
step(2);
shot("0-stage");

// Окно: враг в регдолле, вставать ему ещё долго. Свою серию обрываем
// руками — иначе Джейн в этот кадр ещё в ударе и решает не она.
foe.toRagdoll(150, 220);
jane.state = "idle"; jane.st = 0; jane.atk = null; jane.vx = 0;
if (jane.mind) jane.mind.combo = null;
jane.attackWait = 9;
const dbg = () => {
  const defs = abilitiesOf("jane").map(d => `${d.id}:${abilityCdLeft(jane, d.id).toFixed(1)}`).join(",");
  console.log("   dbg", "ready", abilityReady(jane), "abilityCD", jane.abilityCD,
    "state", jane.state, "hp", Math.round(jane.hp), "y", jane.y,
    "cast", !!Game.abilities.length, "clinch", !!Game.clinch, defs,
    "think", jane.mind && jane.mind.abilityThink, "acd", JSON.stringify(jane.acd));
};
dbg();
step(10); shot("1-back"); dbg();
step(14); shot("2-back");
step(30); shot("3-wait");
// враг встаёт — вот и бросок с дистанции
for (let k = 0; k < 240; k += 1) {
  step();
  if (Game.abilities.some(a => a.id === "mug")) break;
}
step(20); shot("4-cast");
// кружка должна догнать его на вставании и снова уложить
for (let k = 0; k < 120; k += 1) {
  step();
  if (!Game.abilities.some(a => a.id === "mug")) break;
}
step(4); shot("5-hit");
