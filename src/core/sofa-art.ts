// @ts-nocheck
/*  Диван Патрика Джейна — рисунок кодом, а не генерация.
 *
 *  Язык тот же, что у бойцов: плоские тона, тонкая тёмная обводка, пара
 *  светлых плоскостей на объём и редкие штрихи-заломы. Никакого сглаживания
 *  и никакого шума — диван должен стоять в одном кадре с персонажами.
 *
 *  Три слоя, как у бойца:
 *    back   — каркас, спинка с тремя подушками, задние части подлокотников;
 *    (сюда попадает тело того, кого диван накрыл — он виден в пробитом сиденье)
 *    front  — сиденье, торцы подлокотников, царга с прошивкой, ножки;
 *    torn   — то же, но сиденье пробито: дыра прозрачная, по краю рваная кожа
 *             и лезущий наружу наполнитель.
 *
 *  Ориентир — тёмная кожаная трёшка: круглые торцы подлокотников, взбитые
 *  подушки, широкая царга с двумя строчками, точеные ножки.
 */
export const SOFA_W = 126;
export const SOFA_H = 60;

const P = {
  ink: '#170f0b',
  shadow: '#221610',
  deep: '#2c1c15',
  dark: '#37231a',
  base: '#452c20',
  warm: '#523424',
  mid: '#5e3d2a',
  lit: '#6d4832',
  hi: '#7f563b',
  hot: '#916545',
  sheen: '#a4764f',
  seam: '#1c110c',
  thread: '#8a674a',
  brass: '#8d6c3d',
  brassLit: '#c39a58',
  gut: '#b5a582',
  gutDark: '#857559',
  gutLit: '#d8c9a6',
  blood: '#3c0610',
  bloodDark: '#240409',
};

function rect(g, x, y, w, h, c) {
  if (w <= 0 || h <= 0) return;
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function disc(g, cx, cy, r, c) {
  g.fillStyle = c;
  for (let dy = -r; dy <= r; dy += 1) {
    const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
    g.fillRect(cx - half, cy + dy, half * 2 + 1, 1);
  }
}

function arcPx(g, cx, cy, r, from, to, c, thick = 1) {
  g.fillStyle = c;
  for (let a = from; a <= to; a += .01) {
    for (let t = 0; t < thick; t += 1) {
      const rr = r - t;
      g.fillRect(Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr), 1, 1);
    }
  }
}

// Скруглённый прямоугольник: углы ступеньками, как у спрайтов бойцов.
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

/*  Подушка: купол по столбцам — углы ниже, середина выше. Светлая верхняя
 *  плоскость, тень под низом, по краю обводка в пиксель. */
function puff(g, x, y, w, h, pal) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  const domeT = 3, domeB = 2;
  const colTop = i => y + Math.round((1 - Math.sin(Math.PI * (i + .5) / w)) * domeT);
  const colBot = i => y + h - 1 - Math.round((1 - Math.sin(Math.PI * (i + .5) / w)) * domeB);
  // обводка на пиксель наружу
  for (let i = -1; i <= w; i += 1) {
    const t = colTop(Math.min(w - 1, Math.max(0, i))) - (i < 0 || i >= w ? 1 : 0);
    const b = colBot(Math.min(w - 1, Math.max(0, i))) + (i < 0 || i >= w ? 1 : 0);
    rect(g, x + i, t - 1, 1, b - t + 3, P.ink);
  }
  for (let i = 0; i < w; i += 1) {
    const t = colTop(i), b = colBot(i);
    rect(g, x + i, t, 1, b - t + 1, pal.base);
    rect(g, x + i, t, 1, Math.max(3, Math.round(h * .3)), pal.top);   // верхняя плоскость
    rect(g, x + i, b - 1, 1, 2, pal.low);                             // тень снизу
    if (i > w * .12 && i < w * .5) rect(g, x + i, t, 1, 1, pal.hi);   // блик слева сверху
  }
  // заломы от нижних углов: тёмная линия и светлая рядом
  const fold = (bx, by, dir, n) => {
    for (let i = 0; i < n; i += 1) {
      const ang = -.14 - i * .28;
      const len = 4 + (i * 3 % 4);
      for (let t = 0; t < len; t += 1) {
        const px = bx + dir * t * Math.cos(ang);
        const py = by - t * Math.sin(ang) * .5;
        rect(g, px, py, 1, 1, pal.seam);
        rect(g, px, py - 1, 1, 1, pal.top);
      }
    }
  };
  fold(x + 5, y + h - 5, 1, 2);
  fold(x + w - 6, y + h - 5, -1, 2);
  // поперечные складки там, где на подушку садятся
  if (w > 14) {
    const cy0 = y + Math.round(h * .58);
    for (const [ox, len] of [[Math.round(w * .22), 5], [Math.round(w * .55), 4]]) {
      for (let i = 0; i < len; i += 1) {
        const px = x + ox + i;
        const py = cy0 + Math.round(i * .35);
        rect(g, px, py, 1, 1, pal.seam);
        if (i % 2 === 0) rect(g, px, py + 1, 1, 1, pal.base);
      }
    }
  }
}

