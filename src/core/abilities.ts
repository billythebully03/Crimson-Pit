// @ts-nocheck
/*  Способности. Пока одна — диван Патрика Джейна, но каркас общий: у каждого
 *  скина свой список, у каждой способности свой кулдаун и своя дистанция.
 *
 *  Диван. Джейн поднимает обе руки и резко роняет их вниз — руки идут не по
 *  нарисованным позам, а по настоящей дуге вокруг грудной клетки: есть
 *  невидимая точка-аттачмент, которая едет по окружности, и IK тянет кисти к
 *  ней. Корпус не «играет анимацию», а следует за той же точкой: пока руки
 *  наверху он разгибается, на сбросе — складывается.
 *
 *  Через ~секунду после замаха сверху, из-за края кадра, на выбранного врага
 *  падает его любимый диван — лицом к игроку, в натуральную величину. Диван
 *  бьёт серединой: враг проваливается в сиденье по пояс, обивка рвётся, из
 *  дыры летит наполнитель. Если удар убивает — диван остаётся целым, а врага
 *  расплющивает: конечности разлетаются влево и вправо из-за дивана, кровь
 *  брызжет, тело остаётся плоской лужей.
 *
 *  Всё рисование дивана — в sofa-art.ts, здесь только поведение и слои.
 */
import { Game } from './world';
import { SOFA_W, SOFA_H, SEAT, buildSofaArt } from './sofa-art';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const mix = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - t, 2.2);

/*  Тайминги. Жест 0.46 с, падение 0.52 с — удар приходится на 0.98 с после
 *  начала замаха, ровно «примерно через секунду». */
const T = {
  rise: .30,          // руки идут по дуге вверх
  top: .06,           // короткая задержка наверху
  slam: .12,          // резкий сброс
  fall: .52,          // диван летит сверху
  pin: 3.4,           // сколько враг торчит из дивана
  hold: 1.5,          // сколько диван стоит после
  fade: .45,          // и сколько растворяется
};
const GESTURE = T.rise + T.top + T.slam;
const JOLT = .16;      // подскок дивана после удара о пол
const IMPACT_AT = GESTURE + T.fall;

/*  Дуга замаха. Угол отмеряется в локальной системе бойца: 0 — вперёд,
 *  -pi/2 — вверх, +pi/2 — вниз. Кисти едут по одной окружности вокруг центра
 *  груди, поэтому подъём и сброс — одно и то же движение в разные стороны.
 *  Радиус и центр — единственное, что задаёт траекторию. */
const ARC = { from: 1.30, peak: -1.22, land: 1.05, r: 44, bendUp: .55, bendDown: .26 };

function swing(t) {
  if (t < T.rise) {
    const u = clamp(t / T.rise, 0, 1);
    return { ang: mix(ARC.from, ARC.peak, easeOut(u)), lift: u };
  }
  if (t < T.rise + T.top) return { ang: ARC.peak, lift: 1 };
  // Сброс — не свободное падение, а рывок: движение начинается сразу, иначе
  // первые кадры рука висит наверху и жест читается как «задумался».
  const u = clamp((t - T.rise - T.top) / T.slam, 0, 1);
  return { ang: mix(ARC.peak, ARC.land, Math.pow(u, .62)), lift: 1 - u };
}

/*  Реестр. Способность — это описание и правило, а не таймер: живёт она в
 *  общем списке заклинаний, чтобы их могло идти несколько сразу. */
export const ABILITY_TABLE = {
  jane: [{
    id: 'sofa',
    name: 'Любимый диван',
    cooldown: 10,
    minRange: 130,
    maxRange: 430,
  }],
};

export function abilitiesOf(skin) { return ABILITY_TABLE[skin] || []; }

export function castOf(f) {
  if (!f) return null;
  const list = Game.abilities;
  if (!list) return null;
  for (let i = 0; i < list.length; i += 1) if (list[i].caster === f) return list[i];
  return null;
}

// Пока идёт жест, боец не дерётся: он ведёт аттачмент.
export function abilityBusy(f) {
  const c = castOf(f);
  return !!c && c.t < GESTURE;
}

/*  Над этим бойцом сейчас падает диван? Возвращает запись заклинания и центр
 *  падения. Нужно рефлексу в mind.ts: из-под дивана можно уйти, если не
 *  поздно и если ты не в середине удара. */
