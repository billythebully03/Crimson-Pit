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
 *    - хват за шею на промахе врага (не всегда: шанс от класса);
 *    - выход из боя под способность: пока враг встаёт, отойти и бросить;
 *    - прыжок через лежачего, когда место на бросок только за телом;
 *    - третий лишний: подождать чужую драку со стороны или влезть в неё;
 *    - выход из клещей двух врагов и отступление-приманка;
 *    - «человеческие» паузы, когда рядом никого нет.
 *
 *  Правило одно: решение принимается по событию и живёт назначенное время.
 *  Ничего не пересчитывается каждый кадр — иначе боец начинает дёргаться.
 */
import { Game } from './world';
import { startFlourish } from './combat';
import { safeToVault } from './engine';
import { classOf } from './classes';
import { abilityReady, abilityBusy, castAbility, sofaOverhead, laserThreat, abilitiesOf, abilityCdLeft } from './abilities';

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
/*  Чужая драка. Свежим считается удар не старше этого окна — по нему и видно,
 *  что двое заняты друг другом, а не просто стоят рядом на арене. */
const DUEL_FRESH = 1.4;
const DUEL_RANGE = 150;

const FLOOR = ['ragdoll', 'getup', 'stagger_fall', 'push_stagger'];

function swinging(a, b) {
  if (Math.abs(a.x - b.x) > DUEL_RANGE) return false;
  const hit = (n, m) => n.lastHitTarget === m && (n.t - (n.lastAttackEnd ?? -9)) < DUEL_FRESH;
  if (hit(a, b) || hit(b, a)) return true;
  if (a.state === 'attack' || b.state === 'attack') return true;
  // Один уже на полу — драка не кончилась, она просто ушла в партер.
  return (FLOOR.includes(a.state) || FLOOR.includes(b.state)) && Math.abs(a.x - b.x) < 120;
}

/*  Двое живых, не я, бьют друг друга прямо сейчас. */
function duelAmong(f, all) {
  let best = null;
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const a = all[i], b = all[j];
      if (a === f || b === f || a.hp <= 0 || b.hp <= 0) continue;
      if (swinging(a, b)) best = [a, b];
    }
  }
  return best;
}

