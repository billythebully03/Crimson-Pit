/*  Смотрим клинч вручную: двое сцепились, снимки через равные промежутки. */
import "./dom.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import { build } from "esbuild";
const out = new URL("./.clinch-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: { contents: `export { startGame } from '${process.cwd()}/src/core/game';
    export { Game } from '${process.cwd()}/src/core/world';
    export { startClinch, breakClinch, clinchTick } from '${process.cwd()}/src/core/clinch';`,
    resolveDir: process.cwd(), loader: "ts" },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  external: ["@napi-rs/canvas"], logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { startGame, Game, startClinch } = await import(out.href);
const api = startGame();
const A = api.spawn(process.argv[4] || "negan"), B = api.spawn(process.argv[5] || "jane");
Game.autoSpawn = false;
const keep = new Set([A, B]);
for (const f of [A, B]) { f.x = f === A ? 430 : 486; f.y = 0; f.vy = 0; f.vx = 0; f.dir = f === A ? 1 : -1; }
Game.findBestOpponent = () => null;                 // ИИ не должен разбегаться
const raf = window.__raf;
const dir = "/tmp/clinch"; mkdirSync(dir, { recursive: true });
const steps = Number(process.argv[2] || 400);
const every = Number(process.argv[3] || 40);
let shots = 0;
for (let i = 0; i < 60 * 12; i++) {
  Game.fighters = Game.fighters.filter(f => keep.has(f));   // лишние не мешают сцене
  if (!Game.clinch) {
    A.x = 430; B.x = 486; A.vx = 0; B.vx = 0; A.dir = 1; B.dir = -1;
  }
  for (const f of [A, B]) { f.y = 0; f.vy = 0; f.hoverY = 0; }
  raf(i * 1000 / 60);
  if (!Game.clinch && i % 10 === 0 && A.state === "idle" && B.state === "idle" && shots < 8) {
    const ok = startClinch(A, B, "press");
    if (i % 100 === 0) console.log("try", i, ok, A.state, B.state, Math.abs(A.x - B.x).toFixed(1));
  }
  if (i % every === 0 && Game.clinch) {
    Game.render();
    const K = Game.cv.width / Game.W;                       // буфер крупнее мира
    const wx = (A.x + B.x) / 2 - 145, wy = Game.gy - 215, ww = 290, wh = 232, Z = 4;
    const cv = createCanvas(ww * Z, wh * Z), g = cv.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.drawImage(Game.cv, wx * K, wy * K, ww * K, wh * K, 0, 0, ww * Z, wh * Z);
    writeFileSync(`${dir}/z${String(shots).padStart(2, "0")}.png`, cv.toBuffer("image/png"));
    writeFileSync(`${dir}/f${String(shots).padStart(2, "0")}.png`, Game.cv.toBuffer("image/png"));
    const dmp = (n, f) => { const R = f.rig; if (!R) return;
      console.log(n, ["pel","sh","head","eN","wN","eF","wF","kN","aN","kF","aF"].map(k => k + ":" + Math.round(R[k].x) + "," + Math.round(R[k].y)).join(" ")); };
    console.log("shot", shots, "x", A.x.toFixed(0), B.x.toFixed(0), "state", A.state, B.state, "p", Game.clinch && Game.clinch.p.toFixed(2), "knee", Game.clinch && Game.clinch.knee ? Game.clinch.knee.who : "-");
    dmp("A", A); dmp("B", B);
    shots++;
    if (shots >= Number(process.argv[6] || 6)) break;
  }
}
const st = Game.clinch;
console.log("shots", shots, "clinch", st ? { t: st.t.toFixed(2), p: st.p.toFixed(2), sep: st.sep.toFixed(1), knee: !!st.knee } : null);
