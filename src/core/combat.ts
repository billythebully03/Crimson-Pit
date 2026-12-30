// @ts-nocheck
/*  Мелочи боя, которые не трогают физику.
 *
 *  Здесь живут два независимых слоя: короткие «человеческие» биты (позы
 *  поверх стойки) и общие константы темпа. Вызывается из ядра (engine.ts)
 *  одной строкой в начале Fighter.update, поэтому остальной боевой код
 *  остался нетронутым.
 */
import { Game } from './world';

const rnd = (a, b) => a + Math.random() * (b - a);

/*  Общие настройки темпа боя: пауза между ударами, окно оглушения и то,
 *  сколько тяжёлых попаданий подряд отправляют в состояние «плывёт».
 *  Числа подобраны так, чтобы обмен ударами читался: успеваешь увидеть
 *  замах, попадание и реакцию, а не свалку из одновременных ударов. */
export const COMBAT_TUNING = {
  heavyHeadStagger: .5,  // шанс, что тяжёлый удар в голову свалит с ног
  revengeT: 3.2,         // сколько боец помнит обидчика
};

/*  Базовая поза: всё остальное считается от неё. */
const D = { px: 0, H: 84, tl: 9, hd: 3, a1: 40, e1: 115, c1: 1, a2: 15, e2: 140, c2: 1, f1x: 24, f1h: 0, fa1: 0, f2x: -22, f2h: 0, fa2: 0, mo: 0, ey: 0, gx: 55, gy: 16, bt: 162, bg: 1 };
const P = o => Object.assign({}, D, o);

/*  «Человеческие» микро-действия. Короткие бытовые движения в паузах боя:
 *  утереться от крови, отдышаться, сплюнуть, передёрнуть плечами. Они не
 *  меняют состояние бойца и не трогают физику — только позу, поэтому их
 *  можно включать где угодно и в любой момент оборвать ударом или шагом.
 */
export function startFlourish(f, kind) {
  if (!f || f.flourishT > 0 || f.hp <= 0) return false;
  const dur = kind === 'breathe' ? 2.8 : kind === 'look' ? 2.2 : kind === 'wipe' ? 2.0 : 1.5;
  f.flourishKind = kind;
  f.flourishDur = dur;
  f.flourishT = dur;
  return true;
}

export function flourishTick(f, dt) {
  if (!(f.flourishT > 0)) return;
  const c = f.ctrl;
  if (f.state !== 'idle' || f.hp <= 0 || c.mx || c.punch || c.run || c.jump || c.crouch) { f.flourishT = 0; return; }
  f.flourishT = Math.max(0, f.flourishT - dt);
}

