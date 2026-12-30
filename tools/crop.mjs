/*  Увеличенный фрагмент кадра: node tools/crop.mjs in.png out.png x y w h [scale] */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";
const [inp, outp, x, y, w, h, s] = process.argv.slice(2);
const img = await loadImage(inp);
const scale = Number(s || 2);
const cv = createCanvas(Math.round(Number(w) * scale), Math.round(Number(h) * scale));
const g = cv.getContext("2d");
g.imageSmoothingEnabled = false;
g.drawImage(img, Number(x), Number(y), Number(w), Number(h), 0, 0, cv.width, cv.height);
writeFileSync(outp, cv.toBuffer("image/png"));
