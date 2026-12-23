/** ตัวเลขสมดุลทั้งหมดของเกม — ปรับที่ไฟล์นี้ที่เดียว */
import type {
  BuildingDef, BuildingGroup, BuildingKey, Cost, Difficulty, Effect, KingdomId, MissionKind, PortId, ResearchBranch, ResearchDef, ResearchKey,
  ResourceKey, Stock, Terrain, UnitDef, UnitKey,
} from './types/index.ts';

const b = (key: BuildingKey, group: BuildingGroup, maxLevel: number, baseCost: Cost, baseHours: number, upkeep: Cost, more: Partial<BuildingDef> = {}): BuildingDef =>
  ({ key, group, maxLevel, baseCost, baseHours, upkeep, ...more });

export const BUILDINGS: Record<BuildingKey, BuildingDef> = {
  palace: b('palace', 'military', 1, { coin: 1000 }, 24, {}),
  barracks: b('barracks', 'military', 5, { timber: 40, coin: 60 }, 12, { coin: 3 }),
  smithy: b('smithy', 'economy', 3, { timber: 60, coin: 80 }, 18, { coin: 4 }),
  powderWorks: b('powderWorks', 'military', 3, { timber: 60, iron: 20, coin: 120 }, 24, { coin: 5 }),
  kraal: b('kraal', 'military', 3, { timber: 80, coin: 100 }, 24, { rice: 10 }, { terrainAllowed: ['forest'] }),
  shipyard: b('shipyard', 'water', 3, { timber: 100, coin: 80 }, 24, { coin: 3 }, { needsWater: true }),
  dike: b('dike', 'economy', 3, { timber: 40, coin: 40 }, 12, {}, { terrainAllowed: ['lowland'] }),
  market: b('market', 'economy', 3, { timber: 60, coin: 100 }, 18, {}),
  temple: b('temple', 'defense', 3, { timber: 80, coin: 60 }, 24, { coin: 2 }, { indestructible: true }),
  walls: b('walls', 'defense', 5, { timber: 80, iron: 20, coin: 80 }, 24, { coin: 3 }),
  road: b('road', 'economy', 3, { timber: 40, coin: 50 }, 12, { coin: 1 }),
  outpost: b('outpost', 'defense', 3, { timber: 30, coin: 30 }, 8, { coin: 1 }),
  granary: b('granary', 'economy', 3, { timber: 40, coin: 30 }, 8, {}),
  sawmill: b('sawmill', 'economy', 3, { iron: 20, coin: 60 }, 12, {}, { needsResource: 'timber' }),
  ironMine: b('ironMine', 'economy', 3, { timber: 60, coin: 60 }, 16, {}, { needsResource: 'iron' }),
  fishery: b('fishery', 'water', 3, { timber: 50, coin: 30 }, 10, {}, { needsWater: true }),
  customs: b('customs', 'water', 3, { timber: 50, coin: 90 }, 16, {}, { needsWater: true }),
  clinic: b('clinic', 'military', 3, { timber: 50, coin: 70 }, 14, { coin: 2 }),
  drillGround: b('drillGround', 'military', 3, { timber: 50, coin: 60 }, 12, { coin: 2 }),
  riverFort: b('riverFort', 'water', 3, { timber: 60, iron: 30, coin: 90 }, 20, { coin: 3 }, { needsWater: true }),
};

const u = (d: Omit<UnitDef, 'manpower' | 'bonuses'> & Partial<Pick<UnitDef, 'manpower' | 'bonuses'>>): UnitDef =>
  ({ manpower: 100, bonuses: [], ...d });

