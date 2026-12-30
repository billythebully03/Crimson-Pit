/*  Классы бойцов.
 *
 *  Рукопашные — весь наземный бой: удары, захваты, броски, подсечки.
 *  Летуны — те, кто умеет отрываться от земли: парят, летают с перезарядкой,
 *  врезаются в пол, таскают жертву и жгут лазером.
 *
 *  Класс задаёт не только поведение, но и то, что боец умеет в воздухе,
 *  поэтому таблица живёт отдельно от внешности (characters.ts).
 */
import type { SkinKey } from './characters';

export type FighterClass = 'melee' | 'flyer';

export const FIGHTER_CLASS: Record<SkinKey, FighterClass> = {
  jane: 'melee',
  negan: 'melee',
  homelander: 'flyer',
  walt: 'melee',
  saul: 'melee',
  chester: 'melee',
  tubtrooper: 'melee',
  hector: 'melee',
};

export const CLASS_INFO: Record<FighterClass, { label: string; note: string }> = {
  melee: { label: 'РУКОПАШНЫЕ', note: 'удары, захваты, броски' },
  flyer: { label: 'ЛЕТУНЫ', note: 'полёт, лазер, слэм' },
};

export const classOf = (skin: SkinKey): FighterClass => FIGHTER_CLASS[skin] || 'melee';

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
