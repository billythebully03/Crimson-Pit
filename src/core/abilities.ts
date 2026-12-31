// @ts-nocheck
/*  Способности Патрика Джейна.
 *
 *  Каркас общий: у скина список способностей, у каждой свой кулдаун, своя
 *  дистанция и свой жест. Жест — не набор нарисованных поз, а настоящая дуга:
 *  есть невидимая точка-аттачмент, IK тянет к ней кисти каждый кадр, а корпус
 *  выводится из того же числа. Поэтому жест нельзя «переиграть», он всегда
 *  одинаковый по геометрии.
 *
 *  Диван. Джейн поднимает обе руки и роняет их вниз; через ~секунду сверху
 *  падает кожаная трёшка. Диван не протыкает врага: он просто падает, а того
 *  отбрасывает в сторону. Если удар добивает — диван давит, и от врага
 *  остаются куски.
 *
 *  Кружка. Джейн достаёт кружку из кармана на бедре, прицеливается: бросающая
 *  рука уходит за спину, вторая вытягивается вперёд, на врага. Потом бросок —
 *  и если враг далеко, она подпрыгивает вместе с кружкой. Кружка летит паром,
 *  при попадании разбивается на куски, которые тают на лету, и сбивает врага
 *  с ног: тот уходит в регдолл. Попала в пол — просто бьётся.
 *
 *  Порядок боя. Способность — это выход из боя, а не удар в обмен: ИИ Джейн
 *  бросает только с дистанции, а из ближнего боя выходит, пока враг валится
 *  или встаёт. Пока он на ногах и его можно бить — она дерётся руками и
 *  спиной не разворачивается. См. `mind.ts`, блок 0c.
 *
 *  Обе способности прерываются: если Джейн успели ударить до того, как жест
 *  доигран на 90 %, способность сгорает и ничего не происходит.
 */
import { Game } from './world';
import { bodyHit } from './engine';
import { SOFA_W, SOFA_H, SEAT, buildSofaArt } from './sofa-art';
import { MUG_W, MUG_H, MUG_PAL, MUG_DATA } from './mug-sprite';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const mix = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - t, 2.2);

/*  Диван. Жест 0.48 с, падение 0.52 с — удар ровно через секунду. */
const T = { rise: .30, top: .06, slam: .12, fall: .52, stay: 2.4, fade: .45 };
const GESTURE = T.rise + T.top + T.slam;
const IMPACT_AT = GESTURE + T.fall;
const JOLT = .16;                 // подскок дивана после удара о пол

/*  Кружка. Достал из кармана (0.28) → прицелился, уводя руку за спину (0.26)
 *  → бросок (0.10). Полный жест втрое длиннее дивана: его и обрывают чаще. */
const M = { reach: .28, aim: .26, snap: .10 };
const MUG_RELEASE = M.reach + M.aim;
const MUG_GESTURE = MUG_RELEASE + M.snap;

/*  Лазер из глаз. Направление выбирается один раз, в момент выстрела: луч
 *  не привязан к цели и не доводится за ней. Промах — это промах, а не
 *  сломанная способность.
 *
 *  Держит он его не дольше четырёх секунд и сам решает, когда отпустить:
 *  кончилась цель, враг подошёл вплотную, его самого достали. */
const LASER = {
  charge: .55,          // застывает, выгибает корпус, руки за спину
  max: 4,               // предел непрерывного луча
  tail: .28,            // короткий хвост, пока гаснет линия
  dps: 30,              // урон в секунду, пока луч держит тело
  step: 7,              // шаг трассировки
  reach: 1500,
  burnEvery: .12,       // как часто ставится ожог на теле
  scorchEvery: .06,     // как часто выжигается пол
};

/*  Облёт: присел, оттолкнулся, ушёл за верхний край кадра, вернулся сверху. */
const SLAM = {
  gesture: .46,         // присед и замах руками
  rise: 1600,           // начальная скорость вверх
  land: .42,            // сколько держится поза приземления
  radius: 118,          // по кому достаёт удар о землю
  cd: 12,
};

/*  Урон способностей идёт через класс бойца: у фокусника он ниже. */
const dmgOf = (f, base) => Math.max(1, Math.round(base * (f && f.dmgMul ? f.dmgMul() : 1)));
const MUG_G = 900;               // тяжесть для кружки, единиц/с²

/*  Дуга замаха дивана: угол в локальной системе, 0 — вперёд, -pi/2 — вверх. */
const ARC = { from: 1.30, peak: -1.22, land: 1.05, r: 44, bendUp: .55, bendDown: .26 };

const BAD_CAST = ['ragdoll', 'push_stagger', 'stagger_fall', 'choke', 'choked',
  'counter_carry', 'counter_carried', 'overextend'];

/*  Реестр. Способность — описание и правило, а не таймер. */
export const ABILITY_TABLE = {
  jane: [
    { id: 'mug', name: 'Кружка кофе', cooldown: 7, minRange: 110, maxRange: 360, gesture: MUG_GESTURE },
    { id: 'sofa', name: 'Любимый диван', cooldown: 16, minRange: 170, maxRange: 520, gesture: GESTURE },
  ],
  /*  Хоумлендер. Лазер — оружие дистанции: он не наводится на цель, а бьёт
   *  по выбранному один раз направлению, поэтому стрелять выгодно издалека и
   *  по тому, кто не ждёт. Облёт — наоборот, ближний: уход в небо и падение
   *  сверху на то место, где враг стоял. */
  homelander: [
    { id: 'slam', name: 'Облёт', cooldown: SLAM.cd, minRange: 80, maxRange: 660, gesture: SLAM.gesture, melee: true },
    { id: 'laser', name: 'Лазер из глаз', cooldown: 22, minRange: 210, maxRange: 620,
      gesture: LASER.charge, ranged: true },
  ],
};

export function abilitiesOf(skin) { return ABILITY_TABLE[skin] || []; }

export function castOf(f) {
  if (!f) return null;
  const list = Game.abilities;
  if (!list) return null;
  for (let i = 0; i < list.length; i += 1) if (list[i].caster === f) return list[i];
  return null;
}

/*  Кулдауны живут по одной штуке на способность: пока висит диван, кружку
 *  кинуть уже нельзя, и наоборот это тоже ограничение, а не общий таймер. */
function cds(f) {
  if (!f.acd) f.acd = {};
  return f.acd;
}

export function abilityCdLeft(f, id) {
  const c = cds(f);
  return c[id] || 0;
}

function defOf(f, id) { return abilitiesOf(f.skin).find(a => a.id === id) || null; }

/*  Какая способность сейчас уместна. Дистанция — единственный критерий:
 *  вплотную кидают кружку, издалека зовут диван. */
export function pickAbility(f, v) {
  if (!f || !v) return null;
  const dx = Math.abs(v.x - f.x);
  const list = abilitiesOf(f.skin);
  const ready = list.filter(a => abilityCdLeft(f, a.id) <= 0 && dx >= a.minRange && dx <= a.maxRange);
  if (!ready.length) return null;
  // сначала то, что дальше по дистанции бьёт
  ready.sort((a, b) => b.minRange - a.minRange);
  return ready[0];
}

// Пока идёт жест, боец не дерётся: он ведёт аттачмент.
export function abilityBusy(f) {
  const c = castOf(f);
  if (!c) return false;
  //  Луч и полёт — это тоже «занят»: пока он держит взгляд или летит, ИИ
  //  бойца не должен ни идти, ни бить.
  if (c.id === 'laser' && c.phase !== 'tail') return true;
  if (c.id === 'slam' && c.phase === 'crouch') return true;
  if (c.id === 'slam' && c.phase === 'air') return true;
  return c.t < (c.def.gesture || GESTURE);
}

/*  Джейн может звать способность, если она на ногах, не в захвате и не
 *  посреди своей же серии: чтобы кинуть — надо выйти из боя. */
