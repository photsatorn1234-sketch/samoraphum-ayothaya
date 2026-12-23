/** การคำนวณรบล้วน ๆ ไม่ยุ่งกับ state เพื่อให้ AI และเครื่องมือสมดุลใช้จำลองได้ */
import { B, UNITS } from '../balance.ts';
import { range, type Rng } from '../rng.ts';
import type { Army, Terrain, UnitClass, UnitKey } from '../types/index.ts';
import { prune } from './economy.ts';

const C = B.combat;
export type Fighter = { army: Pick<Army, 'groups' | 'armyMorale' | 'via'>; mult: number; noPowder: boolean };
export type BattleCtx = { terrain: Terrain; flooded: boolean; attackerAtkFlood: number; wallLevel: number; wallEffect: number; atSea: boolean };

export function effCount(n: number) {
  let out = 0, from = 0;
  for (const t of C.effTiers) { if (n <= from) break; out += (Math.min(n, t.upTo) - from) * t.rate; from = t.upTo; }
  return out;
}
const hpOf = (f: Fighter[]) => f.reduce((n, x) => n + x.army.groups.reduce((k, g) => k + g.hpPool, 0), 0);
export const wallReduction = (c: Pick<BattleCtx, 'wallLevel' | 'wallEffect'>) => Math.min(C.wallMax * Math.max(1, c.wallEffect), C.wallPerLevel * c.wallLevel * c.wallEffect);

function sideDamage(me: Fighter[], foe: Fighter[], attacking: boolean, ctx: BattleCtx, rng: Rng, volley: boolean) {
  const share: Partial<Record<UnitClass, number>> = {}, foeHp = hpOf(foe) || 1, totals: Partial<Record<UnitKey, number>> = {};
  let guns = 0, self = 0, out = 0, siege = 0;
  for (const f of foe) for (const g of f.army.groups) {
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
      if (d.cls === 'elephant' && !volley && guns >= C.panicGunShare && rng() < C.panicChance) { self += eff * d.atk * C.panicSelfDmg; continue; }
      let vs = 1;
      for (const b of d.bonuses) if (!b.when || b.when === (attacking ? 'atk' : 'def')) vs += (share[b.vs] ?? 0) * (b.mult - 1);
      dmg += eff * (attacking ? d.atk : d.def) * vs * (d.terrainMult?.[ctx.terrain] ?? 1) * (attacking && ctx.wallLevel > 0 ? d.siegeAtkMult ?? 1 : 1) * (d.gun && f.noPowder ? B.economy.noPowderAtk : 1);
      if (attacking && d.siegeDmg && !volley) siege += d.siegeDmg * g.count;
    }
    dmg *= (0.5 + (0.5 * Math.min(120, f.army.armyMorale)) / 100) * f.mult * range(rng, C.rngLo, C.rngHi);
    if (attacking) dmg *= (f.army.via === 'river' ? C.riverAtk : 1) * (ctx.flooded ? ctx.attackerAtkFlood : 1);
    else if (ctx.terrain === 'mountain') dmg *= C.mountainDef;
    out += dmg;
  }
  return { out, self, siege };
}
function takeDamage(side: Fighter[], dmg: number, atSea: boolean) {
  const total = hpOf(side);
  if (total <= 0) return 0;
  let lost = 0;
  for (const f of side) for (const g of f.army.groups) {
    const d = Math.min(g.hpPool, ((dmg * g.hpPool) / total) * (atSea && UNITS[g.key].cls !== 'boat' ? C.boardedDmg : 1));
    g.hpPool -= d; lost += d;
    if (UNITS[g.key].hp) g.count = Math.ceil(g.hpPool / UNITS[g.key].hp - 1e-6);
  }
  for (const f of side) prune(f.army.groups);
  return lost;
}
/** หนึ่งรอบ = หนึ่งชั่วโมงในเกม ทั้งสองฝ่ายโจมตีพร้อมกัน */
export function fightRound(att: Fighter[], def: Fighter[], ctx: BattleCtx, first: boolean, rng: Rng) {
  let lossA = 0, lossD = 0, siege = 0;
  const guard = 1 - wallReduction(ctx);
  for (const volley of first ? [true, false] : [false]) {
    const a = sideDamage(att, def, true, ctx, rng, volley), d = sideDamage(def, att, false, ctx, rng, volley);
    lossD += takeDamage(def, a.out * guard + d.self, ctx.atSea);
    lossA += takeDamage(att, d.out + a.self, ctx.atSea);
    siege += a.siege;
  }
  for (const [side, mine, theirs] of [[att, lossA, lossD], [def, lossD, lossA]] as const)
    for (const f of side) f.army.armyMorale = Math.max(0, f.army.armyMorale + (mine > theirs ? -C.moraleLose : mine < theirs ? C.moraleWin : 0));
  return { lossA, lossD, siege };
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
