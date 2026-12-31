// @ts-nocheck
/*  Ситуационный слой ИИ.
 *
 *  Базовый автобой (AutoCombat в ядре) ведёт обычный обмен ударами. Этот
 *  модуль включается там, где обмен недостаточен, и на несколько кадров
 *  забирает управление:
 *
 *    - серии в два-три удара с чередованием рук (левая-правая-левая);
 *    - контратака по промаху и по сбитому блоку;
 *    - подсечка по бегущему и по закрывшемуся сверху;
 *    - добивание того, кто потерял равновесие;
 *    - выход из боя под способность: пока враг встаёт, отойти и бросить;
 *    - выход из клещей двух врагов и отступление-приманка;
 *    - «человеческие» паузы, когда рядом никого нет.
 *
 *  Правило одно: решение принимается по событию и живёт назначенное время.
 *  Ничего не пересчитывается каждый кадр — иначе боец начинает дёргаться.
 */
import { Game } from './world';
import { startFlourish } from './combat';
import { abilityReady, abilityBusy, castAbility, sofaOverhead, abilitiesOf, abilityCdLeft } from './abilities';

const rnd = (a, b) => a + Math.random() * (b - a);
const DOWN = ['ragdoll', 'getup', 'spawn'];
/*  Окно, в которое Джейн выходит из боя. Это не любой стаггер: пока враг
 *  стоит и его можно бить, бить и надо — окно открывается только там, где
 *  бить уже некого. Лежачего и встающего не достать, тело ещё едет по полу —
 *  вот эти секунды и уходят на разрыв дистанции.
 *
 *  Короткий стаггер сюда не входит сознательно: раньше Джейн бросала серию
 *  на первом же попадании и уходила в отход, теряя весь добив. По счёту
 *  дуэлей это стоило ей четырёх побед из шести. */
const AWAY_WINDOW = ['ragdoll', 'stagger_fall', 'getup'];
/*  Насколько дальше минимальной дистанции способности нужно отойти, чтобы
 *  бросок был не в обмен, а с запасом: столько враг не пробежит за жест.
 *  Короткий стаггер его не удержит — он встанет раньше, чем долетит кружка. */
const SAFE_GAP = 120;
/*  Выход из боя под способность.
 *
 *  Пока враг лежит или встаёт, Джейн не дожимает его (лежачего всё равно не
 *  достать), а набирает свою дистанцию: минимальная дальность способности
 *  плюс запас, который он не пробежит за жест. Шаг назад, лицом к врагу, —
 *  шаг, а не бег: бег разворачивает корпус по движению, и получается ровно то,
 *  чего не надо, спина под удар. На своей дистанции она просто стоит и
 *  смотрит, как он встаёт: по лежачему фокус не поставить.
 *
 *  Возвращает true, если управление в этом кадре забрано.
 */
function keepAway(f, opp, c, st) {
  if (st !== 'idle' && st !== 'run' && st !== 'guard') return false;
  const tward = opp.x >= f.x ? 1 : -1;
  const away = -tward;
  const dxa = Math.abs(opp.x - f.x);
  const room = away > 0 ? f.maxX - f.x : f.x - f.minX;
  const near = abilitiesOf(f.skin)
    .filter(a => abilityCdLeft(f, a.id) <= 0 && dxa <= a.maxRange)
    .sort((a, b) => a.minRange - b.minRange)[0];
  if (!near) return false;                     // всё на кулдауне — обычный бой
  const need = near.minRange + SAFE_GAP;
  if (dxa > need + 140) return false;          // уже далеко: идти на сближение
  if (!AWAY_WINDOW.includes(opp.state)) return false;
  // Ближе дистанции — отходим (если есть куда), в полосе — стоим, дальше — идём.
  let mv = 0;
  if (dxa < need - 20) mv = room > 70 ? away : 0;
  else if (dxa > need + 70) mv = tward;
  f.mindAct = mv ? 'back' : 'hold';
  c.mx = mv; c.run = false;
  c.punch = false; c.jump = false; c.hop = false; c.crouch = false; c.atk = undefined;
  c.noFace = true; f.dir = tward;
  if (st === 'guard') { f.state = 'idle'; f.st = 0; }
  return true;
}

