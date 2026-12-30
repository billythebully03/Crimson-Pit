/*  Снимки полёта: ждём нужный режим и сохраняем кадр.
 *  node tools/shot.mjs [outDir] */
import "./dom.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
const outDir = process.argv[2] || "/tmp/shots";
mkdirSync(outDir, { recursive: true });
const { startGame, Game } = await import("./.sim-bundle.mjs");

const api = startGame();
api.spawn("homelander");
api.spawn("jane");
api.spawn("negan"); api.spawn("walt"); api.spawn("saul");
const raf = window.__raf;
const h = Game.fighters.find(f => f.skin === "homelander");
const want = new Map([
  ["start", (s) => s.launched && s.t > .06],
  ["rise", (s) => s.t > .06],
  ["cruise", (s) => s.t > .3],
  ["ram", (s) => s.t > .45],
  ["grab", (s) => s.t > .2],
  ["carry", (s) => s.t > .5],
  ["brake", (s) => s.t > .3],
  ["laser", (s) => !!s.beam && s.t > .75],
  ["slam", (s) => s.t > .05],
]);
let t = 0;
for (let i = 0; i < 60 * 45 && want.size; i++) {
  t += 1000 / 60;
  raf(t);
  const s = h.flight;
  const test = want.get(s.mode);
  if (test && test(s)) {
    Game.render();
    writeFileSync(`${outDir}/${s.mode}.png`, Game.cv.toBuffer("image/png"));
    want.delete(s.mode);
    console.log("shot", s.mode, "y", Math.round(h.y));
  }
}
