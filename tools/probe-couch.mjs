/*  Пробник дивана: ставим Джейн и жертву, зовём способность и снимаем кадры по
 *  фазам — замах, дуга кистей, падение, удар, застревание, расплющивание.
 *
 *  node tools/probe-couch.mjs [kill]
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const kill = process.argv[2] === "kill";
const out = new URL("./.couch-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: {
    contents: `export { startGame } from '${process.cwd()}/src/core/game';
      export { Game } from '${process.cwd()}/src/core/world';
      export { castAbility, abilitiesOf } from '${process.cwd()}/src/core/abilities';`,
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
const foe = api.spawn("negan");
Game.fighters = [jane, foe];
Game.findBestOpponent = f => (f === jane ? foe : jane);

const raf = window.__raf;
const JX = Math.round(Game.W * .36), FX = Math.round(Game.W * .64);
const pin = () => {
  jane.x = JX; jane.y = 0; jane.vy = 0; jane.vx = 0;
  foe.x = FX; foe.y = 0; foe.vy = 0; foe.vx = 0;
  jane.gy = Game.gy; foe.gy = Game.gy;
};
let i = 0;
const step = (n = 1) => { for (let k = 0; k < n; k += 1) { pin(); raf(i * 1000 / 60); i += 1; } };
const shot = (name) => {
  Game.render();
  writeFileSync(`/tmp/couch-${name}.png`, Game.cv.toBuffer("image/png"));
  console.log(name, "t", Game.time.toFixed(2), "jane", jane.state, "foe", foe.state,
    "hp", foe.hp, "abilities", Game.abilities.length);
};

// ждём, пока оба выйдут из спавна
for (let k = 0; k < 300 && (jane.state !== "idle" || foe.state !== "idle"); k += 1) step();
step(6);
shot("00-before");

// своей рукой: снимаем всё, что ИИ успел позвать, и обнуляем кулдаун
if (kill) foe.hp = 18;
Game.abilities.length = 0;
jane.abilityCD = 0;
jane.state = 'idle'; jane.st = 0;
const ok = castAbility(jane, foe, 'sofa');
console.log("cast", ok, "hp", foe.hp, "range", Math.abs(foe.x - jane.x));
if (!ok) process.exit(1);

const marks = [.08, .16, .24, .30, .34, .38, .42, .45, .52, .62, .74, .84, .92, 1.0, 1.08, 1.25, 1.6, 2.4, 3.2, 4.2, 5.2, 6.2];
let t0 = Game.time;
for (const m of marks) {
  while (Game.time - t0 < m) step();
  shot(`${String(m).padStart(5, "0")}`);
}
