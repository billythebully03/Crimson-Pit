// @ts-nocheck
/*  Игровой слой Dummy Pit.
 *
 *  Только то, что просили: статичная арена в стиле PP, спавн по имени,
 *  физика тел, кровь и раны, бой и боевой ИИ. Ни меню, ни паузы, ни звука,
 *  ни предметов, ни социального слоя, ни способностей.
 */
import {
  Fighter, areAllies, canSeeFighter, clearPixelLayer,
  drawFighterBody, drawFighterFrontArm, drawFighterHead, drawFighterShadow,
  fighterStillFalling, FX, newWounds, bodyHit, injure, MENU_SKIN_SPRITES,
} from './engine';
import { Game } from './world';
import { drawArena, drawFloorBase, drawFloorTexture, ARENA_EDGE, ARENA_GROUND } from './arena';
import { SKIN_META, SKINS } from './characters';
import { updateMind } from './mind';
import { clinchTick } from './clinch';
import { abilityTick, drawAbilitiesBack, drawAbilitiesFront, resetAbilities } from './abilities';
import { classOf } from './classes';
import { drawWheelchairBack, drawWheelchairFront } from './wheelchair';

const BODY_PIXEL = 3, HEAD_PIXEL = 1.5, WORLD_RENDER_SCALE = 1.5;
// Доля кадра под чёрную плиту пола: пол всегда доходит до низа экрана.
const FLOOR_SHARE = .135;
const STAGGER_KO_CHANCE = .4;
// Общий запас здоровья на спавне: класс (classes.ts) его умножает.
const HP_POOL = 100;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const ease = t => t * t * (3 - 2 * t);

function makeLayer(W, H, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(W * scale);
  canvas.height = Math.ceil(H * scale);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return { canvas, ctx, scale, offsetY: 0 };
}