export const UNITS: Record<UnitKey, UnitDef> = {
  // เอกสารให้ ×1.5 แต่ค่านั้นไพร่ราบยังแพ้ม้าจำนวนเท่ากัน จึงใช้ ×2.2 ให้ตรงหลัก "หอกข่มม้า"
  levy: u({ key: 'levy', cls: 'infantry', cost: { rice: 30, coin: 20 }, hours: 6, upkeep: { rice: 3 }, hp: 16, atk: 2, def: 4, speedKmh: 4, requires: { buildings: { barracks: 1 } }, bonuses: [{ vs: 'cavalry', mult: 3, when: 'def' }] }),
  swordsman: u({ key: 'swordsman', cls: 'infantry', cost: { rice: 40, iron: 20, coin: 50 }, hours: 10, upkeep: { rice: 4, coin: 2 }, hp: 25, atk: 6, def: 5, speedKmh: 4, requires: { buildings: { barracks: 2, smithy: 1 } }, siegeAtkMult: 1.2 }),
  archer: u({ key: 'archer', cls: 'ranged', cost: { rice: 30, timber: 20, coin: 40 }, hours: 8, upkeep: { rice: 3, coin: 1 }, hp: 15, atk: 5, def: 3, speedKmh: 4, requires: { buildings: { barracks: 2 } }, firstStrike: true }),
  musketeer: u({ key: 'musketeer', cls: 'ranged', cost: { rice: 40, iron: 20, gunpowder: 20, coin: 80 }, hours: 12, upkeep: { rice: 3, coin: 3, gunpowder: 1 }, hp: 18, atk: 11, def: 6, speedKmh: 4, requires: { buildings: { barracks: 3, powderWorks: 1 }, research: 'matchlock' }, firstStrike: true, gun: true }),
  cavalry: u({ key: 'cavalry', cls: 'cavalry', cost: { rice: 50, coin: 80 }, hours: 12, upkeep: { rice: 5, coin: 2 }, hp: 26, atk: 8, def: 4, speedKmh: 8, requires: { buildings: { barracks: 3 } }, bonuses: [{ vs: 'ranged', mult: 1.5 }], terrainMult: { forest: 0.6, mountain: 0.6 } }),
  warElephant: u({ key: 'warElephant', cls: 'elephant', cost: { elephant: 1, rice: 60, iron: 20, coin: 120 }, hours: 24, upkeep: { rice: 8, coin: 4 }, hp: 56, atk: 13, def: 8, speedKmh: 5, requires: { buildings: { kraal: 1 } }, bonuses: [{ vs: 'infantry', mult: 1.3 }, { vs: 'cavalry', mult: 1.4 }] }),
  gunElephant: u({ key: 'gunElephant', cls: 'elephant', cost: { elephant: 1, rice: 60, iron: 20, gunpowder: 30, coin: 160 }, hours: 30, upkeep: { rice: 8, coin: 5, gunpowder: 1 }, hp: 55, atk: 16, def: 9, speedKmh: 5, requires: { buildings: { kraal: 2, powderWorks: 2 }, research: 'gunElephant' }, firstStrike: true, gun: true }),
  cannon: u({ key: 'cannon', cls: 'artillery', cost: { timber: 20, iron: 60, gunpowder: 40, coin: 150 }, hours: 24, upkeep: { rice: 2, coin: 4, gunpowder: 2 }, hp: 15, atk: 4, def: 1, speedKmh: 2.5, requires: { buildings: { smithy: 3, powderWorks: 2 }, research: 'siegeCannon' }, firstStrike: true, gun: true, siegeDmg: 20 }),
  raftBoat: u({ key: 'raftBoat', cls: 'boat', cost: { timber: 60, coin: 40 }, hours: 10, upkeep: { rice: 2, coin: 1 }, hp: 20, atk: 5, def: 3, speedKmh: 12, requires: { buildings: { shipyard: 1 } }, carry: 2, bonuses: [{ vs: 'fireRaft', mult: 1.8 }] }),
  warGalley: u({ key: 'warGalley', cls: 'boat', cost: { timber: 100, iron: 20, gunpowder: 20, coin: 100 }, hours: 20, upkeep: { rice: 3, coin: 3 }, hp: 45, atk: 10, def: 6, speedKmh: 9, requires: { buildings: { shipyard: 2 }, research: 'galley' }, carry: 4, seagoing: true, gun: true, bonuses: [{ vs: 'raftBoat', mult: 1.3 }] }),
  fireRaft: u({ key: 'fireRaft', cls: 'boat', cost: { timber: 50, gunpowder: 10, coin: 30 }, hours: 6, upkeep: { coin: 1 }, hp: 6, atk: 8, def: 5, speedKmh: 9, requires: { buildings: { shipyard: 2, powderWorks: 1 } }, manpower: 50, firstStrike: true, bonuses: [{ vs: 'warGalley', mult: 1.6 }, { vs: 'gunship', mult: 1.8 }, { vs: 'junk', mult: 1.6 }] }),
  gunship: u({ key: 'gunship', cls: 'boat', cost: { timber: 160, iron: 40, gunpowder: 40, coin: 180 }, hours: 28, upkeep: { rice: 3, coin: 5, gunpowder: 1 }, hp: 75, atk: 18, def: 12, speedKmh: 8, requires: { buildings: { shipyard: 3, powderWorks: 1 }, research: 'newForts' }, carry: 2, seagoing: true, gun: true, firstStrike: true, siegeDmg: 8, bonuses: [{ vs: 'warGalley', mult: 1.2 }] }),
  junk: u({ key: 'junk', cls: 'boat', cost: { timber: 150, coin: 150 }, hours: 36, upkeep: { coin: 4 }, hp: 50, atk: 2, def: 4, speedKmh: 10, requires: { buildings: { shipyard: 3, market: 1 }, research: 'oceanJunk' }, carry: 6, seagoing: true }),
  mercenary: u({ key: 'mercenary', cls: 'infantry', cost: { coin: 260 }, hours: 4, upkeep: { coin: 10 }, hp: 25, atk: 12, def: 8, speedKmh: 4, requires: { buildings: { market: 2 } }, manpower: 0, firstStrike: true }),
  general: u({ key: 'general', cls: 'leader', cost: { coin: 200 }, hours: 24, upkeep: { coin: 5 }, hp: 0, atk: 0, def: 0, speedKmh: 99, requires: { buildings: { palace: 1 } }, manpower: 0 }),
};
export const LAND_UNITS = (Object.keys(UNITS) as UnitKey[]).filter((k) => UNITS[k].cls !== 'boat');