export function abilityReady(f) {
  if (!f || f.hp <= 0) return false;
  if (!abilitiesOf(f.skin).length) return false;
  if ((f.abilityCD || 0) > 0) return false;
  if (castOf(f)) return false;
  if (Game.clinch) return false;
  if (BAD_CAST.includes(f.state)) return false;
  return true;
}

/*  Кого вообще можно взять в цель. Встающего — можно: он уже поднимается и
 *  стоит на месте, а «встал — получил кружку» и есть весь смысл броска.
 *  Лежачего — нет: по телу на полу кружка пролетает. */
function validTarget(f, v) {
  if (!v || v === f || v.hp <= 0) return false;
  if (['ragdoll', 'spawn', 'choked', 'counter_carried', 'hector_crawl'].includes(v.state)) return false;
  if (Math.abs(v.gy - f.gy) > 60) return false;
  return true;
}

/*  Запуск. Возвращает true, если способность действительно пошла. */
export function castAbility(f, v, forceId) {
  if (!abilityReady(f) || !validTarget(f, v)) return false;
  const def = forceId ? defOf(f, forceId) : pickAbility(f, v);
  if (!def) return false;
  const dx = Math.abs(v.x - f.x);
  if (dx < def.minRange || dx > def.maxRange) return false;
  const c = {
    id: def.id, def, caster: f, victim: v, dir: v.x >= f.x ? 1 : -1, t: 0,
    hp0: f.hp, done: false,
  };
  if (def.id === 'sofa') startSofa(c);
  else if (def.id === 'mug') startMug(c);
  else if (def.id === 'laser') startLaser(c);
  else if (def.id === 'slam') startSlam(c);
  else return false;
  Game.abilities.push(c);
  cds(f)[def.id] = def.cooldown;
  f.abilityCD = 1.1;
  // из блока боец выходит сам: жест не совместить с закрытой стойкой
  if (f.state === 'guard' || f.state === 'guard_recoil') { f.state = 'idle'; f.st = 0; }
  f.dir = c.dir;
  Game.dustBurst(f.x + c.dir * 8, f.gy, .28, 0);
  return true;
}

export function resetAbilities() {
  Game.abilities = [];
  debris.length = 0;
  shards.length = 0;
}

/*  ── общий слой: жест ───────────────────────────────────────────────────── */

/*  Прерывание. Жест сгорает, если Джейн успели ударить до 90 % анимации:
 *  чуть-чуть не доиграла — и никакого дивана, только пустые руки. */
function interrupted(c) {
  const f = c.caster;
  if (!f || f.hp <= 0) return true;
  if (f.hp < c.hp0 - .5) return true;
  return BAD_CAST.includes(f.state);
}

function cancel(c) {
  const f = c.caster;
  if (f) {
    // сгоревшая способность уходит в короткий, а не полный кулдаун
    cds(f)[c.id] = Math.min(cds(f)[c.id] || 0, 3.5);
    f.abilityCD = .8;
    Game.dustBurst(f.x + c.dir * 10, f.gy, .2, 0);
  }
}

/*  ── диван ─────────────────────────────────────────────────────────────── */

function startSofa(c) {
  const v = c.victim;
  c.x = v.x - SOFA_W / 2;
  c.gy = v.gy;
  c.y = -SOFA_H - 40;            // откуда падает: за верхним краем кадра
  c.drop = 0;
  c.rot = -.16;
  c.hopT = 0;
  c.hit = false;
  c.kind = null;
  c.squash = 0;
  c.alpha = 1;
  c.life = 0;
  c.bits = [];
  c.bloodT = 0;
}

/*  Приземление: диван падает, пыль идёт волной, жертву отбрасывает. Диван не
 *  рвётся и никого не протыкает — он просто очень тяжёлый. */
function landSofa(c) {
  c.y = c.gy - SOFA_H;
  c.rot = 0;
  c.hit = true;
  c.squash = 1;
  c.hopT = JOLT;
  c.life = 0;
  const cx = c.x + SOFA_W / 2;
  for (let i = 0; i < 3; i += 1) {
    const dx = c.x + SOFA_W * (i + .5) / 3;
    Game.dustBurst(dx, c.gy, .5, Math.sign(dx - cx) * .7);
  }
  if (Game.fx.landing) Game.fx.landing(cx, c.gy, .8);

  /*  Диван бьёт площадью, а не одной точкой. Радиус — это ширина сиденья
   *  (264 px) плюс тело: кто стоит в этой полосе, тот и получает. Урон падает
   *  от центра к краю, отброс — тоже: по центру отшвыривает, на краю только
   *  задевает. */
  const R = 124;
  const caught = [];
  for (const w of Game.fighters) {
    if (!w || w === c.caster || w.hp <= 0 || w.hideBody) continue;
    if (!w.rig || Math.abs((w.gy ?? c.gy) - c.gy) > 60) continue;
    const dx = Math.abs(w.x - cx);
    if (dx > R) continue;
    caught.push({ v: w, d: dx });
  }
  if (!caught.length) {
    // мимо: из пасти выбивает набивку, больше ничего
    c.kind = 'miss';
    for (let i = 0; i < 6; i += 1) {
      c.bits.push({
        x: cx + rnd(-16, 16), y: c.gy - 48, vx: rnd(-80, 80), vy: rnd(-130, -40),
        life: rnd(1.4, 2.6), max: 2.6, r: rnd(1.2, 2.4), fluff: true,
      });
    }
    return;
  }

  caught.sort((a, b) => a.d - b.d);
  let kills = 0;
  for (const { v, d } of caught) {
    const falloff = clamp(1 - d / R, 0, 1);
    const away = (v.x - cx >= 0 ? 1 : -1) || c.dir;
    // 25 в центре сиденья, 13 у самого края полосы
    const dmg = dmgOf(c.caster, 13 + 12 * Math.pow(falloff, .75));
    v.hp = Math.max(0, v.hp - dmg);
    Game.fx.blood(v.x, v.gy - 92, away, 5 + Math.round(3 * falloff), .4, v.gy);
    if (v.hp <= 0) {
      // Убитый уходит под диван там, где стоял: у каждого своё пятно.
      const at = clamp(v.x, c.x + 20, c.x + SOFA_W - 20);
      flatten(c, v, at);
      kills += 1;
      continue;
    }
    v.breakChoke(); v.breakAssist();
    if (falloff > .34) {
      // Центр сиденья сбивает с ног, край только задевает и шатает.
      v.toRagdoll(away * (340 + 210 * falloff), 250 + 120 * falloff);
      Game.dustBurst(v.x, v.gy, .3 + .1 * falloff, away * .5);
    } else if (v.state !== 'ragdoll') {
      v.state = 'hit'; v.st = 0; v.stunT = .42; v.hitZone = 'body';
      v.vx = away * 95; v.invT = 0;
    }
  }
  c.kind = kills ? 'kill' : 'knock';
}

function sofaTick(c, dt) {
  const f = c.caster;
  const v = c.victim;

  if (c.t < GESTURE && f && f.hp > 0) {
    f.dir = c.dir;
    f.ctrl.noFace = true;
    f.ctrl.mx = 0; f.ctrl.run = false; f.ctrl.jump = false;
    f.ctrl.hop = false; f.ctrl.crouch = false; f.ctrl.punch = false;
    f.vx *= .5;
    if (interrupted(c) && c.t < GESTURE * .9) { cancel(c); return 'cancel'; }
  }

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
    const out = T.stay;
    if (c.life > out) c.alpha = Math.max(0, 1 - (c.life - out) / T.fade);
    if (c.alpha <= 0) { if (c.kind === 'miss') missDecal(c); return 'done'; }
  }
  updateBits(c, dt);
  return null;
}

/*  Пятно на полу после промаха: пыль и капли, не кровь. */
function missDecal(c) {
  Game.fx.pool(c.x + SOFA_W / 2, c.gy + 4, 5);
}

