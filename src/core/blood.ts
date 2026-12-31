// @ts-nocheck
/*
 * Blood on the floor is a small, connected pixel field rather than a stack of
 * translucent stamps. Neighboring drops join into one shape, so a growing
 * puddle has one outline and a mostly uniform interior. Coordinates are world
 * coordinates; the same field is used for both rendering and foot contacts.
 */
/*  Кровь рисуется крупными пиксельными блоками: 12 px — это в четыре раза
 *  крупнее прежних трёх. Мелкая «пудра» из трёхпиксельных точек читалась как
 *  шум, а не как кровь; блок 12 px держит пиксельный стиль и виден сразу. */
const Q = 12;
const STRIDE = 1024, ROW_ORIGIN = 512;
const MAX_GROUPS = 260;
const MAX_CELLS = 12000;
// Small, irregular pixel masks remove local patches of dried blood. Rotation
// and reflection are chosen separately for every stamp, so drying does not
// sweep uniformly along the outline or erase the pool in a fixed order.
const DRY_SPRITES = [
  [[0,0],[1,0],[0,1],[1,1],[-1,1]],
  [[0,0],[-1,0],[1,0],[2,0],[0,1]],
  [[0,0],[0,1],[1,1],[1,2],[-1,0]],
  [[0,0],[1,0],[2,0],[1,-1],[2,1],[3,1]],
  [[0,0],[-1,0],[0,-1],[1,-1],[1,0],[0,1]],
  [[0,0],[1,0],[0,1],[-1,1],[0,2],[1,2]],
];
// The upper deck has negative world y; reserve half the row space for it.
const key = (x, y) => x * STRIDE + y + ROW_ORIGIN;
const column = k => Math.floor(k / STRIDE);
const row = k => k - column(k) * STRIDE - ROW_ORIGIN;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const seedNow = () => {
  if (globalThis.crypto?.getRandomValues) {
    const value = new Uint32Array(1); globalThis.crypto.getRandomValues(value); return value[0];
  }
  return (Date.now() ^ Math.floor((globalThis.performance?.now?.() || 0) * 1000)) >>> 0;
};