/*  Торец подлокотника: круглый валик лицом к игроку — кольцевой шов, свет
 *  сверху, тень снизу, гвоздики по внутренней кромке. */
function armCap(g, cx, cy, r, side) {
  disc(g, cx, cy, r + 1, P.ink);
  disc(g, cx, cy, r, P.base);
  disc(g, cx, cy, r - 1, P.warm);
  // светлая четверть сверху-слева — объём валика
  arcPx(g, cx, cy, r - 2, Math.PI * 1.08, Math.PI * 1.6, P.hi, 2);
  arcPx(g, cx, cy, r - 3, Math.PI * 1.18, Math.PI * 1.44, P.hot, 1);
  // тень снизу-справа
  arcPx(g, cx, cy, r - 2, Math.PI * .02, Math.PI * .4, P.dark, 2);
  // шов рулона — одна дуга снизу
  arcPx(g, cx, cy, Math.max(3, r - 4), Math.PI * .3, Math.PI * .68, P.seam, 1);
  // пара гвоздиков на внутренней кромке (не по всему кругу)
  for (let i = 0; i < 2; i += 1) {
    const a = (side > 0 ? Math.PI : 0) + (i - .5) * .34;
    rect(g, Math.round(cx + Math.cos(a) * (r - 2)), Math.round(cy + Math.sin(a) * (r - 2)), 1, 1, P.brass);
  }
}

/*  Боковина подлокотника — колбаса под торцом. */
function armBody(g, x, y, w, h) {
  rrect(g, x - 1, y - 1, w + 2, h + 2, 3, P.ink);
  rrect(g, x, y, w, h, 2, P.base);
  rect(g, x + 1, y + 1, Math.max(2, Math.round(w * .35)), h - 2, P.warm);
  rect(g, x + w - 3, y + 1, 2, h - 2, P.dark);
  rect(g, x + w - 2, y + 1, 1, h - 2, P.shadow);
}

/*  Задняя половина: каркас спинки и три взбитые подушки. */
function drawBack(g) {
  // тень под диваном — «мягкий» контакт с полом
  g.fillStyle = 'rgba(0,0,0,.34)';
  g.beginPath();
  g.ellipse(SOFA_W / 2, SOFA_H - 2, SOFA_W * .44, 4.5, 0, 0, Math.PI * 2);
  g.fill();

  // каркас спинки: виден полоской над подушками и в пробитом сиденье
  rrect(g, 16, 2, 94, 34, 5, P.ink);
  rrect(g, 17, 3, 92, 32, 4, P.deep);
  rect(g, 21, 3, 84, 1, P.dark);

  const backPal = { base: P.base, top: P.mid, low: P.deep, hi: P.lit, seam: P.seam };
  puff(g, 18, 2, 31, 26, backPal);
  puff(g, 48, 1, 30, 27, backPal);
  puff(g, 78, 3, 31, 25, backPal);
  // стыки подушек — тёмная щель
  rect(g, 48, 6, 1, 20, P.seam);
  rect(g, 78, 7, 1, 19, P.seam);

  // задние части боковин — за торцами
  armBody(g, 6, 16, 16, 26);
  armBody(g, 104, 16, 16, 26);
}

/*  Передняя половина: сиденье, торцы, царга, ножки. */
function drawFront(g, torn) {
  const seatPal = { base: P.mid, top: P.hot, low: P.base, hi: P.sheen, seam: P.seam };
  // три подушки сиденья
  puff(g, 26, 23, 25, 16, seatPal);
  puff(g, 51, 23, 25, 16, seatPal);
  puff(g, 76, 23, 24, 16, seatPal);
  rect(g, 51, 27, 1, 10, P.seam);
  rect(g, 76, 27, 1, 10, P.seam);

  // передняя кромка сиденья нависает над царгой
  rrect(g, 26, 38, 74, 3, 1, P.lit);
  rect(g, 27, 38, 72, 1, P.hi);
  rect(g, 27, 40, 72, 1, P.deep);

  // царга: одна строчка сверху, тёмная кожа, стыки
  rrect(g, 22, 40, 82, 12, 2, P.ink);
  rrect(g, 23, 41, 80, 10, 2, P.warm);
  rect(g, 24, 41, 78, 1, P.mid);
  for (let x = 26; x < 100; x += 3) rect(g, x, 43, 2, 1, P.thread);
  rect(g, 62, 43, 1, 8, P.seam);
  rect(g, 36, 43, 1, 8, P.shadow);
  rect(g, 88, 43, 1, 8, P.shadow);
  rect(g, 25, 50, 76, 1, P.deep);

  // ножки: точеные, короткие, почти чёрные
  for (const fx of [27, 87]) {
    rect(g, fx, 51, 12, 2, P.deep);
    rect(g, fx + 1, 53, 10, 4, P.ink);
    rect(g, fx + 2, 53, 7, 1, P.dark);
    rect(g, fx, 56, 13, 2, P.ink);
    rect(g, fx + 1, 57, 11, 1, P.shadow);
  }

  // торцы подлокотников поверх сиденья
  armCap(g, 15, 29, 11, -1);
  armCap(g, 111, 29, 11, 1);

  if (torn) drawTear(g);
}

