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

  // серый фон, как в PP
  ctx.fillStyle = '#878787';
  ctx.fillRect(0, 0, W, H);

  // чуть более тёмная полоса у самого пола — чтобы силуэты читались
  const shade = ctx.createLinearGradient(0, ground - 120, 0, ground);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.06)');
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
 *  в материал, а не наклеенной на него. В кадре остаётся один drawImage. */
export function drawFloorTexture(ctx, W, H, ground) {
  for (let y = ground + 2; y < H; y += 6) {
    for (let x = 0; x < W; x += 6) {
      const h = (Math.imul(x + 13, 2654435761) ^ Math.imul(y + 7, 40503)) >>> 0;
      if (h % 5 === 0) continue;
      ctx.fillStyle = `rgba(255,255,255,${(0.006 + (h % 9) * 0.0045).toFixed(3)})`;
      ctx.fillRect(x, y, 6, 6);
    }
  }
  // редкие тёмные вкрапления — как раковины в бетоне
  for (let y = ground + 8; y < H; y += 18) {
    for (let x = (y % 36); x < W; x += 42) {
      ctx.fillStyle = 'rgba(0,0,0,0.20)';
      ctx.fillRect(x + 6, y, 6, 6);
    }
  }
  // редкая штриховка внутри плиты, чтобы низ не выглядел пустым
  for (let y = ground + 12; y < H; y += 14) {
    ctx.fillStyle = y % 28 === ground % 28 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y, W, 1);
  }
  // отдельные мелкие пиксели: плита шероховатая, а не полосатая
  for (let y = ground + 3; y < H; y += 3) {
    for (let x = 0; x < W; x += 3) {
      const h = (Math.imul(x + 31, 2246822519) ^ Math.imul(y + 17, 3266489917)) >>> 0;
      if (h % 11) continue;
      ctx.fillStyle = h % 3 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.28)';
      ctx.fillRect(x, y, 3, 3);
    }
  }
}
