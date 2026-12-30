// @ts-nocheck
/*  Диван Патрика Джейна.
 *
 *  Сам диван — спрайт, снятый с референса и приведённый к палитре игры (см.
 *  sofa-sprite.ts): усреднение по блокам, 15 тонов, чистка одиночных пикселей.
 *  Здесь только сборка слоёв и пробитое сиденье.
 *
 *  Размер честный: боец в движке ~215 единиц роста, диван 264×102 — трёшка,
 *  у которой сиденье на высоте бедра, спинка по грудь стоящему.
 *
 *  Три слоя, как у бойца:
 *    back  — всё, что выше линии сиденья: каркас, спинка, верх валиков;
 *    front — сиденье, свес, царга, ножки, низ валиков (перед телом жертвы);
 *    torn  — тот же передний слой, но сиденье пробито: тёмный провал, рваная
 *            кожа по краю, набивка и кровь.
 */
import { SPRITE_W, SPRITE_H, SPRITE_PAL, SPRITE_DATA } from './sofa-sprite';

export const SOFA_W = SPRITE_W;
export const SOFA_H = SPRITE_H;

/*  Линия талии: враг проваливается в сиденье ровно по неё, и всё, что ниже,
 *  уже скрыто передним слоем. */
export const SEAT = { x: Math.round(SPRITE_W / 2), y: 48 };

/*  Цвета рванья — из палитры спрайта: дыра в этой обивке должна быть темнее
 *  её самой, а кромка — светлее. */
const INK = '#160c09';
const LIP = '#8d7166';
const MID = '#4a2e24';
const MID2 = '#593b30';
const DEEP = '#2a1a15';
const GUT = ['#e0d0aa', '#c4b18a', '#a48f68', '#7f6c4d'];
const BLOOD = ['#45090f', '#660f1a', '#2a0409'];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/*  Один пиксель в тонах рванья: тёмное — провал, светлое — кромка. */
const px = (g, x, y, lev) => rect(g, x, y, 1, 1, lev < 3 ? INK : lev > 5.5 ? LIP : MID);

function rect(g, x, y, w, h, c) {
  if (w <= 0 || h <= 0) return;
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function rrect(g, x, y, w, h, r, c) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  g.fillStyle = c;
  g.beginPath();
  const steps = Math.max(1, Math.round(r));
  for (let i = 0; i < steps; i += 1) {
    const inset = steps - i - 1;
    g.rect(x + inset, y + i, w - inset * 2, 1);
    g.rect(x + inset, y + h - 1 - i, w - inset * 2, 1);
  }
  const midH = h - steps * 2;
  if (midH > 0) g.rect(x, y + steps, w, midH);
  g.fill();
}

/*  Раскладка спрайта: base64 → пиксели. Индекс 0 — прозрачность. */
let decoded = null;
function spritePixels() {
  if (decoded) return decoded;
  const bin = atob(SPRITE_DATA);
  const px = new Uint8ClampedArray(SPRITE_W * SPRITE_H * 4);
  const rgb = SPRITE_PAL.map(c => [
    parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16),
  ]);
  for (let i = 0; i < SPRITE_W * SPRITE_H; i += 1) {
    const p = bin.charCodeAt(i);
    if (!p) continue;
    px[i * 4] = rgb[p][0]; px[i * 4 + 1] = rgb[p][1]; px[i * 4 + 2] = rgb[p][2]; px[i * 4 + 3] = 255;
  }
  decoded = px;
  return px;
}

/*  Спрайт кладётся через drawImage, а не putImageData: putImageData обходит
 *  clip, и тогда передний слой получал бы весь диван и закрывал жертву
 *  целиком. Поэтому сначала рисуем спрайт в отдельный холст один раз. */
let baseCanvas = null;
function spriteCanvas() {
  if (baseCanvas) return baseCanvas;
  const cv = document.createElement('canvas');
  cv.width = SPRITE_W; cv.height = SPRITE_H;
  const g = cv.getContext('2d');
  const img = g.createImageData(SPRITE_W, SPRITE_H);
  img.data.set(spritePixels());
  g.putImageData(img, 0, 0);
  baseCanvas = cv;
  return cv;
}

function paintSprite(g) {
  g.imageSmoothingEnabled = false;
  g.drawImage(spriteCanvas(), 0, 0);
}

/*  ── Пробитое сиденье ────────────────────────────────────────────────────
 *  Дыра не вырезается: она нарисована тёмным провалом поверх подушки, а тело
 *  жертвы стоит за передним слоем. Так пасть всегда «под» телом, и неважно,
 *  как далеко оно отъехало.
 *
 *  Читаемость держится на трёх вещах: провал чернее всего остального, верхняя
 *  губа ловит свет ярче подушки, а наполнитель лежит кучками у углов пасти —
 *  там, где тело вдавило обивку внутрь. */
