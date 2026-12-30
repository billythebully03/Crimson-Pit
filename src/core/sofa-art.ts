// @ts-nocheck
/*  Диван Патрика Джейна — рисунок кодом, а не генерация.
 *
 *  Язык тот же, что у бойцов: плоские тона, тонкая тёмная обводка, пара
 *  светлых плоскостей на объём и редкие штрихи-заломы. Никакого сглаживания и
 *  никакого шума — диван должен стоять в одном кадре с персонажами.
 *
 *  Размер честный: боец в движке ~215 единиц роста, поэтому диван — не
 *  игрушечный, а настоящая тёмная кожаная трёшка 240×88: спинка до 84, сиденье
 *  на 44, валики подлокотников на 66, ножки с 84.
 *
 *  Три слоя, как у бойца:
 *    back   — каркас спинки с тремя подушками и задние половины подлокотников
 *             (сюда попадает тело того, кого накрыли — он виден в дыре);
 *    front  — подушки сиденья, свес, царга, ножки, валики подлокотников;
 *    torn   — то же, но сиденье пробито: дыра прозрачная, по краю рваная кожа
 *             и наполнитель.
 *
 *  Детали, из которых складывается старая кожа: кант по краю подушек, велт по
 *  свесу, гвоздики по царге, стёжка на спинке, потёртые валики и очень
 *  разреженное зерно. Никаких точек-«гравия», никаких колец.
 */
export const SOFA_W = 240;
export const SOFA_H = 88;

/*  Центр дыры в сиденье, в координатах спрайта. Сюда же сажается жертва. */
export const SEAT = { x: 120, y: 52 };

const P = {
  ink: '#150d09',
  shadow: '#1e130e',
  deep: '#281811',
  dark: '#33201a',
  base: '#412820',
  warm: '#4e3123',
  mid: '#5b3a28',
  lit: '#6b4531',
  hi: '#7d533a',
  hot: '#8f6245',
  sheen: '#a3744d',
  cream: '#b98c60',
  crack: '#2b1a13',
  seam: '#180f0a',
  thread: '#7d5f45',
  threadLit: '#a07c58',
  brass: '#8a6a3c',
  brassLit: '#c09a58',
  gut: '#b3a181',
  gutDark: '#807055',
  gutLit: '#dbcdab',
  gutShadow: '#5f5340',
  blood: '#3a060f',
  bloodDark: '#220408',
};

