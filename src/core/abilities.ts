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
 *  Колба. Уолтер достаёт из-под куртки треугольную колбу с кислотой, долго
 *  целится и кидает. Она разбивается о пол: кислота разливается, встаёт облако
 *  паров, и всякий, кого оно накрыло, теряет сознание — кто-то у края успевает
 *  выскочить и валится уже за дымом, кого-то в самом облаке скручивает: за
 *  горло, на колени, лицом в пол. Время реакции у всех своё. Сквозь дым видны
 *  только силуэты, и ровно та их часть, что стоит за дымом. Когда облако
 *  рассеивается, на жертвах остаются ожоги.
 *
 *  В момент броска Уолтер натягивает костюм химзащиты — снизу вверх, от ног до
 *  головы, за четверть секунды. Отсюда и иммунитет: дым свой.
 *
 *  Все способности прерываются: если бойца успели ударить до того, как жест
 *  доигран на 90 %, способность сгорает и ничего не происходит.
 */
import { Game } from './world';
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

/*  Колба. Жест вдвое длиннее кружки и с самым долгим прицелом: Уолтер не
 *  бросает с ходу, он сначала реально целится. Достал из-под куртки (0.30) →
 *  поднял к плечу (0.18) → целится (0.48) → кисть выстреливает (0.10). */