export function flourishPose(f) {
  const u = 1 - f.flourishT / (f.flourishDur || 1);   // 0 → 1 за время бита
  const s = Math.sin(clamp01(u) * Math.PI);           // мягкий вход и выход
  const kind = f.flourishKind;
  if (kind === 'breathe') {
    // Руки на коленях, корпус вниз, дыхание: плечи поднимаются на вдохе.
    const breath = Math.sin(u * Math.PI * 4) * s;
    return P({
      H: 84 - 16 * s, tl: 9 + 16 * s, hd: 3 + 15 * s, px: -2 * s,
      a1: 40 - 10 * s, e1: 115 - 105 * s, c1: 1,
      a2: 15 - 4 * s, e2: 140 - 122 * s, c2: 1,
      f1x: 24 - 6 * s, f2x: -22 + 4 * s, fa1: 16 * s, fa2: 16 * s,
      mo: .25 + .12 * breath,
    });
  }
  if (kind === 'wipe') {
    // Тыльная сторона ладони идёт по лицу сбоку вниз, голова упирается.
    const pass = Math.sin(Math.min(1, Math.max(0, (u - .18) / .64)) * Math.PI);
    return P({
      H: 84 + 1.5 * s, tl: 9 - 3 * s, hd: 3 + 8 * s, px: -1 * s,
      a1: 40 + 74 * s + 9 * pass, e1: 115 - 62 * s, c1: 1,
      a2: 15 + 6 * s, e2: 140 - 10 * s, c2: 1,
      f1x: 24, f2x: -22, mo: .3 * s,
    });
  }
  if (kind === 'spit') {
    // Голова вниз, короткий рывок — и назад.
    const jerk = u > .45 && u < .72 ? 1 : 0;
    return P({
      H: 84 + 2 * jerk, tl: 9 + 10 * s - 6 * jerk, hd: 3 + 20 * s - 12 * jerk, px: 2 * s,
      a1: 40 - 6 * s, e1: 115 + 8 * s, c1: 1,
      a2: 15 - 4 * s, e2: 140 + 6 * s, c2: 1,
      f1x: 24, f2x: -22, mo: .9 * jerk + .35 * s,
    });
  }
  if (kind === 'shake') {
    // Передёрнуть плечами и головой, стряхивая кровь с рук.
    const wob = Math.sin(u * Math.PI * 6) * s;
    return P({
      H: 84 + wob, tl: 9 + wob * 2, hd: 3 + wob * 7, px: wob * 1.2,
      a1: 40 - 12 * s + wob * 8, e1: 115 + 20 * s, c1: 1,
      a2: 15 - 10 * s - wob * 8, e2: 140 + 18 * s, c2: 1,
      f1x: 24, f2x: -22, mo: .2,
    });
  }
  // look — поворот корпуса и головы к трупу или к ушедшему противнику
  return P({
    H: 84, tl: 9 + 4 * s, hd: 3 + 14 * s, px: 1 * s,
    a1: 40 - 4 * s, e1: 115 + 6 * s, c1: 1,
    a2: 15 + 2 * s, e2: 140, c2: 1,
    f1x: 24, f2x: -22, mo: .2,
  });
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

/*  Тик боя: держит «человеческие» паузы и память об обидчике.
 *  Оглушения больше нет — тяжёлые удары роняют с ног через обычный
 *  стаггер движка, а не через отдельное «плывущее» состояние. */
export function postHitTick(f, dt) {
  flourishTick(f, dt);
  if (f.revengeT > 0) {
    f.revengeT -= dt;
    if (f.revengeT <= 0) f.revengeOn = null;
  }
}

/*  Волочение тела. Боец идёт спиной вперёд, лицом к трупу, наклонён к нему,
 *  колени согнуты, шаг короткий и тяжёлый: видно, что тащит вес. Руки на
 *  ноге ставит ядро (IK на голень), здесь только корпус и ноги. */
export function dragPose(f) {
  const ph = (f.t || 0) * 4.6;
  const s = Math.sin(ph), step = Math.max(0, s), lift = Math.max(0, -s);
  return P({
    H: 64 + step * 2, tl: 40 + s * 3.5, hd: 17 + s * 2, px: 5 - s * 1.5,
    a1: 66, e1: 34, c1: 0, a2: 58, e2: 40, c2: 0,
    f1x: 21 + s * 10, f1h: step * 6, fa1: s * 12,
    f2x: -21 - s * 9, f2h: lift * 6, fa2: -s * 12,
    mo: .08 * step,
  });
}

/*  Износ. Чем меньше здоровья, тем ниже корпус и тяжелее плечи: боец
 *  подбирает руку к ушибленному боку, голова опущена, шаг короче. Это поза,
 *  а не состояние, поэтому её можно накладывать на ходьбу и на стойку. */
export function wearPose(tp, f) {
  if (!f || f.hp <= 0) return tp;
  // только свободные позы: авторские позы ударов и падений не трогаем
  if (!['idle', 'run', 'guard', 'duck'].includes(f.state)) return tp;
  const w = Math.max(0, Math.min(1, 1 - f.hp / Math.max(1, f.maxHp || 100)));
  if (w < .18) return tp;
  const k = Math.min(1, (w - .18) / .82);
  const out = Object.assign({}, tp);
  const breath = Math.sin((f.t || 0) * (3.1 + k * 3.4)) * k;
  out.H -= 3 + 5 * k + breath * 1.2;
  out.tl += 4 + 7 * k;
  out.hd += 3 + 9 * k;
  out.px -= 1.5 * k;
  // передняя рука подобрана к рёбрам, кисть на боку
  out.a1 = out.a1 * (1 - .55 * k) + 26 * .55 * k;
  out.e1 = out.e1 * (1 - .45 * k) + 118 * .45 * k;
  out.c1 = 1;
  out.mo = Math.max(out.mo || 0, breath * .35);
  return out;
}
