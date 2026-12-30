import { createCanvas, loadImage } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";

const W = 264, H = 102;              // размер дивана в игре
const img = await loadImage(new URL("./ref/sofa-ref.png", import.meta.url));
const cv = createCanvas(img.width, img.height);
const g = cv.getContext("2d");
g.drawImage(img, 0, 0);
const src = g.getImageData(0, 0, img.width, img.height).data;

// референс A: x 184..967, y 67..406
const X0 = 184, Y0 = 67, SW = 784, SH = 340;
const sx = SW / W, sy = SH / H;

const out = new Array(W * H);
const cov = new Array(W * H);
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
        if (R > 238 && G > 238 && B > 238) continue;   // белый фон
        r += R; gg += G; b += B; n++;
      }
    }
    const k = y * W + x;
    cov[k] = tot ? n / tot : 0;
    out[k] = n ? [r / n, gg / n, b / n] : null;
  }
}

// палитра: k-means по цветам, где фон почти не участвует
const pts = [];
for (let k = 0; k < W * H; k++) if (cov[k] > .6 && out[k]) pts.push(out[k]);
const K = 15;
let cent = [];
for (let i = 0; i < K; i++) cent.push(pts[Math.floor(pts.length * (i + .5) / K)].slice());
const dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
for (let it = 0; it < 18; it++) {
  const sum = cent.map(() => [0, 0, 0, 0]);
  for (const p of pts) {
    let bi = 0, bd = 1e18;
    for (let i = 0; i < K; i++) { const d2 = dist(p, cent[i]); if (d2 < bd) { bd = d2; bi = i; } }
    sum[bi][0] += p[0]; sum[bi][1] += p[1]; sum[bi][2] += p[2]; sum[bi][3]++;
  }
  for (let i = 0; i < K; i++) if (sum[i][3]) cent[i] = [sum[i][0] / sum[i][3], sum[i][1] / sum[i][3], sum[i][2] / sum[i][3]];
}

// индексы: 0 — прозрачность
const hex = c => "#" + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const idx = new Uint8Array(W * H);
for (let k = 0; k < W * H; k++) {
  if (cov[k] < .5 || !out[k]) { idx[k] = 0; continue; }
  let bi = 0, bd = 1e18;
  for (let i = 0; i < K; i++) { const d2 = dist(out[k], cent[i]); if (d2 < bd) { bd = d2; bi = i; } }
  idx[k] = bi + 1;
}
const pal = ["#000000", ...cent.map(hex)];

// чистка: одиночный пиксель, не совпадающий ни с одним соседом, тянем к соседям
const clean = Uint8Array.from(idx);
for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
  const k = y * W + x;
  const c = idx[k];
  if (!c) continue;
  const nb = [idx[k - 1], idx[k + 1], idx[k - W], idx[k + W]];
  if (nb.some(v => v === c)) continue;
  const cnt = new Map();
  for (const v of nb) cnt.set(v, (cnt.get(v) || 0) + 1);
  const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0];
  clean[k] = best;
}

const b64 = Buffer.from(clean).toString("base64");
const ts = `/*  Диван Джейн: спрайт, снятый с референса и приведённый к палитре игры.
 *
 *  Сгенерирован tools/.make-sprite.mjs из картинки-референса: усреднение
 *  блоков 3×3.3, k-means в 15 тонов, чистка одиночных пикселей. Здесь только
 *  данные — сборка слоёв живёт в sofa-art.ts.
 *
 *  W×H — размер в мировых единицах, data — base64 по одному байту на пиксель,
 *  0 значит прозрачность, остальное — индекс палитры + 1.
 */
export const SPRITE_W = ${W};
export const SPRITE_H = ${H};
export const SPRITE_PAL: string[] = ${JSON.stringify(pal)};
export const SPRITE_DATA = "${b64}";
`;
writeFileSync("src/core/sofa-sprite.ts", ts);
console.log("ok", W, H, "pal", pal.length, "bytes", b64.length);
