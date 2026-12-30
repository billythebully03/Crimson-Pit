/*  Снимки боя: ждём характерный момент и сохраняем кадр.
 *  node tools/shot.mjs [outDir] */
import "./dom.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
const outDir = process.argv[2] || "/tmp/shots";
mkdirSync(outDir, { recursive: true });
const { startGame, Game } = await import("./.sim-bundle.mjs");

const api = startGame();
for (const skin of ["jane", "negan", "homelander", "walt", "saul"]) api.spawn(skin);
const raf = window.__raf;
const want = new Map([
  ["idle", () => Game.time > 3],
  ["attack", () => Game.fighters.some(f => f.state === "attack" && f.st > .12)],
  ["hit", () => Game.fighters.some(f => f.state === "hit" && f.hitZone === "head")],
  ["ragdoll", () => Game.fighters.filter(f => f.state === "ragdoll").length >= 2],
  ["blood", () => Game.fighters.some(f => f.bloody > .4) || Game.time > 25],
]);
let t = 0;
for (let i = 0; i < 60 * 60 && want.size; i++) {
  t += 1000 / 60;
  raf(t);
  for (const [name, test] of [...want]) {
    if (!test()) continue;
    Game.render();
    writeFileSync(`${outDir}/${name}.png`, Game.cv.toBuffer("image/png"));
    want.delete(name);
    console.log("shot", name, "t", Game.time.toFixed(1));
  }
}
