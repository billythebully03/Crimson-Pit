/*  Что боец делает, пока враг в отключке.
 *
 *  Сцена: дуэль, враг уложен в регдолл и лежит долго (каждый раз, когда он
 *  начинает вставать, его снова роняют — так окно не кончается). Пишем, как
 *  меняется дистанция, сколько кадров боец стоит на месте, приседает ли и
 *  бросает ли способность.
 *
 *  node tools/probe-downed.mjs [skin] [foe] [seconds]
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const skin = process.argv[2] || "jane";
const foeSkin = process.argv[3] || "negan";
const seconds = Number(process.argv[4] || 4);
// hold — держим способности на кулдауне: проверяем окно, в котором бросок
// ещё не готов и боец не может просто ждать в стойке.
const hold = process.argv[5] === "hold";

const out = new URL("./.downed-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: {
    contents: `export { startGame } from '${process.cwd()}/src/core/game';
      export { Game } from '${process.cwd()}/src/core/world';
      export { abilitiesOf } from '${process.cwd()}/src/core/abilities';`,
    resolveDir: process.cwd(), loader: "ts",
  },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  external: ["@napi-rs/canvas"], logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { startGame, Game, abilitiesOf } = await import(out.href + "?" + Date.now());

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

const mid = Math.round(Game.W / 2);
me.x = mid - 70; me.vx = 0;
foe.x = mid + 40; foe.vx = 0;
me.acd = {}; me.abilityCD = 0;
step(2);

// Окно: враг лежит. Каждый раз, когда он собрался вставать, роняем снова.
foe.toRagdoll(-150, 200);
me.state = "idle"; me.st = 0; me.atk = null; me.vx = 0;
if (me.mind) me.mind.combo = null;
me.attackWait = 9;

const samples = [];
let crouchFrames = 0, idleFrames = 0, vaultFrames = 0, casts = 0;
const seenCast = new Set();
for (let f = 0; f < seconds * 60; f += 1) {
  step();
  if (foe.state !== "ragdoll") { foe.toRagdoll(-150, 160); }
  if (me.crouchActive || me.state === "duck") crouchFrames += 1;
  if (me.state === "idle" && Math.abs(me.vx) < 6) idleFrames += 1;
  if (me.state === "air" && me.bodyJump) vaultFrames += 1;
  for (const c of Game.abilities) if (!seenCast.has(c)) { seenCast.add(c); casts += 1; }
  if (hold) { me.acd = { mug: 5, sofa: 11 }; me.abilityCD = 5; }
  if (f % 15 === 0) {
    samples.push({
      t: +Game.time.toFixed(2),
      x: Math.round(me.x),
      dist: Math.round(Math.abs(foe.x - me.x)),
      state: me.state,
      act: me.mindAct,
      mode: me.autopilot?.mode,
      y: Math.round(me.y),
    });
  }
}
for (const s of samples) {
  console.log(`${String(s.t).padStart(5)}s x ${String(s.x).padStart(4)} dist ${String(s.dist).padStart(4)} ` +
    `state ${s.state.padEnd(9)} act ${String(s.act).padEnd(7)} mode ${String(s.mode).padEnd(13)} y ${s.y}`);
}
const dists = samples.map(s => s.dist);
console.log(JSON.stringify({
  skin, foeSkin, seconds,
  startDist: dists[0], endDist: dists[dists.length - 1],
  minDist: Math.min(...dists), maxDist: Math.max(...dists),
  idlePct: Math.round((idleFrames / (seconds * 60)) * 100),
  crouchPct: Math.round((crouchFrames / (seconds * 60)) * 100),
  vaultFrames, casts,
  abilities: abilitiesOf(skin).map(a => a.id),
  cd: JSON.stringify(me.acd || {}),
}, null, 1));
