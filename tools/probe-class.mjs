/*  Классы бойцов: что класс меняет и как это смотрится в бою.
 *
 *  node tools/probe-class.mjs            — таблица классов и производных чисел
 *  node tools/probe-class.mjs duel [n] [мой] [его]  — n дуэлей (по умолчанию
 *                                          Джейн против Нигана)
 *  node tools/probe-class.mjs duel [n] [мой] [его] flat
 *                                          то же, но с обнулёнными множителями
 *                                          класса: видно, что именно он даёт
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const mode = process.argv[2] || "table";
const duels = Number(process.argv[3] || 10);
const flat = process.argv.slice(3).includes("flat");
const hero = process.argv[4] && process.argv[4] !== "flat" ? process.argv[4] : "jane";
const rival = process.argv[5] && process.argv[5] !== "flat" ? process.argv[5] : "negan";

const out = new URL("./.class-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: {
    contents: `export { startGame } from '${process.cwd()}/src/core/game';
      export { Game } from '${process.cwd()}/src/core/world';
      export { CLASSES, SKIN_CLASS, classOf, classMembers } from '${process.cwd()}/src/core/classes';
      export { abilitiesOf } from '${process.cwd()}/src/core/abilities';`,
    resolveDir: process.cwd(), loader: "ts",
  },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  external: ["@napi-rs/canvas"], logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { startGame, Game, CLASSES, SKIN_CLASS, classOf, classMembers, abilitiesOf } =
  await import(out.href + "?" + Date.now());

if (flat) {
  // «Как все»: единицы по всем статьям. Способности остаются на месте.
  Object.assign(CLASSES.trickster, { dmg: 1, speed: 1, agility: 1, hp: 1 });
}

const api = startGame();
// Кадры крутим сами: время для игры — наши отметки, а не часы машины.
let stamp = 0;

function table() {
  for (const id of Object.keys(CLASSES)) {
    const c = CLASSES[id];
    console.log(`${c.label} (${id}): ${c.tagline}`);
    console.log(`  урон ×${c.dmg}  скорость ×${c.speed}  ловкость ×${c.agility}  здоровье ×${c.hp}`);
    console.log(`  в классе: ${classMembers(id).join(", ") || "никого"}`);
  }
  console.log("");
  const jane = api.spawn("jane");
  const negan = api.spawn("negan");
  for (const f of [jane, negan]) {
    const c = classOf(f.skin);
    console.log(`${f.name} [${c.label}]`);
    console.log(`  класс: ${f.skin}`);
    console.log(`  здоровье: ${f.hp} / ${f.maxHp}`);
    console.log(`  множитель скорости: ${f.speedMul().toFixed(3)}  (вес × класс)`);
    console.log(`  множитель урона: ${f.dmgMul().toFixed(3)}  → джеб 4 = ${(4 * f.dmgMul()).toFixed(2)},` +
      ` кросс 6 = ${(6 * f.dmgMul()).toFixed(2)}, колено 8 = ${(8 * f.dmgMul()).toFixed(2)},` +
      ` апперкот 13 = ${(13 * f.dmgMul()).toFixed(2)}`);
    console.log(`  ловкость: ${f.agility().toFixed(2)} → перекат ${(5 / f.agility()).toFixed(1)}–` +
      `${(8 / f.agility()).toFixed(1)} с, блок ${(1.8 / f.agility()).toFixed(1)}–${(3 / f.agility()).toFixed(1)} с`);
    if (abilitiesOf(f.skin).length) {
      console.log(`  способности: кружка 8 = ${Math.round(8 * f.dmgMul())},` +
        ` диван 26 = ${Math.round(26 * f.dmgMul())}`);
    }
  }
}

async function duel() {
  const FPS = 60;
  let janeWins = 0, foeWins = 0, draws = 0;
  const hpLeft = [];
  for (let n = 0; n < duels; n += 1) {
    Game.clear();
    Game.autoSpawn = false;
    const jane = api.spawn(hero);
    const foe = api.spawn(rival);
    Game.fighters = [jane, foe];
    Game.findBestOpponent = f => (f === jane ? foe : jane);
    const raf = window.__raf;
    let t0 = Game.time, frames = 0;
    for (let i = 0; i < 90 * FPS; i += 1) {
      raf((stamp += 1000 / FPS));
      frames += 1;
      if (jane.hp <= 0 || foe.hp <= 0) break;
      if (Game.time - t0 > 90) break;
    }
    if (process.env.DUEL_DEBUG) {
      console.log(`  дуэль ${n + 1}: кадров ${frames}, время ${(Game.time - t0).toFixed(1)} с,` +
        ` jane ${Math.round(jane.hp)}, negan ${Math.round(foe.hp)},` +
        ` состояния ${jane.state}/${foe.state}`);
    }
    if (jane.hp <= 0 && foe.hp > 0) foeWins += 1;
    else if (foe.hp <= 0 && jane.hp > 0) { janeWins += 1; hpLeft.push(jane.hp); }
    else draws += 1;
  }
  const avg = hpLeft.length ? hpLeft.reduce((a, b) => a + b, 0) / hpLeft.length : 0;
  console.log(`${hero} против ${rival}${flat ? " (класс обнулён)" : ""}: ${duels} дуэлей`);
  console.log(`  побед ${hero}: ${janeWins}, побед ${rival}: ${foeWins}, ничьих: ${draws}`);
  console.log(`  средний остаток hp у ${hero} после победы: ${avg.toFixed(0)}`);
}

if (mode === "duel") await duel();
else table();