/*  Смертельный удар: диван не рвётся, врага расплющивает — тело исчезает под
 *  сиденьем, а руки и ноги летят влево и вправо из-за дивана. */
function flatten(c, v, at) {
  const cx = at ?? c.x + SOFA_W / 2;
  v.hp = 0;
  v.hideBody = true;
  v.vx = 0; v.vy = 0;
  v.breakChoke(); v.breakAssist();
  Game.koCount += 1;

  const S = Game.skinSprites && Game.skinSprites[v.skin];
  const hy = c.gy - 56;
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
  Game.fx.headFragments(cx, hy - 46, c.dir, v, c.gy);
  for (let i = 0; i < 5; i += 1) Game.fx.blood(cx + rnd(-10, 10), hy + rnd(-10, 14), c.dir, 9, .85, c.gy);
  Game.fx.pool(cx, c.gy + rnd(3, 8), 9);
  Game.dustBurst(cx, c.gy, .65, 0);
  debris.push({ pancake: true, x: cx, y: c.gy, w: 54, dir: c.dir });
}

/*  ── кружка ─────────────────────────────────────────────────────────────── */

function startMug(c) {
  const f = c.caster;
  const v = c.victim;
  c.gy = f.gy;
  c.dx0 = Math.abs(v.x - f.x);
  c.jump = c.dx0 > 280;              // далеко — бросает с подскоком
  c.aim = { x: v.x, y: v.gy - 108 }; // почти не целится: точка берётся по корпусу
  c.proj = null;
  c.steamT = 0;
  c.impact = null;
}

function mugTick(c, dt) {
  const f = c.caster;
  const v = c.victim;

  if (c.t < MUG_GESTURE && f && f.hp > 0) {
    f.dir = c.dir;
    f.ctrl.noFace = true;
    f.ctrl.mx = 0; f.ctrl.run = false;
    f.ctrl.punch = false; f.ctrl.crouch = false;
    f.vx *= .55;
    if (interrupted(c) && c.t < MUG_GESTURE * .9) { cancel(c); return 'cancel'; }
  }

  /*  Момент броска: кружка вылетает из кисти. Траектория считается честно —
   *  время полёта выбирается по дистанции, скорость добирается из баллистики.
   *  «Почти не целится» — это разброс по скорости, а не снайперский расчёт. */
  if (!c.proj && !c.thrown && c.t >= MUG_RELEASE) {
    c.thrown = true;
    c.proj = launchMug(c);
    if (c.jump && f) {
      // Дальний бросок — с подскоком: Патрик прыгает вместе с кружкой.
      // В движке высота своя: y — высота над землёй, положительная скорость
      // — вверх, поэтому startJump() честнее, чем трогать vy руками.
      if (f.startJump) f.startJump();
      else { f.vy = 470; f.y = Math.max(.5, f.y + .5); }
      Game.dustBurst(f.x - c.dir * 6, f.gy, .3, 0);
    }
  }

  if (c.proj) {
    const p = c.proj;
    p.vy += MUG_G * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.spin * dt;
    // пар: кружка горячая, и она парит всю дорогу
    c.steamT -= dt;
    if (c.steamT <= 0) {
      c.steamT = .02;
      steam.push({
        x: p.x + rnd(-3, 3), y: p.y - 8, vx: rnd(-14, 14) - p.vx * .05, vy: rnd(-40, -16),
        life: rnd(.3, .7), max: .7, r: rnd(1.2, 3.4),
      });
    }

    // попадание: корпус врага — это прямоугольник от колен до головы. Встающий
    // тоже ловит: он уже поднялся настолько, что кружка находит его на лету.
    const canHit = v && v.hp > 0 && (v.state === 'getup' || (v.canBeHit && v.canBeHit()));
    const near = canHit && Math.abs(p.x - v.x) < 20 &&
      p.y > v.gy - v.y - 190 && p.y < v.gy - v.y - 16;
    if (near) { mugHit(c, v, p); return null; }
    if (p.y >= (c.gy || Game.gy) - 2) { mugFloor(c, p); return null; }
    if (p.x < Game.minX - 60 || p.x > Game.maxX + 60 || p.y < -40) { c.proj = null; return 'done'; }
  }
  if (c.impact && c.impact.t > 0) {
    c.impact.t -= dt;
    if (c.impact.t <= 0) return 'done';
  }
  return null;
}

function launchMug(c) {
  const f = c.caster;
  const R = f && f.rig;
  const hand = R && (R.wN || R.hN);
  const sx = hand ? hand.x : f.x + c.dir * 12;
  const sy = hand ? hand.y : f.gy - 130;
  const tx = c.aim.x + rnd(-14, 14);          // разброс по цели
  const ty = c.aim.y + rnd(-10, 10);
  const dx = tx - sx;
  const dist = Math.abs(dx);
  // дальше — дольше летит; прыжок добавляет скорости. Разброс — во времени
  // полёта, а не в наводке: он всё равно летит в корпус, просто чуть мимо.
  const fly = clamp(dist / (c.jump ? 700 : 620), .18, .8) * rnd(.94, 1.06);
  return {
    x: sx, y: sy,
    vx: dx / fly,
    vy: (ty - sy) / fly - .5 * MUG_G * fly,
    rot: rnd(-.4, .4),
    spin: c.dir * rnd(9, 16),
    t: 0,
  };
}

/*  Попадание. Урон, кофе и пар, кружка разлетается осколками — и врага
 *  сбивает с ног: он уходит в регдолл. Это не тяжёлый нокдаун: импульс
 *  короткий, тело падает рядом, а не улетает через арену. */
function mugHit(c, v, p) {
  c.proj = null;
  c.impact = { x: p.x, y: p.y, t: .9 };
  const away = c.dir;
  v.hp = Math.max(0, v.hp - dmgOf(c.caster, 8));
  shatter(p.x, p.y, c.dir);
  Game.fx.blood(p.x, p.y, away, 3, .22, c.gy);
  if (v.hp <= 0) {
    Game.ko(v, c.caster, { pw: .5 });
    return;
  }
  v.breakChoke(); v.breakAssist();
  v.toRagdoll(away * 240, 200);
  Game.dustBurst(v.x, v.gy, .3, away * .4);
}

function mugFloor(c, p) {
  c.proj = null;
  c.impact = { x: p.x, y: c.gy, t: .8 };
  shatter(p.x, c.gy - 2, c.dir);
}

/*  Осколки: разлетаются и тают на лету. */
const shards = [];
function shatter(x, y, dir) {
  const cols = ['#dfeef4', '#bfd7e0', '#519db8', '#478ca8', '#3a7492'];
  for (let i = 0; i < 13; i += 1) {
    const a = rnd(-2.5, .6);
    const sp = rnd(70, 240);
    shards.push({
      x: x + rnd(-3, 3), y: y + rnd(-4, 4),
      vx: Math.cos(a) * sp * dir * .8 + rnd(-40, 40),
      vy: Math.sin(a) * sp - rnd(30, 110),
      rot: rnd(0, 6.28), vr: rnd(-14, 14),
      w: rnd(2, 5), h: rnd(1.6, 4),
      life: rnd(.55, 1.1), max: 1.1,
      c: cols[i % cols.length],
    });
  }
  for (let i = 0; i < 6; i += 1) {
    steam.push({
      x: x + rnd(-6, 6), y: y + rnd(-6, 4), vx: rnd(-40, 40), vy: rnd(-46, -14),
      life: rnd(.4, .8), max: .8, r: rnd(1.6, 3.2),
    });
  }
  Game.fx.pool && null;
}
function updateShards(dt) {
  for (let i = shards.length - 1; i >= 0; i -= 1) {
    const p = shards[i];
    p.life -= dt;
    if (p.life <= 0) { shards.splice(i, 1); continue; }
    p.vy += MUG_G * dt * .8;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    const floor = Game.gy - 1;
    if (p.y > floor) { p.y = floor; p.vy *= -.3; p.vx *= .6; p.vr *= .5; }
  }
}

