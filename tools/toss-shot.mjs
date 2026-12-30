/*  Кадр броска для docs/: ставим двоих, бросаем и снимаем дугу.
 *  node tools/toss-shot.mjs [out]   (по умолчанию docs/toss.png) */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
const out = process.argv[2] || "docs/toss.png";
const { startGame, Game } = await import("./.sim-bundle.mjs");
const api = startGame();
api.clear();
const A = api.spawn("negan"), B = api.spawn("jane");
const raf = window.__raf;
let t = 0;
A.x = 120; B.x = 900;                    // врозь, чтобы ИИ не успел подраться
for (let i = 0; i < 150; i += 1) { t += 1000 / 60; raf(t); }
Game.findBestOpponent = () => null;      // сцену ведём руками
A.x = 400; A.dir = 1; B.x = 462; B.dir = -1; B.hp = 100; B.maxHp = 100;
let fired = -1;
for (let i = 0; i < 120; i += 1) {
  for (const f of [A, B]) {
    const c = f.ctrl;
    c.mx = 0; c.punch = false; c.run = false; c.jump = false; c.hop = false; c.crouch = false;
  }
  if (!B.rag) { B.x = 462; B.vx = 0; B.invT = 0; }
  if (fired < 0 && i === 3) { fired = i; A.state = "idle"; A.vx = 0; A.startAttack(6); }
  t += 1000 / 60; raf(t);
  // тело уже над плечом, но ещё не улетело — самый читаемый кадр
  if (fired >= 0 && i - fired === 22) {
    Game.render();
    writeFileSync(out, Game.cv.toBuffer("image/png"));
    console.log("toss", out, "hp", B.hp | 0);
    break;
  }
}
