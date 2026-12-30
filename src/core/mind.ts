// @ts-nocheck
/*  Ситуационный слой ИИ.
 *
 *  Базовый автобой (AutoCombat в ядре) ведёт обычный обмен ударами. Этот
 *  модуль включается только в тех случаях, где обмен неуместен, и на пару
 *  кадров забирает управление: добить оглушённого, подсечь бегущего, выйти
 *  из клещей двух врагов, отступить и выманить, а когда врагов рядом нет —
 *  утереться, отдышаться, сплюнуть.
 *
 *  Правила те же, что у базового ИИ: решение принимается не каждый кадр, а
 *  по событию, и живёт назначенное время. Поэтому боец не дёргается.
 */
import { Game } from './world';
import { startFlourish } from './combat';

const rnd = (a, b) => a + Math.random() * (b - a);

function fresh(f) {
  return (f.mind || (f.mind = {
    sweepCD: rnd(.5, 1.6),      // после подсечки нужно снова встать в стойку
    finishT: 0,                 // сколько ещё добиваю оглушённого
    regroupT: 0, regroupDir: 0, regroupCD: 0,
    baitT: 0, baitCD: rnd(2, 5),
    flourishCD: rnd(4, 12),
  }));
}

export function updateMind(f, dt, opp, all) {
  if (!f || f.hp <= 0) return false;
  const m = fresh(f);
  const c = f.ctrl;
  const st = f.state;

  m.sweepCD -= dt; m.finishT -= dt; m.regroupT -= dt;
  m.regroupCD -= dt; m.baitT -= dt; m.baitCD -= dt; m.flourishCD -= dt;

  const idle = st === 'idle';
  const movable = idle || st === 'run';
  if (!movable) return false;

  const take = () => { c.mx = 0; c.punch = false; c.run = false; c.jump = false; c.hop = false; c.crouch = false; };

  // ---- 1. Клещи: враги с двух сторон. Рву линию, а не бьюсь в середине.
  if (m.regroupT > 0) {
    take();
    c.noFace = true;
    const dir = m.regroupDir;
    const room = dir > 0 ? f.maxX - f.x : f.x - f.minX;
    c.mx = room > 60 ? dir : 0;
    return true;
  }
  if (m.regroupCD <= 0) {
    const foes = all.filter(e => e !== f && e.hp > 0 && !e.friends?.has?.(f.id) && Math.abs(e.x - f.x) < 300 &&
      Math.abs((e.gy || 0) - f.gy) < 80);
    if (foes.length >= 2) {
      const near = foes.reduce((a, b) => (Math.abs(a.x - f.x) <= Math.abs(b.x - f.x) ? a : b));
      const left = foes.some(e => e.x < f.x - 70), right = foes.some(e => e.x > f.x + 70);
      if (left && right) {
        // Ухожу в сторону, где больше места, сохраняя лицо к ближнему.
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

  // ---- 2. Добивание: противник «плывёт» — это бесплатный удар.
  if (opp && opp.state === 'dizzy' && opp.hp > 0) {
    const dx = opp.x - f.x, dist = Math.abs(dx), toward = dx >= 0 ? 1 : -1;
    if (dist < 330) {
      take();
      f.dir = toward;
      if (dist > 108) {
        c.mx = toward;
        c.run = dist > 190;
        return true;
      }
      if (f.attackWait > 0) { c.mx = dist < 60 ? -toward : 0; return true; }
      // Апперкот отправляет в полёт: по оглушённому это читается как казнь.
      c.atk = 3;
      c.punch = true;
      f.attackWait = rnd(.55, .8);
      return true;
    }
  }

  // ---- 3. Подсечка: по бегущему на меня и по тому, кто закрылся сверху.
  if (opp && Math.abs(opp.x - f.x) < 190 && Math.abs((opp.gy || f.gy) - f.gy) < 70 && f.y < 8) {
    const dx = opp.x - f.x, dist = Math.abs(dx), toward = dx >= 0 ? 1 : -1;
    const charging = (opp.state === 'run' || opp.state === 'dash' || opp.dive) &&
      (f.x - opp.x) * (opp.dir || toward) > -20;
    const guarding = opp.state === 'guard' && dist < 132;
    const crouched = opp.state === 'duck' && dist < 150;
    if (m.sweepCD <= 0 && (charging || guarding || crouched)) {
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

  // ---- 4. Приманка: на низком здоровье отступаю, чтобы враг бросился.
  if (m.baitT > 0) {
    take();
    const dx = opp ? opp.x - f.x : 0;
    const away = dx >= 0 ? -1 : 1;
    const room = away > 0 ? f.maxX - f.x : f.x - f.minX;
    c.noFace = true;
    f.dir = dx >= 0 ? 1 : -1;
    c.mx = room > 70 ? away : 0;
    return true;
  }
  if (opp && f.hp < f.maxHp * .4 && m.baitCD <= 0 && opp.state !== 'ragdoll' && m.sweepCD <= 0) {
    const dist = Math.abs(opp.x - f.x);
    if (dist > 140 && dist < 300) {
      m.baitT = rnd(.6, 1); m.baitCD = rnd(3, 6);
      return true;
    }
    m.baitCD = rnd(1, 2);
  }

  // ---- 5. Когда рядом никого нет — человеческие паузы.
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
