/*  Кадр для docs: клинч в финальной паре, когда арена уже в крови. */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";
const out = new URL("./.docs-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: { contents: `export { startGame } from '${process.cwd()}/src/core/game';
    export { Game } from '${process.cwd()}/src/core/world';
    export { startClinch } from '${process.cwd()}/src/core/clinch';`,
    resolveDir: process.cwd(), loader: "ts" },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  external: ["@napi-rs/canvas"], logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { startGame, Game, startClinch } = await import(out.href);
const api = startGame();
Game.autoSpawn = false;
const mine = ["jane", "negan", "homelander", "walt"].map(s => api.spawn(s));
Game.fighters = mine.slice();
const raf = window.__raf;
let n = 0, duo = false;
for (let i = 0; i < 60 * 120 && n < 10; i++) {
  raf(i * 1000 / 60);
  Game.fighters = Game.fighters.filter(f => f.hp > 0 || f.rag);
  const alive = Game.fighters.filter(f => f.hp > 0);
  if (alive.length === 2) duo = true;
  const st = Game.clinch;
  if (st && !globalThis.__c) { globalThis.__c = 1; console.log("clinch at", Game.time.toFixed(1), "alive", alive.length, "duo", duo); }
  if (!st) globalThis.__c = 0;
  if (duo && !st && alive.length === 2) {
    // финальная пара: ставим их в захват той же функцией, что и ИИ, — иначе
    // кадр ловится случайно и почти никогда
    const [A, B] = alive;
    if (A.state === "idle" && B.state === "idle" && Math.abs(A.x - B.x) < 78) startClinch(A, B, "press");
  }
  if (duo && st && alive.length === 2 && st.t > .55 && st.t < 1.4) {
    Game.render();
    writeFileSync(`/tmp/duel-${n}.png`, Game.cv.toBuffer("image/png"));
    console.log("кадр", n, "t", Game.time.toFixed(1), "a", st.a.skin, "b", st.b.skin, "p", st.p.toFixed(2), "knee", !!st.knee);
    n++;
    for (let j = 0; j < 240 && n < 10; j++, i++) raf(i * 1000 / 60);
  }
}
