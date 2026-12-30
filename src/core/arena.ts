/*  Карта — как в People Playground: ровный серый фон и чёрный пол в профиль.
 *
 *  Никаких рамок и бордюров: край кадра не должен цеплять глаз. Камера
 *  зафиксирована, зума нет, пол один и на всю ширину. Карта рисуется один
 *  раз в буфер и потом только копируется.
 */
export const ARENA_GROUND = 468;   // линия пола в мировых координатах
export const ARENA_EDGE = 34;      // насколько близко боец подходит к краю

export function drawArena(ctx, W, H, ground = ARENA_GROUND) {
  // трансформация буфера сохраняется: арена живёт в мировых координатах
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = false;

  /*  Серый фон, как в PP. Ровный серый — это правильно для читаемости, но
   *  кадр от него плоский: верх чуть темнее, к полу светлее, по краям мягкая
   *  виньетка. Разница в четыре процента — глаз читает глубину, силуэты не
   *  страдают. */
  ctx.fillStyle = '#878787';
  ctx.fillRect(0, 0, W, H);
  const wall = ctx.createLinearGradient(0, 0, 0, ground);
  wall.addColorStop(0, 'rgba(0,0,0,0.055)');
  wall.addColorStop(.55, 'rgba(255,255,255,0.018)');
  wall.addColorStop(1, 'rgba(0,0,0,0.03)');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, ground);

  // виньетка: внимание к центру сцены
  const vig = ctx.createRadialGradient(W * .5, ground * .62, Math.min(W, H) * .22,
    W * .5, ground * .62, Math.max(W, H) * .78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.10)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, ground);

  // чуть более тёмная полоса у самого пола — чтобы силуэты читались
  const shade = ctx.createLinearGradient(0, ground - 120, 0, ground);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, ground - 120, W, 120);

  drawFloorBase(ctx, W, H, ground);
  ctx.restore();
}

/*  Плита пола: тон и кромка. Зерно и кровь ложатся уже в неё. */
export function drawFloorBase(ctx, W, H, ground) {
  ctx.fillStyle = '#0c0c0f';
  ctx.fillRect(0, ground, W, H - ground);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(0, ground, W, 1);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, ground + 1, W, 2);
}

/*  Зерно плиты. Ложится в тот же буфер материала пола, что и кровь, поэтому
 *  лужа и бетон получают одну и ту же текстуру, а кровь читается впечатанной
 *  в материал, а не наклеенной на него. В кадре остаётся один drawImage.
 *
 *  Порядок как у художника по текстурам: сначала крупные пятна заливки, потом
 *  швы между плитами, потом трещины, и только в конце — мелкая пыль и раковины.
 *  Наоборот нельзя: крупное поверх мелкого рассыпается в шум. */
export function drawFloorTexture(ctx, W, H, ground) {
  // 1. пятна заливки: плита набрана секциями, тон гуляет на пару процентов
  for (let y = ground; y < H; y += 34) {
    for (let x = 0; x < W; x += 34) {
      const h = (Math.imul(x + 7, 2654435761) ^ Math.imul(y + 3, 40503)) >>> 0;
      if (h % 3) continue;
      ctx.fillStyle = `rgba(255,255,255,${(0.007 + (h % 5) * 0.004).toFixed(3)})`;
      ctx.fillRect(x, y, 34, 34);
    }
  }
  // 2. швы плит: тёмная щель и светлая кромка над ней — по ним пол читается
  //    литым бетоном, а не чёрной полосой
  const joints = [];
  for (let y = ground + 62; y < H; y += 96) joints.push(y);
  for (const jy of joints) {
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    ctx.fillRect(0, jy - 1, W, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, jy, W, 2);
  }
  for (const jx of [212, 494, 806, 1090]) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(jx, ground + 2, 2, H - ground);
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    ctx.fillRect(jx + 2, ground + 2, 1, H - ground);
  }
  // 3. трещины: ломаная, идущая вниз-вбок от шва
  const crack = (x0, y0, len, seed) => {
    let x = x0, y = y0;
    for (let i = 0; i < len; i += 1) {
      const h = (Math.imul(i + seed, 2246822519) ^ Math.imul(seed + 11, 40503)) >>> 0;
      x += (h % 3) - 1;
      y += h % 2;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x, y, 1, 1);
      if (h % 5 === 0) ctx.fillRect(x + 1, y, 1, 1);
    }
  };
  crack(150, ground + 14, 46, 7);
  crack(520, ground + 8, 38, 19);
  crack(880, ground + 20, 52, 31);
  crack(1120, ground + 10, 30, 43);
  // 4. раковины и пыль: редко и мелко, только чтобы плита не была картонной
  for (let y = ground + 3; y < H; y += 3) {
    for (let x = 0; x < W; x += 3) {
      const h = (Math.imul(x + 31, 2246822519) ^ Math.imul(y + 17, 3266489917)) >>> 0;
      if (h % 13) continue;
      ctx.fillStyle = h % 3 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.3)';
      ctx.fillRect(x, y, 3, 3);
    }
  }
}
