// @ts-nocheck
/*  Клинч: двое сцепились и стоят вплотную.
 *
 *  Это не отдельное состояние движка, а надстройка над обычной стойкой:
 *  бойцы остаются в 'idle', но их поза, руки и расстояние между ними решает
 *  этот модуль. Так клинч не ломает ни физику, ни ИИ — его можно оборвать
 *  ударом, нокдауном или падением в любой кадр.
 *
 *  Что здесь есть по существу:
 *    - вход только по ситуации (устал, тебя прижали, враг промахнулся);
 *    - борьба за захват: перевес p меняется от силы, износа и рывков;
 *    - пока перевес растёт, проигравшего ведут спиной назад по полу;
 *    - по перевесу прилетает колено в корпус, а из крайнего перевеса —
 *      бросок через себя (штатная атака ядра);
 *    - выход: разошлись толчком, один сломал захват или получил удар.
 *
 *  Ближняя рука ставится IK по настоящим точкам рига партнёра: верхний
 *  держит за плечо сверху, нижний — подхватом под то же плечо снизу. Дальняя
 *  рука в профиль не работает (она на обратной стороне корпуса) и держит
 *  защиту у своей груди. Никаких фиксированных углов.
 */
import { Game } from './world';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Поза клинча. Дальше она живёт от перевеса и от дыхания, а не по таймеру.
const C = {
  H: 83, tl: 14, hd: -17, px: -1,
  a1: 112, e1: 44, c1: 1, a2: 104, e2: 58, c2: 1,
  f1x: 19, f1h: 0, fa1: 0, f2x: -22, f2h: 0, fa2: 0,
  mo: .22, ey: 0, gx: 55, gy: 16, bt: 162, bg: 1,
};

export const CLINCH_TUNING = {
  reach: 74,          // с какой дистанции можно взяться
  sep: 56,            // нижняя граница дистанции: точную считает settle()
  maxTime: 3.1,       // дольше этого в захвате никто не стоит
  kneeEvery: .95,     // как часто колено при явном перевесе
  pushSpeed: 22,      // насколько быстро ведут проигравшего, px/с
};

export function clinchOf(f) {
  const st = Game.clinch;
  if (!f || !st) return null;
  return f === st.a || f === st.b ? st : null;
}

/*  Вход. Ситуацию выбирает вызывающий (mind.ts), здесь только проверка,
 *  что взяться действительно можно, и сама сцепка. */
export function startClinch(a, b, reason = 'press') {
  if (!a || !b || a === b) return false;
  // Взяться можно и на замах врага, и на его же оглушение: хват обрывает и то
  // и другое. Нельзя только с пола, из полёта, из чужого захвата и с колеса.
  const dead = ['ragdoll', 'air', 'spawn', 'getup', 'choke', 'choked', 'counter_throw',
    'counter_carried', 'flank', 'tactical_roll', 'stagger_fall', 'hector_crawl',
    'hector_remount', 'wheel_dodge', 'lamp_hang', 'lamp_jump', 'bridge_leap', 'dash',
    'hop', 'shove', 'assist_lift'];
  if (dead.includes(a.state) || dead.includes(b.state)) return false;
  if (a.hp <= 0 || b.hp <= 0 || a.skin === 'hector' || b.skin === 'hector') return false;
  if (a.chokeTarget || b.chokeTarget || a.chokedBy || b.chokedBy) return false;
  if (a.dragBody || b.dragBody || a.assistedBy || b.assistedBy) return false;
  if (Math.abs(a.gy - b.gy) > 30 || a.y > 6 || b.y > 6) return false;
  const dx = b.x - a.x;
  if (Math.abs(dx) > CLINCH_TUNING.reach + 36) return false;
  if (Game.clinch) breakClinch('swap');

  const s = dx >= 0 ? 1 : -1;
  a.dir = s; b.dir = -s;
  // Перевес стартует с того, кто затеял: у него инициатива, но не победа.
  const st = Game.clinch = {
    a, b, s, t: 0, p: reason === 'press' ? .18 : -.12,
    enter: 0, knee: null, kneeCD: rnd(.5, .9),
    drift: 0, breakAt: rnd(1.5, CLINCH_TUNING.maxTime), reason,
    seed: rnd(0, 100),
  };
  st.sep = CLINCH_TUNING.sep;
  // сцепились на той дистанции, на которой были: пара сама подтянется
  st.sepNow = clamp(Math.abs(dx), st.sep, 100);
  for (const f of [a, b]) {
    // Хват обрывает и бег, и защиту: взяли за корпус — стой и борись.
    f.state = 'idle'; f.st = 0; f.boxing = false;
    f.vx = 0; f.vy = 0; f.y = 0; f.hoverY = 0;
    f.attackWait = Math.max(f.attackWait || 0, .45);
    // замах, который не успел дойти, снимается: взяли за корпус — бей не бей,
    // сначала разберись с захватом
    const c = f.ctrl;
    if (c) { c.punch = false; c.atk = undefined; c.mx = 0; c.run = false; c.jump = false; }
  }
  settle(st);
  return true;
}