Object.assign(Game, {
  minX: ARENA_EDGE,
  maxX: 0,
  bloodVersion: -1,
  goreKey: null,

  init() {
    this.cv = document.querySelector('#gameCv');
    this.ctx = this.cv.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.gy = ARENA_GROUND;
    this.H = 540;
    this.fighters = [];
    this.props = []; this.propDebris = []; this.lamps = []; this.ducks = [];
    resetAbilities();
    this.skinSprites = MENU_SKIN_SPRITES;   // куски тела режутся из этих спрайтов
    this.droppedBats = []; this.cars = []; this.pendingCalls = []; this.special = null;
    this.time = 0; this.paused = false; this.koCount = 0;
    this.shake = 0; this.shakeSources = []; this.hs = 0; this.ts = 1; this.tsT = 0;
    this.dust = [];
    this.fx = new FX();
    this.fx.floorY = this.gy;
    // луч лазера проверяет тела тем же тестом, что и старый eye-laser
    this.bodyHit = bodyHit;
    // трещины и наклейки на карте убраны: сцена остаётся чистой
    this.fx.crack = () => {};
    this.dc = document.createElement('canvas');
    this.dctx = this.dc.getContext('2d');
    this.resize();
    this.fx.decal = this.dctx;
    this.fx.bloodField.resize(this.W, this.gy);
  },

  /* Кадр всегда занимает окно целиком: ширина мира выбирается по пропорциям
     экрана, высота из них же выводится, а пол прижат к низу. Поэтому нет
     ни полос по краям, ни обрезки верхней части плейграунда на любом
     экране — от телефона в вертикали до ультраширокого монитора. */
  resize() {
    const iw = innerWidth, ih = innerHeight;
    if (!iw || !ih) return;
    const aspect = iw / ih;
    this.W = clamp(Math.round(aspect * 540), 460, 1500);
    this.H = Math.round(this.W / aspect);
    this.gy = Math.round(this.H * (1 - FLOOR_SHARE));
    // Буфер отрисовки повторяет пропорции кадра один в один.
    this.S = clamp(iw / this.W, .5, 2);
    this.cv.width = Math.round(this.W * this.S);
    this.cv.height = Math.round(this.H * this.S);
    this.cv.style.width = '100%';
    this.cv.style.height = '100%';
    this.cv.style.left = '0';
    this.cv.style.top = '0';
    this.minX = ARENA_EDGE;
    this.maxX = this.W - ARENA_EDGE;
    for (const f of this.fighters) {
      f.minX = this.minX; f.maxX = this.maxX;
      f.x = clamp(f.x, this.minX, this.maxX);
      f.gy = this.gy;
    }
    if (this.fx) { this.fx.floorY = this.gy; this.fx.bloodField.resize(this.W, this.gy); }
    this.buildLayers();
  },

  buildLayers() {
    const bodyScale = WORLD_RENDER_SCALE / BODY_PIXEL;
    const headScale = WORLD_RENDER_SCALE / HEAD_PIXEL;
    // карта рисуется один раз: дальше это просто картинка
    this.bg = document.createElement('canvas');
    this.bg.width = Math.ceil(this.W * bodyScale);
    this.bg.height = Math.ceil(this.H * bodyScale);
    const bg = this.bg.getContext('2d');
    bg.setTransform(bodyScale, 0, 0, bodyScale, 0, 0);
    drawArena(bg, this.W, this.H, this.gy);
    this.buildFloorMaterial();

    const keep = this.dc && this.dc.width > 0 ? this.dc : null;
    const old = document.createElement('canvas');
    if (keep) {
      old.width = keep.width; old.height = keep.height;
      old.getContext('2d').drawImage(keep, 0, 0);
    }
    this.bodyLayer = makeLayer(this.W, this.H, bodyScale);
    this.headLayer = makeLayer(this.W, this.H, headScale);
    this.batLayer = makeLayer(this.W, this.H, bodyScale);
    this.frontLayer = makeLayer(this.W, this.H, bodyScale);
    this.fxLayer = makeLayer(this.W, this.H, bodyScale);
    this.markLayer = makeLayer(this.W, this.H, bodyScale);
    this.bloodLayer = makeLayer(this.W, this.H, bodyScale);
    this.goreLayer = makeLayer(this.W, this.H, bodyScale);
    this.bloodVersion = -1;
    this.dc.width = Math.ceil(this.W * bodyScale);
    this.dc.height = Math.ceil(this.H * bodyScale);
    this.dctx = this.dc.getContext('2d');
    this.dctx.imageSmoothingEnabled = false;
    if (keep) { this.dctx.drawImage(old, 0, 0, this.dc.width, this.dc.height); }
    this.dctx.setTransform(bodyScale, 0, 0, bodyScale, 0, 0);
    if (this.fx) this.fx.decal = this.dctx;
  },

  /*  Материал пола. Кровь не рисуется поверх карты: она вписывается прямо
   *  в пиксели плиты, по тем же координатам, что и зерно. Один буфер, одна
   *  текстура — лужа и пол физически одни и те же пиксели. */
  buildFloorMaterial() {
    // линия пола выровнена по пикселю: кромка плиты и кровь садятся в один
    // и тот же ряд, иначе между ними остаётся светлая щель
    const gy = Math.round(this.gy);
    const top = this.floorTop = Math.max(0, gy - 12);
    const h = Math.max(1, this.H - top);
    const cv = document.createElement('canvas');
    cv.width = Math.round(this.W);
    cv.height = Math.round(h);
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.translate(0, -top);
    drawFloorBase(g, this.W, this.H, gy);
    drawFloorTexture(g, this.W, this.H, gy);
    this.floorMat = cv;
    this.floorCtx = g;
    this.floorBase = g.getImageData(0, 0, cv.width, cv.height);
    this.bloodVersion = -1;
  },

  rebuildFloorIfNeeded() {
    const blood = this.fx && this.fx.bloodField;
    if (!blood || !this.floorMat) return;
    if (this.bloodVersion === blood.version) return;
    const base = this.floorBase;
    const img = this.floorCtx.createImageData(base.width, base.height);
    img.data.set(base.data);
    blood.paintPixels(img.data, img.width, 0, this.floorTop);
    this.floorCtx.putImageData(img, 0, 0);
    this.bloodVersion = blood.version;
  },

  // ------------------------------------------------------------------ спавн
  spawn(skin) {
    const meta = SKIN_META[skin];
    if (!meta) return null;
    const alive = this.fighters.filter(f => f.hp > 0);
    const free = x => alive.every(f => Math.abs(f.x - x) > 74);
    const spots = [];
    for (let i = 0; i < 14; i += 1) spots.push(this.W / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 86);
    let x = spots.find(free);
    if (x === undefined) x = this.W / 2 + rnd(-1, 1) * this.W * .3;
    x = clamp(x, this.minX, this.maxX);
    const nearest = alive.length
      ? alive.reduce((a, b) => (Math.abs(a.x - x) <= Math.abs(b.x - x) ? a : b))
      : null;
    const dir = nearest ? (nearest.x >= x ? 1 : -1) : (x < this.W / 2 ? 1 : -1);
    return this.spawnFighter(x, dir, skin);
  },

  spawnFighter(x, dir, skin) {
    const meta = SKIN_META[skin] || SKIN_META[SKINS[0]];
    const f = new Fighter({
      fx: this.fx, gy: this.gy, minX: this.minX, maxX: this.maxX,
      // всегда падает сверху кадра, как бы высоко ни был мир
      spawnY: Math.max(620, Math.round(this.H) + 60),
      skin, col: { hex: meta.color }, x: clamp(x, this.minX, this.maxX), dir,
      name: meta.label,
    });
    // Боевого союза вне семьи нет: друзья пустые, врагами считаются все.
    f.friends = new Set();
    // Запас здоровья — сто очков, помноженные на класс. Вес/рост из
    // WeightPhysic остаются запасом на будущее: в этой сборке все спавнятся
    // с общим пулом, а классы (classes.ts) его чуть сдвигают.
    const cls = classOf(skin);
    f.maxHp = Math.round(HP_POOL * cls.hp);
    f.hp = f.maxHp;
    f.spawn(.05);
    this.fighters.push(f);
    const dead = this.fighters.filter(g => g.hp <= 0);
    if (dead.length > 6) this.removeFighter(dead[0]);
    return f;
  },

  removeFighter(f) {
    const index = this.fighters.indexOf(f);
    if (index < 0) return false;
    f.clearLamp(); f.breakChoke(); f.breakAssist();
    this.fighters.splice(index, 1);
    for (const other of this.fighters) {
      if (other.chokeTarget === f || other.chokedBy === f) other.breakChoke();
      if (other.assistTarget === f || other.assistedBy === f) other.breakAssist();
      for (const key of ['shoveTarget', 'rollTarget', 'lastHitTarget', 'dodgedBy',
        'overextendFor', 'flankTarget', 'lampPullTarget', 'duckTarget', 'dragBody']) if (other[key] === f) other[key] = null;
      if (other.mind && other.mind.drag === f) { other.mind.drag = null; other.mind.dragGrab = false; }
    }
    return true;
  },

  clear() {
    for (const f of [...this.fighters]) this.removeFighter(f);
    this.fighters = [];
    this.fx.clearBlood();
    for (const key of ['sm', 'sp', 'gibs', 'fl', 'rg', 'marks']) this.fx[key] = [];
    this.bloodVersion = -1;
    this.shake = 0; this.shakeSources = []; this.hs = 0; this.ts = 1; this.tsT = 0;
    this.dust = [];
    this.dctx.save();
    this.dctx.setTransform(1, 0, 0, 1, 0, 0);
    this.dctx.clearRect(0, 0, this.dc.width, this.dc.height);
    this.dctx.restore();
  },

  // ------------------------------------------------------------------ эффекты
  /* Тряска из игры убрана: кадр стоит ровно, удары читаются по телам,
     крови и пыли, а не по болтанке камеры. Метод оставлен пустым, потому
     что его зовут десятки мест в боевом ядре. */
  shakeAt() {},
  updateShake() {},

  /* Пыль: облака от толчка, слэма и падений. Держим её отдельными
     частицами, а не в общем слое эффектов: так проще управлять размером,
     плотностью и тем, как она садится на пол. */
  dust: [],

  dustBurst(x, y, strength = 1, bias = 0) {
    const n = Math.round(7 + 11 * strength);
    for (let i = 0; i < n; i += 1) {
      const side = Math.random() < .5 ? 1 : -1;
      this.dust.push({
        x: x + rnd(-24, 24),
        y: y - rnd(0, 16),
        vx: side * rnd(40, 250) * strength + bias * rnd(30, 180),
        vy: -rnd(10, 130) * strength,
        r: rnd(7, 17) * (.6 + strength * .6),
        grow: rnd(34, 88) * strength,
        life: rnd(.45, 1.15),
        max: 1.15,
        a: rnd(.2, .4),
      });
    }
    if (this.dust.length > 260) this.dust.splice(0, this.dust.length - 260);
  },

  /*  Таймеры сочности: короткая пауза между подскоками тела, чтобы удар
   *  о пол не превращался в дрожь. */
  juiceTick(dt) {
    for (const f of this.fighters) {
      if (f.bounceCD > 0) f.bounceCD = Math.max(0, f.bounceCD - dt);
    }
  },

  /*  Отскок тела от пола. Ядро зовёт это из точки контакта регдолла, где
   *  известна настоящая скорость удара о плиту. Один короткий подскок с
   *  пылью и каплей крови — тело перестаёт «прилипать» к полу. */
  ragBounce(f, vy, point) {
    if (!f || !f.rag || f.bounceCD > 0) return;
    // только у самого пола: в полёте тело тоже «ударяется» об углы
    if (!f.rag.grounded() || f.rag.p.pel.y < f.gy - 52) return;
    f.bounceCD = .18;
    f.rag.wake();                    // осевшее тело без этого уже не шагает
    const kick = Math.min(3.6, vy * .42);
    // Точки лежат в полу — сначала приподнимаем их, потом даём скорость.
    for (const k in f.rag.p) { const q = f.rag.p[k]; q.y -= 2; q.py = q.y + kick; }
    const x = point && Number.isFinite(point.x) ? point.x : f.x;
    this.dustBurst(x, f.gy, clamp(vy / 11, .3, 1), 0);
    if (this.fx && (f.hp <= 0 || Math.random() < .5)) {
      this.fx.blood(x + rnd(-10, 10), f.gy - 2, f.dir || 1, 2, .18, f.gy);
    }
  },

  updateDust(dt) {
    if (!this.dust.length) return;
    for (const p of this.dust) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 150 * dt;
      p.vx *= Math.exp(-dt * 2.1);
      p.r += p.grow * dt;
      p.life -= dt;
    }
    this.dust = this.dust.filter(p => p.life > 0);
  },

  drawDust(ctx) {
    if (!this.dust.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    for (const p of this.dust) {
      const k = clamp(p.life / p.max, 0, 1);
      // мягкое облако: ядро плотнее, к краю растворяется
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      g.addColorStop(0, `rgba(214,214,214,${p.a * k})`);
      g.addColorStop(.55, `rgba(198,198,200,${p.a * k * .55})`);
      g.addColorStop(1, 'rgba(180,180,182,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  },

  /* Ожог от луча: раны по сегменту + искры в точке попадания. */
  hurt(vic, pw, mark, point) {
    if (!vic || vic.hp <= 0) return;
    if (mark) injure(vic, 'limb', pw, mark);
    if (point && this.fx) {
      this.fx.spark(point.x, point.y, 2);
      if (Math.random() < .5) this.fx.blood(point.x, point.y, vic.dir, 1, .25, vic.gy);
    }
  },

  /*  Кровь — событие, а не фон. Обычный обмен ударами не должен красить
   *  арену: джеб и кросс оставляют только синяк, пыль и пот. Кровь идёт от
   *  рассечений (накопившихся попаданий в лицо), тяжёлых ударов и нокдауна,
   *  а сильный залп долетает до стены и впечатывается в неё на своей высоте. */
  hitFX(att, vic, a, x, y) {
    const pw = a.pw || 0;
    this.fx.impact(x, y, att.dir, pw);
    // пот и слюна от любого внятного попадания
    if (pw >= .4) this.fx.puff(x, y, 2 + Math.round(pw * 3), .55);
    const head = a.zone === 'head';
    let drops = 0;
    if (head) drops = pw >= .85 ? 4 : Math.random() < .22 ? 1 : 0;
    else if (pw >= .9) drops = 3;
    else if (pw >= .65) drops = Math.random() < .45 ? 1 : 0;
    // Рассечение: после серии в лицо кровь идёт уже от каждого движения.
    const cut = head && (vic.hits.head || 0) >= 4;
    if (cut) drops += 2;
    if (drops) this.fx.blood(x, y, att.dir, drops * 2, .55 + pw * .4, vic.gy);
    if (cut && Math.random() < .5) this.fx.drip(vic.rig ? vic.rig.head.x : x, vic.rig ? vic.rig.head.y + 6 : y, vic.gy, false, vic.vx || 0);
    // Артериальный залп — только на тяжёлом ударе или запуске в полёт.
    this.shakeAt(1 + pw * 3, x, y);
    this.hs = .035 + pw * .045;
  },

  ko(v, att, a) {
    a = a || {};
    const delayed = !a.noStagger && !a.preserveRagdoll && !a.keepRag &&
      (a.launch || a.pw >= .4) && v.canStagger(att) && Math.random() < STAGGER_KO_CHANCE;
    v.breakChoke(); v.breakAssist(); v.boxing = false;
    v.shoveTarget = null; v.duckTarget = null; v.hp = 0;
    this.koCount += 1;
    if ((a.preserveRagdoll || a.keepRag) && v.state === 'ragdoll' && v.rag) {
      v.rag.t = 0; v.rag.settle = 0;
      if (!a.noBlood) {
        this.fx.blood(v.x, v.gy - 22, att.dir, 10, .5, v.gy);
      }
    } else {
      if (delayed) v.startStagger();
      else v.toRagdoll(att.dir * (a.lvx || 320) * 1.15, (a.lvy || 520) + 150);
      // Тело отлетает от того, кто добил: чем тяжелее удар, тем дальше.
      if (v.rag && a.launch !== false) v.rag.launch(att.dir * (a.lvx || 320) * 1.15, (a.lvy || 520) * .9);
      if (!a.noBlood) {
        this.fx.blood(v.x, v.gy - v.y - 125, att.dir, 16, .72, v.gy);
      }
    }
    const impact = v.rig?.pel || { x: v.x, y: v.gy - v.y - 85 };
    this.shakeAt(15, impact.x, impact.y);
  },

  findBestOpponent(f) {
    let best = null, bestScore = 1e9;
    for (const o of this.fighters) {
      if (o === f || areAllies(f, o) || o.hp <= 0 || !canSeeFighter(f, o)) continue;
      const dist = Math.abs(o.x - f.x);
      const vertical = f.rig && o.rig ? Math.abs(f.rig.pel.y - o.rig.pel.y) : 0;
      const downPenalty = (o.state === 'ragdoll' || o.state === 'getup' || o.state === 'spawn') ? 460 : 0;
      const threatening = vertical < 120 && dist < 240 && (f.x - o.x) * o.dir > 0 &&
        (o.state === 'attack' || o.dive || o.state === 'run');
      // Обидчика помнят: к нему идут охотнее, чем к случайному соседу.
      const grudge = o === f.revengeOn ? 140 : 0;
      // Свалка: жертву, на которой уже висит другой живой боец, бьют охотнее.
      const pile = this.fighters.some(e => e !== f && e !== o && e.hp > 0 &&
        Math.abs(e.x - o.x) < 150 &&
        (e.lastHitTarget === o || (e.state === 'attack' && Math.abs(e.x - o.x) < 150)));
      // В чужую свалку тянет не всех: класс решает, насколько тянет.
      const swarm = pile ? 80 * classOf(f.skin).pile : 0;
      const score = dist + Math.min(600, vertical * .6) + downPenalty - (threatening ? 75 : 0) - grudge - swarm;
      if (score < bestScore) { bestScore = score; best = o; }
    }
    return best;
  },

  // ------------------------------------------------------------------ цикл
  update(dt) {
    if (this.paused) return;
    this.time += dt;
    if (this.hs > 0) { this.hs -= dt; dt *= .05; }
    if (this.tsT > 0) { this.tsT -= dt; dt *= this.ts; if (this.tsT <= 0) this.ts = 1; }
    this.updateShake(dt);

    const alive = this.fighters.filter(f => f.hp > 0);
    const dependent = f => ['choked', 'counter_carried'].includes(f.state) || !!f.assistedBy;
    const order = [...this.fighters.filter(f => !dependent(f)), ...this.fighters.filter(dependent)];

    for (const f of order) {
      let opp = null;
      if (f.hp > 0) {
        opp = this.findBestOpponent(f);
        const visible = this.fighters.filter(o => o === f ||
          (!areAllies(f, o) && (!f.onBridge || canSeeFighter(f, o))));
        if (!updateMind(f, dt, opp, visible)) {
          f.autopilot.update(dt, f, opp, visible);
        }
      } else {
        const c = f.ctrl;
        c.mx = 0; c.jump = false; c.punch = false; c.run = false;
        c.hop = false; c.laser = false; c.noFace = false; c.crouch = false;
      }
      f.update(dt, opp, this.fighters);
    }
    // способности: замах, падение дивана, удар — и захват тел внутри него
    abilityTick(dt);
    // сцепленные бойцы: расстояние, перевес, колени — всё в clinch.ts
    clinchTick(dt);
    for (const f of this.fighters) {
      if (f.state === 'choke' && f.chokeTarget?.rig) f.buildRig(0);
    }

    this.juiceTick(dt);

    // Расталкивание тел: держим дистанцию, кроме захватов и перекатов.
    const separated = new Set();
    for (let i = 0; i < alive.length; i += 1) {
      const A = alive[i];
      if (A.hp <= 0 || A.y >= 60 || ['ragdoll', 'spawn', 'counter_carried', 'tactical_roll',
        'hector_crawl', 'hector_remount'].includes(A.state)) continue;
      for (let j = i + 1; j < alive.length; j += 1) {
        const B = alive[j];
        if (B.hp <= 0 || B.y >= 60 || Math.abs((A.gy - A.y) - (B.gy - B.y)) > 100 ||
          ['ragdoll', 'spawn', 'counter_carried', 'tactical_roll', 'hector_crawl', 'hector_remount'].includes(B.state)) continue;
        const clinched = this.clinch && ((A === this.clinch.a && B === this.clinch.b) ||
          (A === this.clinch.b && B === this.clinch.a));
        if (clinched) continue;
        if (A.chokeTarget === B || B.chokeTarget === A || A.flankTarget === B || B.flankTarget === A ||
          A.lampPullTarget === B || B.lampPullTarget === A || A.assistTarget === B || B.assistTarget === A) continue;
        const dx = B.x - A.x, m = 54;
        const penetration = m - Math.abs(dx);
        if (penetration <= 0) continue;
        const s = dx >= 0 ? 1 : -1, push = penetration / 2;
        const fixedA = ['choke', 'choked', 'counter_throw'].includes(A.state);
        const fixedB = ['choke', 'choked', 'counter_throw'].includes(B.state);
        const ok1 = !fixedA && A.x - s * push >= A.minX && A.x - s * push <= A.maxX;
        const ok2 = !fixedB && B.x + s * push >= B.minX && B.x + s * push <= B.maxX;
        if (ok1 && ok2) { A.x -= s * push; B.x += s * push; separated.add(A); separated.add(B); }
        else if (ok1) { A.x = clamp(A.x - s * push * 2, A.minX, A.maxX); separated.add(A); }
        else if (ok2) { B.x = clamp(B.x + s * push * 2, B.minX, B.maxX); separated.add(B); }
        if (A.vx * s > 0) A.vx = 0;
        if (B.vx * s < 0) B.vx = 0;
      }
    }
    for (const f of separated) f.buildRig(0);

    this.fx.update(dt);
    this.updateDust(dt);
    this.updateShake(0);
  },

  // ------------------------------------------------------------------ рендер
  render() {
    const ctx = this.ctx, S = this.S, W = this.W, H = this.H;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.save();

    this.updateShake(0);
    const shakeX = this.shake > .3 ? Math.sin(this.time * 61) * this.shake : 0;
    const shakeY = this.shake > .3 ? Math.sin(this.time * 79 + 1) * this.shake : 0;
    ctx.translate(shakeX, shakeY);

    // статичная карта
    ctx.drawImage(this.bg, 0, 0, W, H);

    // Пол: кровь уже вписена в пиксели самой плиты (см. rebuildFloor),
    // поэтому здесь просто один цельный слой материала.
    this.rebuildFloorIfNeeded();
    if (this.floorMat) ctx.drawImage(this.floorMat, 0, this.floorTop, W, H - this.floorTop);

    // выжженные лазером пятна лежат на полу: они коптятся и обугливаются
    this.fx.drawMarks(ctx);

    const dependent = f => ['choked', 'counter_carried'].includes(f.state) || !!f.assistedBy;
    const baseOrder = [...this.fighters.filter(f => f.hp <= 0),
      ...this.fighters.filter(f => f.hp > 0 && !dependent(f)),
      ...this.fighters.filter(f => f.hp > 0 && dependent(f))];
    // В захвате верхний боец рисуется последним: его рука лежит на плече
    // партнёра, и она должна быть видна, а не уходить под чужой корпус.
    if (this.clinch && this.clinch.a) {
      const i = baseOrder.indexOf(this.clinch.a);
      if (i >= 0) { baseOrder.splice(i, 1); baseOrder.push(this.clinch.a); }
    }
    const fallingOrder = [...baseOrder.filter(f => !fighterStillFalling(f)),
      ...baseOrder.filter(f => fighterStillFalling(f))];

    // диван ложится под телами: спинка и сиденье идут двумя проходами,
    // чтобы накрытый боец оказался ровно между ними
    drawAbilitiesBack(ctx);

    for (const f of fallingOrder) {
      if (!f.rig || (f.state === 'spawn' && f.sp === 0)) continue;
      if (f.hideBody) continue;      // расплющен диваном: тело рисуется кусками
      f.visible = true;
      const paintLayer = (layer, paint, doTint = true) => {
        clearPixelLayer(layer);
        const q = layer.ctx;
        q.save();
        q.globalAlpha = 1;
        q.globalCompositeOperation = 'source-over';
        q.filter = 'none';
        q.shadowBlur = 0;
        q.imageSmoothingEnabled = false;
        q.setTransform(layer.scale, 0, 0, layer.scale, 0, 0);
        try { paint(q); } catch (err) { console.warn('Fighter draw recovered:', f.id, err); }
        q.restore();
        if (doTint && f.hp <= 0 && f.rag && f.rag.frozen && f.corpseFade > .015) {
          q.save(); q.setTransform(1, 0, 0, 1, 0, 0);
          q.globalCompositeOperation = 'source-atop';
          q.globalAlpha = Math.min(.18, f.corpseFade);
          q.fillStyle = '#17151A';
          q.fillRect(0, 0, layer.canvas.width, layer.canvas.height);
          q.restore();
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.filter = 'none';
        ctx.drawImage(layer.canvas, 0, 0, W, H);
      };

      paintLayer(this.bodyLayer, q => {
        if (f.chair?.attached) drawWheelchairBack(q, f.chair);
        drawFighterBody(q, f);
      });
      paintLayer(this.headLayer, q => drawFighterHead(q, f));
      paintLayer(this.frontLayer, q => {
        drawFighterFrontArm(q, f);
        if (f.chair?.attached) drawWheelchairFront(q, f.chair);
      }, true);
      // ближняя рука захвата рисуется поверх жертвы, а не за ней
      if (f.state === 'choked' && f.chokedBy?.rig) {
        paintLayer(this.frontLayer, q => drawFighterFrontArm(q, f.chokedBy), false);
      } else if (f.state === 'counter_carried' && f.chokeTarget?.rig) {
        paintLayer(this.frontLayer, q => drawFighterFrontArm(q, f.chokeTarget), false);
      }
    }

    drawAbilitiesFront(ctx);

    // пыль от толчков, слэмов и падений
    this.drawDust(ctx);

    // эффекты, кровь в воздухе, звёздочки после нокдауна
    clearPixelLayer(this.fxLayer);
    this.fx.drawLaserSparks(this.fxLayer.ctx);
    this.fx.draw(this.fxLayer.ctx);
    ctx.drawImage(this.fxLayer.canvas, 0, 0, W, H);

    ctx.restore();
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none'; ctx.setTransform(S, 0, 0, S, 0, 0);
  },
});

/* ------------------------------------------------------------------ запуск */
export function startGame() {
  Game.init();
  let running = true;
  let raf = 0;
  let last = performance.now();
  const onResize = () => { Game.resize(); Game.render(); };

  const frame = timestamp => {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(.033, Math.max(0, (timestamp - last) / 1000));
    last = timestamp;
    if (dt > 0 && !Game.paused) {
      Game.update(dt);
      Game.render();
    }
  };
  addEventListener('resize', onResize, { passive: true });
  // Арена не пустует: на старте уже дерутся двое, дальше спавнит только «+».
  Game.spawn(SKINS[0]);
  Game.spawn(SKINS[1]);
  Game.render();
  raf = requestAnimationFrame(frame);

  return {
    spawn(skin) { return Game.spawn(skin); },
    clear() { Game.clear(); Game.render(); },
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      removeEventListener('resize', onResize);
      Game.clear();
    },
  };
}
