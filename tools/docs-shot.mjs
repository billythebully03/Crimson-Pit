/*  Кадры для docs/: бой всей росписью и снимок крови на полу.
 *  node tools/docs-shot.mjs   → /tmp/docs-<секунда>.png
 */
import "./dom.mjs";
import { writeFileSync } from "node:fs";

const { startGame, Game } = await import("./.sim-bundle.mjs");
const api = startGame();
for (const skin of ["jane", "negan", "homelander", "walt", "saul", "chester", "tubtrooper", "hector"]) api.spawn(skin);

const marks = new Set([10, 16, 22, 28, 34, 40]);
const raf = window.__raf;
let t = 0;
for (let i = 0; i < 60 * 42 && marks.size; i += 1) {
  t += 1000 / 60;
  raf(t);
  const sec = Math.round(Game.time);
  if (!marks.has(sec) || Math.abs(Game.time - sec) > 1 / 70) continue;
  marks.delete(sec);
  Game.render();
  writeFileSync(`/tmp/docs-${sec}.png`, Game.cv.toBuffer("image/png"));
  console.log("кадр", sec, "сек");
}