export function breakClinch(reason = 'break') {
  const st = Game.clinch;
  if (!st) return;
  Game.clinch = null;
  Game.clinchLastBreak = reason;          // для отладки темпа захватов
  Game.clinchLastStates = [st.a.state, st.b.state, Math.round(Math.abs(st.b.x - st.a.x)), +(st.t.toFixed(2))];
  if (reason === 'shove' && Game.dustBurst) {
    Game.dustBurst((st.a.x + st.b.x) / 2, st.a.gy, .5, 0);
  }
  for (const f of [st.a, st.b]) {
    if (!f) continue;
    if (reason === 'shove') {
      f.vx = -st.s * 90 * (f === st.a ? 1 : -1);
      f.stunT = Math.max(f.stunT || 0, .18);
    }
  }
}

/*  Перевес: кто кого продавливает. Считается по факту — износ, вес, рывок,
 *  а не по таймеру.  */
function press(f, t, seed) {
  const hurt = 1 - clamp(f.hp / Math.max(1, f.maxHp || 100), 0, 1);
  const weight = f.ragMass || 1;
  // рывки: каждый боец тянет на себя неравномерно, поэтому перевес гуляет
  const yank = Math.sin(t * (1.7 + (f.skin ? f.skin.length * .06 : 0)) + seed) * .62 +
    Math.sin(t * 4.4 + seed * 1.7) * .26;
  return .5 + yank * .55 + (1 - hurt) * .22 + (weight - 1) * .12;
}

/*  Расстановка пары: тела на расстоянии, ступни на полу, головы рядом.
 *  Дистанция берётся из позы — чтобы головы не проходили друг сквозь друга. */
function settle(st) {
  const { a, b, s } = st;
  const offA = headOffset(st.a), offB = headOffset(st.b);
  // Держатся на вытянутых руках: корпуса расходятся на ширину предплечий, чтобы
  // в профиль не получалось «губы в губы». Головы при этом всё равно почти
  // сходятся, поэтому их ещё и разводим по высоте.
  st.sep = clamp(offA + offB + 74, 94, 118);
  if (st.sepNow === undefined) st.sepNow = st.sep;
  const sep = st.sepNow;
  const mid = (a.x + b.x) / 2;
  a.x = clamp(mid - s * sep / 2, a.minX, a.maxX);
  b.x = clamp(mid + s * sep / 2, b.minX, b.maxX);
  // при упоре в край рамки держим пару целиком, а не растягиваем
  const gap = Math.abs(b.x - a.x);
  if (gap < sep - .5) {
    const need = sep - gap;
    if (a.x - s * need / 2 >= a.minX && a.x - s * need / 2 <= a.maxX) a.x -= s * need / 2;
    if (b.x + s * need / 2 >= b.minX && b.x + s * need / 2 <= b.maxX) b.x += s * need / 2;
  }
  a.vx = 0; b.vx = 0;
}

function headOffset(f) {
  const p = clinchPose(f) || C;
  const px = (p.px || 0) * (100 / 90);
  const tl = (p.tl || 0) * Math.PI / 180;
  const hd = (p.hd || 0) * Math.PI / 180;
  return px + Math.sin(tl) * 62 + Math.sin(hd) * 20;
}