const F = { reach: .30, raise: .18, aim: .48, snap: .10 };
const FLASK_RELEASE = F.reach + F.raise + F.aim;
const FLASK_GESTURE = FLASK_RELEASE + F.snap;
const SUIT_RISE = .58;            // за сколько костюм натягивается от ног к голове
const FLASK_G = 1020;             // тяжесть для колбы, единиц/с²
const GAS_R = 165;                // радиус, в котором достаёт облако
const GAS_DUR = 6.6;              // сколько живёт облако целиком, с
const GAS_FADE = 1.8;             // из них последние — на рассеивание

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
  /*  У Уолтера одна способность и потому длинная перезарядка: пока облако
   *  стоит, второго такого захода не будет. */
  walt: [
    { id: 'flask', name: 'Колба с кислотой', cooldown: 22, minRange: 150, maxRange: 430, gesture: FLASK_GESTURE },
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
  return !!c && c.t < (c.def.gesture || GESTURE);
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
  if (def.id === 'sofa') startSofa(c); else if (def.id === 'flask') startFlask(c); else startMug(c);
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
  steam.length = 0;
  gasMaskCv = null;
  for (const f of Game.fighters) { f.gas = null; f.suit = 0; }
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
  const R = 150;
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
    // 27 в центре сиденья, ~14 у самого края полосы
    const dmg = dmgOf(c.caster, 14 + 13 * Math.pow(falloff, .75));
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
    // Отбрасывает в сторону и вверх: в движке положительная vy — это вверх.
    v.toRagdoll(away * (360 + 190 * falloff), 260 + 110 * falloff);
    Game.dustBurst(v.x, v.gy, .3 + .1 * falloff, away * .5);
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
function shatter(x, y, dir, acid) {
  const cols = acid
    ? ['#e8f7c8', '#cfe79a', '#9ccb52', '#7fae38', '#5c8423']
    : ['#dfeef4', '#bfd7e0', '#519db8', '#478ca8', '#3a7492'];
  for (let i = 0; i < (acid ? 17 : 13); i += 1) {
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
  for (let i = 0; i < (acid ? 10 : 6); i += 1) {
    steam.push({
      x: x + rnd(-6, 6), y: y + rnd(-6, 4), vx: rnd(-40, 40), vy: rnd(-46, -14),
      life: rnd(.4, .8), max: .8, r: rnd(1.6, 3.2),
      c: acid ? '#c8e08c' : null,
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

/*  ── колба Уолтера ─────────────────────────────────────────────────────── */

const TAU2 = Math.PI * 2;

/*  Такты жеста. Отдельная функция, потому что по ним читают сразу двое:
 *  поза корпуса и точка, к которой IK тянет кисти. */
function flaskPhase(t) {
  if (t < F.reach) return { k: clamp(t / F.reach, 0, 1), stage: 0 };
  if (t < F.reach + F.raise) return { k: clamp((t - F.reach) / F.raise, 0, 1), stage: 1 };
  if (t < FLASK_RELEASE) return { k: clamp((t - F.reach - F.raise) / F.aim, 0, 1), stage: 2 };
  return { k: clamp((t - FLASK_RELEASE) / F.snap, 0, 1), stage: 3 };
}

function startFlask(c) {
  const f = c.caster;
  const v = c.victim;
  c.gy = f.gy;
  //  Целится в пол под ногами врага: колба бьётся о плиту, а не о тело —
  //  отсюда и радиус, и лужа, и дым.
  c.aimX = v.x + (v.vx || 0) * .10;
  c.proj = null;
  c.thrown = false;
  c.cloud = null;
  c.liq = { a: 0, v: 0 };
}

function launchFlask(c) {
  const f = c.caster;
  const R = f && f.rig;
  const hand = R && (R.wN || R.hN);
  const sx = hand ? hand.x : f.x + c.dir * 14;
  const sy = hand ? hand.y : f.gy - 140;
  const tx = c.aimX + rnd(-9, 9);
  const ty = c.gy - 5;
  const dx = tx - sx;
  const fly = clamp(Math.abs(dx) / 560, .24, .8) * rnd(.96, 1.04);
  return {
    x: sx, y: sy,
    vx: dx / fly,
    vy: (ty - sy) / fly - .5 * FLASK_G * fly,
    rot: rnd(-.3, .3),
    spin: c.dir * rnd(3.2, 4.6),     // медленно: жидкость внутри должна успевать
    t: 0,
  };
}

function flaskTick(c, dt) {
  const f = c.caster;

  /*  Костюм. Натягивается ровно в момент броска и остаётся до конца боя —
   *  поэтому следующий раз Уолтер кидает уже в нём, без «переодевания». */
  if (f && f.hp > 0) {
    // Костюм ползёт по телу мягко: разгон, ход, торможение у подбородка.
    const u = clamp((c.t - FLASK_RELEASE) / SUIT_RISE, 0, 1);
    f.suit = Math.max(f.suit || 0, u * u * (3 - 2 * u));
  }

  if (c.t < FLASK_GESTURE && f && f.hp > 0) {
    f.dir = c.dir;
    f.ctrl.noFace = true;
    f.ctrl.mx = 0; f.ctrl.run = false; f.ctrl.jump = false;
    f.ctrl.hop = false; f.ctrl.crouch = false; f.ctrl.punch = false;
    f.vx *= .45;
    if (interrupted(c) && c.t < FLASK_GESTURE * .9) { cancel(c); return 'cancel'; }
  }

  if (!c.thrown && c.t >= FLASK_RELEASE) {
    c.thrown = true;
    c.proj = launchFlask(c);
    Game.dustBurst(f ? f.x + c.dir * 8 : c.aimX, c.gy, .26, 0);
  }

  if (c.proj) {
    const p = c.proj;
    p.t += dt;
    p.vy += FLASK_G * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.spin * dt;

    /*  Жидкость внутри — не картинка. Поверхность в мировых координатах
     *  остаётся horizontal, поэтому в системе колбы она наклонена на -rot;
     *  пружина гасит качку, а резкий разворот её раскачивает. */
    if (c.liq) {
      let target = -p.rot;
      target = ((target + Math.PI) % TAU2 + TAU2) % TAU2 - Math.PI;
      c.liq.v += (target - c.liq.a) * 96 * dt;
      c.liq.v *= Math.max(0, 1 - 11 * dt);
      c.liq.a += c.liq.v * dt;
    }

    if (p.y >= (c.gy || Game.gy) - 3) { spill(c, p.x); return null; }
    if (p.x < Game.minX - 80 || p.x > Game.maxX + 80 || p.y < -60) { c.proj = null; return 'done'; }
  }

  if (c.cloud) return cloudTick(c, dt);
  return null;
}

/*  Разлив. Стекло вдребезги, кислота по плите, и облако: сначала вспухает
 *  за долю секунды, потом стоит и медленно поднимается, потом расходится. */
function spill(c, x) {
  c.proj = null;
  const gy = c.gy || Game.gy;
  const cl = c.cloud = {
    t: 0, x, gy, dens: 0, puffs: [], spawnT: 0, victims: [], burns: false, kind: 'gas',
  };
  for (let i = 0; i < 104; i += 1) cl.puffs.push(makePuff(x, gy, 1, i % 5 < 3));
  shatter(x, gy - 8, c.dir, true);
  // Пыли немного: серая взвесь поверх пара съедает его цвет, а сам пар уже
  // работает как вспышка.
  Game.dustBurst(x, gy, .22, 0);

  /*  Кого накрыло. У края облака ещё есть шанс выскочить — такой валится уже
   *  за дымом; в середине спасаться некуда, там скручивает на месте. */
  for (const w of Game.fighters) {
    if (!w || w === c.caster || w.hp <= 0 || w.hideBody || !w.rig) continue;
    if (Math.abs((w.gy ?? gy) - gy) > 60) continue;
    const d = Math.abs(w.x - x);
    if (d > GAS_R) continue;
    const edge = d > GAS_R * .52;
    cl.victims.push({
      f: w,
      type: edge ? 'leap' : 'kneel',
      at: rnd(.10, .58) + (edge ? rnd(0, .14) : 0),
      phase: 0, t: 0,
      dir: w.x >= x ? 1 : -1,
      dur: edge ? .46 : rnd(.64, .94),
    });
  }
}

/*  Клуб пара. Половина клубов — приземные: они держатся у плиты, поэтому дым
 *  стоит стеной, а не улетает облаком вверх. Остальные поднимаются медленно и
 *  упираются в свой потолок. */
function makePuff(x, gy, spread, ground) {
  const a = rnd(0, TAU2);
  const rad = Math.sqrt(Math.random());
  const px = x + Math.cos(a) * rad * GAS_R * .92 * spread;
  const py = ground ? gy - rnd(3, 48) : gy - 12 - Math.pow(Math.random(), 1.7) * 158 * spread;
  // Приземные клубы мельче: у самой плиты пар плотнее и рванее.
  const art = ground ? (Math.random() < .6 ? 24 : 30) : (Math.random() < .55 ? 34 : 42);
  return {
    x: px, y: py,
    art, v: (Math.random() * 3) | 0,
    vx: rnd(-9, 9), vy: ground ? rnd(-3, -.5) : rnd(-7, -2.2),
    ph: rnd(0, TAU2), sp: rnd(.55, 1.5),
    a: rnd(.5, 1), ground: !!ground,
  };
}

/*  Клуб пара — маленький пиксельный спрайт, нарисованный один раз: плотное
 *  ядро, рваная кромка и дырки внутри. В слой он кладётся 1:1 (пиксель
 *  спрайта = пиксель слоя = 2×2 пикселя экрана), поэтому дым остаётся
 *  пиксельным, а не превращается в набор гладких кругов. */
const puffCache = new Map();
function puffCells(size, variant, put) {
  const R = size / 2;
  const noise = (x, y) => {
    const n = Math.sin((x * 12.9898 + y * 78.233 + variant * 37.719) * 1.7) * 43758.5453;
    return n - Math.floor(n);
  };
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x + .5 - R) / R, ny = (y + .5 - R) / R;
      const d = Math.sqrt(nx * nx + ny * ny);
      if (d > 1) continue;
      // кромка гуляет по шуму: у клуба нет ровной окружности
      const edge = .74 + noise(Math.round(x / 2) * 2, Math.round(y / 2) * 2) * .26;
      if (d > edge) continue;
      if (d < .6 && noise(x + 41, y + 23) > .966) continue;   // дырки
      put(x, y, 1 - (y + .5) / size);
    }
  }
}
function puffArt(size, variant) {
  const key = 'a' + size + ':' + variant;
  let cv = puffCache.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = size; cv.height = size;
  const g = cv.getContext('2d');
  puffCells(size, variant, (x, y, up) => {
    g.fillStyle = up > .6 ? '#e6efc0' : up > .32 ? '#cddca6' : '#b0c288';
    g.fillRect(x, y, 1, 1);
  });
  puffCache.set(key, cv);
  return cv;
}
/*  Та же форма, но чёрным: по ней тело под дымом уходит в силуэт. */
function puffMaskArt(size, variant) {
  const key = 'm' + size + ':' + variant;
  let cv = puffCache.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = size; cv.height = size;
  const g = cv.getContext('2d');
  puffCells(size, variant, (x, y) => { g.fillStyle = '#080d0b'; g.fillRect(x, y, 1, 1); });
  puffCache.set(key, cv);
  return cv;
}
/*  Полуширина клуба в юнитах мира: спрайт size пикселей шириной ложится ровно
 *  в size пикселей слоя. */
const puffHalf = (p, late) => p.art * (1 + .2 * late);

function cloudTick(c, dt) {
  const cl = c.cloud;
  cl.t += dt;
  const t = cl.t;
  /*  Плотность: вспухает за 0.16 с, стоит, последние GAS_FADE секунд тает. */
  cl.dens = clamp(t / .16, 0, 1) * (1 - clamp((t - (GAS_DUR - GAS_FADE)) / GAS_FADE, 0, 1));

  for (const p of cl.puffs) {
    p.x += (p.vx + Math.sin(t * p.sp + p.ph) * 8) * dt;
    p.y += p.vy * dt;
    const ceil = cl.gy - (p.ground ? 92 : 196);
    if (p.y < ceil) { p.y = ceil; p.vy = 0; }
  }
  // клубы поддувают снизу, пока облако живо
  cl.spawnT -= dt;
  if (cl.spawnT <= 0 && cl.puffs.length < 200 && t < GAS_DUR - GAS_FADE * .55) {
    cl.spawnT = .026;
    const p = makePuff(cl.x, cl.gy, .8, Math.random() < .5);
    p.y = p.ground ? cl.gy - rnd(2, 24) : cl.gy - rnd(6, 40);
    cl.puffs.push(p);
  }

  for (const r of cl.victims) react(r, cl, dt);

  /*  Ожоги — в тот момент, когда дым пошёл на убыль: пока видно, кто там
   *  лежал. Дальше они держатся на теле ещё долго. */
  if (!cl.burns && t > GAS_DUR - GAS_FADE - .2) {
    cl.burns = true;
    for (const r of cl.victims) acidBurns(r.f);
  }
  if (t >= GAS_DUR) return 'done';
  return null;
}

function react(r, cl, dt) {
  const f = r.f;
  if (!f || f.hp <= 0) return;

  if (r.phase === 0) {
    if (cl.t < r.at) return;
    if (!['idle', 'run', 'guard', 'guard_recoil', 'hit'].includes(f.state)) return;
    r.phase = 1; r.t = 0;
    if (f.state === 'guard' || f.state === 'guard_recoil') { f.state = 'idle'; f.st = 0; }
    if (r.type === 'kneel') {
      f.gas = { type: 'kneel', t: 0, dur: r.dur };
      f.vx = 0;
    } else {
      f.gas = { type: 'leap', t: 0, dur: r.dur };
      f.vx = r.dir * 165;
      if (f.startJump) f.startJump();
      Game.dustBurst(f.x - r.dir * 6, f.gy, .3, 0);
    }
    return;
  }

  if (r.phase !== 1) return;
  r.t += dt;
  if (f.gas) f.gas.t = r.t;

  if (r.type === 'kneel') {
    f.vx = 0;
    if (r.t >= r.dur) faint(f, r);
  } else {
    f.vx = r.dir * 165 * clamp(1 - r.t / .5, 0, 1);
    if ((f.y <= .5 && r.t > .2) || r.t > .9) faint(f, r);
  }
}

/*  «Потерять сознание»: тело падает и не встаёт. Движок держит его на полу
 *  вдвое-втрое дольше обычного нокдауна, а над головой крутятся звёздочки —
 *  это ровно тот же признак, что и у тяжёлого нокдауна. */
function faint(f, r) {
  r.phase = 2;
  f.gas = null;
  f.breakChoke(); f.breakAssist();
  const leap = r.type === 'leap';
  f.toRagdoll(r.dir * (leap ? 120 : 70), leap ? 60 : 30);
  if (f.rag) f.rag.stunScale = leap ? 2.1 : 2.6;
}

/*  Ожоги. Садятся не туда, куда плеснуло, а в случайные места корпуса, рук и
 *  головы: пары едят ткань там, где достали. */
function acidBurns(f) {
  if (!f || f.hp <= 0 || !f.rig) return;
  const R = f.rig;
  const n = 2 + (Math.random() < .5 ? 1 : 0);
  for (let i = 0; i < n; i += 1) {
    const pick = Math.random();
    let x = R.neck.x, y = (R.neck.y + R.pel.y) * .5;
    if (pick > .82) {
      x = R.head.x; y = R.head.y - 3;
    } else if (pick > .52) {
      const s = Math.random() < .5 ? 'N' : 'F';
      x = (R.sh.x + R['e' + s].x) * .5; y = (R.sh.y + R['e' + s].y) * .5;
    } else if (pick > .3) {
      const s = Math.random() < .5 ? 'N' : 'F';
      x = R['k' + s].x; y = R['k' + s].y;
    }
    f.addBurn(x + rnd(-7, 7), y + rnd(-9, 9), 13);
  }
}

/*  ── колба: рисунок ─────────────────────────────────────────────────────── */

/*  Полуширина колбы по строке: узкое горло, раструб, конус к плоскому дну.
 *  Всё в пикселях спрайта, центр — x = 0. */
function flaskHalf(y) {
  if (y <= -14) return 3.0;                        // губа
  if (y <= -11) return 1.8;                        // горло
  if (y <= -6) return 1.8 + (y + 11) / 5 * 1.5;    // раструб
  return 3.3 + (y + 6) / 19 * 4.6;                 // конус к дну
}
const FLASK_T = -14, FLASK_B = 17;      // верх и низ спрайта по y
const FLASK_W = 24, FLASK_H = 38;       // холст с запасом под обводку
const FLASK_OX = 12, FLASK_OY = 16;     // сдвиг сетки в холсте

const flaskInside = (rx, ry) => ry >= FLASK_T && ry <= FLASK_B && Math.abs(rx) <= Math.round(flaskHalf(ry)) - 1;

let flaskGlassCv = null;
function flaskGlass() {
  if (flaskGlassCv) return flaskGlassCv;
  const cv = document.createElement('canvas');
  cv.width = FLASK_W; cv.height = FLASK_H;
  const g = cv.getContext('2d');
  const put = (rx, ry, c) => { g.fillStyle = c; g.fillRect(rx + FLASK_OX, ry + FLASK_OY, 1, 1); };
  for (let ry = FLASK_T; ry <= FLASK_B; ry += 1) {
    const hw = Math.round(flaskHalf(ry));
    for (let rx = -hw - 1; rx <= hw + 1; rx += 1) {
      const hwr = Math.round(flaskHalf(ry));
      const inside = ry >= FLASK_T && ry <= FLASK_B && Math.abs(rx) <= hwr;
      if (!inside) {
        // обводка: только там, где рядом есть стекло
        const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
          const ny = ry + dy, nx = rx + dx;
          return ny >= FLASK_T && ny <= FLASK_B && Math.abs(nx) <= Math.round(flaskHalf(ny));
        });
        if (near) put(rx, ry, '#16201a');
        continue;
      }
      const wall = Math.abs(rx) >= hwr - 1;
      if (ry === FLASK_T || ry === FLASK_B) put(rx, ry, '#2c3a31');
      else if (wall) put(rx, ry, rx < 0 ? '#f2fbf5' : '#c2d8cb');
      else put(rx, ry, 'rgba(230,248,240,0.16)');
    }
  }
  // блик по левой стенке конуса
  for (let ry = -4; ry <= 10; ry += 1) {
    const hw = Math.round(flaskHalf(ry));
    put(-hw + 1, ry, 'rgba(255,255,255,0.42)');
  }
  for (let ry = -14; ry <= -11; ry += 1) put(-1, ry, 'rgba(255,255,255,0.5)');
  flaskGlassCv = cv;
  return cv;
}

let flaskBodyCv = null, flaskBodyG = null;
function flaskBody() {
  if (!flaskBodyCv) {
    flaskBodyCv = document.createElement('canvas');
    flaskBodyCv.width = FLASK_W; flaskBodyCv.height = FLASK_H;
    flaskBodyG = flaskBodyCv.getContext('2d');
    flaskBodyG.imageSmoothingEnabled = false;
  }
  return flaskBodyG;
}

/*  Колба целиком: жидкость → стекло. Жидкость считается по строкам и
 *  наклонена на «качку» — в холсте она честно плещется, а не перекрашивается
 *  готовым спрайтом. */
function drawFlask(g, x, y, rot, slosh, frac, time) {
  const q = flaskBody();
  q.setTransform(1, 0, 0, 1, 0, 0);
  q.clearRect(0, 0, FLASK_W, FLASK_H);
  const surf = FLASK_B - 3 - (FLASK_B - FLASK_T - 4) * frac;
  const tan = Math.tan(clamp(slosh, -.7, .7));
  for (let ry = FLASK_T; ry <= FLASK_B; ry += 1) {
    for (let rx = -14; rx <= 14; rx += 1) {
      if (!flaskInside(rx, ry)) continue;
      const line = surf + tan * rx;
      if (ry <= line) continue;
      const depth = ry - line;
      let c = '#7fb733';
      if (depth < 1.2) c = '#dcf58f';
      else if (depth < 3) c = '#a5d94c';
      else if (depth > 16) c = '#4f7a1c';
      q.fillStyle = c;
      q.fillRect(rx + FLASK_OX, ry + FLASK_OY, 1, 1);
      // пузырьки: детерминированный «шум» по времени и координате
      const b = Math.sin(rx * 12.9 + ry * 7.3 + Math.floor(time * 9) * 2.1);
      if (b > .93 && depth > 1.5 && depth < 13) {
        q.fillStyle = '#eaffb0';
        q.fillRect(rx + FLASK_OX, ry + FLASK_OY, 1, 1);
      }
    }
  }
  q.drawImage(flaskGlass(), 0, 0);
  g.save();
  g.imageSmoothingEnabled = false;
  g.translate(Math.round(x), Math.round(y));
  g.rotate(rot);
  g.drawImage(flaskBodyCv, -FLASK_OX - .5, -FLASK_OY - .5);
  g.restore();
}

/*  Колба в руке: видна с того момента, как её вытащили, и до броска. */
function drawHeldFlask(g, c) {
  if (c.proj || c.thrown || c.t < F.reach * .8 || c.t > FLASK_GESTURE + .06) return;
  const f = c.caster;
  const R = f && f.rig;
  const hand = R && (R.wN || R.hN);
  if (!hand) return;
  const { k, stage } = flaskPhase(c.t);
  const sway = stage === 2 ? Math.sin(c.t * 6.5) * .06 : 0;
  const rot = stage === 3 ? mix(-.3, 1.2, Math.pow(k, .6)) : -.32 + sway;
  // колбу держат за горло: центр спрайта уходит вниз от кисти
  drawFlask(g, hand.x + c.dir * 3, hand.y + 12, rot + sway, sway * 2, .52, c.t);
}

function drawFlyingFlask(g, c) {
  const p = c.proj;
  if (!p) return;
  drawFlask(g, p.x, p.y, p.rot, (c.liq && c.liq.a) || 0, .5, p.t);
}

/*  Лужа кислоты на плите: разливается за полсекунды, лежит, пока стоит дым,
 *  и уходит вместе с ним. Рисуется под телами. */
function drawAcidPool(g, cl) {
  const u = clamp(cl.t / .42, 0, 1);
  const w = GAS_R * 1.04 * easeOut(u);
  const a = clamp(cl.dens * 1.3, 0, 1);
  if (w < 2 || a <= 0) return;
  const gy = Math.round(cl.gy);
  const x = Math.round(cl.x);
  g.globalAlpha = a;
  // лужа: полосы разной ширины, край рваный, по верху — блик
  g.fillStyle = '#3c5414';
  g.fillRect(x - Math.round(w * 1.02), gy + 7, Math.round(w * 2.04), 2);
  g.fillRect(x - Math.round(w * .78), gy + 9, Math.round(w * 1.56), 2);
  g.fillStyle = '#4f6d19';
  g.fillRect(x - Math.round(w), gy + 3, Math.round(w * 2), 5);
  g.fillRect(x - Math.round(w * .86), gy + 2, Math.round(w * 1.72), 7);
  g.fillStyle = '#6d9526';
  g.fillRect(x - Math.round(w * .96), gy + 1, Math.round(w * 1.92), 4);
  g.fillStyle = '#8fbd35';
  g.fillRect(x - Math.round(w * .7), gy + 1, Math.round(w * 1.4), 2);
  g.fillStyle = '#c3e86a';
  g.fillRect(x - Math.round(w * .38), gy, Math.round(w * .56), 1);
  g.fillRect(x + Math.round(w * .1), gy + 1, 5, 1);
  g.fillRect(x - Math.round(w * .62), gy + 2, 3, 1);
  // пузыри на поверхности
  g.fillStyle = '#e6ff9a';
  const bub = (i, n) => (Math.sin(cl.t * 1.6 + i * 2.1) * .5 + .5) * n;
  for (let i = 0; i < 4; i += 1) {
    const bx = x - Math.round(w * .5) + Math.round(bub(i, w));
    g.fillRect(bx, gy + 1 + (i % 2), 2, 1);
  }
  g.globalAlpha = 1;
}

/*  Дым рисуется в два прохода. Основная масса — под телами: боец стоит в пару,
 *  и его тёмный силуэт читается на светлом. Поверх тел идёт только дымка, те
 *  самые клубы в четверть силы, — она и делает «сквозь дым». */
function drawCloud(g, c, front) {
  const cl = c.cloud;
  if (!cl || cl.dens <= .01) return;
  const late = clamp((cl.t - (GAS_DUR - GAS_FADE)) / GAS_FADE, 0, 1);
  const veil = front ? .34 : .9;
  if (!front) drawAcidPool(g, cl);
  g.imageSmoothingEnabled = false;
  const puffs = cl.puffs.slice().sort((a, b) => b.y - a.y);
  /*  Клубы идут снизу вверх (дальние первыми), каждый — готовый спрайт с
   *  рваной кромкой. Плотность набирается перекрытием, поэтому дым живой:
   *  края дырявые, в середине масса. */
  for (const p of puffs) {
    const a = p.a * cl.dens * veil;
    if (a <= .01) continue;
    const half = puffHalf(p, late);
    const art = puffArt(p.art, p.v);
    g.globalAlpha = clamp(a * .58, 0, 1);
    g.drawImage(art, Math.round(p.x - half), Math.round(p.y - half), Math.round(half * 2), Math.round(half * 2));
  }
  g.globalAlpha = 1;
}

/*  Маска силуэта. Считается по тем же клубам, что и сам дым, поэтому силуэт
 *  получается ровно там, где пар плотный, — и частично, если боец только
 *  наполовину за дымом. */
const MASK_SCALE = .5;
let gasMaskCv = null;
export function prepareGasMask() {
  if (!gasMaskCv) gasMaskCv = document.createElement('canvas');
  const w = Math.max(1, Math.ceil(Game.W * MASK_SCALE));
  const h = Math.max(1, Math.ceil(Game.H * MASK_SCALE));
  if (gasMaskCv.width !== w || gasMaskCv.height !== h) { gasMaskCv.width = w; gasMaskCv.height = h; }
  const q = gasMaskCv.getContext('2d');
  q.setTransform(1, 0, 0, 1, 0, 0);
  q.clearRect(0, 0, w, h);
  q.setTransform(MASK_SCALE, 0, 0, MASK_SCALE, 0, 0);
  q.imageSmoothingEnabled = false;
  q.globalCompositeOperation = 'lighter';
  q.fillStyle = '#080d0b';
  let any = false;
  for (const c of Game.abilities || []) {
    if (c.id !== 'flask' || !c.cloud) continue;
    const cl = c.cloud;
    any = true;
    const late = clamp((cl.t - (GAS_DUR - GAS_FADE)) / GAS_FADE, 0, 1);
    for (const p of cl.puffs) {
      const a = clamp(p.a * .42 * cl.dens, 0, 1);
      if (a <= .01) continue;
      const half = puffHalf(p, late);
      q.globalAlpha = a;
      q.drawImage(puffMaskArt(p.art, p.v),
        Math.round(p.x - half), Math.round(p.y - half), Math.round(half * 2), Math.round(half * 2));
    }
  }
  q.globalAlpha = 1;
  q.globalCompositeOperation = 'source-over';
  return any ? gasMaskCv : null;
}

/*  Затемнение тела по маске дыма. Вызывается из game.ts сразу после того,
 *  как боец нарисован в свой слой: пиксели под паром уходят в силуэт. */
export function gasTint(q) {
  if (!gasMaskCv) return;
  q.save();
  q.setTransform(1, 0, 0, 1, 0, 0);
  q.globalCompositeOperation = 'source-atop';
  // силуэт не в ноль: под краем дыма тело ещё читается формой
  q.globalAlpha = .58;
  q.imageSmoothingEnabled = true;
  q.drawImage(gasMaskCv, 0, 0, q.canvas.width, q.canvas.height);
  q.restore();
}

/*  Поза «скрутило». Сначала силуэт хватается за горло и оседает на колени,
 *  потом движок роняет тело — поэтому вторая половина реакции уже его. */
export function gasBusy(f) { return !!(f && f.gas); }

export function gasPose(f) {
  const gs = f.gas;
  if (!gs || gs.type !== 'kneel') return null;
  if (!['idle', 'run', 'guard', 'guard_recoil'].includes(f.state)) return null;
  const u = clamp(gs.t / gs.dur, 0, 1);
  // первые 40 % — судорога в груди, дальше оседание
  const clench = clamp(u / .4, 0, 1);
  const drop = easeOut(clamp((u - .22) / .78, 0, 1));
  const shiver = Math.sin(f.t * 27) * (1 - drop) * 1.6;
  // Оседание: таз падает почти до пяток, спина остаётся почти прямой, голова
  // клюёт вниз. Ноги под телом — если увести стопы назад, поза читается как
  // растянутый выпад, а не как «осел на колени».
  return {
    px: 0,
    H: 84 - 40 * drop + shiver * .3,
    tl: 9 + 4 * clench + 13 * drop + shiver * .5,
    hd: 3 + 3 * clench + 21 * drop,
    a1: 40 + 30 * clench, e1: 110, c1: 1,
    a2: 15 + 34 * clench, e2: 136, c2: 1,
    f1x: 24 + 4 * drop, f1h: 0, fa1: 0,
    f2x: -22 - 4 * drop, f2h: 0, fa2: 0,
    mo: .15, ey: 0,
    gx: 55, gy: 16, bt: 162, bg: 1,
  };
}

export function gasAim(f, R) {
  const gs = f.gas;
  if (!gs || gs.type !== 'kneel' || !R) return null;
  if (!['idle', 'run', 'guard', 'guard_recoil'].includes(f.state)) return null;
  const u = clamp(gs.t / gs.dur, 0, 1);
  const close = easeOut(clamp(u / .3, 0, 1));
  const d = f.dir || 1;
  const twitch = Math.sin(f.t * 31) * 1.1;
  // обе кисти к горлу, вторая чуть выше — как хватаются за воротник
  return {
    N: { x: R.neck.x + d * (8 - 6 * close) + twitch, y: R.neck.y + (26 - 18 * close), up: false, bend: .5 },
    F: { x: R.neck.x - d * (4 - 2 * close) - twitch, y: R.neck.y + (32 - 22 * close), up: false, bend: .5 },
  };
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
        : c.id === 'flask' ? flaskTick(c, dt) : mugTick(c, dt);
      if (res === 'cancel') { list.splice(i, 1); continue; }
      if (res === 'done' || c.t > 30) { list.splice(i, 1); continue; }
    }
  }
  // Костюм сползает обратно, когда колба отработала: кромка едет вниз, и он
  // возвращается в свою обычную одежду, а не остаётся в химзе навсегда.
  for (const f of Game.fighters) {
    if (!f || !(f.suit > 0)) continue;
    const busy = (Game.abilities || []).some(c => c.id === 'flask' && c.caster === f);
    if (!busy) f.suit = Math.max(0, f.suit - dt / .5);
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
    g.fillStyle = s.c || '#dfe7ea';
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
  const gas = list.filter(c => c.id === 'flask' && c.cloud);
  // маска силуэта нужна бойцам, которые рисуются после этого прохода
  prepareGasMask();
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
    // лужа кислоты и основная масса дыма — под телами
    for (const c of gas) drawCloud(q, c, false);
    // рука с кружкой, заведённая за спину, живёт за телом
    for (const c of mugs) drawHeldMug(q, c, true);
    drawShards(q);
    drawSteam(q);
  });
}

