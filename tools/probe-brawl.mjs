/*  Клинч в обычном бою: сколько раз случается, как выглядит, что ломается. */
import "./dom.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
const { startGame, Game } = await import("./.sim-bundle.mjs");
const api = startGame();
for (const skin of ["jane", "negan", "homelander", "walt", "saul", "chester"]) api.spawn(skin);
const raf = window.__raf;
const dir = "/tmp/brawl"; mkdirSync(dir, { recursive: true });
const secs = Number(process.argv[2] || 90);
let clinches = 0, was = false, prevPair = null, maxT = 0, knees = 0, prevKnee = false;
let shots = 0;
const fmt = f => f ? `${f.skin}@${f.x.toFixed(0)}` : "-";
for (let i = 0; i < 60 * secs; i++) {
  raf(i * 1000 / 60);
  const st = Game.clinch;
  if (st) {
    maxT = Math.max(maxT, st.t);
    if (st.knee && !prevKnee) knees++;
    prevKnee = !!st.knee;
    const pair = st.a.id + "-" + st.b.id;
    if (!was) { clinches++; prevPair = pair; console.log("clinch", clinches, "at", Game.time.toFixed(1), fmt(st.a), fmt(st.b), "reason", st.reason); }
    else if (pair !== prevPair) console.log("PAIR SWAP?!", pair, prevPair);
    if (i % 20 === 0 && shots < 40) {
      Game.render();
      const K = Game.cv.width / Game.W;
      const wx = Math.max(0, (st.a.x + st.b.x) / 2 - 130), wy = Game.gy - 200, ww = 260, wh = 215, Z = 3;
      const cv = createCanvas(ww * Z, wh * Z), g = cv.getContext("2d");
      g.imageSmoothingEnabled = false;
      g.drawImage(Game.cv, wx * K, wy * K, ww * K, wh * K, 0, 0, ww * Z, wh * Z);
      writeFileSync(`${dir}/b${String(shots).padStart(2, "0")}.png`, cv.toBuffer("image/png"));
      shots++;
    }
    was = true;
  } else { if (was) console.log("  end at", Game.time.toFixed(1), "t", maxT.toFixed(2), "why", Game.clinchLastBreak, JSON.stringify(Game.clinchLastStates)); was = false; prevKnee = false; maxT = 0; }
}
console.log("clinches", clinches, "knees", knees, "shots", shots);
