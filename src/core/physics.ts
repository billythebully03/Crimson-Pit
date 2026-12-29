// @ts-nocheck
/*  PibsPhy6 / контакт с поверхностями.
 *
 *  В оригинале эти три функции жили в props.ts, потому что умели ставить
 *  регдолл на мебель. Мебели в проекте больше нет, поэтому остался только
 *  пол: та же сигнатура, та же роль в решателе, но без предметов.
 */
export function ragdollFloor(game, f, point) {
  return { top: f.gy, prop: null };
}

export function ragdollSurface(game, f, point, previousBottom) {
  return null; // поверхностей, на которые можно упасть, нет
}

export function ragdollPropImpact(game, f, prop, speed) {}