export function sofaOverhead(f) {
  const list = Game.abilities;
  if (!list || !list.length || !f) return null;
  for (let i = 0; i < list.length; i += 1) {
    const c = list[i];
    if (c.hit || c.t < GESTURE || c.caster === f || !c.victim) continue;
    const cx = c.x + SOFA_W / 2;
    if (Math.abs(f.x - cx) < 170) return { c, cx };
  }
  return null;
}

export function abilityReady(f) {
  if (!f || f.hp <= 0) return false;
  if (!abilitiesOf(f.skin).length) return false;
  return (f.abilityCD || 0) <= 0;
}

function validTarget(f, v) {
  if (!v || v === f || v.hp <= 0) return false;
  if (['ragdoll', 'getup', 'spawn', 'choked', 'counter_carried', 'hector_crawl'].includes(v.state)) return false;
  if (Math.abs(v.gy - f.gy) > 60) return false;
  const dx = Math.abs(v.x - f.x);
  return dx >= 84 && dx <= 430;
}

/*  Запуск. Возвращает true, если способность действительно пошла. */
export function castAbility(f, v) {
  if (!abilityReady(f) || !validTarget(f, v)) return false;
  if (castOf(f) || Game.clinch) return false;
  const def = abilitiesOf(f.skin)[0];
  if (!def) return false;
  f.abilityCD = def.cooldown;
  // из блока боец выходит сам: жест не совместить с закрытой стойкой
  if (f.state === 'guard' || f.state === 'guard_recoil') { f.state = 'idle'; f.st = 0; }
  const dir = v.x >= f.x ? 1 : -1;
  f.dir = dir;
  const c = {
    def, caster: f, victim: v, dir, t: 0,
    x: v.x - SOFA_W / 2,
    gy: v.gy,
    y: -SOFA_H - 40,            // откуда падает: за верхним краем кадра
    drop: 0, rot: -.16, hopT: 0, stay: 0,
    hit: false, missed: false,
    torn: false, pinned: false, released: false,
    kind: null, squash: 0, alpha: 1, life: 0,
    bits: [],                   // наполнитель
    bloodT: 0,
  };
  Game.abilities.push(c);
  Game.dustBurst(f.x + dir * 8, f.gy, .35, 0);
  return true;
}

export function resetAbilities() {
  Game.abilities = [];
  debris.length = 0;
}

/*  Дыра в подушке и уровень, на котором враг проваливается внутрь: середина
 *  сиденья в координатах спрайта (SEAT.x, SEAT.y) — то же место, что и в арте. */
const seatHole = c => ({ x: c.x + SEAT.x, y: c.gy - SOFA_H + SEAT.y });

/*  Приземление. Удар тяжёлый: пыль идёт волной по всей ширине, диван
 *  подпрыгивает на пару пикселей и садится, а жертва может оказаться в дыре,
 *  под краем (тогда её сбивает в сторону) или вообще не под диваном. */
function landSofa(c) {
  c.y = c.gy - SOFA_H;
  c.rot = 0;
  c.hit = true;
  c.squash = 1;
  c.hopT = JOLT;
  const cx = c.x + SOFA_W / 2;
  for (let i = 0; i < 3; i += 1) {
    const dx = c.x + SOFA_W * (i + .5) / 3;
    Game.dustBurst(dx, c.gy, .5, Math.sign(dx - cx) * .7);
  }
  if (Game.fx.landing) Game.fx.landing(cx, c.gy, .8);

  const v = c.victim;
  const dx = v ? Math.abs(v.x - cx) : 999;
  const caught = v && v.hp > 0 && dx < 46;
  c.stay = caught ? T.pin + T.hold : 2.2;

  if (!caught) {
    c.missed = true;
    // из пасти выбивает набивку — даже когда в диван никого не поймали
    for (let i = 0; i < 7; i += 1) {
      c.bits.push({ x: cx + rnd(-18, 18), y: c.gy - 46, vx: rnd(-80, 80), vy: rnd(-130, -40), life: rnd(1.4, 2.6), max: 2.6, r: rnd(1.2, 2.4), fluff: true });
    }
    // Край дивана — тоже удар. Кто не успел отойти, того сбивает в сторону:
    // диван не «промахивается», он бьёт не серединой, а краем.
    if (v && v.hp > 0 && dx < 128 && ['idle', 'run', 'guard', 'hit'].includes(v.state) && v.y < 40) {
      c.kind = 'clip';
      const away = v.x >= cx ? 1 : -1;
      v.hp = Math.max(0, v.hp - 9);
      Game.fx.blood(v.x, v.gy - 60, away, 4, .3, v.gy);
      if (v.hp <= 0) Game.ko(v, c.caster, {});
      else {
        v.breakChoke(); v.breakAssist();
        v.toRagdoll(away * 330, -260);
        if (v.rag) v.rag.t = Math.min(v.rag.t || 0, 1.2);
      }
      Game.dustBurst(v.x, v.gy, .35, away * .5);
    }
    return;
  }

  // Урон. Диван тяжёлый: четверть здоровья снимается сразу.
  v.hp = Math.max(0, v.hp - 26);
  Game.fx.blood(cx + rnd(-6, 6), c.gy - 56, c.dir, 7, .42, c.gy);

  if (v.hp <= 0) { c.kind = 'kill'; flatten(c, v); }
  else { c.kind = 'pin'; c.torn = true; c.stay = T.pin + T.hold; pin(c, v); }
}

