/*  Кружка Патрика: спрайт с референса tools/ref/mug-ref.png.
 *
 *  node tools/make-mug-sprite.mjs [w] [h] [k]
 *
 *  Берём левую кружку (правая — та же, но с паром, а пар у нас партиклами),
 *  усредняем блоками, сводим к палитре и чистим одиночные пиксели. На
 *  выходе — палитра и байты в src/core/mug-sprite.ts.
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";

const W = Number(process.argv[2] || 26), H = Number(process.argv[3] || 19);
const X0 = 259, Y0 = 353, SW = 272, SH = 199;

const img = await loadImage(new URL("./ref/mug-ref.png", import.meta.url));
const cv = createCanvas(img.width, img.height);
const g = cv.getContext("2d");
g.drawImage(img, 0, 0);
const src = g.getImageData(0, 0, img.width, img.height).data;

const sx = SW / W, sy = SH / H;
const out = new Array(W * H), cov = new Array(W * H);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const xa = X0 + Math.floor(x * sx), xb = X0 + Math.max(Math.floor((x + 1) * sx), Math.floor(x * sx) + 1);
    const ya = Y0 + Math.floor(y * sy), yb = Y0 + Math.max(Math.floor((y + 1) * sy), Math.floor(y * sy) + 1);
    let r = 0, gg = 0, b = 0, n = 0, tot = 0;
    for (let py = ya; py < yb; py++) {
      for (let px = xa; px < xb; px++) {
        const i = (py * img.width + px) * 4;
        const R = src[i], G = src[i + 1], B = src[i + 2];
        tot++;
        if (R > 236 && G > 236 && B > 236) continue;
        r += R; gg += G; b += B; n++;
      }
    }
    const k = y * W + x;
    cov[k] = tot ? n / tot : 0;
    out[k] = n ? [r / n, gg / n, b / n] : null;
  }
}

const pts = [];
for (let k = 0; k < W * H; k++) if (cov[k] > .55 && out[k]) pts.push(out[k]);
const K = Number(process.argv[4] || 10);
const cent = [];
for (let i = 0; i < K; i++) cent.push(pts[Math.floor(pts.length * (i + .5) / K)].slice());
const dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
for (let it = 0; it < 16; it++) {
  const sum = cent.map(() => [0, 0, 0, 0]);
  for (const p of pts) {
    let bi = 0, bd = 1e18;
    for (let i = 0; i < K; i++) { const d2 = dist(p, cent[i]); if (d2 < bd) { bd = d2; bi = i; } }
    sum[bi][0] += p[0]; sum[bi][1] += p[1]; sum[bi][2] += p[2]; sum[bi][3]++;
  }
  for (let i = 0; i < K; i++) if (sum[i][3]) cent[i] = [sum[i][0] / sum[i][3], sum[i][1] / sum[i][3], sum[i][2] / sum[i][3]];
}
const hex = c => "#" + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const idx = new Uint8Array(W * H);
for (let k = 0; k < W * H; k++) {
  if (cov[k] < .5 || !out[k]) { idx[k] = 0; continue; }
  let bi = 0, bd = 1e18;
  for (let i = 0; i < K; i++) { const d2 = dist(out[k], cent[i]); if (d2 < bd) { bd = d2; bi = i; } }
  idx[k] = bi + 1;
}
const clean = Uint8Array.from(idx);
for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
  const k = y * W + x, c = idx[k];
  if (!c) continue;
  const nb = [idx[k - 1], idx[k + 1], idx[k - W], idx[k + W]];
  if (nb.some(v => v === c)) continue;
  const cnt = new Map();
  for (const v of nb) cnt.set(v, (cnt.get(v) || 0) + 1);
  clean[k] = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

const pal = ["#000000", ...cent.map(hex)];
const b64 = Buffer.from(clean).toString("base64");
writeFileSync("src/core/mug-sprite.ts", `/*  Кружка Патрика: спрайт с референса, приведённый к палитре игры.
 *
 *  Сгенерирован tools/make-mug-sprite.mjs. 0 в data — прозрачность, остальное
 *  индекс палитры + 1. Пар рисуется партиклами, поэтому кружка тут одна.
 */
export const MUG_W = ${W};
export const MUG_H = ${H};
export const MUG_PAL: string[] = ${JSON.stringify(pal)};
export const MUG_DATA = "${b64}";
`);
console.log("ok", W, H, pal.join(" "));