/*  Меня прямо сейчас бьют — тогда не до наблюдений. */
function underFire(f, all) {
  return all.some(e => e !== f && e.hp > 0 && e.lastHitTarget === f &&
    (e.t - (e.lastAttackEnd ?? -9)) < .8);
}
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
function keepAway(f, opp, c, st, need) {
  if (st !== 'idle' && st !== 'run' && st !== 'guard') return false;
  const tward = opp.x >= f.x ? 1 : -1;
  const away = -tward;
  const dxa = Math.abs(opp.x - f.x);
  const room = away > 0 ? f.maxX - f.x : f.x - f.minX;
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
    vault: null, vaultT: 0, downBreath: null,
    third: null, thirdKey: null, thirdUntil: 0, thirdRoll: 0, thirdPair: null,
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

  /*  ---- 0б2. Луч. Лазер не наводится: направление выбрано один раз, и линия
   *  стоит, пока он её держит. Значит, из неё можно уйти — и кто успел
   *  сообразить, тот приседает и валится в сторону. Кто не успел — горит.
   *  Это попытка, а не телепорт: часть бойцов просто не реагирует. */
  const beam = laserThreat(f);
  if (beam) {
    if (f.beamOf !== beam.c) {
      f.beamOf = beam.c;
      f.beamT = Math.random() < .7 ? Game.time + rnd(.10, .34) : Infinity;
    }
    if (Game.time >= f.beamT && (st === 'idle' || st === 'run' || st === 'guard')) {
      const away = f.x < beam.c.caster.x ? -1 : 1;
      c.mx = 0; c.punch = false; c.run = false; c.jump = false;
      c.atk = undefined; c.hop = false; c.noFace = true;
      f.dir = away;
      //  Присесть — самая низкая поза, которая у него есть; отскок — если
      //  есть куда прыгать. Одно из двух, а не оба сразу.
      if (Math.random() < .55) { c.crouch = true; f.mindAct = 'duck'; }
      else { c.crouch = false; c.hop = true; f.mindAct = 'dodge'; }
      if (st === 'guard') { f.state = 'idle'; f.st = 0; }
      f.beamT = Game.time + rnd(.65, 1.2);
      return true;
    }
  } else if (f.beamOf) { f.beamOf = null; f.beamT = null; }

  // Дальше почти каждому блоку нужны одни и те же величины.
  const take = () => { c.mx = 0; c.punch = false; c.run = false; c.jump = false; c.hop = false; c.crouch = false; };
  const dx = opp ? opp.x - f.x : 0;
  const dist = Math.abs(dx);
  const toward = dx >= 0 ? 1 : -1;
  const dxa = dist;
  const breakOff = opp ? AWAY_WINDOW.includes(opp.state) : false;
  const moveable = st === 'idle' || st === 'run' || st === 'guard';

  /*  ---- 0в. Через тело на свободную сторону.
   *
   *  Пока враг лежит, его тело — забор посреди арены: с этой стороны места
   *  на бросок уже нет, а с той — сколько угодно. Перемахнуть через него
   *  быстрее, чем обходить, и это ровно то, что делает человек, которому
   *  нужна дистанция: разбежался — прыжок — и он уже за спиной.
   *
   *  Прыжок не обязан случиться: половину таких окон боец просто отходит
   *  шагом. Решение принимается один раз на окно, а не каждый кадр. */
  const hasAbilities = abilitiesOf(f.skin).length > 0;
  if (hasAbilities && breakOff && opp && opp.hp > 0 && (st === 'idle' || st === 'run') && f.y < 6) {
    m.vaultT -= dt;
    if (m.vault && (m.vault !== opp || opp.state === 'getup' || opp.hp <= 0)) m.vault = null;
    if (m.vaultT <= 0) {
      m.vault = null;
      const away = opp.x >= f.x ? -1 : 1;
      // roomHere — сколько места остаётся за моей спиной, roomBeyond — сколько
      // его на той стороне тела. Прыгаем, только когда там заметно просторнее.
      const roomHere = away > 0 ? f.maxX - f.x : f.x - f.minX;
      const roomBeyond = away > 0 ? f.x - f.minX : f.maxX - f.x;
      // Тело должно лежать и не собираться вставать прямо сейчас: по
      // летящему не прыгают, а поднимающегося перепрыгивать поздно.
      const lying = safeToVault(opp, .5);
      if (st === 'idle' && lying && dist > 58 && dist < 170 &&
          roomBeyond > roomHere + 120 && Math.random() < .5) {
        m.vault = opp; m.vaultT = 1.1;
      } else {
        m.vaultT = rnd(.6, 1.1);      // окно рассмотрели, и без прыжка
      }
    }
    if (m.vault === opp) {
      // Тело поехало или уже поднимается — план снимаем и не бежим в него.
      const usable = dist > 42 && safeToVault(opp, .45);
      if (!usable) {
        m.vault = null; m.vaultT = rnd(.7, 1.2);
      } else {
        take();
        f.dir = toward;
        c.mx = dist > 62 ? toward : 0;
        c.run = true;
        f.mindAct = 'vault';
        // Движок сам проверит, что тело лежит, ещё не встаёт и за ним есть
        // место; если нет — прыжка не будет и план снимется по таймеру.
        if (st === 'run' && f.startBodyJump(opp)) { m.vault = null; m.vaultT = rnd(.4, .8); }
        return true;
      }
    }
  }

  /*  ---- 0г0. Разбег под дальний выстрел.
   *  Лазер бьёт только с дистанции — это единственная причина, по которой
   *  Хоумлендер пятится от врага, который стоит на ногах и может бить. Он не
   *  убегает: идёт спиной вперёд, лицом к врагу, и только пока тот не машет
   *  руками. Полторы секунды — и всё: не оторвался, значит дерётся. */
  m.roomT = Math.max(0, (m.roomT || 0) - dt);
  m.roomCD = Math.max(0, (m.roomCD || 0) - dt);
  if (opp && opp.hp > 0 && moveable && f.y < 6 && (!m.combo || breakOff) && m.roomCD <= 0) {
    const ranged = abilitiesOf(f.skin).find(a => a.ranged && abilityCdLeft(f, a.id) <= 0);
    const want = ranged ? ranged.minRange + SAFE_GAP : 0;
    //  Пятиться спиной можно только от того, кто сейчас не бьёт: иначе это
    //  не разбег под выстрел, а подставленная челюсть.
    const danger = opp.state === 'attack' && Math.abs(opp.x - f.x) < 170;
    //  Если прямо сейчас уже есть чем ударить с этой дистанции — не пятимся,
    //  а бьём: разбег нужен только тогда, когда способность не достаёт.
    const canHitNow = abilitiesOf(f.skin).some(a => abilityCdLeft(f, a.id) <= 0 &&
      dxa >= a.minRange + SAFE_GAP * .6 && dxa <= a.maxRange);
    if (ranged && dxa < want && !danger && !canHitNow) {
      const away = toward > 0 ? -1 : 1;
      const room = away > 0 ? f.maxX - f.x : f.x - f.minX;
      if (room > 90 && m.roomT < 2.2) {
        m.roomT += dt;
        take();
        c.mx = away; c.run = false; c.noFace = true;
        f.dir = toward;
        f.mindAct = 'room';
        if (st === 'guard') { f.state = 'idle'; f.st = 0; }
        return true;
      }
      if (m.roomT >= 2.2) { m.roomT = 0; m.roomCD = 3.5; }
    } else if (ranged && dxa >= want) m.roomT = 0;
  }

  /*  ---- 0г. Способность. Фокус — это не удар в обмен, а выход из боя.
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
  if ((!m.combo || breakOff) && moveable && opp && opp.hp > 0 && f.y < 6 && abilityReady(f)) {
    const opts = abilitiesOf(f.skin).filter(a => abilityCdLeft(f, a.id) <= 0 && dxa <= a.maxRange);
    // Из готовых берём ту, что уже стоит броска (дистанция с запасом), и из
    // них — самую дальнобойную: диван важнее кружки и ждёт своего захода
    // шестнадцать секунд. Если ни одна ещё не в полосе — берём самую
    // дальнобойную вообще и отходим под неё.
    //  Запас на побег нужен там, где бросок идёт с дистанции. Ближней
    //  способности (уход в небо) запас не нужен: она и есть выход из боя.
    const gapFor = a => a.minRange + (a.melee ? 0 : SAFE_GAP);
    const byPower = (a, b) => b.minRange - a.minRange;
    const want = opts.filter(a => dxa >= gapFor(a)).sort(byPower)[0] ||
      opts.filter(a => dxa >= a.minRange).sort(byPower)[0] || null;
    const need = want ? gapFor(want) : 0;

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
    if (want && keepAway(f, opp, c, st, need)) {
      m.combo = null; m.comboI = 0;   // серия рвётся: выходим, а не дожимаем
      return true;
    }
  }

  /*  ---- 0д. Враг в отключке, а бросок ещё не готов. Стоять над телом
   *  бессмысленно: время уходит на ноги — на дистанцию той способности,
   *  которая вернётся первой. Это не «убегать во что бы то ни стало»:
   *  пока враг на ногах, никакого отхода нет, а если он уже встаёт —
   *  боец остаётся там, откуда достанет. */
  if (breakOff && opp && opp.hp > 0 && moveable && f.y < 6 && !abilityReady(f)) {
    const list = abilitiesOf(f.skin);
    if (list.length) {
      const soon = list.slice().sort((a, b) => abilityCdLeft(f, a.id) - abilityCdLeft(f, b.id))[0];
      if (keepAway(f, opp, c, st, soon.minRange + SAFE_GAP)) {
        m.combo = null; m.comboI = 0;
        return true;
      }
    }
  }

  /*  ---- 0е. И перевести дух. Пока враг встаёт, есть секунды на вдох:
   *  руки на колени, плечи ходят. Один раз на окно, и только если действительно
   *  вымотан, — иначе это выглядело бы позой ожидания. */
  if (!breakOff) m.downBreath = null;
  if (breakOff && opp && opp.id !== m.downBreath && st === 'idle' && dist > 95 &&
      f.hp < f.maxHp * .55 && f.y < 4) {
    m.downBreath = opp.id;
    take();
    if (startFlourish(f, 'breathe')) { f.mindAct = 'breathe'; return true; }
  }

  const movable = st === 'idle' || st === 'run';
  // Серия продолжается и после удара: пока боец не сбит, план не бросаем.
  if (m.combo && (st === 'ragdoll' || st === 'hit' || st === 'push_stagger' || st === 'stagger_fall')) {
    m.combo = null; m.comboI = 0; m.comboCD = rnd(.8, 1.6);
  }
  if (m.combo && st === 'attack') return false;
  if (!movable) return false;

  const live = opp && opp.hp > 0 && !DOWN.includes(opp.state);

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
  //      Условие было `!live`, то есть «враг лежит», и весь блок не срабатывал
  //      никогда: открытый боец ведь стоит. Теперь контратака работает, а
  //      вместе с ней и хват за шею на промахе.
  if (live && opp && m.counterCD <= 0) {
    const open = opp.state === 'overextend' || opp.state === 'guard_recoil';
    if (open && dist < 230) {
      take();
      f.dir = toward;
      if (dist > 120) { c.mx = toward; c.run = dist > 170; return true; }
      /*  Промах по мне — это не только окно для серии. За шею берут не всегда:
       *  шанс свой у каждого класса (БОЕЦ охотнее ФОКУСНИКА), и только когда
       *  враг уже в пределах захода. Дальше всё решает движок: заход со спины
       *  и хват — это state 'flank' и 'choke' с вырыванием и ответным броском. */
      const dodgedMe = opp.state === 'overextend' && opp.overextendFor === f;
      // В свалке за шею не берут: хват — это две с половиной секунды, и
      // третий рядом успеет пробить по затылку. Дерутся так один на один.
      const crowd = all.some(e => e !== f && e !== opp && e.hp > 0 && Math.abs(e.x - f.x) < 240);
      if (dodgedMe && !crowd && st === 'idle' && dist <= 170 && f.chokeCD <= 0 &&
          Math.random() < classOf(f.skin).choke && f.startFlank(opp)) {
        f.mindAct = 'choke';
        m.combo = null; m.comboI = 0;
        m.counterCD = rnd(1.8, 3.2);
        return true;
      }
      // Вложиться в контратаку — тоже не обязанность: у ФОКУСНИКА половина
      // таких окон уходит на ноги, а не в серию.
      if (Math.random() >= classOf(f.skin).counter) return false;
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

  /*  ---- 3. Третий лишний.
   *
   *  Когда двое уже бьют друг друга, третий не обязан лезть в свалку. Для
   *  фокусника это вообще лучший момент: он стоит в стороне, держит свою
   *  дистанцию и работает из-за спины, а в драку входит к тому, кто из неё
   *  вышел. Класс решает, что перевешивает — охота ввязаться или выждать
   *  (БОЕЦ лезет часто, ФОКУСНИК почти никогда).
   *
   *  Решение одно на пару и живёт несколько секунд: пока двое возятся, оно
   *  только продлевается, и пауза на подъём с пола его не сбрасывает — иначе
   *  третий входил бы в бой ровно в тот момент, когда один из двоих упал.
   *  Зато и «стоять вечно» не выйдет: пары расходятся, и он входит сам. */
  const duel = duelAmong(f, all);
  if (duel) {
    const key = `${duel[0].id}-${duel[1].id}`;
    if (m.thirdKey !== key || Game.time >= m.thirdRoll) {
      m.thirdKey = key;
      m.third = Math.random() < classOf(f.skin).pile ? 'join' : 'watch';
      m.thirdRoll = Game.time + rnd(2.4, 4.2);
      m.thirdUntil = m.thirdRoll;
    } else if (m.third === 'watch') {
      m.thirdUntil = Math.max(m.thirdUntil, Game.time + .9);
    }
    m.thirdPair = duel;
  }
  if (m.third === 'watch' && Game.time < m.thirdUntil && !m.combo) {
    const pair = m.thirdPair;
    const pairAlive = pair && all.includes(pair[0]) && all.includes(pair[1]) &&
      pair[0].hp > 0 && pair[1].hp > 0;
    if (pairAlive && !underFire(f, all) && (st === 'idle' || st === 'run')) {
      const cx = (pair[0].x + pair[1].x) / 2;
      const d = Math.abs(cx - f.x), face = cx >= f.x ? 1 : -1;
      take();
      f.dir = face; c.noFace = true;
      if (d < 250) c.mx = -face;              // свалка подошла — отходим
      else if (d > 370) c.mx = face;          // и слишком далеко — подходим
      c.run = d < 200;
      f.mindAct = 'watch';
      return true;
    }
  }

  // ---- 3а. Свалка: на этой жертве уже висит другой. Если класс решил, что
  //          я в это лезу, вхожу сразу, без второго порога, и стараюсь зайти
  //          с другой стороны.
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
  //      По лежачему не бьём: нога проходит над телом, это только поза.
  if (live && dist < 190 && Math.abs((opp.gy || f.gy) - f.gy) < 70 && f.y < 8) {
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