/*  Нелетальный удар: враг проваливается в сиденье по пояс. Тело ведётся
 *  регдоллом — точки стягиваются к целям пружиной, поэтому он именно оседает
 *  в диван вместе с ударом, а не телепортируется туда. */
function pin(c, v) {
  c.pinned = true;
  if (v.state !== 'ragdoll' || !v.rag) v.toRagdoll(0, 0, true);
  if (!v.rag) return;
  v.rag.t = 0; v.rag.settle = 0;
  v.rag.sleeping = true;            // солвер не дёргает тело, пока мы его держим
  v.stunScale = 2.2;                // встаёт заметно дольше обычного
  v.fastGetup = false;
  const h = seatHole(c);
  for (let i = 0; i < 14; i += 1) {
    c.bits.push({
      x: h.x + rnd(-10, 10), y: h.y + rnd(-4, 6),
      vx: rnd(-120, 120) + c.dir * 30, vy: rnd(-190, -50),
      life: rnd(1.6, 3), max: 3, r: rnd(1.2, 2.6), fluff: true,
    });
  }
}

/*  Куда тянется тело внутри дивана. Таз ровно на линии пасти (SEAT.y) —
 *  поэтому «по пояс» читается буквально: ниже талии снаружи ничего нет.
 *  Корпус держится прямым (спина к спинке), голова над спинкой, локти широко
 *  на валики, кисти вцепились в кромку сиденья, ноги сложены в темноте. */
function pinTargets(c) {
  const h = seatHole(c);
  const d = c.dir;
  return {
    // корпус прямой, спина к спинке: таз на линии пасти, голова над диваном
    pel: { x: h.x, y: h.y - 2 },
    neck: { x: h.x + d * 3, y: h.y - 46 },
    head: { x: h.x + d * 7, y: h.y - 66 },
    // ближняя рука вскинулась над головой — он машет, а не сидит на диване
    eN: { x: h.x + d * 31, y: h.y - 60 },
    wN: { x: h.x + d * 40, y: h.y - 84 },
    // дальняя ушла в диван целиком: её и не видно — это и продаёт «внутри»
    eF: { x: h.x - d * 22, y: h.y - 6 },
    wF: { x: h.x - d * 30, y: h.y + 8 },
    // ноги поджаты в темноте: ниже царги дивана просвет, оттуда торчали бы
    // ботинки, поэтому колени и стопы держим выше её кромки
    kN: { x: h.x + d * 15, y: h.y + 16 },
    aN: { x: h.x + d * 7, y: h.y + 26 },
    kF: { x: h.x - d * 13, y: h.y + 18 },
    aF: { x: h.x - d * 5, y: h.y + 28 },
  };
}