/*  Пробитое сиденье. Дыра вырезается насквозь (destination-out), поэтому тело
 *  видно внутри; по краю — рваная кожа, наполнитель лезет наружу. */
function drawTear(g) {
  const cx = 63, cy = 30;
  const rx = 13, ry = 7.5;
  const shape = (dx, dy, k = 1) => {
    const a = Math.atan2(dy, dx);
    const wob = (Math.sin(a * 3.1) * 2.0 + Math.sin(a * 7.7 + 1.3) * 1.2 + Math.sin(a * 13.3) * .7) * k;
    return { x: cx + dx * (rx + wob), y: cy + dy * (ry + wob * .6) };
  };
  const path = (k) => {
    g.beginPath();
    for (let i = 0; i <= 48; i += 1) {
      const a = (i / 48) * Math.PI * 2;
      const p = shape(Math.cos(a), Math.sin(a), k);
      if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
    }
    g.closePath();
  };

  // кровь по коже вокруг разрыва
  for (let i = 0; i < 20; i += 1) {
    const hs = (Math.imul(i * 71 + 13, 2654435761) >>> 0);
    const a = (i / 20) * Math.PI * 2;
    const p = shape(Math.cos(a), Math.sin(a), 1.22 + (hs % 30) / 100);
    rect(g, p.x, p.y, 2 + (hs % 3), 1 + (hs % 2), (hs & 1) ? P.bloodDark : P.blood);
  }

  // сама дыра — насквозь
  g.save();
  g.globalCompositeOperation = 'destination-out';
  path(1);
  g.fill();
  g.restore();

  // рваная кожа: кольцо тёмной кромки снаружи дыры
  g.save();
  g.fillStyle = P.base;
  g.beginPath();
  for (let i = 0; i <= 48; i += 1) {
    const a = (i / 48) * Math.PI * 2;
    const p = shape(Math.cos(a), Math.sin(a), 1.5);
    if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
  }
  g.closePath();
  for (let i = 48; i >= 0; i -= 1) {
    const a = (i / 48) * Math.PI * 2;
    const p = shape(Math.cos(a), Math.sin(a), 1.02);
    if (i === 48) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
  }
  g.closePath();
  g.fill('evenodd');
  g.restore();

  // лоскуты кожи, торчащие наружу
  for (let i = 0; i < 18; i += 1) {
    const hs = (Math.imul(i * 37 + 5, 40503) >>> 0);
    const a = (i / 18) * Math.PI * 2 + (hs % 8) * .012;
    const p = shape(Math.cos(a), Math.sin(a), 1.2 + (hs % 18) / 100);
    rect(g, p.x, p.y, 1 + (hs % 2), 1 + (hs % 3), (hs & 1) ? P.warm : P.deep);
  }

  // наполнитель лезет в основном снизу — на переднюю кромку
  for (let i = 0; i < 30; i += 1) {
    const hs = (Math.imul(i * 91 + 7, 2654435761) >>> 0);
    const a = (i / 30) * Math.PI * 2 + .1;
    const p = shape(Math.cos(a), Math.sin(a), 1.06 + (hs % 30) / 100);
    const w = 2 + (hs % 3), h = 1 + ((hs >> 3) % 2);
    rect(g, p.x, p.y, w, h, (hs & 1) ? P.gut : P.gutDark);
    if ((hs >> 5) % 3 === 0) rect(g, p.x, p.y, 1, 1, P.gutLit);
  }
  // и немного сверху, чтобы край был рваный со всех сторон
  for (let i = 0; i < 8; i += 1) {
    const hs = (Math.imul(i * 53 + 29, 40503) >>> 0);
    const a = Math.PI * 1.15 + (i / 8) * Math.PI * .6;
    const p = shape(Math.cos(a), Math.sin(a), 1.1 + (hs % 20) / 100);
    rect(g, p.x, p.y, 2, 1, (hs & 1) ? P.gut : P.gutDark);
  }
  // клочья, свисающие с передней кромки
  for (let i = 0; i < 5; i += 1) {
    const hs = (Math.imul(i * 131 + 3, 40503) >>> 0);
    const x = cx - 11 + (hs % 22);
    const y = 38 + (hs % 3);
    rect(g, x, y, 2, 2 + (hs % 3), P.gut);
    rect(g, x, y + 1, 1, 1, P.gutDark);
  }
}

export function buildSofaArt() {
  const make = (draw) => {
    const cv = document.createElement('canvas');
    cv.width = SOFA_W; cv.height = SOFA_H;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    draw(g);
    return cv;
  };
  return {
    back: make(g => drawBack(g)),
    front: make(g => drawFront(g, false)),
    torn: make(g => drawFront(g, true)),
  };
}
