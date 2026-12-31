/*  Пробник площадного дивана: Джейн роняет диван в толпу из трёх бойцов.
 *  Проверяем, что достаётся всем в полосе удара, а не только тому, на кого
 *  способность позвали, и что урон падает от центра к краю.
 *
 *  node tools/probe-zonal.mjs [kill]
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const kill = process.argv[2] === "kill";
const out = new URL("./.zonal-bundle.mjs", import.meta.url);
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
const jane = api.spawn("jane");
const near = api.spawn("negan");
const mid = api.spawn("walt");
const far = api.spawn("saul");
Game.fighters = [jane, near, mid, far];
Game.findBestOpponent = f => (f === jane ? near : jane);

const raf = window.__raf;
const JX = Math.round(Game.W * .18);
// цель — средний; соседи стоят вплотную и на краю полосы удара
const SPOTS = [[near, JX + 330], [mid, JX + 400], [far, JX + 520]];
const pin = () => {
  jane.x = JX; jane.y = 0; jane.vy = 0; jane.vx = 0; jane.gy = Game.gy;
  for (const [f, x] of SPOTS) {
    f.x = x; f.y = 0; f.vy = 0; f.vx = 0; f.gy = Game.gy;
  }
};
let i = 0;
const step = (n = 1) => { for (let k = 0; k < n; k += 1) { pin(); raf(i * 1000 / 60); i += 1; } };
const shot = name => {
  Game.render();
  writeFileSync(`/tmp/zonal-${name}.png`, Game.cv.toBuffer("image/png"));
};
const states = () => SPOTS.map(([f]) => `${f.skin}:hp${f.hp}:${f.state}`).join("  ");

for (let k = 0; k < 300 && jane.state !== "idle"; k += 1) step();
step(6);
if (kill) for (const [f] of SPOTS) f.hp = 30;

Game.abilities.length = 0;
for (const f of Game.fighters) f.acd = {};
jane.abilityCD = 0; jane.state = "idle"; jane.st = 0;
const ok = castAbility(jane, mid, "sofa");
console.log("cast", ok, "dist to mid", Math.abs(mid.x - jane.x));
console.log("before  ", states());
if (!ok) process.exit(1);

let t0 = Game.time;
const at = async m => { while (Game.time - t0 < m) step(); shot(String(m).padStart(5, "0")); console.log("t", m.toFixed(2), states()); };
for (const m of [.4, .8, 1.0, 1.06, 1.2, 1.5, 2.2, 3.0]) await at(m);
console.log("done");