function holdPin(c, dt) {
  const v = c.victim;
  if (!v || !v.rag) { release(c); return; }
  const tg = pinTargets(c);
  const k = 1 - Math.pow(1 - .5, dt * 60);
  const wig = Math.sin(c.t * 9.3) * 1.6 + Math.sin(c.t * 3.1) * 1.1;
  for (const key in tg) {
    const p = v.rag.p[key];
    if (!p) continue;
    const t = tg[key];
    const wobble = (key === 'head' || key === 'wN' || key === 'wF') ? wig * .35 : 0;
    p.x += (t.x + wobble - p.x) * k;
    p.y += (t.y + (key === 'head' ? wig * .35 : 0) - p.y) * k;
    p.px = p.x; p.py = p.y;
  }
  // счётчики регдолла держим на нуле, иначе ядро начнёт подъём
  v.rag.t = 0; v.rag.settle = 0;
  v.x = clamp(v.rag.p.pel.x, v.minX, v.maxX);
  v.dir = c.dir;
  c.bloodT -= dt;
  if (c.bloodT <= 0) {
    c.bloodT = rnd(.35, .8);
    const h = seatHole(c);
    Game.fx.drip(h.x + rnd(-10, 10), c.gy - 24, c.gy, false, c.dir * 4);
  }
}

function release(c) {
  const v = c.victim;
  c.pinned = false;
  c.released = true;
  if (!v || !v.rag) return;
  v.rag.sleeping = false;
  v.rag.wake();
  v.stunScale = 2.2;
  v.rag.launch(c.dir * 70, -30);      // вываливается вперёд, на пол
  v.rag.t = 0; v.rag.settle = 0;
}

/*  Затуплённая кровь на куске тела: тот же приём, что в ядре для ран. */
const stainCache = new WeakMap();
function stained(spr) {
  if (!spr) return null;
  let c = stainCache.get(spr);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = spr.width; c.height = spr.height;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(spr, 0, 0);
  // кровь только полосой у среза, а не по всему куску: рукав и кисть должны
  // остаться собой, иначе кусок читается красным кирпичом
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = .8; g.fillStyle = '#8c1724';
  g.fillRect(0, 0, c.width, Math.max(2, Math.round(c.height * .16)));
  g.globalAlpha = .35; g.fillStyle = '#4d0912';
  g.fillRect(Math.floor(c.width * .2), Math.round(c.height * .5), Math.ceil(c.width * .6), Math.ceil(c.height * .2));
  stainCache.set(spr, c);
  return c;
}

/*  Смертельный удар: диван не рвётся. Врага расплющивает насмерть — тело
 *  исчезает под сиденьем, а руки и ноги летят влево и вправо из-за дивана. */
function flatten(c, v) {
  const cx = c.x + SOFA_W / 2;
  v.hp = 0;
  v.hideBody = true;
  v.vx = 0; v.vy = 0;
  v.breakChoke(); v.breakAssist();
  Game.koCount += 1;

  const S = Game.skinSprites && Game.skinSprites[v.skin];
  const hy = c.gy - 50;
  const plan = [
    { part: 'uArmF', side: -1, up: -200, sp: 330 },
    { part: 'lArmF', side: -1, up: -110, sp: 280 },
    { part: 'uArmB', side: -1, up: -150, sp: 250 },
    { part: 'thighF', side: 1, up: -190, sp: 350 },
    { part: 'shinF', side: 1, up: -90, sp: 300 },
    { part: 'bootF', side: 1, up: -40, sp: 260 },
    { part: 'lArmB', side: 1, up: -60, sp: 230 },
    { part: 'pelvis', side: -1, up: -70, sp: 190 },
  ];
  for (const p of plan) {
    const spr = stained(S && S[p.part]);
    debris.push({
      spr,
      w: spr ? spr.width * 1.8 : 10,
      h: spr ? spr.height * 1.8 : 14,
      x: cx + p.side * Math.max(26, SOFA_W * .5 - rnd(12, 30)),
      y: hy + rnd(-8, 8),
      vx: p.side * p.sp * rnd(.75, 1.25),
      vy: p.up * rnd(.7, 1.2),
      rot: rnd(-.6, .6),
      vr: p.side * rnd(6, 13),
      bloodT: 0,
      rest: false,
    });
  }
  // голова остаётся под диваном — её видно только по брызгам
  Game.fx.headFragments(cx, hy - 46, c.dir, v, c.gy);
  for (let i = 0; i < 5; i += 1) Game.fx.blood(cx + rnd(-10, 10), hy + rnd(-10, 14), c.dir, 9, .85, c.gy);
  Game.fx.pool(cx, c.gy + rnd(3, 8), 9);
  Game.dustBurst(cx, c.gy, .65, 0);
  // расплющенное тело остаётся под диваном плоской лужей
  debris.push({ pancake: true, x: cx, y: c.gy, w: 54, dir: c.dir });
}

