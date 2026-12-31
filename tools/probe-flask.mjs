/*  Пробник колбы Уолтера: он кидает кислоту в толпу из трёх.
 *  Смотрим по кадрам: жест, натягивание костюма, дым, силуэты, кто выскочил,
 *  кто осел на колени, ожоги.
 *
 *  node tools/probe-flask.mjs [моменты через запятую]
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const marks = (process.argv[2] || "0.30,0.62,0.95,1.06,1.20,1.55,2.10,2.70,3.40,5.40,6.40")
  .split(",").map(Number);

const out = new URL("./.flask-bundle.mjs", import.meta.url);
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
const walt = api.spawn("walt");
const a = api.spawn("negan");
const b = api.spawn("saul");
const c = api.spawn("chester");
Game.fighters = [walt, a, b, c];
Game.findBestOpponent = f => (f === walt ? b : walt);

const raf = window.__raf;
const WX = Math.round(Game.W * .16);
const CX = Math.round(Game.W * .52);          // куда летит колба
const SPOTS = [[a, CX - 40], [b, CX + 6], [c, CX + 120]];
const pin = () => {
  if (!walt.rag) { walt.x = WX; walt.y = 0; walt.vy = 0; walt.vx = 0; walt.gy = Game.gy; }
  for (const [f, x] of SPOTS) {
    if (f.rag || f.gas) continue;
    f.x = x; f.y = 0; f.vy = 0; f.vx = 0; f.gy = Game.gy;
  }
};
let i = 0;
const step = (n = 1) => { for (let k = 0; k < n; k += 1) { pin(); raf(i * 1000 / 60); i += 1; } };
const shot = name => {
  Game.render();
  writeFileSync(`/tmp/flask-${name}.png`, Game.cv.toBuffer("image/png"));
};
const states = () => SPOTS.map(([f]) => `${f.skin}:hp${f.hp}:${f.state}${f.gas ? "/" + f.gas.type : ""}${f.burns.length ? "/b" + f.burns.length : ""}`).join("  ");

for (let k = 0; k < 400 && walt.state !== "idle"; k += 1) step();
step(8);
Game.abilities.length = 0;
for (const f of Game.fighters) f.acd = {};
walt.abilityCD = 0; walt.suit = 0; walt.state = "idle"; walt.st = 0;

const ok = castAbility(walt, b, "flask");
console.log("cast", ok, "walt->b", Math.abs(b.x - walt.x));
if (!ok) process.exit(1);

const t0 = Game.time;
for (const m of marks) {
  while (Game.time - t0 < m) step();
  shot(m.toFixed(2).padStart(5, "0"));
  if (process.env.LAYERS) {
    writeFileSync(`/tmp/flask-${m.toFixed(2)}-layer.png`, Game.abilityLayer.canvas.toBuffer("image/png"));
    writeFileSync(`/tmp/flask-${m.toFixed(2)}-body.png`, Game.bodyLayer.canvas.toBuffer("image/png"));
  }
  const cl = Game.abilities.find(x => x.id === "flask" && x.cloud);
  console.log("t", m.toFixed(2), "suit", (walt.suit || 0).toFixed(2),
    "dens", cl ? cl.cloud.dens.toFixed(2) : "-", "cl.t", cl ? cl.cloud.t.toFixed(2) : "-",
    "puffs", cl ? cl.cloud.puffs.length : 0, "|", states());
}
console.log("done");