/*  Тик пары. Зовётся из игрового цикла после обновления бойцов. */
export function clinchTick(dt) {
  const st = Game.clinch;
  if (!st) return;
  const { a, b } = st;
  // Замах в первые кадры захвата не считается выходом: рука ещё не пошла.
  const dead = f => !f || f.hp <= 0 ||
    (!['idle', 'guard'].includes(f.state) && !(f.state === 'attack' && st.t < .1)) ||
    f.y > 6 || Math.abs(f.gy - b.gy) > 40;
  if (dead(a) || dead(b) || Math.abs(b.x - a.x) > 128) { breakClinch('lost'); return; }

  st.t += dt;
  st.enter = Math.min(1, st.enter + dt / .16);
  for (const f of [a, b]) if (f.state === 'attack' && st.t < .1) { f.state = 'idle'; f.st = 0; }
  // подтягиваемся вплотную за пару кадров, а не телепортом
  if (st.sepNow > st.sep) st.sepNow = Math.max(st.sep, st.sepNow - dt * 190);

  // --- борьба за перевес
  const ea = press(a, st.t, st.seed), eb = press(b, st.t * 1.03 + .4, st.seed + 2.3);
  st.p = clamp(st.p + (ea - eb) * dt * 2.2, -1, 1);

  // --- проигравшего ведут спиной назад: пара смещается по полу
  const winner = st.p > 0 ? 1 : -1;                 // >0 — продавливает a
  const speed = Math.abs(st.p) * CLINCH_TUNING.pushSpeed;
  st.drift = winner * st.s * speed;                 // знак: в сторону проигравшего
  const mid = (a.x + b.x) / 2;
  const want = clamp(mid + st.drift * dt, a.minX + st.sepNow / 2, a.maxX - st.sepNow / 2);
  const shift = want - mid;
  a.x += shift; b.x += shift;
  for (const f of [a, b]) f.stepDist = (f.stepDist || 0) + Math.abs(shift);

  // --- колено. Бьёт тот, у кого явный перевес; только в корпус, без крови.
  st.kneeCD -= dt;
  if (st.knee) {
    st.knee.t += dt;
    if (!st.knee.hit && st.knee.t >= st.knee.dur * .42) {
      st.knee.hit = true;
      landKnee(st, st.knee);
    }
    if (st.knee.t >= st.knee.dur) { st.knee = null; st.kneeCD = rnd(.6, 1.1); }
  } else if (st.kneeCD <= 0 && Math.abs(st.p) > .5) {
    st.knee = { who: st.p > 0 ? 'a' : 'b', t: 0, dur: .44, hit: false };
    st.kneeCD = CLINCH_TUNING.kneeEvery + rnd(-.1, .3);
  }

  // --- бросок из крайнего перевеса: побеждающий уходит в штатную атаку 6
  if (st.t > .85 && Math.abs(st.p) > .84) {
    const w = st.p > 0 ? a : b, l = w === a ? b : a;
    const worn = l.hp / Math.max(1, l.maxHp || 100) < .55;
    if (worn && Math.random() < dt * 1.6) {
      breakClinch('toss');
      w.dir = l.x >= w.x ? 1 : -1;
      w.startAttack(6);
      return;
    }
  }

  // --- выход: выдохлись, время вышло или один вырвался
  if (st.t > st.breakAt) { breakClinch(Math.abs(st.p) > .3 ? 'shove' : 'break'); return; }

  // --- расстановка и риги: позы этого кадра живут на актуальных позициях
  settle(st);
  st.a.buildRig(0); st.b.buildRig(0);
}

function landKnee(st, kn) {
  const w = kn.who === 'a' ? st.a : st.b;
  const l = w === st.a ? st.b : st.a;
  const dmg = 3 + Math.round(Math.random());
  const pw = .42;
  l.hp = Math.max(0, l.hp - dmg);
  l.lastAttacker = w;
  const pt = l.rig ? { x: l.rig.pel.x, y: l.rig.pel.y + 6 } : { x: l.x, y: l.gy - 70 };
  Game.hitFX(w, l, { zone: 'torso', pw, dmg, kb: 0, stun: .3 }, pt.x, pt.y);
  if (l.hp <= 0) {
    breakClinch('ko');
    Game.ko(l, w, { zone: 'torso', pw, dmg, lvx: 180, lvy: 240 });
    return;
  }
  // короткий рывок в захвате: от колена пару выгибает, и вес уходит
  st.p = clamp(st.p + (kn.who === 'a' ? .12 : -.12), -1, 1);
}

