// @ts-nocheck
/*  Диван Патрика Джейна — рисунок кодом, а не генерация.
 *
 *  Задача не «нарисовать мебель», а поставить её в один кадр с бойцами: у
 *  бойцов плоские тона, обводка на пиксель и редкие штрихи. Поэтому диван
 *  собран из тех же кирпичиков, только крупнее:
 *
 *    - каждая подушка считается по столбцам: купол сверху, затемнение книзу,
 *      свет с верхнего левого края — отсюда мягкая смена трёх-четырёх тонов
 *      без единого случайного пикселя;
 *    - кромка всегда обведена тёмным, а по верхней плоскости идёт светлый
 *      кант — именно он читается как «кожа», а не как коричневое пятно;
 *    - контактные тени (под спинкой, под валиками, под свесом) отделяют
 *      детали друг от друга, иначе всё сливается в один силуэт;
 *    - гвоздики, прошивка и ножки — по одному-два пикселя, редко.
 *
 *  Размер честный: боец ~215 единиц роста, диван 240×88 — трёшка, у которой
 *  спинка ниже плеч стоящего, сиденье на высоте бедра.
 *
 *  Три слоя, как у бойца:
 *    back  — каркас, спинка и её подушки (за телом жертвы);
 *    front — сиденье, свес, царга, ножки, валики подлокотников (перед телом);
 *    torn  — то же сиденье, но пробитое: тёмный провал, рваная кожа по краю,
 *            наполнитель и кровь.
 */
export const SOFA_W = 264;
export const SOFA_H = 102;

/*  Линия талии. Враг проваливается в сиденье ровно по эту линию: таз на 44,
 *  и всё, что ниже, уже скрыто передним слоем. */
export const SEAT = { x: 132, y: 48 };

/*  Кожа. Одна рампа от провала до блика: тени уходят в холодный каштан,
 *  свет — в тёплую медь. Никаких скачков через два тона. */
