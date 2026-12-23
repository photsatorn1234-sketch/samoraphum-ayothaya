/** การคำนวณรบล้วน ๆ ไม่ยุ่งกับ state เพื่อให้ AI และเครื่องมือสมดุลใช้จำลองได้ */
import { B, UNITS } from '../balance.ts';
import { range, type Rng } from '../rng.ts';
import type { Army, Terrain, UnitClass, UnitKey } from '../types/index.ts';
import { carryOf, landCount } from './armies.ts';
import { prune } from './economy.ts';

const C = B.combat, N = B.naval;
export type Fighter = { army: Pick<Army, 'groups' | 'armyMorale' | 'via'>; mult: number; noPowder: boolean };
export type BattleCtx = { terrain: Terrain; flooded: boolean; attackerAtkFlood: number; wallLevel: number; wallEffect: number; atSea: boolean; /** ระดับป้อมปืนริมน้ำของฝ่ายรับ */ fort?: number };

export function effCount(n: number) {
  let out = 0, from = 0;
  for (const t of C.effTiers) { if (n <= from) break; out += (Math.min(n, t.upTo) - from) * t.rate; from = t.upTo; }
  return out;
}
const hpOf = (f: Fighter[]) => f.reduce((n, x) => n + x.army.groups.reduce((k, g) => k + g.hpPool, 0), 0);
export const wallReduction = (c: Pick<BattleCtx, 'wallLevel' | 'wallEffect'>) => Math.min(C.wallMax * Math.max(1, c.wallEffect), C.wallPerLevel * c.wallLevel * c.wallEffect);

const boat = (k: UnitKey) => UNITS[k].cls === 'boat';
const afloat = (side: Pick<Fighter, 'army'>[]) => side.some((f) => f.army.groups.some((g) => boat(g.key)));
/** สู้กันบนน้ำ: กลางทะเล หรือฝ่ายบุกมาทางน้ำทั้งหมดและฝ่ายรับยังมีเรือขวางอยู่ */
export const onWater = (att: Fighter[], def: Fighter[], ctx: Pick<BattleCtx, 'atSea'>) =>
  ctx.atSea || (afloat(def) && att.every((f) => afloat([f]) && (f.army.via === 'river' || f.army.via === 'sea')));

