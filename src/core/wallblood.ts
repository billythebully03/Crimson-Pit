// @ts-nocheck
/*  Брызги на стене.
 *
 *  В профиль серое поле за бойцами — это стена, а не пустота. Крупные
 *  артериальные брызги долетают до неё и в неё же впечатываются: пятно с
 *  рваным краем, несколько капель вокруг и потёк, который медленно сползает
 *  вниз и засыхает. Поэтому кровь есть на любой высоте, а не только у пола.
 *
 *  Сетка — те же 3 пикселя, что у крови на полу: брызги рисуются клетками,
 *  без сглаживания, и читаются как часть текстуры стены.
 */
const Q = 3;
const MAX_SPLATS = 240;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/*  Тона: свежая кровь на серой стене темнее, чем на чёрной плите, иначе
 *  пятно выглядит наклейкой. Первый тон — тело пятна, второй — ядро,
 *  третий — редкие яркие вкрапления. */
const TONES = [
  { body: '#4a0710', core: '#5e0a15', spark: '#77101d' },
  { body: '#3d060d', core: '#4c0812', spark: '#641019' },
];

export class WallBlood {
  constructor(seed = 1) {
    this.splats = [];
    this.version = 0;
    this.state = (seed >>> 0) || 1;
  }

  random() {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 4294967296;
  }

  range(a, b) { return a + this.random() * (b - a); }

  clear() { this.splats.length = 0; this.version++; }

  /*  Один залп: капли, которые долетели до стены и остались на разной
   *  высоте. dir — сторона удара, power 0..1 задаёт разлёт и размер. */
  spray(x, y, dir, power = .6, floor = null) {
    const n = 3 + Math.round(power * 4);
    const reach = 18 + power * 52;
    for (let i = 0; i < n; i += 1) {
      // Конус в сторону удара: ближние капли крупнее, дальние мельче.
      const t = this.range(.05, 1);
      const along = (6 + t * reach) * dir;
      const lift = this.range(-26, 34) * (.3 + power * .7);
      const px = x + along;
      const py = y + lift;
      const ground = floor === null ? y + 400 : floor;
      if (py > ground - 8) continue;                  // ниже пола — это уже пол
      if (py < ground - 520) continue;                // совсем в небе не мажем
      this.splat(px, py, dir, power * (1.1 - t * .6));
    }
  }

  splat(x, y, dir, power) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const tone = TONES[this.random() < .55 ? 0 : 1];
    // Рваное пятно в 1-2 клетки высотой: у столбиков разная высота, углы
    // выпадают — получается брызга, а не печать.
    const w = 1 + Math.round(power * 1.8);
    const cells = [];
    for (let cx = -w; cx <= w; cx += 1) {
      const tall = Math.abs(cx) < w ? 1 : 0;
      for (let cy = 0; cy <= tall; cy += 1) {
        if (this.random() < .16) continue;
        cells.push([cx, cy]);
      }
    }
    if (!cells.length) cells.push([0, 0]);
    // Хвост в сторону, откуда прилетела капля.
    const tail = Math.round(power * 2);
    for (let i = 1; i <= tail; i += 1) cells.push([-dir * (w + i), 0]);
    const low = Math.max(...cells.map(c => c[1]));
    const drip = this.random() < .18 + power * .26
      ? { len: 0, max: 6 + power * 24 * this.range(.35, 1), rate: this.range(3, 11), y: low }
      : null;
    this.splats.push({
      x: Math.round(x / Q) * Q, y: Math.round(y / Q) * Q,
      cells, tone, drip, power, age: 0,
    });
    if (this.splats.length > MAX_SPLATS) this.splats.splice(0, this.splats.length - MAX_SPLATS);
    this.version++;
  }

  update(dt) {
    if (!(dt > 0)) return;
    let moving = false;
    for (const s of this.splats) {
      s.age += dt;
      const d = s.drip;
      if (!d || d.len >= d.max) continue;
      // Потёк сползает рывками: капля цепляется за шероховатость стены.
      d.len = Math.min(d.max, d.len + d.rate * dt * (.35 + Math.abs(Math.sin(s.age * 3 + d.max)) * 1.1));
      moving = true;
    }
    if (moving) this.version++;
  }

  draw(g, W = 1e9) {
    if (!this.splats.length) return;
    g.save();
    g.imageSmoothingEnabled = false;
    for (const s of this.splats) {
      if (s.x < -12 || s.x > W + 12) continue;
      const fresh = clamp(1 - s.age / 26, 0, 1);
      g.globalAlpha = .92 - .12 * (1 - fresh);
      // Тело пятна: клетки с лёгким разбросом тона — впечатано в штукатурку.
      g.fillStyle = s.tone.body;
      for (const [cx, cy] of s.cells) g.fillRect(s.x + cx * Q, s.y + cy * Q, Q, Q);
      g.fillStyle = s.tone.core;
      for (const [cx, cy] of s.cells) {
        if ((Math.imul(cx + 11, 2654435761) ^ Math.imul(cy + 7, 40503)) % 3) continue;
        g.fillRect(s.x + cx * Q, s.y + cy * Q, Q, Q);
      }
      if (fresh > .45) {
        g.fillStyle = s.tone.spark;
        const [cx, cy] = s.cells[0];
        g.fillRect(s.x + cx * Q, s.y + cy * Q, Q, Q);
      }
      // Потёк: тонкая полоса вниз с утолщением на конце.
      const d = s.drip;
      if (d && d.len > 1) {
        const bx = s.x + Q;
        const top = s.y + (d.y + 1) * Q;
        g.globalAlpha = .9 - .1 * (1 - fresh);
        g.fillStyle = s.tone.body;
        g.fillRect(bx, top, 2, d.len);
        g.fillStyle = s.tone.core;
        g.fillRect(bx, top + 2, 1, Math.max(0, d.len - 3));
        // капля на конце потёка — чуть шире самой полосы
        g.fillRect(bx - 1, top + d.len, 4, 2);
      }
    }
    g.restore();
    g.globalAlpha = 1;
  }
}