const m = (target: Extract<Effect, { kind: 'mult' }>['target'], value: number): Effect => ({ kind: 'mult', target, value });
const add = (target: Extract<Effect, { kind: 'add' }>['target'], value: number): Effect => ({ kind: 'add', target, value });

export const KINGDOMS: Record<KingdomId, { effects: Effect[]; color: string; startBuildings?: Partial<Record<BuildingKey, number>>; startResearch?: ResearchKey[]; startUnits?: Partial<Record<UnitKey, number>> }> = {
  ayu: { effects: [m('production.coin', 1.15), m('production.rice', 1.05)], color: '#b3352b', startBuildings: { walls: 3 } },
  hon: { effects: [m('production.rice', 1.3), m('production.coin', 1.15), m('manpower', 1.15)], color: '#c98a1d', startBuildings: { shipyard: 1 } },
  ava: { effects: [m('production.iron', 1.2), m('combat.mountain', 1.15)], color: '#6d3f86' },
  lan: { effects: [m('production.rice', 1.75), m('production.coin', 1.55), m('combat.mountain', 1.15), m('buildTime.temple', 0.75)], color: '#2f7d5b', startBuildings: { walls: 3 }, startUnits: { warElephant: 2, archer: 4, swordsman: 2 } },
  lxg: { effects: [m('production.elephant', 1.25), m('production.coin', 1.05)], color: '#2d68a8' },
  kam: { effects: [m('production.coin', 0.85), m('speed.boat', 1.1), m('cost.raftBoat', 0.8)], color: '#a8552a' },
  nst: { effects: [m('production.rice', 1.2), m('production.coin', 1.4), m('buildTime.temple', 0.7)], color: '#1f8a94', startBuildings: { market: 1, shipyard: 2 }, startResearch: ['galley'], startUnits: { warGalley: 3, swordsman: 5, archer: 4 } },
  pat: { effects: [m('foreign.price', 1.15), m('production.coin', 1.4), m('production.rice', 2), m('manpower', 1.2), m('combat.coast', 1.2)], color: '#8c2f5c', startBuildings: { market: 1, walls: 3, shipyard: 2 }, startResearch: ['galley'], startUnits: { warGalley: 3, swordsman: 6, archer: 5 } },
  mug: { effects: [m('production.rice', 1.1)], color: '#b04a3a' },
  raj: { effects: [m('production.iron', 1.2), m('production.rice', 1.35), m('production.coin', 1.3)], color: '#c98a1d', startBuildings: { walls: 3 }, startUnits: { cavalry: 3 } },
  guj: { effects: [m('production.coin', 1.2), m('production.rice', 1.1), m('foreign.price', 1.15)], color: '#2f7d5b', startBuildings: { market: 1 } },
  ahm: { effects: [m('combat.mountain', 1.15), m('production.rice', 1.15), m('production.coin', 1.1)], color: '#6d3f86' },
  gol: { effects: [m('production.iron', 1.15), m('production.coin', 1.05)], color: '#1f8a94' },
  vij: { effects: [m('production.elephant', 1.25), m('production.rice', 1.15), m('production.coin', 1.15)], color: '#a8552a' },
  ben: { effects: [m('production.rice', 1.15), m('production.coin', 1.07), m('speed.boat', 1.1)], color: '#2d68a8', startBuildings: { shipyard: 1 } },
  slk: { effects: [m('combat.coast', 1.1)], color: '#8c2f5c', startBuildings: { market: 1, shipyard: 2 }, startResearch: ['galley'], startUnits: { warGalley: 2, swordsman: 2, archer: 2 } },
};