const TEAR_C = { x: SEAT.x, y: SEAT.y + 6 };   // центр пасти
const tearPt = (a, k, own) => {
  const wob = Math.sin(a * 3.3 + .7) * 2.4 + Math.sin(a * 5.1 + 2.1) * 2.0 + Math.sin(a * 9.7 + 1.1) * 1.3 + Math.sin(a * 16.3) * .6;
  const rx = (29 + wob) * k * (own ? own.x : 1);
  const ry = ((a > Math.PI ? 13 : 10) + wob * .5) * k * (own ? own.y : 1);
  return { x: TEAR_C.x + Math.cos(a) * rx, y: TEAR_C.y + Math.sin(a) * ry };
};
const tearPath = (g, k, own, begin = true) => {
  if (begin) g.beginPath();
  for (let i = 0; i <= 48; i += 1) {
    const a = (i / 48) * Math.PI * 2;
    const p = tearPt(a, k, own);
    if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
  }
  g.closePath();
};

function drawTear(g) {
  const cx = TEAR_C.x, cy = TEAR_C.y;

  // 1. вмятина: обивка вокруг просела — узкое затемнение, а не пятно
  g.save();
  g.translate(cx, cy);
  g.scale(1.7, 1);
  const dent = g.createRadialGradient(0, 0, 8, 0, 0, 26);
  dent.addColorStop(0, 'rgba(0,0,0,.34)');
  dent.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = dent;
  g.beginPath();
  g.arc(0, 0, 26, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // 2. провал: чернее любой кожи, к низу чуть светлее — там набивка
  g.save();
  tearPath(g, 1, null);
  const voidGrd = g.createLinearGradient(0, cy - 11, 0, cy + 13);
  voidGrd.addColorStop(0, '#0a0403');
  voidGrd.addColorStop(.55, '#150a06');
  voidGrd.addColorStop(1, '#22110a');
  g.fillStyle = voidGrd;
  g.fill();
  g.restore();

  // 2б. внутренности: полосы набивки и ремни каркаса в глубине провала
  g.save();
  g.beginPath();
  g.rect(cx - 34, cy - 8, 68, 22);
  g.clip();
  for (let i = 0; i < 7; i += 1) {
    const hs = (Math.imul(i * 71 + 23, 40503) >>> 0);
    const yy = cy - 6 + i * 3;
    rect(g, cx - 30 + (hs % 8), yy, 26 + (hs % 22), 1, i % 2 ? '#2a1509' : '#1e0f06');
  }
  g.restore();

  // 2в. паз под тело: сквозь пасть видно самого побитого — его пояс и уходят
  //     в темноту. Без этого дыра читается пятном на подушке, а не дырой.
  g.save();
  g.globalCompositeOperation = 'destination-out';
  rrect(g, cx - 15, cy - 11, 30, 23, 7, '#000');
  rrect(g, cx - 12, cy + 9, 24, 8, 4, '#000');
  g.restore();

  // 3. рваная кожа по краю: узкая полоса наружу, ярче подушки
  g.save();
  g.fillStyle = MID2;
  tearPath(g, 1.16, null);
  tearPath(g, 1, null, false);
  g.fill('evenodd');
  g.restore();
  // верхняя губа ловит свет — по ней и читается, что дыра сквозная
  g.save();
  g.strokeStyle = LIP;
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= 24; i += 1) {
    const a = Math.PI + (i / 24) * Math.PI;
    const p = tearPt(a, 1.14, null);
    if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
  }
  g.stroke();
  g.strokeStyle = LIP;
  g.beginPath();
  for (let i = 0; i <= 24; i += 1) {
    const a = Math.PI + (i / 24) * Math.PI;
    const p = tearPt(a, 1.20, null);
    if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
  }
  g.stroke();
  g.restore();
  // тёмный шов по внутренней кромке
  g.save();
  g.strokeStyle = INK;
  g.lineWidth = 1;
  tearPath(g, 1, null);
  g.stroke();
  g.restore();

  // 4. лоскуты кожи, свисающие по нижней дуге наружу
  const lower = 14;
  for (let i = 0; i < lower; i += 1) {
    const hs = (Math.imul(i * 97 + 31, 2654435761) >>> 0);
    const a = Math.PI * .06 + (i / lower) * Math.PI * .88;
    const p = tearPt(a, 1, null);
    const len = 3 + (hs % 5);
    rect(g, p.x - 1, p.y, 2 + (hs % 2), len, (hs & 1) ? MID : DEEP);
    rect(g, p.x - 1, p.y, 2 + (hs % 2), 1, LIP);
    rect(g, p.x - 1, p.y + len - 1, 1, 1, INK);
  }
  // 4б. лоскуты по бокам паза: ткань свисает на тело с двух сторон
  for (const [sx, dirn, n] of [[cx - 15, -1, 3], [cx + 15, 1, 3]]) {
    for (let i = 0; i < n; i += 1) {
      const hs = (Math.imul(i * 43 + Math.round(sx), 40503) >>> 0);
      const yy = cy - 8 + i * 6 + (hs % 2);
      const len = 4 + (hs % 4);
      rect(g, sx + (dirn < 0 ? 0 : -2), yy, 2 + (hs % 2), len, (hs & 1) ? MID : DEEP);
      rect(g, sx + (dirn < 0 ? 0 : -2), yy, 2 + (hs % 2), 1, LIP);
    }
  }

  // 5. верхние обрывки — они нависают внутрь и перекрывают талию жертвы
  for (let i = 0; i < 8; i += 1) {
    const hs = (Math.imul(i * 61 + 17, 40503) >>> 0);
    const a = Math.PI * 1.04 + (i / 8) * Math.PI * .92;
    const p = tearPt(a, 1, null);
    const len = 2 + (hs % 4);
    rect(g, p.x, p.y, 2 + (hs % 3), len, (hs & 1) ? MID : DEEP);
    rect(g, p.x, p.y + len - 1, 1, 1, MID2);
    if ((hs >> 4) % 3 === 0) rect(g, p.x + 1, p.y + 1, 1, 1, LIP);
  }

  // 6. наполнитель: кучки в углах пасти — тело вдавило обивку внутрь, и
  //    именно у углов набивка лезет наружу. Ровный ряд по всей дуге читался
  //    бы застёжкой молнии, поэтому кучки разные.
  const clump = (x0, y0, n, seed) => {
    for (let i = 0; i < n; i += 1) {
      const hs = (Math.imul(i * 53 + seed, 2654435761) >>> 0);
      const x = x0 + (hs % 13) - 6, y = y0 + ((hs >> 4) % 5) - 2;
      const w = 2 + (hs % 3), h = 2 + ((hs >> 7) % 2);
      rect(g, x, y, w, h, GUT[(hs >> 2) % 4]);
      rect(g, x, y, w - 1, 1, GUT[0]);
      if ((hs >> 5) % 2) rect(g, x, y + h, 1, 1, GUT[3]);
    }
  };
  clump(cx - 26, cy - 9, 6, 47);     // верхняя губа слева, поверх тела
  clump(cx + 24, cy - 8, 5, 59);     // верхняя губа справа
  clump(cx - 30, cy + 4, 8, 11);     // левый угол
  clump(cx + 30, cy + 5, 7, 23);     // правый угол
  clump(cx - 2, cy + 12, 5, 37);     // под телом

  // 7. трещины по сиденью вокруг пасти — короткие, парой пикселей
  for (let i = 0; i < 8; i += 1) {
    const hs = (Math.imul(i * 197 + 11, 40503) >>> 0);
    const a = (i / 8) * Math.PI * 2 + .3;
    const p = tearPt(a, 1.2 + (hs % 20) / 100, null);
    const dx = Math.cos(a) * 1.4, dy = Math.sin(a) * 1.1;
    for (let t = 0; t < 3 + (hs % 5); t += 1) {
      px(g, p.x + dx * t, p.y + dy * t, 1.2);
      if (t % 2 === 1) px(g, p.x + dx * t, p.y + dy * t - 1, 6.2);
    }
  }

  // 8. кровь: из-под тела по передней кромке и на царгу
  for (let i = 0; i < 6; i += 1) {
    const hs = (Math.imul(i * 89 + 5, 2654435761) >>> 0);
    const x = cx - 16 + (hs % 34);
    const len = 4 + (hs % 18);
    for (let t = 0; t < len; t += 1) {
      const wob = Math.sin(t * .5 + i) * .7;
      rect(g, x + wob, cy + 9 + t, 1 + (t > len - 4 ? 1 : 0), 1, BLOOD[(hs + t) % 3]);
    }
    if ((hs >> 3) % 2) rect(g, x, cy + 9 + len, 1, 2, BLOOD[1]);
  }
  for (let i = 0; i < 4; i += 1) {
    const hs = (Math.imul(i * 37 + 19, 40503) >>> 0);
    rect(g, cx - 12 + (hs % 24), cy + 8 + (hs % 4), 3 + (hs % 4), 1, BLOOD[(hs >> 2) % 2]);
  }
}

/*  Тень на полу. В спрайте её нет — там диван снят на белом, — а без тени он
 *  висит в воздухе, поэтому кладём эллипс под ножки в задний слой. */
function floorShadow(g) {
  g.fillStyle = 'rgba(0,0,0,.34)';
  g.beginPath();
  g.ellipse(SOFA_W / 2, SOFA_H - 3, SOFA_W * .45, 6.5, 0, 0, Math.PI * 2);
  g.fill();
}

export function buildSofaArt() {
  const make = (clipTop, before, after) => {
    const cv = document.createElement('canvas');
    cv.width = SOFA_W; cv.height = SOFA_H;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (before) before(g);
    g.save();
    if (clipTop === 'back') { g.beginPath(); g.rect(0, 0, SOFA_W, SEAT.y); g.clip(); }
    else { g.beginPath(); g.rect(0, SEAT.y, SOFA_W, SOFA_H - SEAT.y); g.clip(); }
    paintSprite(g);
    g.restore();
    if (after) after(g);
    return cv;
  };
  return {
    back: make('back', floorShadow, null),
    front: make('front', null, null),
    torn: make('front', null, g => drawTear(g)),
  };
}
