/*  Пробник обрыва: бьют Джейн посреди жеста. До 90 % — дивана нет, после —
 *  диван всё равно падает. Плюс смотрим, во что уходит кулдаун.
 *
 *  node tools/probe-interrupt.mjs
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const out = new URL("./.int-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: {
    contents: `export { startGame } from '${process.cwd()}/src/core/game';
      export { Game } from '${process.cwd()}/src/core/world';
      export { castAbility, resetAbilities, abilityCdLeft } from '${process.cwd()}/src/core/abilities';`,
    resolveDir: process.cwd(), loader: "ts",
  },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  external: ["@napi-rs/canvas"], logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { startGame, Game, castAbility, resetAbilities, abilityCdLeft } = await import(out.href);

const api = startGame();
Game.autoSpawn = false;
const jane = api.spawn("jane");
const foe = api.spawn("negan");
Game.fighters = [jane, foe];
Game.findBestOpponent = f => (f === jane ? foe : jane);

const raf = window.__raf;
const JX = Math.round(Game.W * .36), FX = Math.round(Game.W * .64);
let i = 0;
const pin = () => {
  jane.x = JX; jane.vx = 0;
  foe.x = FX; foe.vx = 0; foe.y = 0; foe.vy = 0;
  jane.gy = Game.gy; foe.gy = Game.gy;
};
const step = (n = 1) => { for (let k = 0; k < n; k += 1) { pin(); raf(i * 1000 / 60); i += 1; } };
const sofas = () => (Game.abilities || []).filter(a => a.id === "sofa").length;

for (let k = 0; k < 300 && (jane.state !== "idle" || foe.state !== "idle"); k += 1) step();

function run(at) {
  resetAbilities();
  for (const f of [jane, foe]) { f.abilityCD = 0; f.abilityCDs = {}; f.hp = 100; }
  jane.state = "idle"; jane.st = 0;
  const ok = castAbility(jane, foe, "sofa");
  if (!ok) { console.log("cast failed"); process.exit(1); }
  const t0 = Game.time;
  const g = Game.abilities[0].def.gesture;
  while (Game.time - t0 < g * at) step();
  // удар по Джейн: и урон, и сбитая стойка
  jane.hp -= 6;
  jane.state = "push_stagger"; jane.st = 0;
  step(2);
  const gone = sofas() === 0;
  const cd = abilityCdLeft(jane, "sofa");
  // ждём падения
  while (Game.time - t0 < 2.2) step();
  const landed = sofas() > 0 ? !!Game.abilities.find(a => a.id === "sofa").hit : false;
  const foeHp = foe.hp;
  console.log(`at ${(at * 100).toFixed(0)}% gesture=${g} → живых диванов ${gone ? 0 : 1},` +
    ` кд ${cd.toFixed(2)} с, приземлился ${landed}, у жертвы ${foeHp} hp`);
  step(120);
  Game.render();
}
run(.45);
run(.95);
writeFileSync("/tmp/int.png", Game.cv.toBuffer("image/png"));
