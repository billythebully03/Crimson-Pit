/*  Пробник дивана: рисует слои арта отдельно и вместе, в 4 раза, на фоне пола. */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";
const out = new URL("./.sofa-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: { contents: `export { buildSofaArt, SOFA_W, SOFA_H, SEAT } from '${process.cwd()}/src/core/sofa-art';`,
    resolveDir: process.cwd(), loader: "ts" },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { buildSofaArt, SOFA_W, SOFA_H, SEAT } = await import(out.href);

const S = 4;
const cw = SOFA_W + 8, ch = SOFA_H + 8;
const cv = document.createElement("canvas");
cv.width = cw * S * 4;
cv.height = ch * S;
const g = cv.getContext("2d");
g.imageSmoothingEnabled = false;
const bg = ["#1a1a1e", "#20202a", "#2a2a30", "#121216"];
bg.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * cw * S, 0, cw * S, ch * S); });
const art = buildSofaArt();
const layers = [art.back, art.front, art.torn];
// четвёртая панель: back + «тело» + front, чтобы проверить, как читается
layers.forEach((cv2, i) => {
  g.drawImage(cv2, i * cw * S + 4 * S, 4 * S, SOFA_W * S, SOFA_H * S);
});
const x4 = 3 * cw * S + 4 * S;
g.drawImage(art.back, x4, 4 * S, SOFA_W * S, SOFA_H * S);
g.fillStyle = "#c99b72";
g.fillRect(x4 + (SEAT.x - 12) * S, 4 * S + (SEAT.y - 26) * S, 24 * S, 30 * S);   // «торс» из дыры
g.fillStyle = "#b98b64";
g.fillRect(x4 + (SEAT.x - 6) * S, 4 * S + (SEAT.y - 40) * S, 13 * S, 15 * S);     // голова
g.drawImage(art.torn, x4, 4 * S, SOFA_W * S, SOFA_H * S);
writeFileSync("/tmp/sofa.png", cv.toBuffer("image/png"));
console.log("ok", SOFA_W, SOFA_H);

// Крупный кадр одного дивана: спинка, «тело» в дыре, передний слой — на 5×.
{
  const S2 = 5;
  const cv2 = document.createElement("canvas");
  cv2.width = (SOFA_W + 16) * S2; cv2.height = (SOFA_H + 12) * S2;
  const q = cv2.getContext("2d");
  q.imageSmoothingEnabled = false;
  q.fillStyle = "#1b1b20"; q.fillRect(0, 0, cv2.width, cv2.height);
  const ox = 8 * S2, oy = 6 * S2;
  q.drawImage(art.back, ox, oy, SOFA_W * S2, SOFA_H * S2);
  q.fillStyle = "#8d7d6a";
  q.fillRect(ox + (SEAT.x - 16) * S2, oy + (SEAT.y - 34) * S2, 32 * S2, 44 * S2);
  q.fillStyle = "#c99b72";
  q.fillRect(ox + (SEAT.x - 7) * S2, oy + (SEAT.y - 52) * S2, 15 * S2, 18 * S2);
  q.drawImage(art.torn, ox, oy, SOFA_W * S2, SOFA_H * S2);
  writeFileSync("/tmp/sofa-main.png", cv2.toBuffer("image/png"));
  q.drawImage(art.front, -ox, -oy + 0, 0, 0);
  const cv3 = document.createElement("canvas");
  cv3.width = (SOFA_W + 16) * S2; cv3.height = (SOFA_H + 12) * S2;
  const r = cv3.getContext("2d");
  r.imageSmoothingEnabled = false;
  r.fillStyle = "#1b1b20"; r.fillRect(0, 0, cv3.width, cv3.height);
  r.drawImage(art.back, ox, oy, SOFA_W * S2, SOFA_H * S2);
  r.fillStyle = "#8d7d6a";
  r.fillRect(ox + (SEAT.x - 16) * S2, oy + (SEAT.y - 34) * S2, 32 * S2, 44 * S2);
  r.fillStyle = "#c99b72";
  r.fillRect(ox + (SEAT.x - 7) * S2, oy + (SEAT.y - 52) * S2, 15 * S2, 18 * S2);
  r.drawImage(art.front, ox, oy, SOFA_W * S2, SOFA_H * S2);
  writeFileSync("/tmp/sofa-intact.png", cv3.toBuffer("image/png"));
}
