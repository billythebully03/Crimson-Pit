// Заглушки вырезанных систем. Всё, что здесь экспортируется, НЕ входит в архив
// (социальный аспект, предметы, способности, песочница, декорации, звук).
// Каждая заглушка — ничего не делает и возвращает пустое значение. Заменяйте
// по мере переделки; список ссылок в engine.ts — это список швов.

// Аудитория, знак, мебель, радио, машины, стул, ванна — всё удалено.
export class Audience { constructor(..._a: any[]) {} update(..._a: any[]) {} draw(..._a: any[]) {} }
export class LedSign { constructor(..._a: any[]) {} update(..._a: any[]) {} draw(..._a: any[]) {} }
export const SIGN_WIDTH = 0, SIGN_TOP = 0, SIGN_HEIGHT = 0, CAR_HALF = 0;
export const BAT_LENGTH = 0, BAT_HEIGHT = 0;

// Утки Табтрупера (способность).
export const DUCK_RELEASE = 0, DUCK_THROW_DURATION = 0;
export const drawDuck = (..._a: any[]) => {};
export const launchDuck = (..._a: any[]) => null as any;
export const updateDucks = (..._a: any[]) => {};

// Предметы: пропсы, переноска, оружие в руках.
export const PROP_KINDS: string[] = [];
export const CARRY_KINDS: string[] = [];
export const WEAPON_KINDS: string[] = [];
export const RADIO_PICKUP_GRAB_AT = 0, RADIO_PICKUP_LIFT_DURATION = 0;
export const spawnProp = (..._a: any[]) => null as any;
export const drawProp = (..._a: any[]) => {};
export const drawProps = (..._a: any[]) => {};
export const drawPropFront = (..._a: any[]) => {};
export const updateProps = (..._a: any[]) => {};
export const disposeProps = (..._a: any[]) => {};
export const resolveFighterProps = (..._a: any[]) => {};
export const strikeProp = (..._a: any[]) => false;
export const ragdollSurface = (..._a: any[]) => null as any;
// Без предметов опора одна — пол карты (уровень ног бойца).
export const ragdollFloor = (G: any, f: any, _p: any) => ({ prop: null, top: (f && f.gy) ?? G.gy });
export const ragdollPropImpact = (..._a: any[]) => {};
export const navigateProps = (..._a: any[]) => {};
export const propBounds = (..._a: any[]) => ({ left: 0, right: 0, top: 0, bottom: 0 });
export const flipProp = (..._a: any[]) => false;
export const removeProp = (..._a: any[]) => false;
export const grabCarried = (..._a: any[]) => null as any;
export const positionCarried = (..._a: any[]) => {};
export const dropCarried = (..._a: any[]) => null as any;
export const dropAllCarried = (..._a: any[]) => {};
export const equipCarried = (..._a: any[]) => null as any;
export const carriedWeapons = (..._a: any[]) => [] as any[];
export const canCarry = (..._a: any[]) => false;
export const stowsCarriedWeapon = (..._a: any[]) => false;
export const drawPhone = (..._a: any[]) => {};
export const drawHeldAxe = (..._a: any[]) => {};
export const drawDroppedAxe = (..._a: any[]) => {};
export const drawFamilyDesert = (..._a: any[]) => {};
export const drawMercedes = (..._a: any[]) => {};
export const drawGuitarShape = (..._a: any[]) => {};
export const getBatSprite = (..._a: any[]) => null as any;
export const drawWheelchairBack = (..._a: any[]) => {};
export const drawWheelchairFront = (..._a: any[]) => {};
export const drawLantern = (..._a: any[]) => {};

// Социальный ИИ: разговоры, музыка, дружба, команды, поведение.
export const initSocial = (..._a: any[]) => {};
export const befriend = (..._a: any[]) => {};
export const socialOpponent = (..._a: any[]) => null as any;
export const updateSocialAI = (..._a: any[]) => {};
export const updateCombatSocial = (..._a: any[]) => {};
export const avoidSocialCrowd = (..._a: any[]) => {};
export const noticeSocialHit = (..._a: any[]) => {};
export const socialCombatPair = (..._a: any[]) => null as any;
export const endSocial = (..._a: any[]) => {};
export const commandSocial = (..._a: any[]) => false;
export const canConverse = (..._a: any[]) => false;
export const underThreat = (..._a: any[]) => false;
export const updateSocialEffects = (..._a: any[]) => {};
export const drawSocialEffects = (..._a: any[]) => {};
export const drawBehaviorIcons = (..._a: any[]) => {};
export const isBehavior = (..._a: any[]) => false;
export const DANCE_RATE = 0, DANCE_DURATION = 0;
export const danceStepOffset = (..._a: any[]) => 0;

// Песочница, пистолет, радио, разрезание лазером, арена, меню.
export const resetSandboxEffects = (..._a: any[]) => {};
export const updateSandboxEffects = (..._a: any[]) => {};
export const drawSandboxEffects = (..._a: any[]) => {};
export const resetFirearms = (..._a: any[]) => {};
export const spawnPistolShot = (..._a: any[]) => {};
export const updateFirearms = (..._a: any[]) => {};
export const drawFirearms = (..._a: any[]) => {};
export const bulletZone = (..._a: any[]) => null as any;
export const pistolMuzzle = (..._a: any[]) => null as any;
export const setRadio = (..._a: any[]) => false;
export const primeRadio = (..._a: any[]) => {};
export const toggleRadio = (..._a: any[]) => {};
export const pauseRadios = (..._a: any[]) => {};
export const updateRadioNotes = (..._a: any[]) => {};
export const drawRadioNotes = (..._a: any[]) => {};
export const laserCutGeometry = (..._a: any[]) => null as any;
export const splitArticulated = (..._a: any[]) => [] as any[];
export const updateArticulated = (..._a: any[]) => {};
export const paintWall = (..._a: any[]) => {};
export const paintWallDetails = (..._a: any[]) => {};
export const paintFloor = (..._a: any[]) => {};
export const paintAtmosphere = (..._a: any[]) => {};
export const paintRail = (..._a: any[]) => {};
export const paintColumns = (..._a: any[]) => {};
export const createMenuScene = (..._a: any[]) => null as any;
