/*  Сколько раз бойцы берут в удушение и сколько раз упускают такую возможность.
 *
 *  Удушение в игре возможно только с открытого окна: враг промахнулся (overextend)
 *  или боец зашёл ему за спину перекатом. Считаем ровно это: сколько таких окон
 *  было, сколько из них закончилось хватом за шею и сколько — обычной серией.
 *
 *  node tools/probe-choke.mjs [seconds] [skins...]
 *  node tools/probe-choke.mjs 90 jane negan
 *  node tools/probe-choke.mjs 90 negan walt
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const seconds = Number(process.argv[2] || 90);
const skins = process.argv.slice(3);
const roster = skins.length >= 2 ? skins : ["jane", "negan"];
const FPS = 60;

const out = new URL("./.choke-bundle.mjs", import.meta.url);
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
const fighters = roster.map(skin => api.spawn(skin));
Game.fighters = fighters;
const [a, b] = fighters;
Game.findBestOpponent = f => (f === a ? b : a);

const raf = window.__raf;
let i = 0;
const step = (n = 1) => { for (let k = 0; k < n; k += 1) { raf((i * 1000) / 60); i += 1; } };
for (let k = 0; k < 400 && fighters.some(f => f.state !== "idle"); k += 1) step();
const mid = Math.round(Game.W / 2);
a.x = mid - 70; b.x = mid + 70;

const moves = { attack: 0, hop: 0, duck: 0, roll: 0, guard: 0, overextend: 0, flank: 0, choke: 0 };
const openings = [];
const chokes = [];
const flanked = [];
const open = new Map();       // кто уже учтён в текущем окне
for (const f of fighters) { f.mindSeen = 0; }
const opened = new Set();
for (let frame = 0; frame < seconds * FPS; frame += 1) {
  const prev = fighters.map(f => f.state);
  step();
  fighters.forEach((f, k) => { if (f.state !== prev[k] && moves[f.state] !== undefined) moves[f.state] += 1; });
  for (const f of fighters) {
    // окно: враг промахнулся именно по этому бойцу
    if (f.state === "overextend" && f.overextendFor) {
      const key = `${f.id}:${f.overextendStamp}`;
      if (!opened.has(key)) {
        opened.add(key);
        openings.push({ t: Game.time, by: f.overextendFor.id });
      }
    }
    // Считаем входы в состояние, а не кадры: один длинный хват — это один хват.
    const was = prev[fighters.indexOf(f)];
    if (f.state === "flank" && was !== "flank") flanked.push({ t: Game.time, by: f.id, target: f.flankTarget?.id });
    if (f.state === "choke" && was !== "choke" && f.chokeTarget) {
      chokes.push({ t: Game.time, by: f.id, target: f.chokeTarget.id });
    }
  }
}

const who = id => { const f = fighters.find(x => x.id === id); return f ? f.skin : `#${id}`; };
const per = f => ({
  skin: f.skin,
  hp: Math.round(f.hp),
  state: f.state,
  openings: openings.filter(o => o.by === f.id).length,
  flanks: flanked.filter(o => o.by === f.id).length,
  chokes: chokes.filter(o => o.by === f.id).length,
});
for (const c of chokes) console.log(`удушение ${c.t.toFixed(1)}s ${who(c.by)} -> ${who(c.target)}`);
for (const f of flanked.slice(0, 6)) console.log(`заход со спины ${f.t.toFixed(1)}s ${who(f.by)} -> ${who(f.target)}`);
console.log(JSON.stringify({
  seconds,
  roster: fighters.map(f => f.skin),
  moves,
  openings: openings.length,
  flanks: flanked.length,
  chokes: chokes.length,
  per: fighters.map(per),
}, null, 1));
