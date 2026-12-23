/** ความคุ้มค่าของแต่ละหน่วยเมื่อใช้มูลค่าเท่ากัน: pnpm sim:battle
 *  ค่าในตาราง = ต้องใช้เงินกี่เท่าของคู่ต่อสู้ถึงจะสูสี กลับด้านแล้ว (1.5 = คุ้มกว่าคู่ต่อสู้ 1.5 เท่า) */
import { writeFileSync } from 'node:fs';
import { UNITS, createRng, mkGroups, simulateBattle, th, type BattleCtx, type UnitKey } from 'shared';
const PRICE: Partial<Record<string, number>> = { coin: 1, rice: 1, timber: 1, iron: 1.5, gunpowder: 2, elephant: 80, forestGoods: 1 };
const worth = (c: object) => Object.entries(c).reduce((n, [k, v]) => n + (PRICE[k] ?? 1) * (v as number), 0);
/** มูลค่าหนึ่งกอง: ราคาเกณฑ์ + ค่าเลี้ยง 10 วัน + ไพร่พลที่ใช้ คิดเป็นเงิน */
const value = (k: UnitKey) => worth(UNITS[k].cost) + worth(UNITS[k].upkeep) * 10 + UNITS[k].manpower * 0.15;
const field = (o: Partial<BattleCtx> = {}): BattleCtx => ({ terrain: 'lowland', flooded: false, attackerAtkFlood: 1, wallLevel: 0, wallEffect: 1, atSea: false, ...o });
const rng = createRng(1), budget = 1200;
const side = (k: UnitKey, money: number, via?: 'sea' | 'river') => { const n = Math.max(0.5, money / value(k)); return { army: { groups: [{ ...mkGroups({ [k]: 1 })[0], count: n, hpPool: n * UNITS[k].hp }], armyMorale: 80, ...(via ? { via } : {}) }, mult: 1, noPowder: false }; };
/** หางบที่ทำให้ฝ่ายบุกกับฝ่ายรับสูสี */
const edge = (a: UnitKey, d: UnitKey, ctx: BattleCtx) => {
  let lo = -4, hi = 4;
  for (let i = 0; i < 9; i++) { const x = (lo + hi) / 2, r = simulateBattle([side(a, budget * 2 ** (x / 2), ctx.atSea ? 'sea' : undefined)], [side(d, budget / 2 ** (x / 2))], ctx, rng); if (r.winner === 'att' || (r.winner === 'draw' && r.attLeft > r.defLeft)) hi = x; else lo = x; }
  return 2 ** -((lo + hi) / 2);
};
const report = (title: string, keys: UnitKey[], fields: BattleCtx[]) => {
  const att: Record<string, number[]> = {}, def: Record<string, number[]> = {}, table: Record<string, Record<string, string>> = {};
  for (const a of keys) { table[th.unit[a]] = {}; for (const d of keys) {
    const e = Math.exp(fields.reduce((n, f) => n + Math.log(edge(a, d, f)), 0) / fields.length);
    table[th.unit[a]][th.unit[d]] = e.toFixed(2);
    if (a !== d) { (att[a] ??= []).push(Math.log(e)); (def[d] ??= []).push(-Math.log(e)); }
  } }
  const mean = (l: number[]) => Math.exp(l.reduce((x, y) => x + y, 0) / l.length), all = Object.fromEntries(keys.map((k) => [k, { attack: mean(att[k]), defend: mean(def[k]), both: mean([...att[k], ...def[k]]) }]));
  console.log(`\n${title}  (แถว = ฝ่ายบุก)`); console.table(table);
  console.table(Object.fromEntries(keys.map((k) => [th.unit[k], { 'มูลค่า': Math.round(value(k)), 'บุก': all[k].attack.toFixed(2), 'รับ': all[k].defend.toFixed(2), 'รวม': all[k].both.toFixed(2) }])));
  for (const k of keys) if (all[k].attack > 1.5 && all[k].defend > 1.5) console.log(`เตือน: ${th.unit[k]} คุ้มกว่าหน่วยอื่นเกิน 1.5 เท่าทั้งรุกและรับ`);
  return keys.map((k) => [title, k, ...Object.values(all[k]).map((x) => x.toFixed(3))].join());
};
const land = (Object.keys(UNITS) as UnitKey[]).filter((k) => UNITS[k].atk > 0 && UNITS[k].cls !== 'boat' && k !== 'cannon');
const rows = [
  ...report('ที่ราบ ไม่มีกำแพง', land, [field()]), ...report('ที่ราบ กำแพงระดับ 2', land, [field({ wallLevel: 2 })]),
  ...report('บนน้ำ', (Object.keys(UNITS) as UnitKey[]).filter((k) => UNITS[k].cls === 'boat'), [field({ terrain: 'sea', atSea: true })]),
];
writeFileSync('sim-battle.csv', ['situation,unit,attack,defend,both', ...rows].join('\n'));