function sideDamage(me: Fighter[], foe: Fighter[], attacking: boolean, ctx: BattleCtx, rng: Rng, volley: boolean, water: boolean) {
  const ships = water && afloat(foe), hit = (k: UnitKey) => !ships || boat(k);
  const share: Partial<Record<UnitClass | UnitKey, number>> = {}, foeHp = foe.reduce((n, x) => n + x.army.groups.reduce((k, g) => k + (hit(g.key) ? g.hpPool : 0), 0), 0) || 1, totals: Partial<Record<UnitKey, number>> = {};
  let guns = 0, self = 0, out = 0, siege = 0;
  for (const f of foe) for (const g of f.army.groups) {
    if (!hit(g.key)) continue;
    share[g.key] = (share[g.key] ?? 0) + g.hpPool / foeHp;
    share[UNITS[g.key].cls] = (share[UNITS[g.key].cls] ?? 0) + g.hpPool / foeHp;
    if (UNITS[g.key].gun) guns += g.hpPool / foeHp;
  }
  for (const f of me) for (const g of f.army.groups) totals[g.key] = (totals[g.key] ?? 0) + g.count;
  for (const f of me) {
    let dmg = 0;
    for (const g of f.army.groups) {
      const d = UNITS[g.key];
      if (!d.atk || (volley && !d.firstStrike)) continue;
      const eff = (effCount(totals[g.key]!) * g.count) / totals[g.key]!;
      if (d.cls === 'elephant' && !volley && !water && guns >= C.panicGunShare && rng() < C.panicChance) { self += eff * d.atk * C.panicSelfDmg; continue; }
      let vs = 1;
      for (const b of d.bonuses) if (!b.when || b.when === (attacking ? 'atk' : 'def')) vs += (share[b.vs] ?? 0) * (b.mult - 1);
      // บนน้ำไม่มีใครได้เปรียบจากการตั้งรับ เรือใช้ค่ากลาง ทหารบนเรือออกแรงได้ไม่เต็มที่
      const base = water && d.cls === 'boat' ? (d.atk + d.def) / 2 : attacking ? d.atk : d.def;
      const where = water ? (d.cls === 'boat' ? 1 : d.cls === 'ranged' ? N.aboardRanged : N.aboard) : d.cls === 'boat' && !d.gun ? N.shoreBoat : 1;
      dmg += eff * base * where * vs * (d.terrainMult?.[ctx.terrain] ?? 1) * (attacking && !water && ctx.wallLevel > 0 ? d.siegeAtkMult ?? 1 : 1) * (d.gun && f.noPowder ? B.economy.noPowderAtk : 1);
      if (attacking && d.siegeDmg && !volley && !water && (d.cls !== 'boat' || f.army.via === 'river' || f.army.via === 'sea')) siege += d.siegeDmg * g.count;
    }
    dmg *= (0.5 + (0.5 * Math.min(120, f.army.armyMorale)) / 100) * f.mult * range(rng, C.rngLo, C.rngHi);
    if (water) { out += dmg; continue; }
    if (attacking) dmg *= (f.army.via === 'river' || f.army.via === 'sea' ? N.landing : 1) * (ctx.flooded && !afloat([f]) ? ctx.attackerAtkFlood : 1);
    else if (ctx.terrain === 'mountain') dmg *= C.mountainDef;
    out += dmg;
  }
  return { out, self, siege };
}
/** บนน้ำเรือรับความเสียหายแทนคนบนเรือ จนกว่าจะไม่มีเรือเหลือ */
function takeDamage(side: Fighter[], dmg: number, shipsFirst: boolean) {
  let lost = 0;
  const strike = (ok: (k: UnitKey) => boolean, amount: number) => {
    const list = side.flatMap((f) => f.army.groups).filter((g) => ok(g.key)), total = list.reduce((n, g) => n + g.hpPool, 0);
    if (total <= 0) return amount;
    for (const g of list) {
      const d = Math.min(g.hpPool, (amount * g.hpPool) / total);
      g.hpPool -= d; lost += d;
      if (UNITS[g.key].hp) g.count = Math.ceil(g.hpPool / UNITS[g.key].hp - 1e-6);
    }
    return Math.max(0, amount - total);
  };
  if (shipsFirst) strike((k) => !boat(k), strike(boat, dmg)); else strike(() => true, dmg);
  for (const f of side) prune(f.army.groups);
  return lost;
}
/** เรือจมจนบรรทุกไม่พอ ทหารส่วนเกินจมไปด้วย คืน HP ที่เสีย */
export function drown(a: Pick<Army, 'groups'>): number {
  const land = landCount(a), room = carryOf(a.groups);
  if (land <= room) return 0;
  let over = land - room, lost = 0;
  for (const g of a.groups.filter((x) => !boat(x.key) && x.key !== 'general').sort((x, y) => y.count - x.count)) {
    const n = Math.min(g.count, over), hp = (g.hpPool * n) / g.count;
    g.count -= n; g.hpPool -= hp; lost += hp; over -= n;
    if (!over) break;
  }
  prune(a.groups);
  return lost;
}
/** ป้อมริมน้ำยิงเรือ คืน HP ที่เสีย */
export const fortDamage = (c: Pick<BattleCtx, 'fort' | 'wallEffect'>) => N.fort * (c.fort ?? 0) * c.wallEffect;
export const shell = (side: Fighter[], dmg: number) => (dmg && afloat(side) ? takeDamage(side, dmg, true) : 0);
/** หนึ่งรอบ = หนึ่งชั่วโมงในเกม ทั้งสองฝ่ายโจมตีพร้อมกัน */
export function fightRound(att: Fighter[], def: Fighter[], ctx: BattleCtx, first: boolean, rng: Rng) {
  let lossA = 0, lossD = 0, siege = 0;
  const water = onWater(att, def, ctx), guard = water ? 1 : 1 - wallReduction(ctx), landed = att.filter((f) => afloat([f]) && f.army.via !== 'land' && f.army.via !== 'pass');
  lossA += shell(att, fortDamage(ctx));
  for (const volley of first ? [true, false] : [false]) {
    const a = sideDamage(att, def, true, ctx, rng, volley, water), d = sideDamage(def, att, false, ctx, rng, volley, water);
    lossD += takeDamage(def, a.out * guard + d.self, water);
    lossA += takeDamage(att, d.out + a.self, water);
    siege += a.siege;
  }
  if (water) {
    for (const f of ctx.atSea ? att : landed) lossA += drown(f.army);
    if (ctx.atSea) for (const f of def) lossD += drown(f.army);
  }
  for (const [side, mine, theirs] of [[att, lossA, lossD], [def, lossD, lossA]] as const)
    for (const f of side) f.army.armyMorale = Math.max(0, f.army.armyMorale + (mine > theirs ? -C.moraleLose : mine < theirs ? C.moraleWin : 0));
  return { lossA, lossD, siege, water };
}
export const standing = (side: Fighter[]) => side.some((f) => f.army.groups.some((g) => g.key !== 'general' && g.count > 0));

/** รบจนจบ คืนผู้ชนะและสัดส่วน HP ที่เหลือ */
export function simulateBattle(att: Fighter[], def: Fighter[], ctx: BattleCtx, rng: Rng, maxRounds = 200) {
  const copy = (f: Fighter[]) => f.map((x) => ({ ...x, army: { ...x.army, groups: x.army.groups.map((g) => ({ ...g })) } }));
  const A = copy(att), D = copy(def), a0 = hpOf(A) || 1, d0 = hpOf(D) || 1, c = { ...ctx };
  let r = 0, wall = 0;
  while (standing(A) && standing(D) && r < maxRounds) {
    wall += fightRound(A, D, c, r++ === 0, rng).siege;
    while (wall >= C.wallHpPerLevel && c.wallLevel > 0) { wall -= C.wallHpPerLevel; c.wallLevel--; }
  }
  return { winner: standing(A) ? (standing(D) ? 'draw' : 'att') : standing(D) ? 'def' : 'draw', rounds: r, attLeft: hpOf(A) / a0, defLeft: hpOf(D) / d0 } as const;
}