/*  Куски живут отдельно от заклинания: диван растает, а руки и ноги останутся
 *  на полу до конца боя. */
const debris = [];

function updateDebris(dt, gy) {
  for (const p of debris) {
    if (p.rest) continue;
    p.vy += 1500 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    const floor = (p.gy || gy) - p.h * .35;
    if (p.y >= floor) {
      p.y = floor;
      if (Math.abs(p.vy) > 90) {
        p.vy *= -.28; p.vx *= .62; p.vr *= .5;
        Game.fx.blood(p.x, floor - 2, Math.sign(p.vx) || 1, 2, .12, gy);
      } else {
        p.rest = true; p.vx = 0; p.vy = 0; p.vr = 0;
        p.rot = Math.round(p.rot / (Math.PI / 2)) * (Math.PI / 2) + rnd(-.06, .06);
        Game.fx.pool(p.x, gy + rnd(2, 7), 4);
      }
    }
    p.bloodT -= dt;
    if (p.bloodT <= 0 && !p.rest) {
      p.bloodT = rnd(.06, .14);
      Game.fx.drip(p.x, p.y, gy, false, p.vx * .04);
    }
  }
}

function updateBits(c, dt) {
  for (const b of c.bits) {
    if (b.life <= 0) continue;
    b.life -= dt;
    b.vy += 900 * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y > c.gy - 1) {
      b.y = c.gy - 1;
      b.vy *= -.32;
      b.vx *= .55;
      if (Math.abs(b.vy) < 20) { b.vy = 0; b.vx *= .3; }
    }
  }
}

export function abilityTick(dt) {
  for (const f of Game.fighters) {
    // первый раз — не сразу: способность не открывает бой, а ждёт своего места
    if (f.abilityCD === undefined) f.abilityCD = abilitiesOf(f.skin).length ? rnd(2, 6) : 0;
    if (f.abilityCD > 0) f.abilityCD = Math.max(0, f.abilityCD - dt);
  }
  const list = Game.abilities;
  if (!list || !list.length) { updateDebris(dt, Game.gy); return; }
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const c = list[i];
    c.t += dt;
    const f = c.caster;
    const v = c.victim;

    // замах: боец стоит и ведёт невидимую точку
    if (c.t < GESTURE && f && f.hp > 0) {
      f.dir = c.dir;
      f.ctrl.noFace = true;
      f.ctrl.mx = 0; f.ctrl.run = false; f.ctrl.jump = false;
      f.ctrl.hop = false; f.ctrl.crouch = false; f.ctrl.punch = false;
      f.vx *= .5;
    }

    /*  Падение. Диван не доводится за жертвой: он летит туда, куда его
     *  позвали, поэтому отбежать — рабочий план. Приходит чуть наклонённым и
     *  выравнивается к полу, тень на полу под ним растёт. */
    if (!c.hit && c.t >= GESTURE) {
      const u = clamp((c.t - GESTURE) / T.fall, 0, 1);
      c.drop = u;
      c.y = mix(-SOFA_H - 40, c.gy - SOFA_H, u * u);
      c.rot = -.16 * (1 - u) * (1 - u);
    }
    if (!c.hit && c.t >= IMPACT_AT) landSofa(c);

    if (c.hit) {
      c.life += dt;
      if (c.squash > 0) c.squash = Math.max(0, c.squash - dt * 9);
      if (c.hopT > 0) c.hopT = Math.max(0, c.hopT - dt);
      if (c.pinned) {
        if (!v || v.hp <= 0) release(c);
        else if (c.life > T.pin) release(c);
        else holdPin(c, dt);
      }
      const out = c.stay || T.pin + T.hold;
      if (c.life > out) c.alpha = Math.max(0, 1 - (c.life - out) / T.fade);
      if (c.alpha <= 0) {
        if (c.kind === 'pin') decal(c);
        list.splice(i, 1);
        continue;
      }
    }
    updateBits(c, dt);
  }
  updateDebris(dt, Game.gy);
}

/*  После нелетального удара на полу остаётся тёмное пятно — кровь ушла в
 *  бетон арены через общую кровь, а не поверх неё. */