const r = (key: ResearchKey, branch: ResearchBranch, tier: 1 | 2 | 3 | 4, effects: Effect[]): ResearchDef =>
  ({ key, branch, tier, unlockDay: { 1: 1, 2: 5, 3: 12, 4: 20 }[tier], effects });
export const RESEARCH: Record<ResearchKey, ResearchDef> = {
  treatise: r('treatise', 'war', 1, [add('armyMorale.max', 5), m('cost.general', 0.8)]),
  matchlock: r('matchlock', 'war', 2, [{ kind: 'unlockUnit', unit: 'musketeer' }]),
  gunElephant: r('gunElephant', 'war', 3, [{ kind: 'unlockUnit', unit: 'gunElephant' }]),
  siegeCannon: r('siegeCannon', 'war', 4, [{ kind: 'unlockUnit', unit: 'cannon' }]),
  galley: r('galley', 'naval', 1, [{ kind: 'unlockUnit', unit: 'warGalley' }]),
  canals: r('canals', 'naval', 2, [m('speed.boat', 1.2), { kind: 'unlockFeature', feature: 'canal' }]),
  newForts: r('newForts', 'naval', 3, [m('walls.effect', 1.1), { kind: 'unlockUnit', unit: 'gunship' }]),
  oceanJunk: r('oceanJunk', 'naval', 4, [{ kind: 'unlockUnit', unit: 'junk' }]),
  weirs: r('weirs', 'economy', 1, [m('production.rice', 1.1)]),
  fairs: r('fairs', 'economy', 2, [m('production.coin', 1.1)]),
  mining: r('mining', 'economy', 3, [m('production.iron', 1.15)]),
  royalJunk: r('royalJunk', 'economy', 4, [m('foreign.price', 1.15)]),
  departments: r('departments', 'governance', 1, [m('manpower', 1.2)]),
  provincial: r('provincial', 'governance', 2, [add('occupied.output', 0.2), m('rebellion', 0.75)]),
  envoys: r('envoys', 'governance', 3, [m('cost.spy', 0.8), add('vassal.max', 3)]),
  tributary: r('tributary', 'governance', 4, [{ kind: 'unlockFeature', feature: 'tributeRate' }]),
};

const stock = (s: Cost): Stock => ({ rice: 0, timber: 0, iron: 0, elephant: 0, gunpowder: 0, forestGoods: 0, coin: 0, ...s });

