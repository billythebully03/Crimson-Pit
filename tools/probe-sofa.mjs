/*  Пробник дивана: рисует слои арта отдельно и вместе, в 4 раза, на фоне пола. */
import "./dom.mjs";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";
const out = new URL("./.sofa-bundle.mjs", import.meta.url);
const bundle = await build({
  stdin: { contents: `export { buildSofaArt, SOFA_W, SOFA_H } from '${process.cwd()}/src/core/sofa-art';`,
    resolveDir: process.cwd(), loader: "ts" },
  bundle: true, format: "esm", write: false, platform: "browser", target: "es2020",
  logLevel: "silent",
});
writeFileSync(out, bundle.outputFiles[0].text);
const { buildSofaArt, SOFA_W, SOFA_H } = await import(out.href);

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
g.fillRect(x4 + 52 * S, 4 * S + 14 * S, 20 * S, 22 * S);      // «торс» над сиденьем
g.fillStyle = "#b98b64";
g.fillRect(x4 + 46 * S, 4 * S + 10 * S, 12 * S, 8 * S);       // голова
g.drawImage(art.torn, x4, 4 * S, SOFA_W * S, SOFA_H * S);
writeFileSync("/tmp/sofa.png", cv.toBuffer("image/png"));
console.log("ok", SOFA_W, SOFA_H);