function decal(c) {
  const h = seatHole(c);
  Game.fx.pool(h.x, c.gy + 4, 6);
  Game.fx.blood(h.x, c.gy - 6, c.dir, 3, .18, c.gy);
}

// --------------------------------------------------------------- отрисовка
// Та же пиксельная сетка, что у бойцов: слой в половинном масштабе, потом
// растягивается вдвое — пиксель остаётся крупным, как у персонажей.
const PIXEL = .5;
let art = null;
const sofaArt = () => (art || (art = buildSofaArt()));

function paintLayer(ctx, draw) {
  if (!Game.abilityLayer) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(Game.W * PIXEL);
    canvas.height = Math.ceil(Game.H * PIXEL);
    const c2 = canvas.getContext('2d');
    c2.imageSmoothingEnabled = false;
    Game.abilityLayer = { canvas, ctx: c2 };
  }
  const L = Game.abilityLayer;
  if (L.canvas.width !== Math.ceil(Game.W * PIXEL) || L.canvas.height !== Math.ceil(Game.H * PIXEL)) {
    L.canvas.width = Math.ceil(Game.W * PIXEL);
    L.canvas.height = Math.ceil(Game.H * PIXEL);
  }
  const q = L.ctx;
  q.setTransform(1, 0, 0, 1, 0, 0);
  q.clearRect(0, 0, L.canvas.width, L.canvas.height);
  q.setTransform(PIXEL, 0, 0, PIXEL, 0, 0);
  q.imageSmoothingEnabled = false;
  try { draw(q); } catch (e) { console.warn('ability draw', e); }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(L.canvas, 0, 0, Game.W, Game.H);
  ctx.restore();
}