/*  Серии. Индексы — это ATK в ядре: 0 джеб (ближняя рука), 1 кросс (дальняя),
 *  2 колено, 3 апперкот. Чередование рук и даёт читаемую «левая-правая». */
const COMBOS = [
  [0, 1, 0],
  [1, 0, 1],
  [0, 1, 2],
  [1, 0, 3],
  [0, 0, 1],
];

function fresh(f) {
  return (f.mind || (f.mind = {
    sweepCD: rnd(.5, 1.6),
    combo: null, comboI: 0, comboGap: 0, comboCD: rnd(.6, 2),
    counterCD: 0, finishT: 0, tossCD: rnd(2, 5),
    regroupT: 0, regroupDir: 0, regroupCD: 0,
    baitT: 0, baitCD: rnd(2, 5), pileT: 0,
    drag: null, dragGrab: false, dragT: 0, dragCD: rnd(4, 9), dragAcc: 0, dragDir: 1,
    flourishCD: rnd(4, 12), clinchCD: rnd(2, 6),
  }));
}

export function updateMind(f, dt, opp, all) {
  if (!f || f.hp <= 0) return false;
  // Что слой решил в этом кадре. Нужно только пробникам (tools/probe-*.mjs),
  // боем не читается: по позе отход не отличить от приманки.
  f.mindAct = 'engage';
  const m = fresh(f);
  const c = f.ctrl;
  const st = f.state;

  m.sweepCD -= dt; m.comboCD -= dt; m.counterCD -= dt; m.finishT -= dt; m.tossCD -= dt;
  m.regroupT -= dt; m.regroupCD -= dt; m.baitT -= dt; m.baitCD -= dt; m.flourishCD -= dt;
  m.dragT -= dt; m.dragCD -= dt; m.pileT -= dt; m.clinchCD -= dt;

  // ---- 0b. Способность. Пока идёт жест, боец держит невидимую точку и не
  //         машет руками: управление у abilities.ts, здесь только «не мешать».
  if (abilityBusy(f)) {
    c.mx = 0; c.punch = false; c.run = false; c.jump = false;
    c.hop = false; c.crouch = false; c.atk = undefined;
    return true;
  }

  /*  ---- 0б. Рефлекс. Над бойцом падает диван — из-под него уходят бегом.
   *  Реакция не мгновенная: у каждого своя задержка (0.10–0.30 с из 0.52 с
   *  полёта), поэтому кто-то успевает, а кто-то ловит диван серединой. Из
   *  середины удара и из нокдауна не выходят: там уже поздно. */
  const drop = sofaOverhead(f);
  if (drop) {
    /*  Замечают не все. Диван падает с неба — половина бойцов просто не
     *  успевает сообразить, что происходит, и остаётся на месте. Без этого
     *  рефлекс работает как читерский автододж, и способность никогда не
     *  попадает. */
    if (f.sofaT === undefined || f.sofaT === null) {
      f.sofaT = Math.random() < .55 ? Game.time + rnd(.10, .26) : Infinity;
    }
    if (Game.time >= f.sofaT && (st === 'idle' || st === 'run' || st === 'guard')) {
      const away = f.x < drop.cx ? -1 : 1;
      c.mx = away; c.run = true; c.punch = false; c.jump = false;
      c.hop = false; c.crouch = false; c.atk = undefined;
      f.dir = away;
      if (st === 'guard') { f.state = 'idle'; f.st = 0; }
      return true;
    }
  } else if (f.sofaT) f.sofaT = null;

  /*  ---- 0c. Способность. Фокус — это не удар в обмен, а выход из боя.
   *  Жест длится полсекунды с лишним, и его обрывает любой пропущенный удар,
   *  поэтому Джейн бросает только из безопасной дистанции: минимальная
   *  дальность способности плюс запас, который враг не пробежит за жест.
   *
   *  Отсюда вся тактика. Пока враг на ногах и рядом — она дерётся руками и
   *  спиной не разворачивается. Как только он поплыл — рвёт серию и выходит
   *  на свою дистанцию, а лежачего ждёт: пусть встанет. Встал — бросок.
   *
   *  Отход и ожидание решаются каждый кадр: это состояние, а не разовое
   *  решение. Бросает она раз в 0.45 с — попытка не должна повторяться
   *  каждый кадр. */
  const breakOff = opp ? AWAY_WINDOW.includes(opp.state) : false;
  const moveable = st === 'idle' || st === 'run' || st === 'guard';
  if ((!m.combo || breakOff) && moveable && opp && opp.hp > 0 && f.y < 6 && abilityReady(f)) {
    const dxa = Math.abs(opp.x - f.x);
    const opts = abilitiesOf(f.skin).filter(a => abilityCdLeft(f, a.id) <= 0 && dxa <= a.maxRange);
    // ближняя из тех, которой уже хватает дистанции; и самая дальняя вообще —
    // по ней видно, до какой дистанции надо отойти
    const want = opts.filter(a => dxa >= a.minRange).sort((a, b) => a.minRange - b.minRange)[0] || null;
    const near = opts.slice().sort((a, b) => a.minRange - b.minRange)[0] || null;
    const need = near ? near.minRange + SAFE_GAP : 0;

    m.abilityThink = (m.abilityThink === undefined ? 0 : m.abilityThink) - dt;
    if (m.abilityThink <= 0 && want && dxa >= need) {
      m.abilityThink = .45;
      if (castAbility(f, opp, want.id)) {
        f.mindAct = 'cast';
        m.combo = null; m.comboI = 0; m.comboCD = rnd(1.2, 2.2);
        c.mx = 0; c.punch = false; c.run = false; c.jump = false;
        c.hop = false; c.crouch = false; c.atk = undefined;
        return true;
      }
    }
    if (keepAway(f, opp, c, st)) {
      m.combo = null; m.comboI = 0;   // серия рвётся: выходим, а не дожимаем
      return true;
    }
  }

  const movable = st === 'idle' || st === 'run';
  // Серия продолжается и после удара: пока боец не сбит, план не бросаем.
  if (m.combo && (st === 'ragdoll' || st === 'hit' || st === 'push_stagger' || st === 'stagger_fall')) {
    m.combo = null; m.comboI = 0; m.comboCD = rnd(.8, 1.6);
  }
  if (m.combo && st === 'attack') return false;
  if (!movable) return false;

  const take = () => { c.mx = 0; c.punch = false; c.run = false; c.jump = false; c.hop = false; c.crouch = false; };
  const live = opp && opp.hp > 0 && !DOWN.includes(opp.state);
  const dx = opp ? opp.x - f.x : 0;
  const dist = Math.abs(dx);
  const toward = dx >= 0 ? 1 : -1;

  // Свалка: рядом с жертвой уже есть другой живой боец, который её бьёт.
  const pile = !!(live && all.some(e => e !== f && e !== opp && e.hp > 0 &&
    Math.abs(e.x - opp.x) < 130 &&
    (e.lastHitTarget === opp || (e.state === 'attack' && Math.abs(e.x - opp.x) < 130))));

  // ---- 1. Серия. Начатая серия доигрывается до конца: левая-правая-левая.
  if (m.combo) {
    if (!live) { m.combo = null; m.comboI = 0; m.comboCD = rnd(.6, 1.4); }
    else {
      take();
      f.dir = toward;
      m.comboGap -= dt;
      if (m.comboGap > 0) {
        if (dist > 110) c.mx = toward;
        return true;
      }
      const next = m.combo[m.comboI];
      if (next === undefined) {
        m.combo = null; m.comboI = 0;
        f.attackWait = rnd(.35, .7);
        m.comboCD = rnd(1.1, 2.4);
        return true;
      }
      if (dist > 148) {                 // цель отъехала — догоняем, а не машем в пустоту
        c.mx = toward;
        c.run = dist > 210;
        return true;
      }
      c.atk = next;
      c.punch = true;
      m.comboI += 1;
      m.comboGap = rnd(.04, .1);
      f.attackWait = Math.max(f.attackWait, .16);
      return true;
    }
  }

  // ---- 2. Контратака: враг промахнулся или у него сбили блок.
  if (!live && opp && m.counterCD <= 0) {
    const open = opp.state === 'overextend' || opp.state === 'guard_recoil';
    if (open && dist < 230) {
      take();
      f.dir = toward;
      if (dist > 120) { c.mx = toward; c.run = dist > 170; return true; }
      m.counterCD = rnd(1.2, 2.2);
      m.combo = [0, 1, 3];              // в открытого входит длинная серия
      m.comboI = 0; m.comboGap = 0;
      return true;
    }
  }
  if (opp && opp.state === 'guard_recoil' && m.counterCD <= 0 && dist < 150) {
    take();
    f.dir = toward;
    c.atk = 2;                          // колено в корпус, пока руки вверху
    c.punch = true;
    m.counterCD = rnd(1.4, 2.4);
    f.attackWait = Math.max(f.attackWait, .3);
    return true;
  }

  // ---- 3а. Свалка: на этой жертве уже висит другой — вступаю сразу, без
  //          случайного порога, и стараюсь зайти с другой стороны.
  if (live && pile && m.comboCD <= 0 && dist < 168 && dist > 36 && f.y < 6) {
    take();
    f.dir = toward;
    if (dist > 120) { c.mx = toward; c.run = dist > 190; return true; }
    m.combo = COMBOS[(Math.random() * COMBOS.length) | 0].slice();
    m.comboI = 0; m.comboGap = rnd(0, .05);
    m.pileT = rnd(.7, 1.4);            // пока идёт свалка — не отступаю
    return true;
  }

  // ---- 3. Начать серию вблизи.
  const wear = Math.max(0, Math.min(1, 1 - f.hp / Math.max(1, f.maxHp || 100)));
  if (live && m.comboCD <= 0 && dist < 152 && f.y < 6 && dist > 40 && Math.random() < dt * 2.6 * (1 - .4 * wear)) {
    take();
    f.dir = toward;
    m.combo = COMBOS[(Math.random() * COMBOS.length) | 0].slice();
    m.comboI = 0;
    m.comboGap = rnd(0, .06);
    return true;
  }

  // ---- 4. Клещи: враги с двух сторон. Рву линию, а не бьюсь в середине.
  if (m.regroupT > 0) {
    take();
    c.noFace = true;
    const dir = m.regroupDir;
    const room = dir > 0 ? f.maxX - f.x : f.x - f.minX;
    c.mx = room > 60 ? dir : 0;
    return true;
  }
  if (m.regroupCD <= 0) {
    const foes = all.filter(e => e !== f && e.hp > 0 && Math.abs(e.x - f.x) < 300 &&
      Math.abs((e.gy || 0) - f.gy) < 80);
    if (foes.length >= 2) {
      const near = foes.reduce((a, b) => (Math.abs(a.x - f.x) <= Math.abs(b.x - f.x) ? a : b));
      const left = foes.some(e => e.x < f.x - 70), right = foes.some(e => e.x > f.x + 70);
      if (left && right) {
        const dir = f.x > Game.W / 2 ? -1 : 1;
        const room = dir > 0 ? f.maxX - f.x : f.x - f.minX;
        if (room > 90) {
          m.regroupDir = dir; m.regroupT = rnd(.55, .95); m.regroupCD = rnd(2.2, 3.6);
          take(); c.noFace = true; c.mx = dir; c.run = room > 220;
          f.dir = near.x >= f.x ? 1 : -1;
          return true;
        }
      }
    }
  }

  // ---- 5. Добивание: враг потерял равновесие — это бесплатный удар.
  if (opp && opp.hp > 0 && ['push_stagger', 'stagger_fall', 'overextend'].includes(opp.state)) {
    if (dist < 330 && m.finishT <= 0) m.finishT = rnd(.5, .9);
    if (m.finishT > 0 && dist < 240) {
      take();
      f.dir = toward;
      if (dist > 110) { c.mx = toward; c.run = dist > 180; return true; }
      if (f.attackWait > 0) { c.mx = dist < 60 ? -toward : 0; return true; }
      m.finishT = 0;
      m.combo = [3, 0, 1];              // апперкот в потерявшего равновесие
      m.comboI = 0; m.comboGap = 0;
      return true;
    }
  }

  // ---- 6. Подсечка: по бегущему на меня и по тому, кто закрылся сверху.
  if (opp && dist < 190 && Math.abs((opp.gy || f.gy) - f.gy) < 70 && f.y < 8) {
    const charging = (opp.state === 'run' || opp.state === 'dash' || opp.dive) &&
      (f.x - opp.x) * (opp.dir || toward) > -20;
    const guarding = opp.state === 'guard' && dist < 132;
    const crouched = opp.state === 'duck' && dist < 150;
    const impulsive = dist < 128 && Math.random() < dt * 1.1;
    if (m.sweepCD <= 0 && (charging || guarding || crouched || impulsive)) {
      take();
      f.dir = toward;
      if (dist > 126) { c.mx = toward; return true; }
      c.atk = 5;                                   // sweep
      c.punch = true;
      m.sweepCD = rnd(3.2, 5.4);
      f.attackWait = Math.max(f.attackWait, rnd(.5, .8));
      return true;
    }
  }

  // ---- 7. Приманка: на низком здоровье отступаю, чтобы враг бросился.
  if (m.baitT > 0) {
    take();
    const away = dx >= 0 ? -1 : 1;
    const room = away > 0 ? f.maxX - f.x : f.x - f.minX;
    c.noFace = true;
    f.dir = dx >= 0 ? 1 : -1;
    c.mx = room > 70 ? away : 0;
    return true;
  }
  if (live && m.pileT <= 0 && f.hp < f.maxHp * .4 && m.baitCD <= 0 && m.sweepCD <= 0) {
    if (dist > 140 && dist < 300) { m.baitT = rnd(.6, 1); m.baitCD = rnd(3, 6); return true; }
    m.baitCD = rnd(1, 2);
  }

  // ---- 8. Труп. Победитель берёт тело за ногу и оттаскивает его в сторону,
  //      оставляя на полу мазок. Только когда рядом нет живых врагов.
  if (m.drag) {
    const body = m.drag;
    const ok = all.includes(body) && body.hp <= 0 && body.rag;
    const threatNear = opp && opp.hp > 0 && dist < 250;
    if (!ok || m.dragT <= 0 || threatNear) {
      if (ok) body.draggedBy = null;
      f.dragBody = null;
      m.drag = null; m.dragGrab = false; m.dragT = 0; m.dragCD = rnd(6, 13);
    } else {
      take();
      // Нога, за которую берутся: ближайшая к бойцу стопа.
      const R = body.rag.p;
      const ankle = Math.abs(R.aN.x - f.x) <= Math.abs(R.aF.x - f.x) ? R.aN : R.aF;
      if (!m.dragGrab) {
        // подойти к стопе и взяться за неё
        f.dir = ankle.x >= f.x ? 1 : -1;
        if (Math.abs(ankle.x - f.x) > 34) {
          c.mx = f.dir; c.run = Math.abs(ankle.x - f.x) > 120;
          return true;
        }
        m.dragGrab = true;
        f.dragBody = body;                 // с этого кадра руки держат ногу
        m.dragDir = (f.maxX - f.x) > (f.x - f.minX) ? 1 : -1;
      }
      // Тянем спиной вперёд, лицом к телу: корпус наклонён, шаг короткий.
      const face = -m.dragDir;
      f.dir = face;
      c.noFace = true;
      const room = m.dragDir > 0 ? f.maxX - f.x : f.x - f.minX;
      // С усилием: тянем рывками, а не ровным шагом.
      const tug = Math.sin(Game.time * 5.1) > -.35 ? 1 : .2;
      c.mx = room > 26 ? m.dragDir * tug : 0;
      // Тело не замораживаем: оно остаётся в регдолле и тянется за ногу,
      // поэтому руки, голова и вторая нога живут сами.
      if (body.rag.frozen || body.rag.sleeping) body.rag.wake();
      const target = f.x + face * 32;
      const pull = Math.max(-7, Math.min(7, target - ankle.x));
      if (Math.abs(pull) > .15) {
        // Тащим всё тело за ногу, но не замораживаем его: регдолл продолжает
        // жить, поэтому голова, руки и вторая нога болтаются сами.
        for (const k in R) { R[k].x += pull; R[k].px += pull; }
      }
      m.dragAcc -= dt;
      if (m.dragAcc <= 0 && Math.abs(pull) > 1.1) {
        m.dragAcc = .1;
        const bf = Game.fx && Game.fx.bloodField;
        if (bf) {
          const gy = body.gy;
          // мазок только от того, что действительно волочится по полу
          if (R.pel.y > gy - 34) bf.add(R.pel.x + rnd(-6, 6), gy + rnd(-2, 0), 'drip', 1, false, gy, -m.dragDir * 50);
          if (R.head.y > gy - 30 && Math.random() < .6)
            bf.add(R.head.x + rnd(-8, 8), gy + rnd(-2, 2), 'drip', 1, false, gy, -m.dragDir * 40);
          const sh = R.kN.y > gy - 30 ? R.kN : R.kF;
          if (sh.y > gy - 22) bf.add(sh.x + rnd(-5, 5), gy + rnd(-1, 1), 'drip', 1, false, gy, -m.dragDir * 35);
        }
      }
      return true;
    }
  }
  if (!live && m.dragCD <= 0 && f.y < 4) {
    const threat = all.some(e => e !== f && e.hp > 0 && Math.abs(e.x - f.x) < 330);
    if (!threat) {
      const body = all.find(e => e !== f && e.hp <= 0 && e.rag && e.rag.frozen &&
        !e.draggedBy && Math.abs(e.x - f.x) < 300);
      if (body) {
        m.drag = body; body.draggedBy = f; m.dragGrab = false; f.dragBody = null;
        m.dragT = rnd(2.4, 4.4); m.dragAcc = 0;
        return true;
      }
    }
    m.dragCD = rnd(2, 4);
  }

  // ---- 8. Когда рядом никого нет — человеческие паузы.
  if (m.flourishCD <= 0) {
    m.flourishCD = rnd(9, 18);
    const threat = all.some(e => e !== f && e.hp > 0 && Math.abs(e.x - f.x) < 380);
    if (!threat && f.state === 'idle' && f.y < 4 && !(f.flourishT > 0)) {
      const corpse = all.find(e => e.hp <= 0 && Math.abs(e.x - f.x) < 260);
      const bloody = (f.wounds?.head?.length || 0) + (f.wounds?.torso?.length || 0) > 3;
      const kind = corpse ? 'look' : f.hp < f.maxHp * .45 ? 'breathe' : bloody ? 'wipe'
        : Math.random() < .5 ? 'shake' : 'spit';
      if (startFlourish(f, kind)) { take(); return true; }
    }
  }

  return false;
}