/*  Передний проход — всё, что должно быть поверх тел: кружка в полёте, пар и
 *  осколки. Диван сюда не попадает: он всегда лежит под ногами. */
export function drawAbilitiesFront(g) {
  const list = Game.abilities || [];
  const mugs = list.filter(c => c.id === 'mug');
  const flasks = list.filter(c => c.id === 'flask');
  const gas = flasks.filter(c => c.cloud);
  const flying = mugs.some(c => c.proj) || flasks.some(c => c.proj);
  const held = mugs.some(c => !c.proj && !c.thrown && !mugBehindBody(c)) || flasks.length > 0;
  if (!flying && !held && !gas.length && !shards.length && !steam.length) return;
  paintLayer(g, q => {
    drawSteam(q);
    for (const c of mugs) { drawHeldMug(q, c, false); drawMug(q, c); }
    for (const c of flasks) { drawHeldFlask(q, c); drawFlyingFlask(q, c); }
    drawShards(q);
    // поверх тел — только дымка, сквозь неё и видны силуэты
    for (const c of gas) drawCloud(q, c, true);
  });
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

  /*  Колба: четыре такта. Начинается с мягкого наклона к карману на груди —
   *  от любой текущей позы это читается как продолжение движения, а не как
   *  рывок в новую стойку. Дальше он распрямляется, отводит вес на заднюю ногу
   *  и целится заметно дольше, чем Джейн: это и есть его цена за радиус. */
  if (c.id === 'flask') {
    if (c.t > FLASK_GESTURE + .14) return null;
    const { k, stage } = flaskPhase(c.t);
    const pocket = stage === 0 ? easeOut(k) : stage === 1 ? 1 - easeOut(k) : 0;
    const rise = stage === 1 ? easeOut(k) : stage >= 2 ? 1 : 0;
    const aimHold = stage === 2 ? easeOut(Math.min(1, k * 3)) : 0;
    const shot = stage === 3 ? Math.pow(k, .55) : 0;
    const breath = stage === 2 ? Math.sin(c.t * 3.1) : 0;
    return {
      px: 0,
      H: 84 - 5 * pocket - 1 * aimHold - 2 * shot,
      tl: 9 + 7 * pocket - 3 * aimHold + 13 * shot + breath * .5,
      hd: 3 + 6 * pocket - 2 * aimHold + 8 * shot,
      a1: 40 + 8 * pocket - 4 * rise, e1: 115, c1: 1,
      a2: 15 + 6 * pocket + 4 * aimHold, e2: 140, c2: 1,
      f1x: 24 + 3 * pocket + 6 * aimHold + 4 * shot, f1h: 0, fa1: 0,
      f2x: -22 - 2 * pocket - 8 * aimHold, f2h: 0, fa2: 0,
      mo: .2, ey: 0,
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

  /*  Колба. Бросающая рука (N): карман на груди → заведена за плечо → вперёд.
   *  Вторая (F) держит цель на враге, на броске уходит к груди. */
  if (c.id === 'flask') {
    if (c.t > FLASK_GESTURE) return null;
    const { k, stage } = flaskPhase(c.t);
    const pocketP = { x: R.sh.x + d * 15, y: R.sh.y + 34 };
    const cockP = { x: R.sh.x - d * 27, y: R.sh.y + 2 };
    const shotP = { x: R.sh.x + d * 52, y: R.sh.y - 6 };
    const aimP = { x: R.sh.x + d * 60, y: R.sh.y + 12 };
    const tuckP = { x: R.sh.x + d * 24, y: R.sh.y + 30 };
    let hand;
    if (stage === 0) hand = { x: mix(R.sh.x + d * 10, pocketP.x, k), y: mix(R.sh.y + 16, pocketP.y, k) };
    else if (stage === 1) hand = { x: mix(pocketP.x, cockP.x, easeOut(k)), y: mix(pocketP.y, cockP.y, easeOut(k)) };
    else if (stage === 2) {
      // долгий прицел: кисть чуть отводится назад и дышит
      const b = Math.sin(c.t * 3.1) * 1.4;
      hand = { x: cockP.x - d * 6 * k, y: cockP.y - 4 * k + b };
    } else hand = { x: mix(cockP.x - d * 6, shotP.x, k), y: mix(cockP.y - 4, shotP.y, k) };

    let aim;
    if (stage <= 1) aim = { x: mix(R.sh.x + d * 10, aimP.x, .6 * (stage === 0 ? k : 1)), y: mix(R.sh.y + 30, aimP.y, .6 * (stage === 0 ? k : 1)) };
    else if (stage === 2) aim = aimP;
    else aim = { x: mix(aimP.x, tuckP.x, k), y: mix(aimP.y, tuckP.y, k) };

    return {
      N: { x: hand.x, y: hand.y, up: false, bend: stage === 2 ? .55 : .4 },
      F: { x: aim.x, y: aim.y, up: false, bend: stage === 2 ? .1 : .5 },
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