function drawShadow(g, c) {
  const u = c.hit ? 1 : clamp(c.drop, 0, 1);
  const w = SOFA_W * .5 * (.34 + u * .66);
  g.globalAlpha = (.14 + .34 * u) * c.alpha;
  g.fillStyle = '#000';
  g.beginPath();
  g.ellipse(c.x + SOFA_W / 2, c.gy - 2, w, 5 + 6 * u, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
}

function drawSofa(g, c, front) {
  const A = sofaArt();
  const img = front ? (c.torn ? A.torn : A.front) : A.back;
  const squash = c.squash > 0 ? 1 - c.squash * .06 : 1;
  const hop = c.hopT > 0 ? Math.sin((1 - c.hopT / JOLT) * Math.PI) * 4.5 : 0;
  const rot = c.rot || 0;
  const x = Math.round(c.x), y = Math.round(c.y - hop);
  g.globalAlpha = c.alpha;
  g.imageSmoothingEnabled = false;
  if (rot) {
    // наклон вокруг нижней кромки: диван «встаёт» на пол, а не висит
    g.save();
    g.translate(x + SOFA_W / 2, y + SOFA_H);
    g.rotate(rot);
    g.drawImage(img, -SOFA_W / 2, -SOFA_H, SOFA_W, SOFA_H);
    g.restore();
  } else if (squash !== 1) {
    g.drawImage(img, x, y + SOFA_H * (1 - squash), SOFA_W, Math.max(2, SOFA_H * squash));
  } else {
    g.drawImage(img, x, y);
  }
  g.globalAlpha = 1;
}

function drawBits(g, c) {
  for (const b of c.bits) {
    if (b.life <= 0) continue;
    g.globalAlpha = clamp(b.life / .5, 0, 1) * c.alpha;
    g.fillStyle = b.r > 1.9 ? '#c9b795' : '#a3927a';
    g.fillRect(Math.round(b.x), Math.round(b.y), Math.round(b.r), Math.round(b.r));
    g.globalAlpha = 1;
  }
}

function drawDebris(g) {
  for (const p of debris) {
    if (p.pancake) {
      // расплющенное тело: тёмная лужа и вмятина от дивана
      g.fillStyle = '#3c0610';
      g.beginPath();
      g.ellipse(p.x, p.y - 2, p.w * .5, 5, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#62101c';
      g.fillRect(Math.round(p.x - p.w * .3), Math.round(p.y - 4), Math.round(p.w * .6), 3);
      g.fillStyle = '#2a0409';
      g.fillRect(Math.round(p.x - p.w * .34), Math.round(p.y + 1), Math.round(p.w * .68), 4);
      continue;
    }
    g.save();
    g.translate(Math.round(p.x), Math.round(p.y));
    g.rotate(p.rot);
    g.imageSmoothingEnabled = false;
    if (p.spr) g.drawImage(p.spr, -Math.round(p.w / 2), -Math.round(p.h / 2), Math.round(p.w), Math.round(p.h));
    else { g.fillStyle = '#5a3a2c'; g.fillRect(-4, -6, 9, 13); }
    g.restore();
  }
}

/*  Задний проход: тень, спинка с подушками, куски и наполнитель — всё, что за
 *  телами. Передний проход — только сиденье того дивана, в котором сейчас
 *  сидит враг: так тело оказывается ровно между спинкой и подушкой. Диван без
 *  жертвы внутри рисуется целиком в заднем проходе — тогда бойцы ходят перед
 *  ним. */
export function drawAbilitiesBack(g) {
  if ((!Game.abilities || !Game.abilities.length) && !debris.length) return;
  paintLayer(g, q => {
    // куски летят из-за дивана: пока они не вышли из-за силуэта, их не видно
    drawDebris(q);
    for (const c of Game.abilities || []) {
      drawShadow(q, c);
      drawSofa(q, c, false);
      if (!(c.pinned && !c.released)) drawSofa(q, c, true);
    }
    for (const c of Game.abilities || []) drawBits(q, c);
  });
}

export function drawAbilitiesFront(g) {
  if (!Game.abilities || !Game.abilities.length) return;
  let any = false;
  for (const c of Game.abilities) if (c.pinned && !c.released) any = true;
  if (!any) return;
  paintLayer(g, q => {
    for (const c of Game.abilities) {
      if (!c.pinned || c.released) continue;
      drawSofa(q, c, true);
    }
  });
}

/*  Поза: корпус следует за аттачментом. Руки наверху — боец вытянулся и
 *  откинулся; руки внизу после сброса — сложился вперёд. Никаких ключевых поз:
 *  всё выводится из одного числа, насколько высоко сейчас точка. */
export function abilityPose(f) {
  const c = castOf(f);
  if (!c || f.hp <= 0 || c.t > GESTURE + .1) return null;
  if (!['idle', 'run'].includes(f.state)) return null;
  const { ang } = swing(c.t);
  const up = clamp(-Math.sin(ang), 0, 1);
  const down = clamp(Math.sin(ang), 0, 1);
  const br = Math.sin(c.t * 6) * .4;
  return {
    px: 0,
    H: 84 + 7.5 * up - 11 * down + br,
    tl: 9 - 10 * up + 14 * down,
    hd: 3 - 9 * up + 7 * down,
    a1: 40, e1: 115, c1: 0,
    a2: 15, e2: 140, c2: 0,
    // на замахе он приподнимается на переднюю пятку, на сбросе — встает на всю стопу
    f1x: 24 + 5 * down, f1h: 3.6 * up, fa1: 0,
    f2x: -24 - 6 * down, f2h: 1.8 * up, fa2: 0,
    mo: .2 + .14 * down, ey: 0,
    gx: 55, gy: 16, bt: 162, bg: 1,
  };
}

/*  Кисти на дуге. Точка-аттачмент одна; кисти берут её чуть с разных сторон,
 *  чтобы в профиль они не сливались в один кулак. */
export function abilityAim(f, R) {
  const c = castOf(f);
  if (!c || !R || f.hp <= 0 || c.t > GESTURE) return null;
  if (!['idle', 'run'].includes(f.state)) return null;
  const { ang } = swing(c.t);
  const d = f.dir || 1;
  const pivot = { x: R.sh.x + d * 13, y: R.sh.y + 8 };
  const r = ARC.r + Math.sin(c.t * 5) * .8;
  const px = pivot.x + d * Math.cos(ang) * r;
  const py = pivot.y + Math.sin(ang) * r;
  const up = false;               // локоть вниз: так рука читается в профиль
  const bend = mix(ARC.bendDown, ARC.bendUp, clamp(-Math.sin(ang), 0, 1));
  return {
    N: { x: px + d * 4, y: py - 3, up, bend },
    F: { x: px - d * 6, y: py + 6, up, bend: bend * .88 },
  };
}