const R = [
  '#241309', '#2f1a10', '#3b2114', '#482919', '#56311e',
  '#653a23', '#764429', '#8a5031', '#a3613c', '#bd7449',
];
const INK = '#150b06';
const PIP = '#b17a4e';          // кант: светлая кожаная кромка
const PIP_D = '#5c3a24';
const THREAD = '#6f4a2e';
const BRASS = '#c8a25c';
const BRASS_D = '#7d5f28';
const GUT = ['#e0d0aa', '#c4b18a', '#a48f68', '#7f6c4d'];
const BLOOD = ['#45090f', '#660f1a', '#2a0409'];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function rect(g, x, y, w, h, c) {
  if (w <= 0 || h <= 0) return;
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/*  Заливка одного пикселя тоном из рампы. Смена fillStyle — только когда тон
 *  действительно меняется: полосы идут рядами, так что вызовов мало. */
let lastTone = null;
function px(g, x, y, lev) {
  const c = R[clamp(Math.round(lev), 0, 9)];
  if (c !== lastTone) { g.fillStyle = c; lastTone = c; }
  g.fillRect(Math.round(x), Math.round(y), 1, 1);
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

/*  Мягкая поверхность. Не градиент, а те же блоки, что у бойцов: подушка
 *  набирается из трёх плоскостей — верхняя ловит свет, лицо держит середину,
 *  низ уходит в тень. Граница между плоскостями жёсткая, поэтому на экране
 *  читается объём, а не размазанный полутон.
 *
 *  Отдельно от плоскостей идёт кант: светлая кожаная кромка по верхней
 *  плоскости и тёмная щель под ней. Это главная деталь обивки — по канту
 *  диван читается мягким, а не тесовым. */
function soft(g, x, y, w, h, o = {}) {
  const dome = o.dome === undefined ? 4 : o.dome;
  const rB = o.roundB === undefined ? 2 : o.roundB;
  const base = o.base === undefined ? 2.4 : o.base;   // тон лица
  const cap = o.cap === undefined ? 5 : o.cap;        // высота верхней плоскости
  const top = i => y + Math.round((1 - Math.sin(Math.PI * (i + .5) / w)) * dome);
  const bot = i => y + h - 1 - Math.round((1 - Math.sin(Math.PI * (i + .5) / w)) * rB);

  // силуэт: тёмная обводка на пиксель наружу
  for (let i = -1; i <= w; i += 1) {
    const ci = clamp(i, 0, w - 1);
    const t = top(ci) - (i < 0 || i >= w ? 1 : 0);
    const b = bot(ci) + (i < 0 || i >= w ? 1 : 0);
    rect(g, x + i, t - 1, 1, b - t + 3, INK);
  }

  for (let i = 0; i < w; i += 1) {
    const t = top(i), b = bot(i);
    const lx = (i + .5) / w;
    // свет слева: левый край на тон светлее, правый на тон темнее
    const side = lx < .34 ? 1.7 : lx > .74 ? -1.2 : 0;
    const lip = (lx < .34 ? 8 : 7);
    /*  Лицо подушки — не один тон, а три полосы: под кантом светлее, к низу
     *  темнее. Полосы широкие (по десять-пятнадцать пикселей), поэтому это
     *  читается объёмом, а не растяжкой. */
    const faceH = Math.max(1, b - t - cap);
    for (let j = t; j <= b; j += 1) {
      const d = j - t, fromB = b - j;
      let lev;
      if (d === 0) lev = lip;                       // сама кромка — под кант
      else if (d === 1) lev = 7.2;
      else if (d <= cap) lev = base + side + 1.9;   // верхняя плоскость
      else {
        const u = (d - cap) / faceH;
        lev = base + side + .9 - 2.5 * u;           // лицо: свет → тень
      }
      if (fromB <= 1) lev -= 1.6;                   // низ в тени
      else if (fromB <= 3) lev -= .7;
      px(g, x + i, j, lev);
    }
    /*  Кант: светлая кромка по верху и тёмная щель под ней. Яркость кромки
     *  падает от источника света влево-вправо — иначе диван обведён ровной
     *  светлой линией и читается наклейкой. */
    const fall = clamp((lx - .18) / .62, 0, 1);
    px(g, x + i, t, lip - 2.4 * fall);
    px(g, x + i, t + cap, 3.6 - 1.1 * fall);
  }
  // блик по макушке — короткий, только с освещённой стороны
  const gx0 = Math.round(w * .12), gx1 = Math.round(w * .34);
  for (let i = gx0; i <= gx1; i += 1) {
    const t = top(clamp(i, 0, w - 1));
    px(g, x + i, t + 2, 8);
  }
}

/*  Залом: короткая линия, тёмная сверху и светлая под ней — так кожа читается
 *  мятой, а не поцарапанной. */
function crease(g, x, y, len, dir, slope) {
  for (let t = 0; t < len; t += 1) {
    const cx = x + dir * t, cy = y + Math.round(t * slope);
    px(g, cx, cy, 1.1);
    px(g, cx, cy + 1, 5.4);
  }
}

/*  Каретная стяжка: пуговица в ямке и четыре залома-луча. Именно сетка таких
 *  стяжек читается на диване как «дорогая кожа» — без неё спинка выглядит
 *  крашеным брусом, как бы аккуратно ни был посчитан свет. */
function tuft(g, x, y, s = 1) {
  for (let i = -1; i <= 1; i += 1) {
    for (let j = -1; j <= 1; j += 1) {
      if (i === 0 && j === 0) continue;
      px(g, x + i, y + j, 1.2);
    }
  }
  px(g, x, y, 7.4);
  px(g, x - 1, y - 1, 6.2);
  for (const [dx, dy] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) {
    const len = 7 + (Math.abs(dx * 3 + dy * 5)) * 1;
    for (let t = 2; t < len; t += 1) {
      px(g, x + dx * t, y + dy * Math.round(t * .78), 1.8);
      if (t > 3) px(g, x + dx * t, y + dy * Math.round(t * .78) + 1, 6.0);
    }
  }
}

function stitch(g, x, y, w, c = THREAD) {
  for (let i = 0; i < w; i += 6) rect(g, x + i, y, Math.min(3, w - i), 1, c);
}

function nail(g, x, y) {
  rect(g, x, y, 1, 1, BRASS_D);
  rect(g, x + 1, y, 1, 1, BRASS);
  rect(g, x + 1, y + 1, 1, 1, '#6b5322');
}

/*  Контактная тень: полоса затемнения от края внутрь. Без неё детали
 *  слипаются, потому что у них общий тон. */
function ao(g, x, y, w, h, from, dirY, strength, dirX) {
  if (w <= 0 || h <= 0) return;
  const grd = dirY
    ? g.createLinearGradient(0, from ? y : y + h, 0, from ? y + h : y)
    : g.createLinearGradient(from ? x : x + w, 0, from ? x + w : x, 0);
  grd.addColorStop(0, `rgba(10,4,2,${strength})`);
  grd.addColorStop(1, 'rgba(10,4,2,0)');
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = grd;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  g.restore();
}

/*  ── Спинка ──────────────────────────────────────────────────────────────
 *  Каркас во всю ширину и три подушки. Подушки чуть ниже каркаса, поэтому
 *  сверху видна светлая кромка — она и держит силуэт. */
const BACK_TOP = 6, PAD_TOP = 9, PAD_BOT = 54;
const PADS = [[36, 64], [100, 64], [164, 64]];
const SEAT_TOP = 48, SEAT_H = 28, SEAT_X = 36, SEAT_W = 192;
const RAIL_TOP = 76, RAIL_H = 14;
const ARM_TOP = 30, ARM_BOT = 92, ARM_W = 38;
const LEG_Y = 90, FLOOR = SOFA_H;

function drawBack(g) {
  // тень на полу под диваном
  g.fillStyle = 'rgba(0,0,0,.32)';
  g.beginPath();
  g.ellipse(SOFA_W / 2, SOFA_H - 3, SOFA_W * .45, 7, 0, 0, Math.PI * 2);
  g.fill();

  // каркас: единый корпус, верхняя плоскость светлая, к середине темнеет
  soft(g, 0, BACK_TOP, SOFA_W, 74, { dome: 3, roundB: 0, base: 1.6, cap: 3 });
  // кромка каркаса поверх подушек: светлая полоса и тёмный шов под ней
  rect(g, 3, BACK_TOP + 2, SOFA_W - 6, 1, R[7]);
  rect(g, 3, BACK_TOP + 3, SOFA_W - 6, 1, R[4]);
  rect(g, 5, BACK_TOP + 4, SOFA_W - 10, 1, R[1]);

  // подушки спинки
  for (let i = 0; i < PADS.length; i += 1) {
    const [px0] = PADS[i];
    soft(g, px0, PAD_TOP, 64, PAD_BOT - PAD_TOP, {
      dome: 6, roundB: 4, base: 2.5, cap: 7,
    });
    // шов между подушками
    if (i > 0) {
      rect(g, px0 - 1, PAD_TOP + 6, 1, PAD_BOT - PAD_TOP - 12, INK);
      rect(g, px0, PAD_TOP + 6, 1, PAD_BOT - PAD_TOP - 14, R[5]);
    }
    // один короткий залом у нижнего угла: кожа мятая, а не царапаная
    crease(g, px0 + 11, PAD_BOT - 13, 5, 1, -.08);
  }
  // подушки стоят на сиденье: снизу густая тень
  ao(g, 34, PAD_BOT - 12, SOFA_W - 68, 14, false, true, .5);
  ao(g, 34, PAD_BOT - 12, SOFA_W - 68, 14, true, true, .3);
  // каркас уходит за подлокотники — притемняем края
  ao(g, 0, BACK_TOP + 4, 36, 68, false, false, .5);
  ao(g, SOFA_W - 36, BACK_TOP + 4, 36, 68, true, false, .5);
  lightPass(g);
}

/*  ── Перед ──────────────────────────────────────────────────────────────── */
/*  Общий свет кадра: верхний левый угол светлее, нижний правый уходит в тень.
 *  Одна диагональная тень поверх всех деталей связывает их в один предмет —
 *  без неё подушки выглядят набором отдельных кусков. */
function lightPass(g) {
  g.save();
  g.globalCompositeOperation = 'source-atop';
  const grd = g.createLinearGradient(0, 0, SOFA_W * .8, SOFA_H);
  grd.addColorStop(0, 'rgba(255,226,186,.10)');
  grd.addColorStop(.45, 'rgba(255,226,186,0)');
  grd.addColorStop(1, 'rgba(0,0,0,.30)');
  g.fillStyle = grd;
  g.fillRect(0, 0, SOFA_W, SOFA_H);
  g.restore();
}

function drawFront(g, torn) {
  // сиденье: три подушки, верхняя плоскость ловит свет
  const seatX = SEAT_X, seatY = SEAT_TOP, seatW = SEAT_W, seatH = SEAT_H;
  for (let i = 0; i < 3; i += 1) {
    const x0 = seatX + i * 64;
    soft(g, x0, seatY, 64, seatH, {
      dome: 5, roundB: 5, base: 3.9, cap: 7,
    });
    if (i > 0) {
      rect(g, x0 - 1, seatY + 5, 1, seatH - 13, INK);
      rect(g, x0, seatY + 5, 1, seatH - 15, R[5]);
    }
    // залом там, где садятся
    crease(g, x0 + 16, seatY + 19, 8, 1, .07);
  }
  // свес сиденья: велт, под ним тень — подушки «нависают» над царгой
  rect(g, SEAT_X, seatY + seatH - 2, seatW, 1, R[1]);
  rect(g, SEAT_X + 1, seatY + seatH - 1, seatW - 2, 1, PIP_D);
  rect(g, SEAT_X + 1, seatY + seatH, seatW - 2, 1, R[7]);

  // царга
  const railY = RAIL_TOP, railH = RAIL_H;
  rrect(g, 2, railY, SOFA_W - 4, railH, 2, INK);
  rrect(g, 3, railY, SOFA_W - 6, railH - 1, 2, R[2]);
  rect(g, 5, railY, SOFA_W - 10, 1, R[5]);           // верхняя кромка ловит свет
  rect(g, 5, railY + 1, SOFA_W - 10, 1, R[3]);
  ao(g, 4, railY + 1, SOFA_W - 8, railH - 1, true, true, .55);
  for (let x = SEAT_X + 8; x < SEAT_X + seatW - 8; x += 12) nail(g, x, railY + 8);
  stitch(g, SEAT_X + 10, railY + 3, seatW - 20);
  rect(g, 4, railY + railH - 1, SOFA_W - 8, 1, INK);

  // ножки: точеные, почти чёрные, с бликом на грани
  for (const fx of [52, SOFA_W - 52 - 18]) {
    rrect(g, fx, LEG_Y, 18, 6, 1, INK);
    rect(g, fx + 2, LEG_Y, 14, 1, R[3]);
    rect(g, fx + 2, LEG_Y + 1, 3, 4, R[2]);
    rect(g, fx + 2, LEG_Y + 5, 14, 1, R[1]);
    rect(g, fx + 7, LEG_Y, 6, 3, R[4]);
  }

  // валики подлокотников: сверху скрутка, ниже лицо в тени
  armRoll(g, 2, ARM_W, 1);
  armRoll(g, SOFA_W - ARM_W - 2, ARM_W, -1);

  // контактная тень от валиков на сиденье и на царге
  ao(g, SEAT_X - 2, SEAT_TOP, 16, 36, true, false, .42);
  ao(g, SEAT_X + SEAT_W - 14, SEAT_TOP, 16, 36, false, false, .42);
  // и общая тень книзу: масса дивана тяжелее у пола
  const grd = g.createLinearGradient(0, 64, 0, SOFA_H);
  grd.addColorStop(0, 'rgba(0,0,0,0)');
  grd.addColorStop(1, 'rgba(0,0,0,.22)');
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = grd;
  g.fillRect(0, 64, SOFA_W, SOFA_H - 64);
  g.restore();

  if (torn) drawTear(g);
}

/*  Валик подлокотника. Спереди это не цилиндр, а скрутка: светлая верхняя
 *  плоскость, под ней тень, ниже — лицо валика и велт по внутреннему краю. */
function armRoll(g, x, w, side) {
  const top = ARM_TOP, bottom = ARM_BOT;
  soft(g, x, top, w, bottom - top, {
    dome: Math.round(w / 2) - 3, roundB: 4, base: 2.7, cap: 11,
  });
  // скрутка: светлая кромка по валику и тень под ней
  const roll = Math.round(w / 2) - 3;
  for (let i = 3; i < w - 3; i += 1) {
    const t = top + Math.round((1 - Math.sin(Math.PI * i / w)) * roll);
    px(g, x + i, t, 8.6);
    px(g, x + i, t + 1, 6.8);
    px(g, x + i, t + 2, 4.4);
  }
  // тень под скруткой — она отделяет валик от лица
  ao(g, x + 2, top + 10, w - 4, 14, true, true, .55);
  // велт по внутреннему краю
  const vx = side > 0 ? x + w - 5 : x + 4;
  rect(g, vx, top + 14, 1, bottom - top - 20, INK);
  rect(g, vx + (side > 0 ? -1 : 1), top + 14, 1, bottom - top - 22, R[6]);
  // заломы на лице валика
  crease(g, x + (side > 0 ? 8 : w - 10), top + 30, 9, side > 0 ? 1 : -1, .1);
  crease(g, x + (side > 0 ? 12 : w - 14), bottom - 16, 7, side > 0 ? 1 : -1, -.08);
  // гвоздики по внутренней кромке валика
  for (let i = 0; i < 2; i += 1) nail(g, side > 0 ? x + w - 10 : x + 8, top + 20 + i * 8);
}

/*  ── Пробитое сиденье ────────────────────────────────────────────────────
 *  Дыра не вырезается: она нарисована тёмным провалом поверх подушки, а тело
 *  жертвы стоит за передним слоем. Так пасть всегда «под» телом, и неважно,
 *  как далеко оно отъехало.
 *
 *  Читаемость держится на трёх вещах: провал чернее всего остального, верхняя
 *  губа ловит свет ярче подушки, а наполнитель лежит кучками у углов пасти —
 *  там, где тело вдавило обивку внутрь. */
const TEAR_C = { x: SEAT.x, y: SEAT.y + 4 };   // центр пасти
const tearPt = (a, k, own) => {
  const wob = Math.sin(a * 3.3 + .7) * 2.4 + Math.sin(a * 5.1 + 2.1) * 2.0 + Math.sin(a * 9.7 + 1.1) * 1.3 + Math.sin(a * 16.3) * .6;
  const rx = (32 + wob) * k * (own ? own.x : 1);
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
  g.fillStyle = R[4];
  tearPath(g, 1.16, null);
  tearPath(g, 1, null, false);
  g.fill('evenodd');
  g.restore();
  // верхняя губа ловит свет — по ней и читается, что дыра сквозная
  g.save();
  g.strokeStyle = R[8];
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= 24; i += 1) {
    const a = Math.PI + (i / 24) * Math.PI;
    const p = tearPt(a, 1.14, null);
    if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
  }
  g.stroke();
  g.strokeStyle = PIP;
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
    rect(g, p.x - 1, p.y, 2 + (hs % 2), len, (hs & 1) ? R[3] : R[2]);
    rect(g, p.x - 1, p.y, 2 + (hs % 2), 1, R[6]);
    rect(g, p.x - 1, p.y + len - 1, 1, 1, R[0]);
  }
  // 4б. лоскуты по бокам паза: ткань свисает на тело с двух сторон
  for (const [sx, dirn, n] of [[cx - 15, -1, 3], [cx + 15, 1, 3]]) {
    for (let i = 0; i < n; i += 1) {
      const hs = (Math.imul(i * 43 + Math.round(sx), 40503) >>> 0);
      const yy = cy - 8 + i * 6 + (hs % 2);
      const len = 4 + (hs % 4);
      rect(g, sx + (dirn < 0 ? 0 : -2), yy, 2 + (hs % 2), len, (hs & 1) ? R[3] : R[2]);
      rect(g, sx + (dirn < 0 ? 0 : -2), yy, 2 + (hs % 2), 1, R[6]);
    }
  }

  // 5. верхние обрывки — они нависают внутрь и перекрывают талию жертвы
  for (let i = 0; i < 8; i += 1) {
    const hs = (Math.imul(i * 61 + 17, 40503) >>> 0);
    const a = Math.PI * 1.04 + (i / 8) * Math.PI * .92;
    const p = tearPt(a, 1, null);
    const len = 2 + (hs % 4);
    rect(g, p.x, p.y, 2 + (hs % 3), len, (hs & 1) ? R[3] : R[2]);
    rect(g, p.x, p.y + len - 1, 1, 1, R[5]);
    if ((hs >> 4) % 3 === 0) rect(g, p.x + 1, p.y + 1, 1, 1, R[6]);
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

export function buildSofaArt() {
  const make = (draw) => {
    const cv = document.createElement('canvas');
    cv.width = SOFA_W; cv.height = SOFA_H;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    lastTone = null;
    draw(g);
    return cv;
  };
  return {
    back: make(g => drawBack(g)),
    front: make(g => drawFront(g, false)),
    torn: make(g => drawFront(g, true)),
  };
}