function hash(i, s = 0) {
  let h = Math.imul(i + 0x9e37 + s * 7919, 2654435761);
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function rect(g, x, y, w, h, c) {
  if (w <= 0 || h <= 0) return;
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function disc(g, cx, cy, r, c) {
  g.fillStyle = c;
  for (let dy = -r; dy <= r; dy += 1) {
    const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
    g.fillRect(Math.round(cx - half), Math.round(cy + dy), half * 2 + 1, 1);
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

/*  Зерно кожи: единичные пиксели в соседний тон. Гуще нельзя — диван
 *  превращается в телевизионные помехи. */
function grain(g, x, y, w, h, seed, n) {
  for (let i = 0; i < n; i += 1) {
    const px = x + Math.floor(hash(i * 3 + 1, seed) * w);
    const py = y + Math.floor(hash(i * 3 + 2, seed) * h);
    rect(g, px, py, 1, 1, hash(i * 3 + 3, seed) > .55 ? P.lit : P.dark);
  }
}

/*  Пунктир строчки: три пикселя, четыре пропуска. */
function stitchLine(g, x, y, w, c) {
  for (let i = 0; i < w; i += 7) rect(g, x + i, y, Math.min(3, w - i), 1, c);
}

function nail(g, x, y) {
  rect(g, x, y, 1, 1, P.brassLit);
  rect(g, x, y + 1, 1, 1, P.brass);
}

/*  Подушка: купол по столбцам. Сверху светлая плоскость, по ней кант, ниже
 *  лицо подушки, под низом тень. Обводка — только по силуэту. */
function puff(g, x, y, w, h, pal, domeTop = 4) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  const domeT = domeTop, domeB = 2;
  const colTop = i => y + Math.round((1 - Math.sin(Math.PI * (i + .5) / w)) * domeT);
  const colBot = i => y + h - 1 - Math.round((1 - Math.sin(Math.PI * (i + .5) / w)) * domeB);
  // обводка на пиксель наружу
  for (let i = -1; i <= w; i += 1) {
    const ci = Math.min(w - 1, Math.max(0, i));
    const t = colTop(ci) - (i < 0 || i >= w ? 1 : 0);
    const b = colBot(ci) + (i < 0 || i >= w ? 1 : 0);
    rect(g, x + i, t - 1, 1, b - t + 3, P.ink);
  }
  const capH = Math.max(5, Math.round(h * .3));
  for (let i = 0; i < w; i += 1) {
    const t = colTop(i), b = colBot(i);
    rect(g, x + i, t, 1, b - t + 1, pal.face);
    rect(g, x + i, t, 1, capH, pal.top);            // верхняя плоскость
    rect(g, x + i, t + capH, 1, 2, pal.edge);       // кант-переход
    rect(g, x + i, b - 1, 1, 2, pal.low);           // тень под низом
    if (i > w * .08 && i < w * .42) rect(g, x + i, t, 1, 1, pal.hi);
  }
  // кант: светлая нитка по верхней плоскости, на два пикселя внутрь
  for (let i = 2; i < w - 2; i += 1) {
    const t = colTop(i) + Math.max(2, Math.round(capH * .45));
    rect(g, x + i, t, 1, 1, pal.seamLine);
  }
  // заломы от нижних углов — короткие, в тень
  const fold = (bx, by, dir, n) => {
    for (let i = 0; i < n; i += 1) {
      const ang = -.14 - i * .3;
      const len = 4 + (i * 3 % 4);
      for (let t = 0; t < len; t += 1) {
        rect(g, bx + dir * t * Math.cos(ang), by - t * Math.sin(ang) * .45, 1, 1, pal.seamLine);
      }
    }
  };
  fold(x + 6, y + h - 6, 1, 2);
  fold(x + w - 7, y + h - 6, -1, 2);
  // одна поперечная складка там, где садятся
  if (w > 34) {
    const cy0 = y + Math.round(h * .62);
    const cw = Math.round(w * .3);
    for (let i = 0; i < cw; i += 1) {
      rect(g, x + Math.round(w * .32) + i, cy0 + Math.round(i * .2), 1, 1, pal.seamLine);
    }
  }
}

/*  Валик подлокотника. Лежит на общем корпусе, поэтому силуэт не рвёт: снаружи
 *  он повторяет край корпуса, сверху — светлая скрутка, ниже перетяжка и лицо. */
function armRoll(g, x, w, side) {
  const top = 26, bottom = 84;
  rrect(g, x, top, w, bottom - top, 12, P.warm);
  // валик: светлая скрутка сверху, под ней мягкая тень
  rrect(g, x + 1, top, w - 2, 26, 11, P.hi);
  rrect(g, x + 2, top + 1, w - 4, 18, 9, P.hot);
  rect(g, x + 5, top + 1, w - 10, 3, P.sheen);
  rect(g, x + 7, top + 4, w - 14, 1, P.cream);
  rect(g, x + 2, top + 19, w - 4, 3, P.mid);
  // перетяжка под валиком
  rect(g, x + 1, top + 26, w - 2, 2, P.seam);
  rect(g, x + 2, top + 28, w - 4, 1, P.lit);
  // лицо подлокотника — уходит в тень к полу
  rect(g, x + 1, top + 29, w - 2, 24, P.base);
  rect(g, x + 2, top + 29, w - 4, 5, P.mid);
  rect(g, x + 2, bottom - 13, w - 4, 6, P.dark);
  rect(g, x + 3, bottom - 7, w - 6, 5, P.deep);
  rect(g, x + 4, bottom - 2, w - 8, 1, P.shadow);
  // велт по внутреннему краю лица
  const vx = side > 0 ? x + w - 4 : x + 3;
  rect(g, vx, top + 30, 1, 24, P.seam);
  rect(g, vx + (side > 0 ? -1 : 1), top + 30, 1, 24, P.lit);
  // гвоздики по внутренней кромке валика
  for (let i = 0; i < 2; i += 1) nail(g, side > 0 ? x + w - 8 : x + 7, top + 12 + i * 7);
  grain(g, x + 3, top + 2, w - 6, 20, x * 7 + w, 10);
  grain(g, x + 3, top + 31, w - 6, 22, x * 5 + w + 3, 12);
}

/*  Задняя половина: единый корпус, каркас спинки и три подушки. Корпус один на
 *  всю ширину — подлокотники потом лягут на него сверху, и силуэт останется
 *  целым. */
function drawBack(g) {
  g.fillStyle = 'rgba(0,0,0,.34)';
  g.beginPath();
  g.ellipse(SOFA_W / 2, SOFA_H - 3, SOFA_W * .46, 6.5, 0, 0, Math.PI * 2);
  g.fill();

  // корпус
  rrect(g, 0, 4, SOFA_W, SOFA_H - 4, 16, P.ink);
  rrect(g, 1, 5, SOFA_W - 2, SOFA_H - 5, 15, P.dark);
  rect(g, 10, 9, SOFA_W - 20, 1, P.base);
  grain(g, 6, 8, 40, 70, 13, 16);
  grain(g, 194, 8, 40, 70, 17, 16);

  // каркас спинки внутри корпуса — подушки лежат на нём и чуть выше него
  rrect(g, 40, 3, 160, 37, 6, P.deep);
  rect(g, 43, 5, 154, 2, P.base);

  const back = {
    face: P.base, top: P.mid, edge: P.warm, low: P.deep, hi: P.lit, seamLine: P.seam,
  };
  puff(g, 43, 2, 51, 38, back, 5);
  puff(g, 94, 1, 52, 39, back, 5);
  puff(g, 146, 2, 51, 38, back, 5);
  // стыки подушек
  for (const sx of [94, 146]) {
    rect(g, sx, 10, 1, 28, P.seam);
    rect(g, sx - 1, 10, 1, 28, P.warm);
  }
  // стёжка: пуговица в ямке и четыре коротких луча
  for (const [tx, ty] of [[68, 20], [120, 18], [172, 20]]) {
    rect(g, tx - 1, ty, 3, 1, P.seam);
    rect(g, tx, ty - 1, 1, 3, P.seam);
    rect(g, tx, ty, 1, 1, P.brass);
    for (const [dx, dy] of [[1, -.5], [-1, -.5], [1, .6], [-1, .6]]) {
      for (let t = 1; t <= 5; t += 1) rect(g, tx + dx * t, ty + dy * t, 1, 1, P.seam);
    }
  }
  grain(g, 46, 10, 148, 30, 71, 22);
}

/*  Передняя половина: подушки сиденья, свес, царга, ножки, валики. */
function drawFront(g, torn) {
  const seat = {
    face: P.mid, top: P.hot, edge: P.lit, low: P.deep, hi: P.sheen, seamLine: P.seam,
  };
  // подушки сиденья лежат между подлокотниками
  puff(g, 44, 38, 51, 26, seat, 4);
  puff(g, 95, 37, 50, 27, seat, 4);
  puff(g, 145, 38, 51, 26, seat, 4);
  for (const sx of [95, 145]) rect(g, sx, 42, 1, 16, P.seam);

  // тень от спинки на сиденье — иначе спинка и подушки сливаются в пятно
  g.save();
  g.globalAlpha = .5;
  g.fillStyle = P.deep;
  g.fillRect(44, 42, 152, 4);
  g.globalAlpha = .28;
  g.fillRect(44, 46, 152, 3);
  g.restore();

  // свес сиденья: узкая тень под подушками
  rect(g, 44, 64, 152, 1, P.ink);
  rect(g, 45, 65, 150, 3, P.dark);
  rect(g, 46, 65, 148, 1, P.warm);

  // царга: тёмная, в тени под свесом
  rrect(g, 46, 68, 148, 16, 2, P.ink);
  rrect(g, 47, 69, 146, 14, 2, P.deep);
  rect(g, 49, 69, 142, 1, P.dark);
  rect(g, 119, 69, 1, 13, P.seam);
  rect(g, 118, 69, 1, 13, P.warm);
  // редкие гвоздики и короткие строчки по краям царги
  stitchLine(g, 54, 74, 40, P.thread);
  stitchLine(g, 146, 74, 40, P.thread);
  for (let x = 60; x < 190; x += 22) nail(g, x, 78);
  rect(g, 50, 82, 140, 2, P.shadow);

  // ножки: короткие точеные, почти чёрные
  for (const fx of [64, 162]) {
    rect(g, fx, 82, 20, 1, P.deep);
    rect(g, fx + 1, 83, 18, 2, P.ink);
    rect(g, fx + 2, 85, 16, 1, P.dark);
    rect(g, fx + 3, 86, 14, 2, P.shadow);
    rect(g, fx + 4, 83, 4, 1, P.mid);
  }

  // валики подлокотников поверх корпуса и сиденья
  armRoll(g, 2, 44, 1);
  armRoll(g, 194, 44, -1);

  // общая тень к низу: масса дивана тяжелее у пола
  const grad = g.createLinearGradient(0, 56, 0, SOFA_H);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,.26)');
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = grad;
  g.fillRect(0, 56, SOFA_W, SOFA_H - 56);
  g.restore();

  if (torn) drawTear(g);
}

/*  Пробитое сиденье. Дыра вырезается насквозь, поэтому тело видно внутри; по
 *  краю — рваная кожа, наполнитель лезет наружу. */
function drawTear(g) {
  const cx = SEAT.x, cy = SEAT.y;
  const rx = 30, ry = 12;
  const shape = (dx, dy, k = 1) => {
    const a = Math.atan2(dy, dx);
    const wob = (Math.sin(a * 3.1) * 2.6 + Math.sin(a * 7.7 + 1.3) * 1.7 + Math.sin(a * 13.3) * .9) * k;
    return { x: cx + dx * (rx + wob), y: cy + dy * (ry + wob * .55) };
  };
  const trace = (k, close) => {
    g.beginPath();
    for (let i = 0; i <= 64; i += 1) {
      const a = (i / 64) * Math.PI * 2;
      const p = shape(Math.cos(a), Math.sin(a), k);
      if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
    }
    if (close) g.closePath();
  };

  // кровь по коже вокруг разрыва
  for (let i = 0; i < 22; i += 1) {
    const hs = (Math.imul(i * 71 + 13, 2654435761) >>> 0);
    const a = (i / 22) * Math.PI * 2;
    const p = shape(Math.cos(a), Math.sin(a), 1.3 + (hs % 30) / 100);
    rect(g, p.x, p.y, 2 + (hs % 4), 1 + (hs % 2), (hs & 1) ? P.bloodDark : P.blood);
  }

  // сама дыра — насквозь
  g.save();
  g.globalCompositeOperation = 'destination-out';
  trace(1, true);
  g.fill();
  g.restore();

  // рваная кожа: кольцо кромки, снаружи светлый срез, внутрь — тень
  g.save();
  g.fillStyle = P.warm;
  trace(1.28, true);
  trace(1.0, false);
  g.fill('evenodd');
  g.restore();
  // наружный срез кромки светится, изнутри — глубокая тень: так дыра читается
  // дырой, а не пятном
  g.save();
  g.strokeStyle = P.sheen;
  g.lineWidth = 1;
  trace(1.30, true);
  g.stroke();
  g.restore();
  g.save();
  g.strokeStyle = P.seam;
  g.lineWidth = 2;
  trace(1.0, true);
  g.stroke();
  g.restore();
  // кромка рваная: от неё отходят лоскуты
  for (let i = 0; i < 20; i += 1) {
    const hs = (Math.imul(i * 37 + 5, 40503) >>> 0);
    const a = (i / 20) * Math.PI * 2 + (hs % 9) * .012;
    const p = shape(Math.cos(a), Math.sin(a), 1.06 + (hs % 24) / 100);
    rect(g, p.x, p.y, 1 + (hs % 3), 1 + (hs % 3), (hs & 1) ? P.deep : P.base);
    if ((hs >> 4) % 4 === 0) rect(g, p.x, p.y - 1, 1, 1, P.lit);
  }

  // наполнитель: клочья лезут из-под кромки, в основном снизу
  for (let i = 0; i < 16; i += 1) {
    const hs = (Math.imul(i * 91 + 7, 2654435761) >>> 0);
    const a = Math.PI * .16 + (i / 16) * (Math.PI * .68);
    const p = shape(Math.cos(a), Math.sin(a), 1.0);
    const w = 3 + (hs % 4), h = 2 + ((hs >> 3) % 3);
    const dy = Math.sin(a) > 0 ? h - 1 : 0;
    rect(g, p.x - 1, p.y + dy, w, h, (hs & 1) ? P.gut : P.gutDark);
    if ((hs >> 2) % 3 === 0) rect(g, p.x - 1, p.y + dy, w - 1, 1, P.gutLit);
    if ((hs >> 5) % 2) rect(g, p.x, p.y + dy + h, 1, 1, P.gutShadow);
  }
  // лоскуты кожи, свисающие внутрь дыры поверх тела
  for (let i = 0; i < 8; i += 1) {
    const hs = (Math.imul(i * 199 + 11, 40503) >>> 0);
    const a = Math.PI * 1.12 + (i / 8) * Math.PI * .76;
    const p = shape(Math.cos(a), Math.sin(a), 1.02);
    const len = 3 + (hs % 5);
    rect(g, p.x, p.y, 2 + (hs % 2), len, (hs & 1) ? P.dark : P.base);
    rect(g, p.x, p.y + len - 1, 1, 1, P.deep);
    if ((hs >> 3) % 2) rect(g, p.x + 1, p.y + 1, 1, 1, P.lit);
  }
  // и пара клочьев поверх кромки сверху
  for (let i = 0; i < 6; i += 1) {
    const hs = (Math.imul(i * 53 + 29, 40503) >>> 0);
    const a = Math.PI * 1.16 + (i / 6) * Math.PI * .62;
    const p = shape(Math.cos(a), Math.sin(a), 1.02);
    rect(g, p.x, p.y - 2, 3 + (hs % 2), 2, (hs & 1) ? P.gut : P.gutLit);
    rect(g, p.x, p.y, 2, 1, P.gutDark);
  }
  // клочья, свисающие со свеса на царгу
  for (let i = 0; i < 4; i += 1) {
    const hs = (Math.imul(i * 131 + 3, 40503) >>> 0);
    const x = cx - 20 + (hs % 40);
    rect(g, x, 62, 2, 2, P.gut);
    rect(g, x, 64, 1, 2, P.gutDark);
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