/*  Пар. Отдельный список: он живёт и после того, как способность ушла. */
const steam = [];
function updateSteam(dt) {
  for (let i = steam.length - 1; i >= 0; i -= 1) {
    const s = steam[i];
    s.life -= dt;
    if (s.life <= 0) { steam.splice(i, 1); continue; }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vy -= 20 * dt;
    s.vx *= .98;
  }
}

/*  ── куски тела после дивана ────────────────────────────────────────────── */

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
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = .8; g.fillStyle = '#8c1724';
  g.fillRect(0, 0, c.width, Math.max(2, Math.round(c.height * .16)));
  g.globalAlpha = .35; g.fillStyle = '#4d0912';
  g.fillRect(Math.floor(c.width * .2), Math.round(c.height * .5), Math.ceil(c.width * .6), Math.ceil(c.height * .2));
  stainCache.set(spr, c);
  return c;
}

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

/*  ── тик ───────────────────────────────────────────────────────────────── */

export function abilityTick(dt) {
  for (const f of Game.fighters) {
    if (f.abilityCD === undefined) f.abilityCD = abilitiesOf(f.skin).length ? rnd(3, 7) : 0;
    if (f.abilityCD > 0) f.abilityCD = Math.max(0, f.abilityCD - dt);
    if (!abilitiesOf(f.skin).length) continue;
    const m = cds(f);
    for (const id in m) if (m[id] > 0) m[id] = Math.max(0, m[id] - dt);
  }

  const list = Game.abilities;
  if (list && list.length) {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const c = list[i];
      c.t += dt;
      const res = c.id === 'sofa' ? sofaTick(c, dt)
        : c.id === 'mug' ? mugTick(c, dt)
        : c.id === 'laser' ? laserTick(c, dt)
        : c.id === 'slam' ? slamTick(c, dt)
        : 'done';
      if (res === 'cancel') { list.splice(i, 1); continue; }
      if (res === 'done' || c.t > 30) { list.splice(i, 1); continue; }
    }
  }
  updateDebris(dt, Game.gy);
  updateShards(dt);
  updateSteam(dt);
}

/*  ── отрисовка ──────────────────────────────────────────────────────────── */

const PIXEL = .5;
let art = null;
const sofaArt = () => (art || (art = buildSofaArt()));