export const B = {
  economy: {
    basePrimary: 20, baseSecondary: 10, baseTax: 18, moraleFloor: 0.25, occupiedOutput: 0.6,
    manpowerRate: 0.02, barracksManpower: 0.1, smithyIron: 0.15, powder: [0, 8, 12, 16], kraalDays: [0, 3, 2, 1],
    dikeRice: 0.2, marketCoin: 0.25, sawmillTimber: 0.25, mineIron: 0.3, fisheryRice: 5, customsCoin: 5, granaryCap: 500, starvationHp: 0.01, starveMorale: 10, noPowderAtk: 0.5,
    cap: stock({ rice: 2500, timber: 2000, iron: 1500, elephant: 50, gunpowder: 1000, forestGoods: 1500, coin: 6000 }),
    capPerProvince: stock({ rice: 100, timber: 60, iron: 40, elephant: 1, gunpowder: 20, forestGoods: 40, coin: 150 }),
    manpowerCap: 20000, resourceCanDeficit: ['rice', 'timber', 'coin', 'gunpowder'] as ResourceKey[],
  },
  start: {
    stock: stock({ rice: 700, timber: 500, iron: 200, elephant: 2, gunpowder: 60, forestGoods: 120, coin: 900 }), manpower: 2500,
    capitalBuildings: { palace: 1, barracks: 2, walls: 1, temple: 1, smithy: 1, granary: 1, road: 1 } as Partial<Record<BuildingKey, number>>,
    capitalArmy: { levy: 6, swordsman: 3, archer: 3, general: 1 } as Partial<Record<UnitKey, number>>,
    garrison: { levy: 2 } as Partial<Record<UnitKey, number>>, garrisons: 3, morale: 70,
    freeGarrisonPerPoint: [0, 3, 5, 0, 0, 9], freeArcherPerPoint: [0, 0, 1, 0, 0, 3], freeWalls: [0, 0, 1, 0, 0, 2],
  },
  build: { costGrowth: 1.6, timeGrowth: 1.4, refund: 0.5, roadSpeed: 0.25, movePalaceHours: 24 },
  army: { disbandRefund: 0.5, generalBonus: 0.15, generalMorale: 10, generalDeathOnLoss: 0.08, baseMoraleMax: 100, restMorale: 5, starveMoralePerDay: 10, startMorale: 80, maxRecruitBatch: 20 },
  /** แม่ทัพ: perLevel โบนัสทัพเพิ่มต่อขั้น | skill/skillPerLevel ความสามารถประจำตัว | xp ที่ต้องมีของแต่ละขั้น | escape โอกาสรอดเมื่อทัพแตก */
  leader: { perLevel: 0.03, skill: 0.08, skillPerLevel: 0.02, morale: 5, moralePerLevel: 5, xp: [0, 3, 8, 15], escape: 0.4, bigFoe: 8 },
  /** เหตุการณ์: วันแรก ช่วงห่าง เวลาตัดสินใจ (วัน) และขนาดของรางวัลต่อเมือง */
  events: { firstDay: 3, gapMin: 3, gapMax: 5, expireDays: 2, perCity: 0.04, moraleDays: 4 },
  /** เป้าหมายเล็ก ๆ: วันแรกที่แจก และเวลาที่ให้ทำ (วัน) */
  quests: { firstDay: 2, days: 4 },
  /** สนามฝึก: ฝึกเร็วขึ้นและขวัญทัพใหม่ต่อระดับ | โรงหมอและอู่เรือ: สัดส่วนที่เสียในศึกแล้วได้คืนต่อระดับ */
  support: { drillSpeed: 0.15, drillMorale: 7, clinic: 0.1, boatRepair: 0.1 },
  /** aboard: กำลังของทหารบกบนเรือ แยกพลยิงกับที่เหลือ | shoreBoat: เรือที่ไม่มีปืนรบกับบก | fort: ความเสียหายต่อเรือต่อชั่วโมงต่อระดับ | raid: เงินต่อวันต่อระดับท่าที่ปิดล้อม */
  naval: { aboardRanged: 0.5, aboard: 0.2, shoreBoat: 0.5, landing: 0.8, fort: 14, raid: 3 },
  move: {
    terrain: { lowland: 1, coast: 1, forest: 0.7, mountain: 0.5, sea: 1 } as Record<Terrain, number>, pass: 0.5,
    boatEdges: ['river', 'sea'] as const,
  },
  seasons: {
    earlyRain: { rice: 0.9, rough: 0.8 },
    flood: { rice: 1, land: 0.5, boat: 1.5, attackerAtk: 0.7, attrition: 0.01 },
    dry: { rice: 1, harvest: 1.2, harvestMonths: [1, 2] },
  },
  combat: {
    effTiers: [{ upTo: 8, rate: 1 }, { upTo: 20, rate: 0.5 }, { upTo: Infinity, rate: 0.2 }],
    rngLo: 0.9, rngHi: 1.1, wallPerLevel: 0.12, wallMax: 0.6, wallHpPerLevel: 100,
    panicGunShare: 0.2, panicChance: 0.1, panicSelfDmg: 0.2, moraleLose: 5, moraleWin: 2, retreatAt: 0.3,
    mountainDef: 1.25, captureHours: 1, capitalCaptureHours: 6, rebelCaptureHours: 12, captureBuildingLoss: 1,
  },
  morale: {
    base: 50, capital: 20, capitalPerHop: 2, temple: 5, walls: 2, core: 10, recentCapture: 10, recentCaptureDays: 5, garrison: 5,
    perExtraWar: 5, enemyNear: 10, maxUp: 5, maxDown: 10, afterCapture: 35,
    shortage: { rice: 3, coin: 2, timber: 1 } as Partial<Record<ResourceKey, number>>, shortageMaxDays: 6,
    rebelBelow: 30, rebelPerPoint: 0.015, rebelPopPerUnit: 1000,
  },
  research: { costPerTier2: 150, hoursPerTier: 12, templeSpeed: 0.05, minTime: 0.5 },
  diplomacy: {
    /** อาณาจักรที่ชายแดนติดกันเริ่มเกมด้วยสัญญาพักรบ (วัน) */ startTruce: 16,
    truceDays: 2, proposalDays: 1, betrayalMorale: 5, betrayalDays: 3, freedomMorale: 10, freedomDays: 5, tribute: 0.15, tributeMin: 0.1, tributeMax: 0.25,
    coalitionMax: 3, rejoinDays: 2, freeCityPowerRatio: 3, freeCityGift: 500, freeCityRadius: 2, vassalMax: 5,
  },
  trade: { fee: 0.05, orderDays: 3, demandScale: 1000, demandSwing: 0.5, demandDecay: 0.2, cargoPerJunk: 300, loot: 0.5, maxOrders: 12, visitSell: 0.4, visitBuy: 1.7, visitMax: 300 },
  spy: { cost: 200, wage: 10, kmh: 8, missionHours: 12, perOutpost: 0.1, perCounter: 0.15, perSkill: 0.1, min: 0.05, max: 0.9, maxSkill: 5, caughtOnFail: 0.5, exposedOnCaught: 0.5, scoutHops: 2, scoutHours: 24, effectDays: 3,
    burn: 0.2, burnMorale: 10, granaryGuard: 0.2, incite: 15, demoralize: 20 },
  /** หลังวันที่ easeFrom เกณฑ์ชนะลดลงวันละ easePerDay จนถึง floor รอบจึงจบก่อนวันสุดท้ายเมื่อมีผู้นำชัด */
  victory: { solo: 0.5, coalition: 0.65, easeFrom: 18, easePerDay: 0.0145, floor: 0.14, lastDay: 60, absentDays: 3 },
  /** รอบสั้น: tempo ย่นกำหนดเวลาทุกอย่างของรอบ (วันจบ พักรบ ตำรา ความใจร้อนของ AI) | stock, manpower: ส่วนที่เพิ่มจากปกติ | army: กองเสริมในเมืองหลวง
   *  boost: ตัวคูณของทุนเสริมต่ออาณาจักร รอบสั้นวัดกันที่ช่วงแรก คนที่มีเมืองอิสระรอบตัวมากจึงได้น้อย */
  short: { tempo: 2.5, floor: 0.125, stock: 0.8, manpower: 0.6, boost: { ayu: 0.3, hon: 2, ava: 1.5, lan: 1.9, lxg: 0.4, kam: 0.55, nst: 3.2, pat: 0, mug: 2, raj: 1.1, guj: 0.9, ahm: 1.8, gol: 1.6, vij: 0.7, ben: 0.75, slk: 0.7 } as Record<KingdomId, number>, army: { levy: 5, swordsman: 3, archer: 3 } as Partial<Record<UnitKey, number>>, events: { firstDay: 2, gapMin: 2, gapMax: 3 } },
  fog: { cavalrySight: 2, armySight: 1, approx: [6, 15] },
  ai: { thinkHours: { easy: 6, normal: 3, hard: 2 } as Record<Difficulty, number>, risk: { easy: 1.7, normal: 1.35, hard: 1.2 } as Record<Difficulty, number>, reserveDays: 3, grace: { easy: 12, normal: 8, hard: 6 } as Record<Difficulty, number>, planDays: 6 },
};

export const MISSIONS: Record<MissionKind, { base: number }> = {
  scout: { base: 0.8 }, counterIntel: { base: 1 }, burnGranary: { base: 0.5 }, incite: { base: 0.5 }, sabotage: { base: 0.4 }, demoralize: { base: 0.45 },
};

/** ราคากลางต่อหน่วย: buys = ท่าค้ารับซื้อ, sells = ท่าค้าขายให้ */
export const PORTS: Record<PortId, { buys: Cost; sells: Cost }> = {
  china: { buys: { forestGoods: 5, rice: 1.6 }, sells: { gunpowder: 5, iron: 4 } },
  japan: { buys: { forestGoods: 6, rice: 1.4 }, sells: { iron: 3, gunpowder: 6 } },
  malacca: { buys: { forestGoods: 4, rice: 2.2 }, sells: { gunpowder: 5, iron: 4.5 } },
  india: { buys: { forestGoods: 4.5, rice: 1.5 }, sells: { gunpowder: 4, iron: 4 } },
};
export const RESOURCE_KEYS: ResourceKey[] = ['rice', 'timber', 'iron', 'elephant', 'gunpowder', 'forestGoods', 'coin'];
