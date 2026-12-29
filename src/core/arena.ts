/*  Карта — как в People Playground: ровный серый фон и чёрный пол в профиль.
 *
 *  Камера зафиксирована, зума нет, пол один и на всю ширину. Ничего не
 *  двигается: карта рисуется один раз в буфер и потом только копируется.
 */
export const ARENA_GROUND = 468;   // линия пола в мировых координатах
export const ARENA_EDGE = 46;      // насколько близко боец подходит к стене
const WALL_W = 12;                  // толщина чёрных стен по краям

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

  // пол: чёрный, в профиль, с тонкой светлой кромкой сверху
  ctx.fillStyle = '#0a0a0b';
  ctx.fillRect(0, ground, W, H - ground);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(0, ground, W, 1);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, ground + 1, W, 2);
  // редкая штриховка внутри плиты, чтобы низ не выглядел пустым
  for (let y = ground + 12; y < H; y += 14) {
    ctx.fillStyle = y % 28 === ground % 28 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y, W, 1);
  }

  // чёрные стены по краям — та же плита, поставленная вертикально
  for (const x of [0, W - WALL_W]) {
    ctx.fillStyle = '#0a0a0b';
    ctx.fillRect(x, 0, WALL_W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x + (x === 0 ? WALL_W - 1 : 0), 0, 1, H);
  }
  // стык стены и пола
  ctx.fillStyle = '#000';
  ctx.fillRect(0, ground - 2, WALL_W, 2);
  ctx.fillRect(W - WALL_W, ground - 2, WALL_W, 2);
  ctx.restore();
}
