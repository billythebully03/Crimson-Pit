/*  Прогон настоящей свалки с тележкой способностей: сколько раз Джейн роняет
 *  диван, попала ли она, кого вбила в сиденье и кого расплющило.
 *
 *  node tools/probe-ability.mjs [seconds]
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";

const seconds = Number(process.argv[2] || 60);
const FPS = 60;
const out = new URL("./.ability-bundle.mjs", import.meta.url);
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
const { startGame, Game } = await import(out.href);

const api = startGame();
const roster = process.argv[3] === "duo" ? ["jane", "negan"]
  : process.argv[3] === "hl" ? ["homelander", "negan", "walt"]
  : ["jane", "negan", "walt", "saul"];
for (const skin of roster) api.spawn(skin);
const raf = window.__raf;
const seen = new Set();
let casts = 0, pins = 0, kills = 0, misses = 0;
let t = 0;
for (let frame = 0; frame < seconds * FPS; frame += 1) {
  t += 1000 / FPS;
  raf(t);
  if (globalThis.__shotAt && Game.time > globalThis.__shotAt && !globalThis.__shotDone) {
    globalThis.__shotDone = true;
    Game.render();
    writeFileSync("/tmp/ability-live.png", Game.cv.toBuffer("image/png"));
    console.log("  shot at", Game.time.toFixed(1));
  }
  for (const c of Game.abilities) {
    if (!seen.has(c)) {
      seen.add(c);
      casts += 1;
      console.log(`cast at ${Game.time.toFixed(1)}s ${c.id} ${c.caster.skin} -> ${c.victim?.skin} dx ${Math.round(Math.abs(c.caster.x - (c.victim?.x ?? 0)))}`);
    }
    if (c.hit && !c.__counted) {
      c.__counted = true;
      if (c.missed) { misses += 1; console.log(`  miss at ${Game.time.toFixed(1)}s`); }
      if (c.kind === "pin") { pins += 1; }
      if (c.kind === "knock") console.log(`  knock at ${Game.time.toFixed(1)}s ${c.victim?.skin} hp ${Math.round(c.victim?.hp)}`);
      if (c.kind === "kill") { kills += 1; console.log(`  kill at ${Game.time.toFixed(1)}s ${c.victim?.skin}`); }
      globalThis.__shotAt = Game.time + .9;
    }
  }
}
const states = {};
for (const f of Game.fighters) states[f.state] = (states[f.state] || 0) + 1;
const janes = Game.fighters.filter(f => f.skin === "jane").map(f => `${Math.round(f.hp)}hp ${f.state} cd ${(f.abilityCD || 0).toFixed(1)}`);
console.log(JSON.stringify({ casts, pins, kills, misses, fighters: Game.fighters.length, states, ko: Game.koCount, janes }, null, 1));
