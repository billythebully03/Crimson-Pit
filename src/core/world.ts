// @ts-nocheck
/*  Единственное состояние мира.
 *
 *  Ядро (engine.ts) ссылается на этот объект из методов бойца и ИИ. Сам объект
 *  наполняется и оживает в game.ts: там же статичная арена, спавн, цикл и рендер.
 *  Здесь только поля, чтобы у ядра не было циклического импорта.
 */
import { BloodField } from './blood';

export const Game = {
  // --- геометрия мира (статичная, без камеры) ---
  W: 960,          // ширина мира в юнитах, подгоняется под пропорции экрана
  H: 540,          // высота кадра
  gy: 468,         // линия пола
  S: 1,            // масштаб буфера отрисовки
  cv: null,
  ctx: null,

  // --- время и тряска ---
  time: 0,
  paused: false,
  hs: 0,           // hit stop
  ts: 1, tsT: 0,   // замедление на нокдауне
  allowGrabs: false,   // клинч и бросок через себя выключены: бой только на ударах
  allowChokes: true,   // удушение — не клинч: один держит за шею, второй вырывается
  shake: 0,
  shakeSources: [],

  // --- сущности ---
  fighters: [],
  lamps: [],       // в этой сборке фонарей нет: ИИ сам увидит пустой список
  props: [],       // предметов нет
  propDebris: [],
  droppedBats: [],
  ducks: [],
  cars: [],
  pendingCalls: [],
  special: null,
  socialMode: false,
  autoSpawn: false,
  shiftCrouch: false,
  koCount: 0,
  clinch: null,    // двое в захвате: { a, b, t, p, sep, knee, ... } (clinch.ts)
  abilities: [],   // идущие способности: { def, caster, victim, t, ... } (abilities.ts)
  abilityLayer: null,   // слой отрисовки способностей (создаётся по требованию)
  skinSprites: null,    // спрайты скинов из ядра: из них режутся куски тела

  // --- слои и фон (создаются в game.ts) ---
  bg: null,
  dc: null, dctx: null,
  fx: null,
  camera: { x: 480, y: 270, zoom: 1 },  // камера не двигается и не масштабируется
};

export function createBloodField(W, gy) { return new BloodField(W, gy); }