export class BloodField {
  constructor(width, ground, seed = seedNow()) {
    this.width = width; this.ground = ground; this.state = (seed >>> 0) || 1;
    this.cells = new Map(); this.groups = new Set(); this.sources = new Map(); this.version = 0;
  }
  random() {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 4294967296;
  }
  range(a, b) { return a + this.random() * (b - a); }
  resize(width, ground) { this.width = width; this.ground = ground; }
  clear() { this.cells.clear(); this.groups.clear(); this.sources.clear(); this.version++; }
  isPuddle(group) {
    // A couple of isolated flecks, even a large impact fleck, cannot splash.
    return !!group && group.drops >= 3 && group.cells.size >= 8;
  }
  hasPuddles(floor = null) {
    for (const group of this.groups) {
      if (!this.isPuddle(group)) continue;
      const first = group.cells.values().next().value;
      if (floor === null || Math.abs(row(first) * Q - floor) < 64) return true;
    }
    return false;
  }
  merge(into, from) {
    if (!from || from === into || !this.groups.has(from)) return;
    for (const k of from.cells) { into.cells.add(k); this.cells.set(k, into); }
    into.drops += from.drops; into.mass += from.mass;
    into.venousMass = (into.venousMass || 0) + (from.venousMass || 0);
    this.groups.delete(from);
  }
  addCell(group, x, y) {
    if (y + ROW_ORIGIN < 0 || y + ROW_ORIGIN >= STRIDE) return;
    const k = key(x, y), existing = this.cells.get(k);
    if (existing && existing !== group) this.merge(group, existing);
    // Adjacent patches also become the same puddle, without an internal seam.
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const other = this.cells.get(key(x + dx, y + dy));
      if (other && other !== group) this.merge(group, other);
    }
    group.cells.add(k); this.cells.set(k, group);
  }
  bridge(group, ax, ay, bx, by) {
    // A one-cell-wide irregular neck makes nearby drops physically contiguous.
    let x = ax, y = ay; this.addCell(group, x, y);
    while (x !== bx || y !== by) {
      if (x !== bx) { x += Math.sign(bx - x); this.addCell(group, x, y); }
      if (y !== by) { y += Math.sign(by - y); this.addCell(group, x, y); }
    }
  }
  add(x, y, kind = 'drip', size = 1, venous = false, floor = this.ground, vx = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const cx = Math.round(clamp(x, 0, this.width) / Q);
    // Side view: every drop lands on the ground line itself, so the pool is a
    // flat sliver on the floor in profile — not a patch with fake depth.
    // Кровь в этом мире всегда ложится на пол: в профиль у неё нет ни
    // высоты в воздухе, ни «глубины» в кадре. Поэтому любая капля садится
    // на поверхность плиты, а не висит там, где её выбило из тела.
    const surfaceRow = Math.floor(floor / Q);
    const cy = Math.max(surfaceRow, Math.round(clamp(y, floor - 40, floor + 9) / Q));
    // Быстрая капля не оставляет круглую кляксу: она вытягивается мазком
    // вдоль своего полёта, как будто впитывается в пол на лету.
    const speed = Math.abs(vx || 0);
    let small;
    if (speed > 90 && kind !== 'seep') {
      const dir = Math.sign(vx) || 1;
      const len = Math.max(1, Math.min(5, Math.round(speed / 70)));
      small = [[0, 0]];
      for (let i = 1; i <= len; i += 1) {
        small.push([dir * i, 0]);
        if (i > 1 && i % 2 === 0) small.push([dir * i, i % 4 === 0 ? 1 : -1]);
      }
    } else {
      small = kind === 'drip' || kind === 'splash' ? [[0,0],[1,0]] : [[-1,0],[0,0],[1,0],[0,1]];
      if (kind === 'hit' && size > 3) small.push([-1,1], [1,1]);
    }

    // Look for near neighbors around the *new* drop, rather than merging all
    // puddles merely because their bounding boxes happen to overlap.
    const nearby = new Map();
    for (const [sx, sy] of small) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const owner = this.cells.get(key(cx + sx + dx, cy + sy + dy));
      if (!owner) continue;
      const d = Math.abs(dx) + Math.abs(dy);
      const old = nearby.get(owner);
      if (!old || d < old.d) nearby.set(owner, { d, ax: cx + sx, ay: cy + sy, bx: cx + sx + dx, by: cy + sy + dy });
    }
    const candidates = [...nearby.keys()].sort((a, b) => b.cells.size - a.cells.size);
    const group = candidates[0] || { cells: new Set(), drops: 0, mass: 0, venousMass: 0,
      age:0, dryAfter:this.range(20,30), dryMode:this.random()<.5?'edge':'inside',
      dryClock:0, dryCredit:0, dryHoles:new Set(), dryStartSize:0 };
    if (!candidates.length) this.groups.add(group);
    for (const other of candidates.slice(1)) this.merge(group, other);
    for (const link of nearby.values()) this.bridge(group, link.ax, link.ay, link.bx, link.by);
    for (const [dx, dy] of small) this.addCell(group, cx + dx, cy + dy);
    const amount = kind === 'splash' ? 0 : kind === 'hit' ? clamp(size / 2.5, 1, 1.8) : kind === 'seep' ? 1.15 : 1;
    if (amount) {
      group.drops++;
      // New blood makes the connected puddle wet again; incidental splashes
      // do not postpone drying forever.
      group.age=0;group.dryAfter=this.range(20,30);group.dryClock=0;group.dryCredit=0;
      group.dryStartSize=0;group.dryHoles.clear();
    }
    group.mass += amount;
    if (venous) group.venousMass = (group.venousMass || 0) + amount;

    // Swelling is driven by deposits *near this location*, not by the total
    // mass of an already-connected pool. Otherwise every new fleck on a large
    // pool would expand the whole shoreline and rapidly flood the arena.
    const bx = Math.floor(cx / 4), by = Math.floor(cy / 3);
    if (amount) this.sources.set(key(bx, by), Math.min(100, (this.sources.get(key(bx, by)) || 0) + amount));
    let localMass = 0;
    if (amount) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      localMass += (this.sources.get(key(bx + dx, by + dy)) || 0) * (dx ? .5 : 1) * (dy ? .6 : 1);
    if (amount && group.drops >= 2 && localMass >= 2.2) {
      // Жидкость растекается в стороны и впитывается вглубь плиты: в профиль
      // лужа — это пятно на поверхности, уходящее в материал пола.
      //  Радиус растекания считается в клетках, а клетка теперь вчетверо
      //  крупнее: чтобы лужа не расползалась ковром на пол-арены, клеток
      //  должно быть вчетверо меньше.
      const root = Math.sqrt(localMass);
      const rx = Math.min(3, Math.max(1, Math.round(.6 + root * .3)));
      const ry = Math.min(2, Math.max(0, Math.floor(root * .2)));
      const phase = Math.floor(this.random() * 10000);
      for (let dy = 0; dy <= ry; dy += 1) {
        const taper = Math.sqrt(Math.max(0, 1 - (dy / (ry + .65)) ** 2));
        const wiggle = (((Math.imul(dy + 19, 1103515245) + phase) >>> 8) % 3) - 1;
        const extent = Math.max(1, Math.round(rx * taper) + wiggle);
        const offset = dy === 0 ? 0 : (((phase + dy * 17) % 3 + 3) % 3) - 1;
        for (let dx = -extent + offset; dx <= extent + offset; dx += 1) this.addCell(group, cx + dx, cy + dy);
      }
    }
    this.trim();
    this.version++;
    return group;
  }
  update(dt) {
    if (!(dt>0)) return;
    let changed=false;
    for (const group of [...this.groups]) {
      group.age=(group.age||0)+dt;
      if (group.age<group.dryAfter) continue;
      if (!group.dryStartSize) group.dryStartSize=group.cells.size;
      group.dryClock+=dt;
      if (group.dryClock<.15) continue;
      const elapsed=group.dryClock;group.dryClock=0;
      group.dryCredit+=(group.dryStartSize/12)*elapsed;
      let count=Math.floor(group.dryCredit);group.dryCredit-=count;
      if (!count) continue;
      const neighbors=k=>{const x=column(k),y=row(k);return [key(x-1,y),key(x+1,y),key(x,y-1),key(x,y+1)];};
      let candidates=[...group.cells].filter(k=>group.dryMode==='edge'
        ?neighbors(k).some(n=>!group.cells.has(n))
        :neighbors(k).some(n=>group.dryHoles.has(n)));
      if (!candidates.length&&group.dryMode==='inside') {
        // Start a hole at a random interior point, not always at the centre.
        const inside=[...group.cells].filter(k=>neighbors(k).every(n=>group.cells.has(n)));
        const choices=inside.length?inside:[...group.cells];
        if(choices.length)candidates=[choices[Math.floor(this.random()*choices.length)]];
      }
      count=Math.min(count,group.cells.size);
      let removed=0;
      while(removed<count&&candidates.length){
        const index=Math.floor(this.random()*candidates.length),anchor=candidates[index];
        candidates[index]=candidates[candidates.length-1];candidates.pop();
        if(!group.cells.has(anchor))continue;
        const sprite=DRY_SPRITES[Math.floor(this.random()*DRY_SPRITES.length)];
        const turn=Math.floor(this.random()*4),flip=this.random()<.5?-1:1;
        const ax=column(anchor),ay=row(anchor);
        for(const [sx,sy] of sprite){
          let dx=sx*flip,dy=sy;
          for(let t=0;t<turn;t++)[dx,dy]=[-dy,dx];
          const k=key(ax+dx,ay+dy);
          if(removed>=count||!group.cells.has(k))continue;
          group.cells.delete(k);if(this.cells.get(k)===group)this.cells.delete(k);
          if(group.dryMode==='inside')group.dryHoles.add(k);
          removed++;changed=true;
        }
      }
      // Keep unused credit when a small hole has only a few frontier pixels.
      group.dryCredit+=count-removed;
      const previousMass=group.mass;
      group.mass=Math.max(0,group.mass-removed*Math.max(.01,group.mass/(group.cells.size+removed||1)));
      if(previousMass>0)group.venousMass=(group.venousMass||0)*group.mass/previousMass;
      if(!group.cells.size)this.groups.delete(group);
    }
    if(changed){this.version++;if(!this.groups.size)this.sources.clear();}
  }
  trim() {
    // Bound memory and redraw cost in an unattended, indefinitely running game.
    let removed = false;
    while (this.groups.size > MAX_GROUPS || this.cells.size > MAX_CELLS) {
      const oldest = this.groups.values().next().value;
      if (!oldest) break;
      for (const k of oldest.cells) if (this.cells.get(k) === oldest) this.cells.delete(k);
      this.groups.delete(oldest); removed = true;
    }
    // Discard stale local concentrations when old floor blood is evicted.
    if (removed) this.sources.clear();
  }
  puddleAtFoot(x, ground = this.ground) {
    // Floor depth is flattened in this side view: a foot at ground level can
    // contact the nearby visible portion of a puddle a little farther forward.
    const cx = Math.round(x / Q);
    const top = Math.floor((ground - 18) / Q), bottom = Math.ceil((ground + 1) / Q);
    for (let dx = -2; dx <= 2; dx++) for (let y = top; y <= bottom; y++) {
      const group = this.cells.get(key(cx + dx, y));
      if (this.isPuddle(group)) return group;
    }
    return null;
  }
  contactAtFoot(x, ground = this.ground) {
    // A visible single drop can leave a faint trace, but cannot produce a
    // splash. Measure deposits around the contact, not the total mass of a
    // giant connected pool: its distant edge can still be quite dry.
    const cx = Math.round(x / Q);
    const top = Math.floor((ground - 18) / Q), bottom = Math.ceil((ground + 1) / Q);
    let group = null;
    for (let dx = -2; dx <= 2; dx++) for (let y = top; y <= bottom; y++) {
      const candidate = this.cells.get(key(cx + dx, y));
      if (candidate && candidate.mass > 0 && (!group || candidate.mass > group.mass)) group = candidate;
    }
    if (!group) return null;
    const bx = Math.floor(cx / 4), by = Math.floor(Math.round((ground + 9) / Q) / 3);
    let local = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -2; dy <= 2; dy++)
      local += (this.sources.get(key(bx + dx, by + dy)) || 0) * (dx ? .5 : 1) * (dy ? .6 : 1);
    const intensity = clamp(.1 + .9 * Math.sqrt(Math.min(1, local / 18)), .1, 1);
    return { group, intensity, splashable: this.isPuddle(group) };
  }
  isInterior(k) {
    const x = column(k), y = row(k);
    return this.cells.has(key(x - 1, y)) && this.cells.has(key(x + 1, y)) &&
      this.cells.has(key(x, y - 1)) && this.cells.has(key(x, y + 1));
  }
  /*  Кровь как часть материала пола.
   *
   *  Никакого слоя поверх карты: метод пишет прямо в пиксели буфера плиты.
   *  Цвет лужи не задан константой — он выбирается по тому же хешу, что и
   *  зерно пола, и дополнительно умножается на фактическую яркость пикселя
   *  под ним. Поэтому зерно плиты продолжается сквозь кровь, а её край не
   *  режется ровной линией: он растворяется дизерингом в тех же пикселях.
   */
  paintPixels(data, width, x0, y0) {
    const hash = (x, y) => ((Math.imul(x + 13, 2654435761) ^ Math.imul(y + 7, 40503)) >>> 0);
    const height = data.length / 4 / width;
    // поверхность плиты: кровь не может висеть в воздухе над полом
    const surface = Math.round(this.ground);
    // Шесть глубин: у поверхности кровь свежая и чуть блестит, ниже она
    // уходит в материал плиты и темнеет по тону, а не по прозрачности.
    const TONES = {
      venous: [[62, 10, 18], [52, 8, 15], [42, 7, 13], [33, 6, 11], [25, 5, 9], [18, 3, 7]],
      art:    [[88, 12, 25], [76, 11, 22], [64, 10, 19], [52, 8, 16], [40, 7, 12], [30, 5, 10]],
    };
    const write = (wx, wy, r, g, b, a) => {
      if (wy < surface) return;
      const oy = wy - y0, ox = wx - x0;
      if (oy < 0 || oy >= height || ox < 0 || ox >= width) return;
      const i = (oy * width + ox) * 4;
      if (a >= 1) {
        data[i] = Math.min(255, Math.round(r));
        data[i + 1] = Math.min(255, Math.round(g));
        data[i + 2] = Math.min(255, Math.round(b));
      } else {
        // Край не выключен пикселями, а растворён в них: кровь смешана с
        // материалом плиты, поэтому зерно пола проходит сквозь кайму.
        data[i] = Math.round(data[i] * (1 - a) + Math.min(255, r) * a);
        data[i + 1] = Math.round(data[i + 1] * (1 - a) + Math.min(255, g) * a);
        data[i + 2] = Math.round(data[i + 2] * (1 - a) + Math.min(255, b) * a);
      }
      data[i + 3] = 255;
    };
    for (const group of this.groups) {
      const venous = (group.venousMass || 0) > group.mass * .5;
      const tones = venous ? TONES.venous : TONES.art;
      // лужа, а не одиночный мазок: только у неё есть глубина и потёк
      const deep = !venous && group.cells.size >= 8;
      for (const k of group.cells) {
        const cx = column(k), cy = row(k);
        const interior = this.isInterior(k);
        // верхняя кромка лужи: клетка без соседа сверху
        const rim = !group.cells.has(key(cx, cy - 1));
        // мокрый блеск и потёк вниз — только у настоящей лужи
        const body = group.cells.has(key(cx, cy + 1));
        // Тон зависит от того, насколько глубоко в плите сидит эта клетка:
        // у тонкого мазка он один, у глубокой лужи темнеет книзу.
        let below = 0;
        while (below < 3 && group.cells.has(key(cx, cy + 1 + below))) below += 1;
        const tone = tones[below];
        for (let py = 0; py < Q; py += 1) {
          const wy = cy * Q + py;
          for (let px = 0; px < Q; px += 1) {
            const wx = cx * Q + px;
            const h = hash(wx, wy);
            const i = (wy - y0) * width + (wx - x0);
            if (i < 0) continue;
            // яркость пикселя плиты под кровью: зерно продолжается внутри
            const lum = (data[i] * 2 + data[i + 1] * 3 + data[i + 2]) / 6;
            const k2 = .85 + Math.min(.5, lum / 38);
            const pore = (h % 5 === 0) ? .78 : (h % 17 === 0 ? .6 : 1);
            const wet = deep && body && wy <= surface + 1 ? 1.22 : 1;
            const edge = rim ? .72 : 1;
            let r = tone[0] * k2 * pore * edge * wet;
            let g = tone[1] * k2 * pore * edge * wet;
            let b = tone[2] * k2 * pore * edge * wet;
            // редкая живая точка: кровь ещё не высохла
            if (interior && h % 41 === 0) { r = 96; g = 14; b = 22; }
            // Сама кромка пола под кровью не просвечивает: там лужа лежит на
            // поверхности, поэтому покрытие полное, а не размытое.
            const cover = interior || wy <= surface + 1 ? 1 : .45 + (h % 5) * .11;
            write(wx, wy, r, g, b, cover);
          }
        }
        // Потёк: у лужи кровь уходит вглубь плиты неровными языками, поэтому
        // под поверхностью появляется объём, а не плоская полоса.
        if (deep && body && (hash(cx, cy + 5) % 5) < 3) {
          const run = 1 + (hash(cx + 2, cy) % 2);
          for (let t = 1; t <= run * 2; t += 1) {
            const wy = cy * Q + Q - 1 + t;
            const fade = 1 - t / (run * 2 + 1.5);
            for (let px = 0; px < Q; px += 1) {
              const wx = cx * Q + px;
              const h = hash(wx, wy);
              if ((h % 4) > 2.2 - fade * 1.5) continue;
              const tone = tones[Math.min(5, below + 1)];
              const i = (wy - y0) * width + (wx - x0);
              if (i < 0) continue;
              const lum = (data[i] * 2 + data[i + 1] * 3 + data[i + 2]) / 6;
              const k2 = .85 + Math.min(.5, lum / 38);
              write(wx, wy, tone[0] * k2, tone[1] * k2, tone[2] * k2, .35 + fade * .5);
            }
          }
        }
      }
    }
  }
}