/*  Поза одного участника. Возвращает готовый набор параметров рига. */
export function clinchPose(f) {
  const st = clinchOf(f);
  if (!st) return null;
  if (!['idle', 'guard'].includes(f.state) || f.hp <= 0) return null;
  const role = f === st.a ? 1 : -1;
  const pu = st.p * role;                     // больше нуля — я продавливаю
  const t = st.t + (role > 0 ? 0 : 1.7);
  const br = Math.sin(t * 2.4) * .5 + .5;
  // Переступание: пара смещается по полу, и ноги это отрабатывают шагом,
  // а не едут досками. Фаза — по пройденному пути, а не по времени.
  const ph = ((f.stepDist || 0) / 34) * Math.PI * 2;
  const step = Math.sin(ph);
  const shove = Math.sin(t * 7.3) * Math.min(1, Math.abs(pu)) * .6 + step * 3.4;

  const p = {
    ...C,
    // тот, кто взял захват, садится ниже и прячет голову под плечо партнёра —
    // головы не сливаются в одно пятно, и видно, кто кого держит
    H: C.H - (role > 0 ? 6 : 1) - 2.2 * pu + br * .9,
    tl: C.tl + 7 * pu + br * 1.1,
    hd: C.hd + 3.5 * pu + (role > 0 ? 6 : -6),
    px: C.px + 2.4 * pu,
    f1x: C.f1x - 3 * pu + shove,
    f2x: C.f2x + 3 * pu - shove,
    mo: .18 + .12 * br + Math.max(0, pu) * .26,
  };
  // Кто проигрывает — прогибается назад и садится ниже: его ведут.
  if (pu < 0) {
    const k = -pu;
    p.H -= 3.5 * k;
    p.tl -= 5 * k;
    p.hd -= 4 * k;
    p.f2h = 2 * k;                       // задняя пятка отрывается от пола
    p.fa2 = -10 * k;
    p.mo = .3 + .3 * k;
  }

  // --- колено: ближняя нога идёт вверх, корпус раскрывается
  const kn = st.knee;
  if (kn && ((kn.who === 'a') === (role > 0))) {
    const u = clamp(kn.t / kn.dur, 0, 1);
    const k = Math.sin(Math.min(1, u / .62) * Math.PI * .5);   // подъём
    const back = u > .62 ? (u - .62) / .38 : 0;                // сброс
    const a = k * (1 - back * .9);
    p.H += 3 * a;
    p.tl -= 9 * a;
    p.hd -= 5 * a;
    p.f1x = C.f1x - 8 * a;
    p.f1h = 44 * a;
    p.fa1 = -24 * a;
    p.mo = .7;
  } else if (kn && ((kn.who === 'a') === (role < 0))) {
    // пропущенное колено: корпус складывается, голова вниз
    const u = clamp(kn.t / kn.dur, 0, 1);
    const a = Math.sin(Math.min(1, u / .5) * Math.PI);
    p.H -= 4 * a;
    p.tl -= 6 * a;
    p.hd += 9 * a;
    p.mo = .55;
  }

  // --- вход: первые кадры плавно подтягивают из стойки, чтобы не было рывка
  const e = st.enter;
  for (const k in C) if (typeof C[k] === 'number') {
    const from = k === 'H' ? 84 : k === 'tl' ? 9 : k === 'hd' ? 3 : k === 'px' ? 0
      : k === 'f1x' ? 24 : k === 'f2x' ? -22 : k === 'mo' ? 0 : C[k];
    p[k] = from + (p[k] - from) * e;
  }
  p.c1 = 1; p.c2 = 1;                       // руки всё равно ставит IK
  return p;
}

/*  Куда ставить кисти. Возвращает точки в мировых координатах, а IK делает
 *  ядро: у него есть aimArmWorld, и тянуть его сюда смысла нет. */
export function clinchAim(f, R) {
  const st = clinchOf(f);
  if (!st || !R) return null;
  const mate = f === st.a ? st.b : st.a;
  const M = mate && mate.rig;
  if (!M || !M.sh || !M.pel) return null;
  const d = M.dir || 1;
  // Дальняя рука в клинче не работает: она на обратной стороне корпуса, и в
  // профиль любая попытка дотянуться ею до партнёра читается как рука,
  // проткнутая сквозь собственную грудь. Поэтому она держит защиту у
  // подбородка — как в настоящем захвате, где дальняя рука прикрывает голову.
  // Дальняя рука в клинче не работает: она на обратной стороне корпуса, и в
  // профиль любая попытка дотянуться ею до партнёра читается как рука,
  // проткнутая сквозь собственную грудь. Поэтому она держится у своей груди.
  const guard = { x: R.sh.x + R.dir * 9, y: R.sh.y + 19, up: false, bend: .6 };
  if (f === st.a) {
    // Верхний держит за ближнее плечо партнёра: кисть на нём сверху, локоть
    // внизу. Рука не тянется через чужой корпус — она просто лежит на плече.
    return {
      N: { x: M.sh.x + d * 3, y: M.sh.y - 9, up: false, bend: .65 },
      F: guard,
    };
  }
  // Нижний взял под то же плечо снизу — подхват. Две кисти разной высоты,
  // поэтому в профиль они не сливаются в один кулак.
  return {
    N: { x: M.sh.x + d * 3, y: M.sh.y + 13, up: false, bend: .6 },
    F: guard,
  };
}
