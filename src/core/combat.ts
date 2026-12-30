// @ts-nocheck
/*  Темп боя: оглушение и «плывущее» состояние.
 *
 *  Модуль ничего не рисует и не знает про физику — он только переводит
 *  бойца в состояние 'dizzy' и обратно. Вызывается из ядра (engine.ts)
 *  одной строкой в начале Fighter.update и одним case в машине состояний,
 *  поэтому остальной боевой код остался нетронутым.
 */
import { Game } from './world';

const rnd = (a, b) => a + Math.random() * (b - a);

/*  Общие настройки темпа боя: пауза между ударами, окно оглушения и то,
 *  сколько тяжёлых попаданий подряд отправляют в состояние «плывёт».
 *  Числа подобраны так, чтобы обмен ударами читался: успеваешь увидеть
 *  замах, попадание и реакцию, а не свалку из одновременных ударов. */
export const COMBAT_TUNING = {
  dazeHits: 3,          // столько попаданий подряд
  dazeWindow: 2.6,      // за такое окно (с)
  dazeMin: 1.05,        // минимальное оглушение (с)
  dazeMax: 1.85,
  dazeDamageMul: 1.25,  // по оглушённому бьют больнее
  heavyHeadDaze: .72,   // шанс оглушения от тяжёлого удара в голову
  coalesce: .35,        // насколько гасится скорость при оглушении
};

/* Позы «плывёт»: корпус качается, руки вялые, колени подгибаются. */
const D = { px: 0, H: 84, tl: 9, hd: 3, a1: 40, e1: 115, c1: 1, a2: 15, e2: 140, c2: 1, f1x: 24, f1h: 0, fa1: 0, f2x: -22, f2h: 0, fa2: 0, mo: 0, ey: 0, gx: 55, gy: 16, bt: 162, bg: 1 };
const P = o => Object.assign({}, D, o);

export function dizzyPose(f) {
  const t = f.t, s = f.st, w = Math.sin(t * 5.2 + f.seed) * Math.sin(t * 2.1);
  const drift = Math.sin(s * 3.4 + f.seed);
  return P({
    H: 80 + Math.sin(t * 3.1) * 2.2,
    tl: 10 + w * 9,
    hd: 6 + w * 12,
    px: Math.sin(t * 2.4) * 4,
    a1: 16 + w * 14, e1: 34 + Math.sin(t * 4.1) * 16, c1: 0,
    a2: -6 + w * 12, e2: 40 + Math.cos(t * 3.7) * 16, c2: 0,
    f1x: 18 + drift * 8, f1h: Math.max(0, drift) * 5,
    f2x: -16 - drift * 8, f2h: Math.max(0, -drift) * 5,
    mo: .35 + Math.abs(w) * .25,
    ey: .5,
  });
}

/* Состояние оглушения: боец не действует, гасит скорость, качается. */
export function dizzyState(f, dt) {
  f.vx *= Math.exp(-dt * 4.5);
  const dur = f.dazeDur || 1.2;
  if (f.st >= dur) {
    f.state = 'idle';
    f.st = 0;
    f.invT = .22;          // микро-окно после выхода, чтобы не заспамить
    f.dazeDur = 0;
    f.ctrl.mx = 0;
    return;
  }
  f.dizzyAlpha = Math.min(1, (f.dizzyAlpha || 0) + dt * 4);
  f.dir = f.dazeFace || f.dir;
}

/* Счётчик попаданий: три подряд за окно — и боец «плывёт». */
export function postHitTick(f, dt) {
  if (!f.hitStreak) f.hitStreak = 0;
  if (f.hitStreak > 0 && f.state !== 'hit') {
    f.hitStreakT = (f.hitStreakT || 0) - dt;
    if (f.hitStreakT <= 0) { f.hitStreak = 0; f.hitStreakT = 0; }
  }
  if (f.state === 'dizzy') return;
  if (f.hp <= 0) return;
  if (f.state !== 'hit') return;
  const queued = f.dazeQueued > 0;
  const tooMany = f.hitStreak >= COMBAT_TUNING.dazeHits;
  if (!queued && !tooMany) return;
  const heavy = f.dazeQueued || 0;
  f.dazeQueued = 0;
  f.state = 'dizzy';
  f.st = 0;
  f.dazeDur = Math.max(heavy, rnd(COMBAT_TUNING.dazeMin, COMBAT_TUNING.dazeMax));
  f.dazeFace = f.dir;
  f.vx *= COMBAT_TUNING.coalesce;
  f.hitStreak = 0;
  f.dizzyAlpha = 1;
  f.boxing = false;
  f.guardT = 0;
  if (f.fx) f.fx.puff(f.rig ? f.rig.head.x : f.x, (f.rig ? f.rig.head.y : f.gy - 160) + 4, 3, .5);
  Game.shakeAt(0, f.x, f.gy);
}
