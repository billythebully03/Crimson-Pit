// @ts-nocheck
/*  Класс «Летуны» — полёт Хоумлендера.
 *
 *  Всё, что связано с воздухом, живёт здесь: взлёт с толчком и пылью,
 *  крейсерский полёт, парение, отвесное пике, удар о землю с разлётом тел,
 *  захват за шею с переноской, лазер из глаз и воздушная реакция на удар.
 *
 *  Ядро (engine.ts) отдаёт нам три крючка: тик в начале Fighter.update,
 *  case в машине состояний и позу для текущего режима. Поэтому физика
 *  полёта не размазана по монолиту, а состояние бойца остаётся обычным
 *  для всего остального кода (canBeHit, рендер, кровь, раны).
 */
import { Game } from './world';

/* ------------------------------------------------------------------ числа */
const F = {
  maxAlt: 340,           // выше верхней кромки арены не поднимаемся
  cruiseAlt: 132,        // высота скоростного прохода
  laserAlt: 96,          // зависание перед лучом
  ramAlt: 44,            // высота прохода «сквозь толпу»
  gAccel: 4200,          // разгон до полной скорости за ~0.3 с
  maxSpeed: 1250,        // вилтрумская скорость: арена проскакивается за ~0.7 с
  takeoffGather: .22,    // присед перед толчком
  takeoffPush: 900,
  takeoffFwd: 520,       // взлёт не вверх, а вперёд-вверх
  diveSpeed: 1700,
  slamRadius: 230,
  slamDamage: 18,
  slamPush: 760,
  laserDps: 30,
  laserCharge: .4,
  laserDur: 1.15,
  laserCdMin: 8,
  laserCdMax: 12,
  cutHold: 1,
  cutDur: .62,
  flightCdMin: 15,       // после полёта — не меньше пятнадцати секунд
  flightCdMax: 19,
  grabReach: 96,
  ramReach: 78,
  ramDamage: 18,
  ramPush: 900,
  cruiseDur: .95,        // длительность скоростного прохода
  ramDur: 1.05,
  brakeDur: .55,         // торможение перед лазером
  carryDur: .85,
  throwSpeed: 520,
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const ease = t => t * t * (3 - 2 * t);
const approach = (cur, goal, rate, dt) => {
  const d = goal - cur, step = rate * (dt || 0);
  return Math.abs(d) <= step ? goal : cur + Math.sign(d) * step;
};

/* Позы полёта: те же поля, что у поз в ядре (см. POSES/FK). */
const D = { px: 0, H: 84, tl: 9, hd: 3, a1: 40, e1: 115, c1: 1, a2: 15, e2: 140, c2: 1, f1x: 24, f1h: 0, fa1: 0, f2x: -22, f2h: 0, fa2: 0, mo: 0, ey: 0, gx: 55, gy: 16, bt: 162, bg: 1 };
const P = o => Object.assign({}, D, o);

const FLIGHT_STATES = ['fly_start', 'fly_climb', 'fly_cruise', 'fly_hover', 'fly_laser',
  'fly_dive', 'fly_slam', 'fly_grab', 'fly_carry', 'fly_hit', 'fly_land', 'fly_carried'];

/* ------------------------------------------------------------------ данные */
export function resetFlight(f) {
  f.flight = {
    mode: 'idle',
    t: 0,
    cd: rnd(1.2, 2.6),
    launched: false,
    beam: null,
    eye: 0,
    target: null,
    victim: null,
    laserCd: rnd(2.5, 4.5),
    hold: 0,
    heldOn: null,
    grabbed: false,
    ramHits: null,
    thrust: 0,
  };
  f.flyPoseNow = null;
}

function fl(f) {
  if (!f.flight) resetFlight(f);
  return f.flight;
}

function setMode(f, mode) {
  const s = fl(f);
  s.mode = mode;
  s.t = 0;
  s.launched = false;
  if (mode !== 'laser') { s.beam = null; s.eye = mode === 'idle' ? 0 : s.eye; }
  f.state = 'fly_' + mode;
  f.st = 0;
  if (mode === 'idle') {
    f.flyPoseNow = null;
    s.beam = null;
    s.eye = 0;
  }
}

function endFlight(f) {
  const s = fl(f);
  s.mode = 'idle';
  s.beam = null;
  s.eye = 0;
  s.victim = null;
  s.heldOn = null;
  s.cd = rnd(F.flightCdMin, F.flightCdMax);
  f.flyPoseNow = null;
}

function aliveOpponents(f, all) {
  return (all || Game.fighters).filter(o => o !== f && o.hp > 0 &&
    !(o.state === 'fly_carried') && (!f.friends || !f.friends.has(o)));
}

function pickTarget(f, all) {
  const list = aliveOpponents(f, all);
  if (!list.length) return null;
  return list.reduce((a, b) => Math.abs(a.x - f.x) <= Math.abs(b.x - f.x) ? a : b);
}

/* ------------------------------------------------------------------ эффекты */
function dustBurst(f, strength, bias = 0) {
  if (f.fx) f.fx.landing(f.x, f.gy, strength);
  Game.dustBurst(f.x, f.gy, strength, bias);
}

/* ------------------------------------------------------------------ полёт */
function startTakeoff(f, opp) {
  if (f.chokeTarget || f.chokedBy || f.hp <= 0) return false;
  if (!f.rig) return false;
  const s = fl(f);
  s.target = opp || null;
  s.grabbed = false;
  s.ramHits = null;
  // разгоняемся в ту сторону, где больше места: проход должен быть длинным
  const roomMid = (f.minX + f.maxX) / 2;
  if (opp && Math.abs(opp.x - f.x) > 180) f.dir = opp.x >= f.x ? 1 : -1;
  else f.dir = f.x < roomMid ? 1 : -1;
  s.beam = null;
  s.eye = 0;
  f.vx *= .25;
  f.flyPoseNow = () => flightPose(f);
  setMode(f, 'start');
  return true;
}

export function isFlying(f) {
  return !!f.flight && f.flight.mode !== 'idle';
}

/* Тик до машины состояний: перезарядки и выход из полёта, если бойца выбили. */
export function flightTick(f, dt, opp, all) {
  if (f.skin !== 'homelander') return;
  const s = fl(f);
  if (s.laserCd > 0) s.laserCd -= dt;
  if (s.cd > 0) s.cd -= dt;
  if (s.mode === 'idle') return;
  const st = f.state;
  if (f.hp <= 0) { dropOut(f); return; }
  if (st === 'ragdoll' || st === 'stagger_fall' || st === 'push_stagger' || st === 'getup' || st === 'spawn') {
    dropOut(f);
    return;
  }
  // попадание в воздухе — это не падение, а воздушная реакция: он гасит
  // импульс, чуть проседает и возвращается в полёт
  if (st === 'hit' || st === 'run_hit_stop' || st === 'dizzy') setMode(f, 'hit');
}

function dropOut(f) {
  const s = fl(f);
  const wasHigh = f.y > 38;
  const carrying = s.victim;
  endFlight(f);
  if (carrying && carrying.state === 'fly_carried') releaseVictim(f, carrying, false);
  if (f.hp > 0 && f.state !== 'ragdoll') {
    if (wasHigh) { f.y = 0; f.toRagdoll(f.vx * .4, 90); }
    else f.y = 0;
  }
}

/* ИИ: на земле отдаём управление обычному бою, в воздухе ведём сами. */
export function updateFlyerAI(f, dt, opp, all) {
  if (f.skin !== 'homelander' || f.hp <= 0) return false;
  const s = fl(f);
  if (s.mode !== 'idle') {
    const c = f.ctrl;
    c.mx = 0; c.punch = false; c.run = false; c.jump = false; c.hop = false;
    c.noFace = true; c.crouch = false;
    return true;
  }
  if (s.cd <= 0 && opp && opp.hp > 0 && f.state === 'idle' && !f.chokeTarget) {
    if (startTakeoff(f, opp)) return true;
  }
  return false;
}

/* Края арены: разворот на полной скорости. */
function edges(f) {
  if (f.x <= f.minX + 24 && f.dir < 0) f.dir = 1;
  else if (f.x >= f.maxX - 24 && f.dir > 0) f.dir = -1;
}

/* Воздушный след: короткие клубы за спиной, их тянет за полётом. */
function trail(f, dt) {
  const s = fl(f);
  s.thrust = (s.thrust || 0) + dt;
  if (s.thrust < .045) return;
  s.thrust = 0;
  if (!f.fx || Math.abs(f.vx) < 620) return;
  f.fx.smoke(f.x - f.dir * rnd(18, 34), f.gy - f.y - rnd(28, 118),
    -f.dir * rnd(30, 90), rnd(-14, 14), rnd(2, 5), rnd(7, 16), rnd(.16, .3), .18, 1);
}

/* Проход сквозь толпу: всех, кто оказался на линии, сносит с ног. */
function ram(f, list, dt) {
  const s = fl(f);
  if (!s.ramHits) s.ramHits = new Set();
  for (const o of list) {
    if (o === f || o.hp <= 0 || o.state === 'fly_carried') continue;
    if (s.ramHits.has(o) || o.y > 46) continue;
    const dx = o.x - f.x;
    if (Math.abs(dx) > F.ramReach) continue;
    s.ramHits.add(o);
    const side = Math.sign(dx) || f.dir;
    o.takeHit(f, {
      dmg: F.ramDamage, zone: 'torso', pw: 1, launch: true,
      lvx: f.dir * F.ramPush, lvy: 280 + Math.random() * 240,
      stun: .8, kb: F.ramPush * .45,
    }, { x: o.x - side * 12, y: f.gy - Math.min(f.y + 70, 150) });
    Game.dustBurst(o.x - side * 6, f.gy, .8, -f.dir);
    if (f.fx) f.fx.puff(o.x, f.gy - rnd(60, 120), 3, .6);
    Game.hs = Math.max(Game.hs, .055);
    f.vx *= .965;
  }
}

/* Машина состояний полёта (вызывается из case в ядре). */
export function flightState(f, dt, opp, all) {
  const s = fl(f);
  const y0 = f.y;
  s.t += dt;
  s.eye = Math.max(0, s.eye - dt * 2.5);
  const c = f.ctrl;
  c.mx = 0; c.punch = false; c.run = false; c.jump = false; c.hop = false;
  c.noFace = true; c.crouch = false;
  if (!s.target || s.target.hp <= 0) s.target = pickTarget(f, all);
  const target = s.target && s.target.hp > 0 ? s.target : null;
  const list = all || Game.fighters;

  switch (s.mode) {
    case 'start': {
      if (s.t < F.takeoffGather) {
        f.vx *= Math.exp(-dt * 11);
        f.y = Math.max(0, f.y - dt * 320);
        if (s.t > F.takeoffGather * .45 && f.fx && Math.random() < dt * 26) {
          f.fx.smoke(f.x + rnd(-22, 22), f.gy - rnd(0, 6), rnd(-60, 60), -rnd(10, 70),
            rnd(6, 12), rnd(12, 24), rnd(.3, .6), .4, 1);
        }
        break;
      }
      if (!s.launched) {
        s.launched = true;
        f.vy = F.takeoffPush;
        f.vx = f.dir * F.takeoffFwd;
        dustBurst(f, 1.15);
        Game.dustBurst(f.x - f.dir * 30, f.gy, .9, -f.dir);
        Game.hs = Math.max(Game.hs, .05);
        f.invT = Math.max(f.invT, .2);
      }
      f.vy = Math.max(160, f.vy - 2600 * dt);
      f.y = Math.min(F.maxAlt, f.y + f.vy * dt);
      f.vx = approach(f.vx, f.dir * F.maxSpeed * .9, F.gAccel, dt);
      if (f.y > F.cruiseAlt * .7) setMode(f, 'rise');
      break;
    }
    case 'rise': {
      // добираем эшелон и полную скорость — без «повисания» в воздухе
      f.vy = 0;
      f.y = approach(f.y, F.cruiseAlt, 820, dt);
      f.vx = approach(f.vx, f.dir * F.maxSpeed, F.gAccel, dt);
      edges(f);
      if (s.t > .16) setMode(f, 'cruise');
      break;
    }
    case 'cruise': {
      edges(f);
      f.y = approach(f.y, F.cruiseAlt + Math.sin(s.t * 3.1 + f.seed) * 5, 620, dt);
      f.vx = approach(f.vx, f.dir * F.maxSpeed, F.gAccel, dt);
      trail(f, dt);
      // на проходе подхватываем ближайшего: нырок, захват за шею, вынос
      if (!s.grabbed && target && target.y < 10) {
        const d = (target.x - f.x) * f.dir;
        if (d > -30 && d < 250) { setMode(f, 'grab'); break; }
      }
      if (s.t > F.cruiseDur) setMode(f, 'stoop');
      break;
    }
    case 'stoop': {
      // резкий спуск к толпе, на высоту удара
      f.vx = approach(f.vx, f.dir * F.maxSpeed, F.gAccel, dt);
      f.y = approach(f.y, F.ramAlt, 1700, dt);
      edges(f);
      if (f.y <= F.ramAlt + 6) { s.ramHits = new Set(); setMode(f, 'ram'); }
      break;
    }
    case 'ram': {
      edges(f);
      f.y = approach(f.y, F.ramAlt, 1800, dt);
      f.vx = approach(f.vx, f.dir * F.maxSpeed, F.gAccel, dt);
      trail(f, dt);
      ram(f, list, dt);
      if (s.t > F.ramDur) {
        if (s.laserCd <= 0 && list.some(o => o !== f && o.hp > 0)) {
          s.laserCd = rnd(F.laserCdMin, F.laserCdMax);
          setMode(f, 'brake');
        } else setMode(f, 'dive');
      }
      break;
    }
    case 'brake': {
      // мёртвая остановка в воздухе перед лазером
      f.vx = approach(f.vx, 0, 6000, dt);
      f.y = approach(f.y, F.laserAlt, 620, dt);
      if (s.t < dt * 1.6) {
        Game.dustBurst(f.x - f.dir * 46, f.gy - f.y, .45, f.dir);
        if (f.fx) f.fx.puff(f.x - f.dir * 30, f.gy - f.y - 60, 4, .55);
      }
      if (s.t > F.brakeDur) setMode(f, 'laser');
      break;
    }
    case 'laser': {
      f.vx = approach(f.vx, 0, 700, dt);
      f.y = approach(f.y, F.laserAlt + 14 + Math.sin(s.t * 1.7) * 4, 460, dt);
      if (target) f.dir = target.x >= f.x ? 1 : -1;
      if (s.t < F.laserCharge) {
        s.eye = ease(clamp(s.t / F.laserCharge, 0, 1));
        break;
      }
      s.eye = 1;
      const lt = s.t - F.laserCharge;
      aimAndBurn(f, dt, all, lt);
      if (lt > F.laserDur) setMode(f, 'dive');
      break;
    }
    case 'grab': {
      if (!target) { s.grabbed = true; setMode(f, 'cruise'); break; }
      const dir = target.x >= f.x ? 1 : -1;
      f.dir = dir;
      f.vx = approach(f.vx, dir * F.maxSpeed * .8, 4800, dt);
      f.y = approach(f.y, 30, 2000, dt);
      if (Math.abs(target.x - f.x) < F.grabReach && f.y < 56) {
        if (attach(f, target)) { s.grabbed = true; setMode(f, 'carry'); break; }
      }
      if (s.t > .55 || (target.x - f.x) * f.dir < -50) { s.grabbed = true; setMode(f, 'cruise'); }
      break;
    }
    case 'carry': {
      const v = s.victim;
      if (!v || v.state !== 'fly_carried' || v.hp <= 0) {
        if (v && v.state === 'fly_carried') releaseVictim(f, v, true);
        setMode(f, 'stoop');
        break;
      }
      edges(f);
      f.vx = approach(f.vx, f.dir * F.maxSpeed * .72, 3000, dt);
      f.y = approach(f.y, F.cruiseAlt, 900, dt);
      trail(f, dt);
      if (s.t > F.carryDur) {
        releaseVictim(f, v, true);
        setMode(f, 'stoop');
      }
      break;
    }
    case 'dive': {
      const tx = target ? target.x : f.x + f.dir * 240;
      f.dir = tx >= f.x ? 1 : -1;
      f.vx = approach(f.vx, f.dir * F.diveSpeed * .8, 5200, dt);
      f.y = Math.max(0, f.y - Math.max(900, 360 + f.y * 5) * dt);
      trail(f, dt);
      if (f.y <= .5 || s.t > 1.4) { slam(f, all); setMode(f, 'slam'); }
      break;
    }
    case 'slam': {
      f.y = 0;
      f.vx *= Math.exp(-dt * 10);
      if (s.t > .5) setMode(f, 'land');
      break;
    }
    case 'hit': {
      // гасим импульс и проседаем вниз, но не проваливаемся сквозь пол:
      // жёсткий пол на нуле, иначе разрыв координаты даёт ложную скорость
      f.vy = clamp(f.vy - 900 * dt, -320, 160);
      f.y = f.y + f.vy * dt;
      if (f.y <= 0) { f.y = 0; f.vy = 0; }
      if (s.t > .38) setMode(f, f.y < 24 ? 'start' : 'cruise');
      break;
    }
    case 'land': {
      f.y = 0;
      f.vx *= Math.exp(-dt * 9);
      if (s.t > .38) {
        f.state = 'idle';
        f.st = 0;
        f.invT = .2;
        endFlight(f);
      }
      break;
    }
    default: {
      setMode(f, 'cruise');
      break;
    }
  }
  if (f.y < 0) f.y = 0;
  // Арена статична и не скроллится: выше верхней кромки уходить некуда.
  if (f.y > F.maxAlt) { f.y = F.maxAlt; if (f.vy > 0) f.vy = 0; }
  // Плащ и галстук считают ускорение по vy: при полёте высоту ведёт код,
  // поэтому скорость выводим из реального смещения. Ограничение обязательно:
  // поджатая координата иначе превращается в тысячные «скорости».
  if (dt > 0) f.vy = clamp((f.y - y0) / dt, -1100, 1100);
  // На скорости его не достать: смысл полёта в том, что снизу кулаками по нему
  // не попасть. Уязвим он там, где стоит: присед перед толчком, торможение,
  // лазер, удар о землю и посадка.
  if (f.hp > 0 && (f.y > 56 || ['rise', 'cruise', 'stoop', 'ram', 'carry', 'grab', 'dive'].includes(s.mode))) {
    f.invT = Math.max(f.invT, .12);
  }
}

/* Удар о землю: пыль, разлёт тел, короткая остановка кадра. */
function slam(f, all) {
  f.y = 0;
  f.vy = 0;
  dustBurst(f, 1.5);
  if (f.fx) f.fx.dash && f.fx.dash(f.x, f.gy, -f.dir);
  Game.dustBurst(f.x, f.gy, 2.1);
  Game.hs = Math.max(Game.hs, .07);
  const list = all || Game.fighters;
  for (const o of list) {
    if (o === f || o.hp <= 0) continue;
    const dx = o.x - f.x;
    const dist = Math.abs(dx);
    if (dist > F.slamRadius) continue;
    const feet = o.gy - o.y;
    if (Math.abs(feet - f.gy) > 120) continue;
    const falloff = 1 - dist / F.slamRadius;
    const side = dist < 1 ? f.dir : Math.sign(dx);
    const dmg = Math.round(F.slamDamage * (.45 + falloff * .85));
    o.takeHit(f, {
      dmg, zone: 'torso', pw: .85 + falloff * .35, launch: true,
      lvx: side * F.slamPush * (.4 + falloff * .9),
      lvy: 300 + falloff * 320, stun: .55, kb: F.slamPush * .4,
    }, { x: o.x - side * 20, y: f.gy - 70 });
  }
}

/* Захват за шею. */
function attach(f, v) {
  if (!v || v.hp <= 0 || v.state === 'fly_carried') return false;
  if (v.chokeTarget || v.chokedBy) return false;
  const s = fl(f);
  v.breakChoke && v.breakChoke();
  v.breakAssist && v.breakAssist();
  v.boxing = false;
  v.state = 'fly_carried';
  v.st = 0;
  v.vx = 0;
  v.vy = 0;
  v.y = Math.max(0, f.y - 26);
  v.dir = -f.dir;
  v.carriedBy = f;
  v.flyPoseNow = () => carriedPose(v);
  s.victim = v;
  f.dir = f.dir;
  if (f.fx) f.fx.puff(v.x, (v.rig ? v.rig.neck.y : f.gy - f.y - 150), 4, .7);
  return true;
}

function releaseVictim(f, v, throwIt) {
  const s = fl(f);
  if (s.victim === v) s.victim = null;
  v.carriedBy = null;
  v.flyPoseNow = null;
  if (v.state === 'fly_carried') {
    v.state = 'idle';
    v.st = 0;
  }
  if (throwIt) {
    // швыряем с высоты вперёд: тело летит по дуге и врезается в пол
    v.y = Math.max(0, v.y);
    v.toRagdoll(f.dir * F.throwSpeed, v.hp > 0 ? 150 : 90);
    if (f.fx) f.fx.puff(v.x, f.gy - v.y - 60, 5, .7);
    Game.hs = Math.max(Game.hs, .04);
  }
}

/* Жертва в руке: висит у плеча, дёргается, но не действует. */
export function carriedState(f, dt) {
  const holder = f.carriedBy;
  if (!holder || holder.state !== 'fly_carry' || holder.hp <= 0) {
    f.carriedBy = null;
    f.flyPoseNow = null;
    if (f.state === 'fly_carried') { f.state = 'idle'; f.st = 0; }
    return;
  }
  const c = f.ctrl;
  c.mx = 0; c.punch = false; c.run = false; c.jump = false; c.hop = false;
  c.noFace = true; c.crouch = false;
  f.vx = 0; f.vy = 0;
  f.x = clamp(holder.x + holder.dir * 34, f.minX, f.maxX);
  f.y = Math.max(0, (holder.y || 0) - 24);
  f.dir = -holder.dir;
  f.invT = .12;
}

function carriedPose(v) {
  const t = v.t, kick = Math.sin(t * 6.1) * 6;
  return P({
    H: 78, tl: -8 + Math.sin(t * 3.7) * 4, hd: 10 + Math.sin(t * 5.1) * 5, px: -4,
    a1: 24 + kick, e1: 46, c1: 0, a2: 12 - kick, e2: 52, c2: 0,
    f1x: 12 + kick * .8, f1h: -4, fa1: 30,
    f2x: -6 - kick * .8, f2h: -8, fa2: 36,
    mo: .3, ey: .3,
  });
}

/* ------------------------------------------------------------------ лазер */
function eyePoint(f) {
  const R = f.rig;
  if (!R) return { x: f.x, y: f.gy - f.y - 150 };
  return { x: R.head.x + R.dir * 8, y: R.head.y + 2 };
}

/* Луч: шагаем по направлению и ищем первое тело или пол. */
function traceBeam(f, goal, all) {
  const o = eyePoint(f);
  let dx = goal.x - o.x, dy = goal.y - o.y;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  const step = 7;
  let hit = null, point = null;
  for (let d = 12; d < 1500; d += step) {
    const x = o.x + dx * d, y = o.y + dy * d;
    if (y >= f.gy) {
      point = { x, y: f.gy };
      break;
    }
    for (const v of all) {
      if (v === f || v.hp <= 0 || v.state === 'fly_carried') continue;
      if (typeof Game.bodyHit === 'function' ? Game.bodyHit(v, x, y) : false) {
        hit = v;
        point = { x, y };
        break;
      }
    }
    if (point) break;
  }
  if (!point) point = { x: o.x + dx * 1400, y: o.y + dy * 1400 };
  return { from: o, to: point, dir: { x: dx, y: dy }, hit };
}

function aimAndBurn(f, dt, all, t) {
  const s = fl(f);
  const list = (all || Game.fighters).filter(o => o !== f && o.hp > 0 && o.state !== 'fly_carried');
  const victim = s.target && s.target.hp > 0 ? s.target : list[0];
  const sweep = Math.sin(t * 6.4 + f.seed) * .085 + Math.sin(t * 2.1) * .05;
  let goal;
  if (victim) {
    const chest = victim.rig
      ? { x: victim.rig.sh.x, y: lerp(victim.rig.neck.y, victim.rig.pel.y, .35) }
      : { x: victim.x, y: victim.gy - 120 };
    goal = { x: chest.x + sweep * 60, y: chest.y + Math.cos(t * 5.1) * 16 };
  } else {
    const ground = f.gy;
    goal = { x: f.x + f.dir * 620 + sweep * 280, y: ground };
  }
  const ray = traceBeam(f, goal, all);
  s.beam = { from: ray.from, to: ray.to, t, power: clamp(t / F.laserDur, 0, 1), tick: (s.tick || 0) + 1 };
  s.eye = 1;
  if (f.fx) {
    if (s.beam.tick % 2 === 0) f.fx.spark(ray.to.x, ray.to.y, 2);
    // искры вдоль луча — луч «живёт», а не просто нарисован линией
    if (s.beam.tick % 3 === 0) {
      const u = Math.random();
      const px = lerp(ray.from.x, ray.to.x, u), py = lerp(ray.from.y, ray.to.y, u);
      f.fx.spark(px, py, 1);
    }
    if (s.beam.tick % 3 === 0) {
      f.fx.smoke(ray.to.x + rnd(-4, 4), ray.to.y - rnd(0, 8), rnd(-30, 30), -rnd(10, 60),
        rnd(3, 8), rnd(12, 26), rnd(.3, .6), .3, 1);
    }
  }
  const v = ray.hit;
  if (!v) { s.hold = 0; s.heldOn = null; return; }

  const mark = { seg: ['sN', 'sF', 'tN', 'tF', 'uN', 'uF'][(Math.random() * 6) | 0], t: .2 + Math.random() * .6, s: rnd(-.6, .6) };
  // Ожоги ставим каждый кадр, а урон — толчками: жертва дёргается под лучом,
  // у неё идут реакции и кровь, а не просто убывает полоска.
  if (Math.random() < dt * 8) Game.hurt(v, .8, mark, ray.to);
  s.burnT = (s.burnT || 0) + dt;
  if (s.burnT > .33) {
    s.burnT = 0;
    v.takeHit(f, {
      dmg: Math.round(F.laserDps * .33), zone: Math.random() < .3 ? 'head' : 'torso',
      pw: .55, kb: 46, stun: .32, laser: true, dazeSuppress: true,
    }, { x: ray.to.x, y: ray.to.y });
  }
  v.vx += ray.dir.x * 20;
  v.dizzyAlpha = Math.max(v.dizzyAlpha || 0, .35);

  if (s.heldOn === v) s.hold += dt;
  else { s.heldOn = v; s.hold = 0; }

  if (v.hp <= 0) {
    Game.ko(v, f, { pw: 1, launch: true, lvx: ray.dir.x * 320, lvy: 260, noBlood: false });
    slice(v, f);
    s.hold = 0;
    s.heldOn = null;
  } else if (s.hold > F.cutHold && v.hp < (v.maxHp || 100) * .45) {
    // луч продержался на одном теле — режем его
    Game.ko(v, f, { pw: 1, launch: true, lvx: ray.dir.x * 260, lvy: 240 });
    slice(v, f);
    s.hold = 0;
    s.heldOn = null;
  }
}

function slice(v, f) {
  if (v.gorePieces) return;
  v.laserSlice = { slope: 0, dir: f.dir, progress: 0, duration: F.cutDur };
}

/* ------------------------------------------------------------------ позы */
export function flightPose(f) {
  const s = fl(f);
  const t = s.t, b = f.t + f.seed;
  switch (s.mode) {
    case 'start': {
      if (!s.launched) {
        // собранное приседание перед толчком: руки уходят назад
        const k = ease(clamp(t / F.takeoffGather, 0, 1));
        return P({
          H: lerp(84, 58, k), tl: lerp(6, 26, k), hd: lerp(2, 10, k), px: lerp(0, 5, k),
          a1: lerp(30, -26, k), e1: lerp(40, 22, k), c1: 0,
          a2: lerp(20, -34, k), e2: lerp(46, 20, k), c2: 0,
          f1x: lerp(10, 16, k), f1h: 0, f2x: lerp(-8, -18, k), f2h: 0,
          mo: .3, ey: .2,
        });
      }
      // нырок вверх: руки разведены, ноги вытянуты
      const k = clamp(t / .42, 0, 1);
      return P({
        H: 88, tl: lerp(10, -14, ease(k)), hd: lerp(6, -12, k), px: -2,
        a1: lerp(40, 96, ease(k)), e1: lerp(30, 12, k), c1: 0,
        a2: lerp(10, -84, ease(k)), e2: lerp(36, 16, k), c2: 0,
        f1x: 2, f1h: -6, fa1: 104, f2x: -6, f2h: -10, fa2: 100,
        mo: .45, ey: .35,
      });
    }
    case 'climb': {
      return P({
        H: 86, tl: -18 + Math.sin(b * 3) * 3, hd: -14, px: -3,
        a1: 108, e1: 16, c1: 0, a2: -92, e2: 20, c2: 0,
        f1x: 4, f1h: -10, fa1: 110, f2x: -8, f2h: -12, fa2: 106,
        mo: .5, ey: .4,
      });
    }
    case 'rise': {
      // выход на эшелон: корпус заваливается в горизонт, руки прижаты
      const k = ease(clamp(t / .22, 0, 1));
      return P({
        H: 90, tl: lerp(-18, 40, k), hd: lerp(-14, -22, k), px: lerp(-3, 2, k),
        a1: lerp(108, 40, k), e1: lerp(16, 14, k), c1: 0,
        a2: lerp(-92, -34, k), e2: lerp(20, 18, k), c2: 0,
        f1x: lerp(4, -40, k), f1h: lerp(-10, -20, k), fa1: lerp(110, 140, k),
        f2x: lerp(-8, -34, k), f2h: lerp(-12, -16, k), fa2: lerp(106, 136, k),
        mo: .5, ey: .4,
      });
    }
    case 'stoop': {
      // заваливается носом вниз, руки уходят назад
      const k = ease(clamp(t / .2, 0, 1));
      return P({
        H: 90, tl: lerp(30, 66, k), hd: lerp(-10, 16, k), px: lerp(0, 5, k),
        a1: lerp(30, -28, k), e1: 18, c1: 0, a2: lerp(-20, 24, k), e2: 22, c2: 0,
        f1x: lerp(-20, -56, k), f1h: lerp(-10, 44, k), fa1: lerp(120, 148, k),
        f2x: lerp(-24, -44, k), f2h: lerp(-8, 52, k), fa2: lerp(116, 144, k),
        mo: .55, ey: .4,
      });
    }
    case 'ram': {
      // кулак вперёд, корпус горизонтально — проход сквозь толпу
      return P({
        H: 92, tl: 78 + Math.sin(b * 4) * 2, hd: -34, px: 8,
        a1: 6, e1: 8, c1: 0, a2: 14, e2: 12, c2: 0,
        f1x: -82, f1h: 82, fa1: 172, f2x: -74, f2h: 86, fa2: 168,
        mo: .6, ey: .45,
      });
    }
    case 'brake': {
      // резкое торможение: грудь вперёд, руки сметает назад
      const k = ease(clamp(t / .18, 0, 1));
      return P({
        H: lerp(88, 82, k), tl: lerp(20, -14, k), hd: lerp(6, -10, k), px: lerp(2, -4, k),
        a1: lerp(40, -58, k), e1: lerp(24, 30, k), c1: 0,
        a2: lerp(-16, -66, k), e2: lerp(30, 28, k), c2: 0,
        f1x: lerp(-20, 8, k), f1h: lerp(20, -6, k), fa1: lerp(130, 92, k),
        f2x: lerp(-26, -12, k), f2h: lerp(14, -10, k), fa2: lerp(126, 88, k),
        mo: .5, ey: .3,
      });
    }
    case 'cruise': {
      // «суперменский» полёт: тело почти горизонтально, руки вдоль корпуса
      const k = ease(clamp((t + .15) / .5, 0, 1));
      return P({
        H: 92,
        tl: lerp(-16, 74, k),
        hd: lerp(-12, -32, k),
        px: lerp(-3, 6, k),
        a1: lerp(100, -6, k), e1: lerp(16, 12, k), c1: 0,
        a2: lerp(-84, 8, k), e2: lerp(20, 14, k), c2: 0,
        f1x: lerp(4, -78, k), f1h: lerp(-10, 74, k), fa1: lerp(110, 168, k),
        f2x: lerp(-8, -70, k), f2h: lerp(-12, 78, k), fa2: lerp(106, 162, k),
        mo: .55, ey: .4,
      });
    }
    case 'hover': {
      return P({
        H: 86 + Math.sin(b * 2.2) * 2, tl: 6 + Math.sin(b * 1.7) * 2.4, hd: 3 + Math.sin(b * 2.6) * 3, px: 0,
        a1: 16 + Math.sin(b * 2.1) * 3, e1: 34, c1: 0,
        a2: -10 + Math.sin(b * 1.8 + 1) * 3, e2: 40, c2: 0,
        f1x: 3, f1h: -8, fa1: 98, f2x: -8, f2h: -12, fa2: 94,
        mo: .22, ey: .4,
      });
    }
    case 'laser': {
      const charging = t < F.laserCharge;
      const k = charging ? ease(t / F.laserCharge) : 1;
      return P({
        H: 86, tl: lerp(4, 12, k), hd: lerp(2, 16, k), px: 2,
        a1: lerp(18, 34, k), e1: 44, c1: 0,
        a2: lerp(-10, -22, k), e2: 48, c2: 0,
        f1x: 4, f1h: -8, fa1: 98, f2x: -8, f2h: -12, fa2: 94,
        mo: .3 + Math.sin(b * 9) * .05 * k, ey: .8 * k,
      });
    }
    case 'dive': {
      const k = ease(clamp(t / .3, 0, 1));
      return P({
        H: 90, tl: lerp(-6, 52, k), hd: lerp(-4, 26, k), px: 4,
        a1: lerp(30, -34, k), e1: lerp(30, 16, k), c1: 0,
        a2: lerp(-20, 118, k), e2: lerp(34, 14, k), c2: 0,
        f1x: lerp(-6, -58, k), f1h: lerp(-8, 58, k), fa1: lerp(100, 150, k),
        f2x: lerp(-12, -48, k), f2h: lerp(-10, 62, k), fa2: lerp(96, 146, k),
        mo: .6, ey: .5,
      });
    }
    case 'slam': {
      const k = ease(clamp(t / .22, 0, 1));
      return P({
        H: lerp(86, 46, k), tl: lerp(30, 40, k), hd: 20, px: 6,
        a1: lerp(-20, 78, k), e1: lerp(30, 12, k), c1: 0,
        a2: lerp(60, 30, k), e2: 40, c2: 0,
        f1x: 26, f1h: 12, f2x: -18, f2h: 2,
        mo: .3, ey: .4,
      });
    }
    case 'grab': {
      return P({
        H: 88, tl: 26, hd: 12, px: 4,
        a1: 74, e1: 18, c1: 0, a2: 40, e2: 30, c2: 0,
        f1x: -30, f1h: 30, fa1: 130, f2x: -40, f2h: 26, fa2: 126,
        mo: .5, ey: .45,
      });
    }
    case 'carry': {
      // одна рука держит шею жертвы, вторая отведена
      return P({
        H: 88, tl: 8 + Math.sin(b * 1.9) * 2, hd: 4, px: 2,
        a1: 88, e1: 16, c1: 0, a2: -26, e2: 30, c2: 0,
        f1x: 2, f1h: -8, fa1: 100, f2x: -8, f2h: -12, fa2: 96,
        mo: .28, ey: .45,
      });
    }
    case 'hit': {
      const k = clamp(t / .45, 0, 1);
      return P({
        H: 92 - k * 8, tl: -22 + k * 24, hd: -18 + k * 20, px: -4,
        a1: 120 - k * 70, e1: 24, c1: 0, a2: -100 + k * 60, e2: 28, c2: 0,
        f1x: 10, f1h: 14, fa1: 96, f2x: -12, f2h: 10, fa2: 92,
        mo: .5, ey: .5,
      });
    }
    case 'land': {
      const k = ease(clamp(t / .34, 0, 1));
      return P({
        H: lerp(58, 84, k), tl: lerp(24, 6, k), hd: lerp(12, 2, k), px: lerp(4, 0, k),
        a1: lerp(52, 26, k), e1: lerp(40, 40, k), c1: 0,
        a2: lerp(38, 18, k), e2: lerp(46, 46, k), c2: 0,
        f1x: 20, f1h: 8, f2x: -16, f2h: 2, mo: .25, ey: .2,
      });
    }
    default:
      return P({});
  }
}

/* ------------------------------------------------------------------ рендер */
/* Луч и свечение глаз рисуются поверх бойцов, в мировых координатах.
   Тело луча — плотный красный (source-over), вокруг — аддитивное свечение:
   на сером фоне один only-lighter даёт розовую кашу. */
/* Скоростные штрихи: без них полёт читается как обычное перемещение. */
function drawSpeedLines(g, f, s) {
  const spd = Math.abs(f.vx || 0);
  if (spd < 640) return;
  if (!['cruise', 'ram', 'dive', 'rise', 'stoop', 'carry', 'grab'].includes(s.mode)) return;
  const R = f.rig;
  const k = clamp((spd - 640) / 620, 0, 1);
  const back = -f.dir;
  const topY = Math.min(R.head.y, R.pel.y) - 14;
  const botY = Math.max(R.head.y, R.pel.y) + 52;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  const n = 7 + Math.round(k * 8);
  for (let i = 0; i < n; i++) {
    const a = Math.random();
    const y = lerp(topY, botY, a);
    const x0 = f.x + back * (12 + Math.random() * 30);
    const len = 46 + Math.random() * (80 + 170 * k);
    const alpha = (.045 + .15 * k) * (1 - a * .3);
    g.strokeStyle = `rgba(228,238,255,${alpha.toFixed(3)})`;
    g.lineWidth = 1 + Math.random() * 1.9;
    g.beginPath();
    g.moveTo(x0, y);
    g.lineTo(x0 + back * len, y + rnd(-5, 5));
    g.stroke();
  }
  g.restore();
}

export function drawFlightFX(g, f) {
  if (f.skin !== 'homelander' || !f.rig) return;
  const s = f.flight;
  if (!s) return;
  drawSpeedLines(g, f, s);
  const eye = s.eye || 0;
  const beam = s.beam;

  if (eye > .02 && !beam) {
    const o = eyePoint(f);
    const r = 1.8 + eye * 3.6;
    g.save();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = `rgba(120,0,0,${.55 * eye})`;
    g.beginPath(); g.arc(o.x, o.y, r * 1.25, 0, Math.PI * 2); g.fill();
    g.fillStyle = `rgba(255,60,30,${.95 * eye})`;
    g.beginPath(); g.arc(o.x, o.y, r * .8, 0, Math.PI * 2); g.fill();
    g.fillStyle = `rgba(255,225,200,${eye})`;
    g.beginPath(); g.arc(o.x, o.y, r * .42, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'lighter';
    const grad = g.createRadialGradient(o.x, o.y, 0, o.x, o.y, r * 5);
    grad.addColorStop(0, `rgba(255,60,20,${.5 * eye})`);
    grad.addColorStop(1, 'rgba(160,0,0,0)');
    g.fillStyle = grad;
    g.beginPath(); g.arc(o.x, o.y, r * 5, 0, Math.PI * 2); g.fill();
    g.restore();
    return;
  }

  if (beam) {
    const { from, to, power } = beam;
    const flick = .9 + Math.random() * .2;
    const w = (10 + 8 * power) * flick;

    // 1) мягкое свечение вокруг луча
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    g.strokeStyle = `rgba(190,16,8,${.14 + .1 * power})`;
    g.lineWidth = w * 4.2;
    g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(to.x, to.y); g.stroke();
    g.strokeStyle = `rgba(255,70,26,${.3 + .18 * power})`;
    g.lineWidth = w * 1.7;
    g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(to.x, to.y); g.stroke();
    g.restore();

    // 2) плотное тело луча
    g.save();
    g.globalCompositeOperation = 'source-over';
    g.lineCap = 'round';
    g.strokeStyle = '#7d0a05';
    g.lineWidth = w * 1.06;
    g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(to.x, to.y); g.stroke();
    g.strokeStyle = '#e01c10';
    g.lineWidth = w * .78;
    g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(to.x, to.y); g.stroke();
    // горячее ядро
    g.strokeStyle = 'rgba(255,236,214,.96)';
    g.lineWidth = Math.max(1.6, w * .26);
    g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(to.x, to.y); g.stroke();
    g.restore();

    // 3) вспышка у глаз и в точке попадания
    g.save();
    g.globalCompositeOperation = 'lighter';
    const eyeGlow = g.createRadialGradient(from.x, from.y, 0, from.x, from.y, 30);
    eyeGlow.addColorStop(0, 'rgba(255,150,110,.7)');
    eyeGlow.addColorStop(.4, 'rgba(255,50,20,.35)');
    eyeGlow.addColorStop(1, 'rgba(200,0,0,0)');
    g.fillStyle = eyeGlow;
    g.beginPath(); g.arc(from.x, from.y, 30, 0, Math.PI * 2); g.fill();
    const R = 20 + 16 * power;
    const impact = g.createRadialGradient(to.x, to.y, 0, to.x, to.y, R);
    impact.addColorStop(0, 'rgba(255,250,240,.95)');
    impact.addColorStop(.22, 'rgba(255,150,90,.85)');
    impact.addColorStop(.55, 'rgba(230,40,16,.45)');
    impact.addColorStop(1, 'rgba(180,0,0,0)');
    g.fillStyle = impact;
    g.beginPath(); g.arc(to.x, to.y, R, 0, Math.PI * 2); g.fill();
    g.restore();
  }
}
