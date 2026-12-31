/*  Прыжок через лежачего.
 *
 *  Сцена: враг лежит между бойцом и свободной половиной арены, за спиной у
 *  бойца — стена. Места на бросок с этой стороны нет, а с той — есть: либо
 *  разбег и прыжок через тело, либо отход шагом. Пишем, что выбрал боец.
 *
 *  node tools/probe-vault.mjs [skin] [foe]
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const skin = process.argv[2] || "jane";
const foeSkin = process.argv[3] || "negan";

const out = new URL("./.vault-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: {
    contents: `export { startGame } from '${process.cwd()}/src/core/game';
      export { Game } from '${process.cwd()}/src/core/world';`,
    resolveDir: process.cwd(), loader: "ts",
  },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  external: ["@napi-rs/canvas"], logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { startGame, Game } = await import(out.href + "?" + Date.now());

const api = startGame();
Game.autoSpawn = false;
const me = api.spawn(skin);
const foe = api.spawn(foeSkin);
Game.fighters = [me, foe];
Game.findBestOpponent = f => (f === me ? foe : me);

const raf = window.__raf;
let i = 0;
const step = (n = 1) => { for (let k = 0; k < n; k += 1) { raf((i * 1000) / 60); i += 1; } };
for (let k = 0; k < 400 && (me.state !== "idle" || foe.state !== "idle"); k += 1) step();

// Враг падает на месте (мягкий нокдаун), тело оседает — и только потом
// боец встаёт так, чтобы за спиной у него была стена, а арена — за телом.
me.x = 190; me.vx = 0;
foe.x = 300; foe.vx = 0;
me.acd = {}; me.abilityCD = 0;
step(2);
foe.toRagdoll(-40, 0, true);
step(30);
const bodyX = foe.rag ? foe.rag.p.pel.x : foe.x;
me.x = Math.max(96, bodyX - 104); me.vx = 0;
me.state = "idle"; me.st = 0; me.atk = null;
if (me.mind) me.mind.combo = null;
me.attackWait = 9;
me.hp = 60;
step(2);

let jumps = 0, vaultFrames = 0, walked = 0;
const log = [];
for (let f = 0; f < 150; f += 1) {
  const wasJump = me.bodyJump;
  step();
  if (foe.state !== "ragdoll") foe.toRagdoll(-120, 140);
  if (me.bodyJump && !wasJump) jumps += 1;
  if (me.mindAct === "vault") vaultFrames += 1;
  if (me.state === "idle" && Math.abs(me.vx) > 20) walked += 1;
  if (f % 6 === 0) {
    log.push(`${Game.time.toFixed(2)}s x ${Math.round(me.x)} dist ${Math.round(Math.abs(foe.x - me.x))} ` +
      `state ${me.state.padEnd(5)} vx ${String(Math.round(me.vx)).padStart(4)} y ${String(Math.round(me.y)).padStart(3)} ` +
      `act ${String(me.mindAct).padEnd(7)} jump ${me.bodyJump ? 1 : 0} foe ${foe.state}`);
  }
}
console.log(log.join("\n"));
console.log(JSON.stringify({ skin, foeSkin, jumps, vaultFrames, walked, endX: Math.round(me.x) }, null, 1));