let mugCanvas = null;
function mugArt() {
  if (mugCanvas) return mugCanvas;
  const cv = document.createElement('canvas');
  cv.width = MUG_W; cv.height = MUG_H;
  const g = cv.getContext('2d');
  const bin = atob(MUG_DATA);
  const img = g.createImageData(MUG_W, MUG_H);
  for (let i = 0; i < MUG_W * MUG_H; i += 1) {
    const p = bin.charCodeAt(i);
    if (!p) continue;
    const c = MUG_PAL[p];
    img.data[i * 4] = parseInt(c.slice(1, 3), 16);
    img.data[i * 4 + 1] = parseInt(c.slice(3, 5), 16);
    img.data[i * 4 + 2] = parseInt(c.slice(5, 7), 16);
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  mugCanvas = cv;
  return cv;
}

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

function drawSofa(g, c, front) {
  const A = sofaArt();
  const img = front ? A.front : A.back;
  const squash = c.squash > 0 ? 1 - c.squash * .06 : 1;
  const hop = c.hopT > 0 ? Math.sin((1 - c.hopT / JOLT) * Math.PI) * 4.5 : 0;
  const rot = c.rot || 0;
  const x = Math.round(c.x), y = Math.round(c.y - hop);
  g.globalAlpha = c.alpha;
  g.imageSmoothingEnabled = false;
  if (rot) {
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
    g.globalAlpha = clamp(b.life / .5, 0, 1) * (c.alpha || 1);
    g.fillStyle = b.r > 1.9 ? '#c9b795' : '#a3927a';
    g.fillRect(Math.round(b.x), Math.round(b.y), Math.round(b.r), Math.round(b.r));
    g.globalAlpha = 1;
  }
}

function drawDebris(g) {
  for (const p of debris) {
    if (p.pancake) {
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

/*  Пар и осколки рисуются в обоих проходах: они мелкие и летают по всему
 *  кадру, так что их порядок с телами не важен. */
function drawSteam(g) {
  for (const s of steam) {
    const a = clamp(s.life / s.max, 0, 1);
    g.globalAlpha = a * .5;
    g.fillStyle = '#dfe7ea';
    const r = Math.round(s.r * (1.6 - a * .6));
    g.fillRect(Math.round(s.x - r / 2), Math.round(s.y - r / 2), r, r);
    g.globalAlpha = 1;
  }
}

function drawShards(g) {
  for (const p of shards) {
    g.globalAlpha = clamp((p.life / p.max) * 1.5, 0, 1);
    g.save();
    g.translate(Math.round(p.x), Math.round(p.y));
    g.rotate(p.rot);
    g.fillStyle = p.c;
    g.fillRect(-Math.round(p.w / 2), -Math.round(p.h / 2), Math.max(1, Math.round(p.w)), Math.max(1, Math.round(p.h)));
    g.restore();
    g.globalAlpha = 1;
  }
}

/*  Спрайт кружки 34×25, в кадре — 1:1. Масштабировать нечего: пиксель
 *  остаётся пикселем, ручка читается, а в размер ведра кружка не растёт. */
const MUG_DRAW = 1;
const MUG_DW = Math.round(MUG_W * MUG_DRAW);
const MUG_DH = Math.round(MUG_H * MUG_DRAW);

function drawMug(g, c) {
  const p = c.proj;
  if (!p) return;
  g.save();
  g.translate(Math.round(p.x), Math.round(p.y));
  g.rotate(p.rot);
  g.imageSmoothingEnabled = false;
  g.drawImage(mugArt(), -Math.round(MUG_DW / 2), -Math.round(MUG_DH / 2), MUG_DW, MUG_DH);
  g.restore();
}

/*  Где сейчас кисть с кружкой: за спиной или перед корпусом. От этого зависит
 *  слой — заведённая за спину кружка не должна висеть поверх груди. */
function mugBehindBody(c) {
  const f = c.caster;
  const R = f && f.rig;
  const hand = R && (R.wN || R.hN);
  if (!hand) return false;
  return (hand.x - R.sh.x) * (c.dir || 1) < -4;
}

/*  Кружка в руке: пока жест не доигран, она уже вытащена из кармана и висит в
 *  кисти — иначе бросок начинается из пустой руки. */
function drawHeldMug(g, c, back) {
  if (c.proj || c.thrown || c.t < M.reach * .85) return;
  if (mugBehindBody(c) !== !!back) return;
  const f = c.caster;
  const R = f && f.rig;
  const hand = R && (R.wN || R.hN);
  if (!hand) return;
  g.save();
  g.translate(Math.round(hand.x + c.dir * 2), Math.round(hand.y - 1));
  g.imageSmoothingEnabled = false;
  g.drawImage(mugArt(), -Math.round(MUG_DW / 2), -Math.round(MUG_DH / 2), MUG_DW, MUG_DH);
  g.restore();
}

export function drawAbilitiesBack(g) {
  const list = Game.abilities || [];
  const mugs = list.filter(c => c.id === 'mug' && mugBehindBody(c));
  const has = list.length || debris.length || shards.length || steam.length;
  if (!has) return;
  paintLayer(g, q => {
    drawDebris(q);
    for (const c of list) {
      if (c.id !== 'sofa') continue;
      // Диван целиком в заднем слое: он никого не накрывает, а лежит на полу
      // перед телами. Никакого «между слоями» больше нет.
      drawSofa(q, c, false);
      drawSofa(q, c, true);
      drawBits(q, c);
    }
    // рука с кружкой, заведённая за спину, живёт за телом
    for (const c of mugs) drawHeldMug(q, c, true);
    drawShards(q);
    drawSteam(q);
  });
}

/*  Передний проход — всё, что должно быть поверх тел: кружка в полёте, пар и
 *  осколки. Диван сюда не попадает: он всегда лежит под ногами. */
export function drawAbilitiesFront(g) {
  const mugs = (Game.abilities || []).filter(c => c.id === 'mug');
  const flying = mugs.some(c => c.proj);
  const held = mugs.some(c => !c.proj && !c.thrown && !mugBehindBody(c));
  const lasers = (Game.abilities || []).filter(c => c.id === 'laser' && c.caster && c.phase !== 'tail');
  if (!flying && !held && !shards.length && !steam.length && !lasers.length) return;
  paintLayer(g, q => {
    drawSteam(q);
    for (const c of mugs) { drawHeldMug(q, c, false); drawMug(q, c); }
    drawShards(q);
    for (const c of lasers) drawLaserBeam(q, c);
  });
}

/*  Луч: три слоя пикселей — чад, огонь и белое ядро. Он дрожит, потому что
 *  у живой оптики нет идеальной прямой, и упирается в то, во что попал:
 *  в тело, в пол или в край арены. */
function drawLaserBeam(g, c) {
  const f = c.caster;
  const R = f && f.rig;
  if (!R) return;
  const d = c.dir || 1;
  const eye = { x: R.head.x + d * 6, y: R.head.y - 2 };
  //  Заряд: глаза разгораются, пока он не выстрелил.
  if (c.phase === 'charge') {
    const k = clamp(c.t / LASER.charge, 0, 1);
    const r = 1 + k * 3;
    g.fillStyle = `rgba(255,140,30,${.35 + .5 * k})`;
    g.fillRect(eye.x - r, eye.y - r, r * 2, r * 2);
    g.fillStyle = `rgba(255,240,190,${.5 * k})`;
    g.fillRect(eye.x - r * .5, eye.y - r * .5, r, r);
    return;
  }
  const ray = c.ray;
  if (!ray) return;
  const len = Math.max(20, ray.len || 60);
  const flick = .84 + Math.random() * .16;
  const px = (v, sz) => Math.round(v - sz / 2);
  const ang = Math.atan2(ray.dy, ray.dx);
  //  Сплошная линия в три слоя: чад, огонь, белое ядро. Рисуется вдоль
  //  луча, а не точками: прерывистая линия читалась как пунктир.
  g.save();
  g.translate(eye.x, eye.y);
  g.rotate(ang);
  g.globalAlpha = .42 * flick; g.fillStyle = '#d3310b'; g.fillRect(0, -4.5, len, 9);
  g.globalAlpha = .9 * flick; g.fillStyle = '#ff8c1e'; g.fillRect(0, -2.5, len, 5);
  g.globalAlpha = flick; g.fillStyle = '#fff4c8'; g.fillRect(0, -1, len, 2);
  g.restore();
  //  Живая дрожь: по кромке луча бегут искры, поэтому линия не выглядит
  //  нарисованной линейкой.
  for (let i = 0; i < 5; i += 1) {
    const t = .15 + Math.random() * .8;
    g.globalAlpha = .5 + Math.random() * .4;
    g.fillStyle = Math.random() < .5 ? '#ffc857' : '#fff0b3';
    g.fillRect(px(eye.x + ray.dx * len * t, 2), px(eye.y + ray.dy * len * t - 3, 2), 2, 2);
  }
  //  Точка попадания: вспышка и брызги.
  const tip = ray.hit ? ray.hit : ray.end;
  if (tip) {
    const r = 8 + Math.random() * 4;
    g.globalAlpha = .8 * flick;
    g.fillStyle = '#ff9c2a';
    g.fillRect(px(tip.x, r), px(tip.y, r), r, r);
    g.fillStyle = '#ffe9a8';
    g.fillRect(px(tip.x, r * .5), px(tip.y, r * .5), r * .5, r * .5);
    g.globalAlpha = .55;
    g.fillStyle = '#ff5a12';
    for (let i = 0; i < 4; i += 1) {
      const a = Math.random() * Math.PI * 2, rr = r * (.8 + Math.random() * .9);
      g.fillRect(px(tip.x + Math.cos(a) * rr, 3), px(tip.y + Math.sin(a) * rr, 3), 3, 3);
    }
  }
  g.globalAlpha = 1;
}

/*  ── Хоумлендер: лазер из глаз ─────────────────────────────────────────── */

/*  Луч живёт сам. В момент выстрела выбирается угол один раз, и дальше это
 *  просто геометрия: если цель успела уйти — луч прошёл мимо и выжег пол.
 *  Поэтому способность и не «наводится»: доводить её до врага нечем. */
function startLaser(c) {
  const f = c.caster;
  const v = c.victim;
  c.gy = f.gy;
  c.phase = 'charge';
  c.beamT = 0;
  c.acc = 0;
  c.hitFor = 0;      // сколько луч уже держит хоть кого-то
  c.missFor = 0;     // сколько не держит никого
  c.burnT = 0; c.scorchT = 0; c.sparkT = 0;
  c.onTarget = null;
  c.ray = null;
  const eyeY = f.rig ? f.rig.head.y - 2 : c.gy - 150;
  const aimY = v.gy - v.y - 108;
  const dx = Math.abs(v.x - f.x) + 1;
  //  Разброс в четверть градуса: он не снайпер, а глаз — не прицел.
  c.pitch = clamp(Math.atan2(aimY - eyeY, dx) + rnd(-.025, .025), -.6, .6);
}

/*  Куда смотрит луч и что на нём. Трассировка честная: те же капсулы тела,
 *  по которым бьют руки, поэтому лежачего луч режет, а стоящего за телом —
 *  нет. Кончается луч на полу или на краю арены. */
function laserRay(c) {
  const f = c.caster;
  const R = f && f.rig;
  if (!R) return null;
  const d = c.dir;
  // глаза: чуть впереди центра головы, на уровне лица
  const eye = { x: R.head.x + d * 6, y: R.head.y - 2 };
  const dx = d * Math.cos(c.pitch), dy = Math.sin(c.pitch);
  for (let s = 10; s < LASER.reach; s += LASER.step) {
    const px = eye.x + dx * s;
    const py = eye.y + dy * s;
    if (py >= c.gy - 1) return { eye, dx, dy, hit: null, end: { x: px, y: c.gy, surf: 'floor' }, len: s };
    if (px < Game.minX - 40 || px > Game.maxX + 40) return { eye, dx, dy, hit: null, end: { x: px, y: py }, len: s };
    for (const o of Game.fighters) {
      if (!o || o === f || o.hp <= 0 || o.hideBody || o.gorePieces) continue;
      if (bodyHit(o, px, py)) return { eye, dx, dy, hit: { f: o, x: px, y: py }, end: null, len: s };
    }
  }
  return { eye, dx, dy, hit: null, end: { x: eye.x + dx * LASER.reach, y: eye.y + dy * LASER.reach }, len: LASER.reach };
}

/*  Пока идёт выстрел, он не идёт, не бьёт и не разворачивается: корпус
 *  выгнут, руки за спиной, голова медленно ведёт по линии луча. */
function freezeCaster(f, c) {
  f.dir = c.dir;
  f.ctrl.noFace = true;
  f.ctrl.mx = 0; f.ctrl.run = false; f.ctrl.jump = false;
  f.ctrl.hop = false; f.ctrl.crouch = false; f.ctrl.punch = false;
  f.vx *= .4;
  if (f.y <= 1.5) { f.vy = 0; f.y = 0; }
}

function laserTick(c, dt) {
  const f = c.caster;
  if (!f || f.hp <= 0 || !Game.fighters.includes(f)) return 'done';
  freezeCaster(f, c);

  if (c.phase === 'charge') {
    //  Правило общее: пропустил удар до девяноста процентов жеста — способность
    //  сгорела, и кулдаун не вернули.
    if (interrupted(c) && c.t < c.def.gesture * .9) { cancel(c); return 'cancel'; }
    if (c.t >= LASER.charge) {
      c.phase = 'beam';
      Game.dustBurst(f.x, f.gy, .2, 0);
    }
    return null;
  }

  if (c.phase === 'beam') {
    c.beamT += dt;
    const ray = laserRay(c);
    c.ray = ray;
    const v = ray && ray.hit ? ray.hit.f : null;

    if (v) {
      c.missFor = 0;
      //  Урон идёт по секундам, а не рывками: тело держит луч.
      c.acc += dmgOf(f, LASER.dps) * dt;
      const n = Math.floor(c.acc);
      if (n > 0) {
        c.acc -= n;
        v.hp = Math.max(0, v.hp - n);
      }
      //  Реакция: короткая отключка и толчок от луча. Луч не прибивает
      //  намертво — враг пятится, и это его шанс выйти из линии.
      if (v.hp > 0 && v.state !== 'ragdoll') {
        if (v.state !== 'hit' || v.st > .26) {
          v.state = 'hit'; v.st = 0; v.stunT = .34; v.hitZone = 'body';
          v.vx = c.dir * 150; v.invT = 0;
          v.lastAttacker = f; v.revengeOn = f; v.revengeT = 3.2;
        }
        v.vx = clamp(v.vx + c.dir * 55 * dt, -260, 260);
      }
      //  Ожог ставится там, где луч прошёл: пятно остаётся и обугливается.
      c.burnT -= dt;
      if (c.burnT <= 0) {
        c.burnT = LASER.burnEvery;
        if (v.addBurn) v.addBurn(ray.hit.x, ray.hit.y, rnd(7, 10));
        Game.fx.blood(ray.hit.x, ray.hit.y, c.dir, 2, .1, v.gy);
      }
      c.sparkT -= dt;
      if (c.sparkT <= 0) {
        c.sparkT = .05;
        Game.fx.laserSpark(ray.hit.x, ray.hit.y, 3, 'body');
      }
      c.onTarget = v;
      if (v.hp <= 0) { laserKill(c, v, ray.hit); c.phase = 'tail'; c.tailT = LASER.tail; return null; }
    } else {
      c.onTarget = null;
      c.missFor += dt;
      if (ray && ray.end && ray.end.surf === 'floor') {
        c.scorchT -= dt;
        if (c.scorchT <= 0) {
          c.scorchT = LASER.scorchEvery;
          Game.fx.burnSurface(ray.end.x + rnd(-4, 4), c.gy, 'floor');
        }
        c.sparkT -= dt;
        if (c.sparkT <= 0) { c.sparkT = .05; Game.fx.laserSpark(ray.end.x, c.gy - 4, 2, 'floor'); }
      }
    }

    /*  Когда отпустить — решает он сам: кончилась цель, враг вплотную, его
     *  достали, ну или четыре секунды вышли. */
    const threat = Game.fighters.some(o => o !== f && o.hp > 0 &&
      Math.abs(o.x - f.x) < 88 && Math.abs((o.gy || c.gy) - c.gy) < 40);
    const hurt = f.hp < c.hp0 - .5;
    if (c.beamT >= LASER.max || c.missFor > .65 || hurt || threat) {
      laserRelease(c, v);
      c.phase = 'tail';
      c.tailT = LASER.tail;
    }
    return null;
  }

  //  Хвост: линия уже погасла, но поза ещё секунду не расходится.
  c.tailT -= dt;
  c.ray = null;
  if (c.tailT <= 0) return 'done';
  return null;
}

/*  Отпустил луч. Если в луче кто-то был — его отбрасывает и он уходит в
 *  отключку, и отключка эта длиннее обычной: тело держали на весу. */
function laserRelease(c, v) {
  if (!v || v.hp <= 0 || !Game.fighters.includes(v)) return;
  if (v.state === 'ragdoll') return;
  v.breakChoke(); v.breakAssist();
  v.toRagdoll(c.dir * 430, 300);
  if (v.rag) v.rag.stunScale = 1.45;
  Game.dustBurst(v.x, v.gy, .35, c.dir * .5);
}

/*  Убило. Никакой постановки: тело распадается там, где луч его достал, —
 *  поперёк линии. Попал по руке, значит уходит рука, а не весь боец целиком.
 *  Обрез идёт полсекунды, всё это время на коже горит кромка. */
function laserKill(c, v, pt) {
  const f = c.caster;
  v.hp = 0;
  v.breakChoke(); v.breakAssist();
  v.toRagdoll(c.dir * 170, 120, true);
  Game.ko(v, f, { keepRag: true, noStagger: true, noBlood: true });
  v.laserSlice = sliceJob(v, pt, Math.atan2(c.ray ? c.ray.dy : 0, c.ray ? c.ray.dx : c.dir));
  Game.fx.blood(pt.x, pt.y, c.dir, 6, .4, v.gy);
  Game.dustBurst(v.x, v.gy, .4, 0);
}

/*  Задание на разрез. Живёт вместе с телом: точка попадания запоминается
 *  относительно корпуса, поэтому рэгдолл можно пересчитать в любой момент. */
function sliceJob(v, pt, angle) {
  const R = v.rig;
  let hy = .45, dRel = 0;
  if (R) {
    const ax = R.neck.x, ay = R.neck.y;
    const dx = R.pel.x - ax, dy = R.pel.y - ay;
    const l2 = dx * dx + dy * dy || 1;
    hy = clamp(((pt.x - ax) * dx + (pt.y - ay) * dy) / l2, -.5, 1.5);
    const bx = ax + dx * hy, by = ay + dy * hy;
    //  Луч касается кожи на входе, а резать надо внутри: плоскость уходит
    //  вглубь по ходу луча, иначе она лишь касается тела и распада не будет.
    dRel = (pt.x - bx) * Math.cos(angle) + (pt.y - by) * Math.sin(angle) + 18;
  }
  return {
    angle, hy, dRel, dir: v.dir || 1, duration: .5, progress: 0, spread: 24,
    geo(rig) {
      const ax = rig.neck.x, ay = rig.neck.y;
      const bx = ax + (rig.pel.x - ax) * this.hy;
      const by = ay + (rig.pel.y - ay) * this.hy;
      const nx = Math.cos(this.angle), ny = Math.sin(this.angle);
      const ox = bx + nx * this.dRel, oy = by + ny * this.dRel;
      return { nx, ny, cuts: [0, 420], project: p => (p.x - ox) * nx + (p.y - oy) * ny };
    },
  };
}

/*  Рефлекс для остальных: кто не в луче, тот отскакивает в сторону. Кто уже
 *  в луче — приседает и пытается выйти из линии. Возможности ограничены: это
 *  не телепорт, а попытка. */
export function laserThreat(f) {
  const list = Game.abilities;
  if (!list || !list.length) return null;
  for (let i = 0; i < list.length; i += 1) {
    const c = list[i];
    if (c.id !== 'laser' || c.phase !== 'beam' || c.caster === f) continue;
    const ray = c.ray;
    if (!ray) continue;
    const rx = f.x - ray.eye.x;
    const ry = (f.gy - f.y - 105) - ray.eye.y;
    const along = rx * ray.dx + ry * ray.dy;
    if (along < 0 || along > 900) continue;
    const perp = Math.abs(rx * ray.dy - ry * ray.dx);
    if (perp > 95) continue;
    return { c, along, perp, inBeam: perp < 34 };
  }
  return null;
}

/*  ── Хоумлендер: облёт ──────────────────────────────────────────────────── */

/*  Присел, оттолкнулся — и его нет в кадре. Возвращается сверху, чуть по
 *  дуге, на то место, где враг стоял в момент отрыва. Промах возможен: точка
 *  берётся с разбросом в полтора корпуса. */
function startSlam(c) {
  const f = c.caster;
  const v = c.victim;
  c.gy = f.gy;
  c.phase = 'crouch';
  c.landX = clamp(v.x + rnd(-95, 95), f.minX, f.maxX);
  c.launched = false;
  c.landT = 0;
  c.hitDone = false;
  c.trail = 0;
}

function slamTick(c, dt) {
  const f = c.caster;
  if (!f || f.hp <= 0 || !Game.fighters.includes(f)) return 'done';

  if (c.phase === 'crouch') {
    f.dir = c.dir;
    f.ctrl.noFace = true;
    f.ctrl.mx = 0; f.ctrl.run = false; f.ctrl.jump = false;
    f.ctrl.hop = false; f.ctrl.crouch = false; f.ctrl.punch = false;
    f.vx *= .5;
    c.trail -= dt;
    if (c.trail <= 0) { c.trail = .09; Game.dustBurst(f.x + rnd(-14, 14), f.gy, .18, 0); }
    if (interrupted(c) && c.t < c.def.gesture * .9) { cancel(c); return 'cancel'; }
    if (c.t >= SLAM.gesture) {
      //  Отрыв: скорость вверх такая, что кадр он покидает сразу.
      f.state = 'air'; f.st = 0; f.y = Math.max(.5, f.y + .5);
      f.vy = SLAM.rise; f.bodyJump = true; f.dive = false; f.hlBrake = 0;
      f.fallPeak = 0; f.fallDamage = null;
      c.launched = true;
      c.phase = 'air';
      Game.dustBurst(f.x, f.gy, .7, 0);
      Game.dustBurst(f.x - 26, f.gy, .4, -.5);
      Game.dustBurst(f.x + 26, f.gy, .4, .5);
      if (Game.fx.landing) Game.fx.landing(f.x, f.gy, .8);
      Game.shakeAt && Game.shakeAt(6, f.x, f.gy);
    }
    return null;
  }

  if (c.phase === 'air') {
    //  Ведём его к намеченной точке по дуге, а не строго вертикально.
    if (f.state === 'air' || f.y > 2) {
      const want = clamp((c.landX - f.x) * 1.5, -420, 420);
      f.vx += (want - f.vx) * Math.min(1, dt * 3);
      f.bodyJump = true;
      //  Свой полёт не калечит: падение с этой высоты — не его проблема.
      f.fallPeak = 0; f.fallDamage = null;
      f.ctrl.mx = 0; f.ctrl.punch = false; f.ctrl.run = false;
      c.trail -= dt;
      if (c.trail <= 0 && f.y > 40) { c.trail = .07; Game.fx.smoke(f.x, f.gy - f.y - 40, rnd(-20, 20), rnd(20, 60), rnd(3, 6), 18, rnd(.2, .35), .2, 0); }
      return null;
    }
    //  Коснулся земли — удар.
    c.phase = 'land';
    c.landT = SLAM.land;
    slamImpact(c);
    return null;
  }

  c.landT -= dt;
  if (c.landT <= 0) return 'done';
  return null;
}

/*  Удар о землю: пыль, вмятина и всё, что стоит рядом. Тот, на кого сели,
 *  улетает как от дивана; кого убило — расплющивает так же. */
function slamImpact(c) {
  const f = c.caster;
  const cx = f.x;
  Game.dustBurst(cx, f.gy, .9, 0);
  for (let i = 0; i < 3; i += 1) {
    Game.dustBurst(cx + (i - 1) * 34, f.gy, .55, (i - 1) * .8);
  }
  if (Game.fx.landing) Game.fx.landing(cx, f.gy, 1);
  if (Game.fx.impact) Game.fx.impact(cx, f.gy - 6, c.dir, .9);
  Game.fx.pool(cx, f.gy + 5, 4);
  Game.shakeAt && Game.shakeAt(14, cx, f.gy);

  const R = SLAM.radius;
  const caught = [];
  for (const w of Game.fighters) {
    if (!w || w === f || w.hp <= 0 || w.hideBody) continue;
    if (!w.rig || Math.abs((w.gy ?? c.gy) - c.gy) > 60) continue;
    const dx = Math.abs(w.x - cx);
    if (dx > R) continue;
    caught.push({ v: w, d: dx });
  }
  caught.sort((a, b) => a.d - b.d);
  for (const { v, d } of caught) {
    const falloff = clamp(1 - d / R, 0, 1);
    const away = (v.x - cx >= 0 ? 1 : -1) || c.dir;
    const dmg = dmgOf(c.caster, 13 + 12 * Math.pow(falloff, .75));
    v.hp = Math.max(0, v.hp - dmg);
    Game.fx.blood(v.x, v.gy - 92, away, 5 + Math.round(3 * falloff), .4, v.gy);
    if (v.hp <= 0) {
      // Придавило насмерть: тело уходит в пол там, где лежало, — тем же
      // способом, что и под диваном.
      flatten(c, v, clamp(v.x, cx - 90, cx + 90));
      continue;
    }
    v.breakChoke(); v.breakAssist();
    v.toRagdoll(away * (380 + 200 * falloff), 280 + 110 * falloff);
    Game.dustBurst(v.x, v.gy, .3 + .1 * falloff, away * .5);
  }
}

/*  ── позы и кисти ──────────────────────────────────────────────────────── */

function swing(t) {
  if (t < T.rise) {
    const u = clamp(t / T.rise, 0, 1);
    return { ang: mix(ARC.from, ARC.peak, easeOut(u)), lift: u };
  }
  if (t < T.rise + T.top) return { ang: ARC.peak, lift: 1 };
  const u = clamp((t - T.rise - T.top) / T.slam, 0, 1);
  return { ang: mix(ARC.peak, ARC.land, Math.pow(u, .62)), lift: 1 - u };
}

/*  Фаза кружки: 0 — лезет в карман, 1 — прицелился, 2 — бросок. */
function mugPhase(t) {
  if (t < M.reach) return { k: t / M.reach, stage: 0 };
  if (t < MUG_RELEASE) return { k: (t - M.reach) / M.aim, stage: 1 };
  return { k: clamp((t - MUG_RELEASE) / M.snap, 0, 1), stage: 2 };
}

export function abilityPose(f) {
  const c = castOf(f);
  if (!c || f.hp <= 0) return null;
  if (!['idle', 'run'].includes(f.state)) return null;

  /*  Лазер: застыл, корпус выгнут вперёд, руки ушли за спину, голова ведёт
   *  по линии луча. Всё выводится из угла выстрела и времени, поэтому поза
   *  живая: мелкая дрожь, дыхание, голова поворачивается плавно (её и так
   *  сглаживает движок переходами между позами). */
  if (c.id === 'laser') {
    if (c.phase === 'tail') return null;
    const up = easeOut(clamp(c.t / LASER.charge, 0, 1));
    const on = c.phase === 'beam' ? 1 : 0;
    const tremor = on ? Math.sin(c.t * 25) * .5 + Math.sin(c.t * 61) * .3 : 0;
    const pitch = clamp(c.pitch * 57.3, -34, 34);   // градусы вниз
    return {
      px: 2 * up,
      H: 84 - 6 * up,
      tl: 4 + 15 * up + tremor * .5,
      //  подбородок идёт за лучом: вниз — голова ниже, вверх — затылок назад
      hd: -2 + pitch * .55 * up + tremor,
      a1: 26 + 8 * up, e1: 70, c1: 0,
      a2: 18 + 6 * up, e2: 78, c2: 0,
      f1x: 12, f1h: 10 + 6 * up, fa1: 40,
      f2x: -12, f2h: 4, fa2: 50,
      mo: .18 + .1 * up, ey: 0,
      gx: 55, gy: 16, bt: 162, bg: 1,
    };
  }

  /*  Облёт: присед с руками, тянущимися вверх (он ими «гребёт», поднимая
   *  себя), и мягкое приземление в низкий сед с раскинутыми руками. */
  if (c.id === 'slam') {
    if (c.phase === 'crouch') {
      const k = easeOut(clamp(c.t / SLAM.gesture, 0, 1));
      const wave = Math.sin(c.t * 17) * 7 * k;
      return {
        px: 0,
        H: 84 - 24 * k,
        tl: 8 + 4 * k,
        hd: 2 - 8 * k,
        a1: 30 + 132 * k + wave, e1: 30 - 12 * k, c1: 0,
        a2: 22 + 128 * k - wave, e2: 34 - 14 * k, c2: 0,
        f1x: 20, f1h: 6, fa1: 30,
        f2x: -20, f2h: 2, fa2: 34,
        mo: .22 + .2 * k, ey: 0,
        gx: 55, gy: 16, bt: 162, bg: 1,
      };
    }
    if (c.phase === 'land') {
      const k = clamp(c.landT / SLAM.land, 0, 1);      // 1 → 0
      const s = Math.pow(k, .7);
      return {
        px: 4 * s,
        H: 84 - 40 * s,
        tl: 6 + 18 * s,
        hd: 2 + 10 * s,
        a1: 30 + 62 * s, e1: 115 - 70 * s, c1: 0,
        a2: 22 + 54 * s, e2: 140 - 76 * s, c2: 0,
        f1x: 26 + 16 * s, f1h: 0, fa1: 0,
        f2x: -24 - 14 * s, f2h: 0, fa2: 0,
        mo: .2 + .3 * s, ey: 0,
        gx: 55, gy: 16, bt: 162, bg: 1,
      };
    }
    return null;
  }

  if (c.id === 'sofa') {
    if (c.t > GESTURE + .1) return null;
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
      f1x: 24 + 5 * down, f1h: 3.6 * up, fa1: 0,
      f2x: -24 - 6 * down, f2h: 1.8 * up, fa2: 0,
      mo: .2 + .14 * down, ey: 0,
      gx: 55, gy: 16, bt: 162, bg: 1,
    };
  }

  /*  Кружка: три такта. Корпус садится к карману на бедре, потом разворачивает
   *  плечо назад (рука уходит за спину, вес на заднюю ногу), на броске
   *  складывается вперёд и садится на переднюю. Голова всё время на враге. */
  if (c.t > MUG_GESTURE + .12) return null;
  const { k, stage } = mugPhase(c.t);
  const pocket = stage === 0 ? easeOut(k) : 0;          // нагнулся к карману
  const wind = stage === 1 ? easeOut(k) : stage === 2 ? 1 : 0;  // завёл руку
  const shot = stage === 2 ? Math.pow(k, .6) : 0;       // выброс корпусом
  return {
    px: 0,
    H: 84 - 5 * pocket - 2 * wind + 2 * shot,
    tl: 4 + 9 * pocket + 6 * wind - 4 * shot,
    hd: -2 + 7 * pocket + 3 * wind - 9 * shot,
    a1: 34 + 10 * pocket, e1: 120, c1: 0,
    a2: 20, e2: 132, c2: 0,
    f1x: 22 + 3 * pocket, f1h: 0, fa1: 0,
    f2x: -22 - 10 * wind + 5 * shot, f2h: 0, fa2: 0,
    mo: .18 + .08 * pocket, ey: 0,
    gx: 52, gy: 18, bt: 158, bg: 1,
  };
}

export function abilityAim(f, R) {
  const c = castOf(f);
  if (!c || !R || f.hp <= 0) return null;
  if (!['idle', 'run'].includes(f.state)) return null;
  const d = f.dir || 1;

  /*  Лазер: обе кисти уходят за спину и вниз — так корпус сам выгибается
   *  вперёд, и это не нарисованная поза, а следствие того, куда тянутся
   *  руки. Кисти чуть дрожат от напряжения. */
  if (c.id === 'laser') {
    if (c.phase === 'tail') return null;
    const j = Math.sin(c.t * 13) * 2;
    return {
      N: { x: R.sh.x - d * (30 + j), y: R.sh.y + 20 + j, up: false, bend: .3 },
      F: { x: R.sh.x - d * (22 - j), y: R.sh.y + 32, up: false, bend: .5 },
    };
  }

  /*  Облёт: перед прыжком обе кисти тянутся вверх и «гребут» — он поднимает
   *  себя руками, как пловец, а не отталкивается ногами от пола. */
  if (c.id === 'slam') {
    if (c.phase !== 'crouch') return null;
    const k = easeOut(clamp(c.t / SLAM.gesture, 0, 1));
    const wave = Math.sin(c.t * 17) * 6 * k;
    return {
      N: { x: R.sh.x + d * (20 + wave), y: R.sh.y - 46 - 30 * k, up: false, bend: .16 },
      F: { x: R.sh.x - d * (14 + wave), y: R.sh.y - 40 - 28 * k, up: false, bend: .26 },
    };
  }

  if (c.id === 'sofa') {
    if (c.t > GESTURE) return null;
    const { ang } = swing(c.t);
    const pivot = { x: R.sh.x + d * 13, y: R.sh.y + 8 };
    const r = ARC.r + Math.sin(c.t * 5) * .8;
    const px = pivot.x + d * Math.cos(ang) * r;
    const py = pivot.y + Math.sin(ang) * r;
    const bend = mix(ARC.bendDown, ARC.bendUp, clamp(-Math.sin(ang), 0, 1));
    return {
      N: { x: px + d * 4, y: py - 3, up: false, bend },
      F: { x: px - d * 6, y: py + 6, up: false, bend: bend * .88 },
    };
  }

  if (c.t > MUG_GESTURE) return null;
  const { k, stage } = mugPhase(c.t);

  /*  Бросающая рука (N): из кармана на бедре → за спину, к лопатке → вперёд.
   *  Вторая (F) — прицел: вытягивается на врага, а на броске чуть уходит к
   *  груди, потому что корпус разворачивается. */
  const pocketP = { x: R.sh.x + d * 15, y: R.sh.y + 52 };   // карман на бедре
  const windP = { x: R.sh.x - d * 36, y: R.sh.y + 4 };      // рука за спиной
  const shotP = { x: R.sh.x + d * 56, y: R.sh.y - 16 };     // выброс вперёд
  const aimP = { x: R.sh.x + d * 62, y: R.sh.y + 12 };      // прицел: прямая рука
  const tuckP = { x: R.sh.x + d * 10, y: R.sh.y + 28 };     // обратно к груди

  let hand = pocketP;
  if (stage === 0) hand = { x: mix(R.sh.x + d * 10, pocketP.x, k), y: mix(R.sh.y + 30, pocketP.y, k) };
  else if (stage === 1) hand = { x: mix(pocketP.x, windP.x, easeOut(k)), y: mix(pocketP.y, windP.y, easeOut(k)) };
  else hand = { x: mix(windP.x, shotP.x, k), y: mix(windP.y, shotP.y, k) };

  let aim;
  if (stage === 0) aim = { x: mix(R.sh.x + d * 10, aimP.x, .55 * k), y: mix(R.sh.y + 34, aimP.y, .55 * k) };
  else if (stage === 1) aim = aimP;
  else aim = { x: mix(aimP.x, tuckP.x, k), y: mix(aimP.y, tuckP.y, k) };

  return {
    N: { x: hand.x, y: hand.y, up: false, bend: stage === 1 ? .5 : .34 },
    F: { x: aim.x, y: aim.y, up: false, bend: stage === 1 ? .08 : .5 },
  };
}

/*  Над этим бойцом сейчас падает диван? Нужно рефлексу в mind.ts. */
export function sofaOverhead(f) {
  const list = Game.abilities;
  if (!list || !list.length || !f) return null;
  for (let i = 0; i < list.length; i += 1) {
    const c = list[i];
    if (c.id !== 'sofa' || c.hit || c.t < GESTURE || c.caster === f || !c.victim) continue;
    const cx = c.x + SOFA_W / 2;
    if (Math.abs(f.x - cx) < 170) return { c, cx };
  }
  return null;
}
