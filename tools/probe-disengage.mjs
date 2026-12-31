/*  Пробник тактики: как Джейн выходит из боя под способность.
 *
 *  Проверяет боевой ИИ (`mind.ts`, блок 0c):
 *    1. Джейн пятится только тогда, когда враг занят собой (встаёт с пола,
 *       стаггер, рекойл) — то есть не разворачивается спиной под удар;
 *    2. бросок идёт с дистанции: с запасом над минимальной дальностью
 *       способности или по лежачему;
 *    3. серию она рвёт только ради настоящей отключки (стаггер, регдолл),
 *       а не ради собственного джеба.
 *
 *  node tools/probe-disengage.mjs [seconds] [opponent]
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const seconds = Number(process.argv[2] || 40);
const enemy = process.argv[3] || "negan";
const FPS = 60;

const out = new URL("./.disengage-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: {
    contents: `export { startGame } from '${process.cwd()}/src/core/game';
      export { Game } from '${process.cwd()}/src/core/world';
      export { abilitiesOf, abilityReady } from '${process.cwd()}/src/core/abilities';`,
    resolveDir: process.cwd(), loader: "ts",
  },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  external: ["@napi-rs/canvas"], logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { startGame, Game, abilitiesOf, abilityReady } = await import(out.href + "?" + Date.now());

const api = startGame();
Game.autoSpawn = false;
const jane = api.spawn("jane");
const foe = api.spawn(enemy);
Game.fighters = [jane, foe];
Game.findBestOpponent = f => (f === jane ? foe : jane);

const MUG = abilitiesOf("jane").find(a => a.id === "mug");
// Окно отхода — только там, где врага всё равно не достать.
const OPENING = ["ragdoll", "stagger_fall", "getup"];
const BIG = ["ragdoll", "stagger_fall", "getup"];
const NEAR = MUG.minRange + 120;   // столько нужно, чтобы бросать не в обмен

const raf = window.__raf;
const counts = { backs: 0, backsDumb: 0, backsBlind: 0, holds: 0, casts: 0, castsClose: 0, castsFromCombo: 0,
  opp: 0, oppBig: 0, oppFree: 0, ragdolls: 0 };
const log = [];
let lastHp = foe.hp;
let wasRag = false;

for (let i = 0; i < seconds * FPS; i += 1) {
  const opening = OPENING.includes(foe.state);
  const big = BIG.includes(foe.state);
  const dist = Math.abs(foe.x - jane.x);
  const away = Math.sign(jane.x - foe.x) || 1;
  const room = away > 0 ? jane.maxX - jane.x : jane.x - jane.minX;
  const facing = jane.dir === Math.sign(foe.x - jane.x);
  const inCombo = !!(jane.mind && jane.mind.combo);
  const moveable = ["idle", "run", "guard"].includes(jane.state);
  const ready = abilityReady(jane) && moveable;

  if (ready && opening && dist > 110 && room > 110) {
    counts.opp += 1;
    if (big) counts.oppBig += 1;
    if (!inCombo) counts.oppFree += 1;
  }

  const hadMug = Game.abilities.some(a => a.id === "mug");
  raf((i * 1000) / FPS);
  const mug = Game.abilities.find(a => a.id === "mug");

  if (jane.mindAct === 'back') {
    counts.backs += 1;
    if (!opening) counts.backsDumb += 1;
    if (!facing) counts.backsBlind += 1;   // развернулся спиной
  }
  if (jane.mindAct === 'hold') counts.holds += 1;
  if (mug && !hadMug) {
    counts.casts += 1;
    const d = Math.abs(foe.x - jane.x);
    if (!big && d < NEAR) counts.castsClose += 1;
    if (inCombo && !big) counts.castsFromCombo += 1;
    log.push(`  каст #${counts.casts} t=${(i / FPS).toFixed(1)} дистанция ${Math.round(d)}` +
      ` враг ${foe.state}${inCombo ? " (из серии)" : ""}`);
  }
  if (foe.state === "ragdoll" && !wasRag) counts.ragdolls += 1;
  wasRag = foe.state === "ragdoll";
  lastHp = foe.hp;
  if (jane.hp <= 0 || foe.hp <= 0) break;
}

Game.render();
writeFileSync("/tmp/disengage.png", Game.cv.toBuffer("image/png"));
console.log(log.join("\n"));
console.log(`Джейн против ${enemy}:`);
console.log(`  кастов кружки: ${counts.casts}`);
console.log(`  кастов в упор без отключки: ${counts.castsClose}`);
console.log(`  кастов из серии без отключки: ${counts.castsFromCombo}`);
console.log(`  кадров отхода: ${counts.backs}, из них без окна: ${counts.backsDumb} (стык состояний),` +
  ` спиной к врагу: ${counts.backsBlind}`);
console.log(`  кадров ожидания на дистанции: ${counts.holds}`);
console.log(`  кадров «готов и есть окно»: ${counts.opp} (настоящая отключка ${counts.oppBig}, вне серии ${counts.oppFree})`);
console.log(`  падений врага в регдолл: ${counts.ragdolls}`);
console.log(`  hp: Джейн ${Math.round(jane.hp)} / ${jane.maxHp}, ${enemy} ${Math.round(foe.hp)} / ${foe.maxHp}`);
// пара кадров на стыке состояний — не нарушение: состояние врага читается
// между кадрами, и отход успевает начаться в том же кадре, где оно кончилось.
const bad = counts.castsClose + counts.castsFromCombo + counts.backsBlind + (counts.backsDumb > 3 ? 1 : 0);
console.log("  вердикт:", bad === 0 ? "OK" : "ПРОБЛЕМА");
process.exitCode = bad === 0 ? 0 : 1;
