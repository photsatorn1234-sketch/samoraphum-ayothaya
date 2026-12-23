/** ตารางแพ้ชนะเมื่อใช้เงินเท่ากัน: pnpm sim:battle [จำนวนครั้งต่อคู่] */
import { UNITS, createRng, mkGroups, simulateBattle, th, type UnitKey } from 'shared';
const runs = Number(process.argv[2] ?? 100), rng = createRng(1), budget = 1000;
const keys = (Object.keys(UNITS) as UnitKey[]).filter((k) => UNITS[k].atk > 0 && !UNITS[k].cargo && UNITS[k].cls !== 'boat' && k !== 'general');
/** มูลค่าหนึ่งกอง: ราคาเกณฑ์ + ค่าเลี้ยง 10 วัน คิดเป็นเงิน */
const PRICE: Partial<Record<string, number>> = { coin: 1, rice: 1, timber: 1, iron: 1, gunpowder: 2, elephant: 100, forestGoods: 1 };
const worth = (c: object) => Object.entries(c).reduce((n, [k, v]) => n + (PRICE[k] ?? 1) * (v as number), 0);
const value = (k: UnitKey) => worth(UNITS[k].cost) + worth(UNITS[k].upkeep) * 10;
const field = { terrain: 'lowland' as const, flooded: false, attackerAtkFlood: 1, wallLevel: 0, wallEffect: 1, atSea: false };
const side = (k: UnitKey) => ({ army: { groups: mkGroups({ [k]: Math.max(1, Math.round(budget / value(k))) }), armyMorale: 80 }, mult: 1, noPowder: false });
const table: Record<string, Record<string, string>> = {};
for (const a of keys) { table[th.unit[a]] = {}; for (const d of keys) { let w = 0; for (let i = 0; i < runs; i++) if (simulateBattle([side(a)], [side(d)], field, rng).winner === 'att') w++; table[th.unit[a]][th.unit[d]] = `${Math.round((w / runs) * 100)}%`; } }
console.log(`ฝ่ายบุก (แถว) ชนะฝ่ายรับ (คอลัมน์) ที่ราบ ไม่มีกำแพง มูลค่าทัพ ${budget} เท่ากัน`);
console.table(table);
for (const k of keys) { const all = Object.values(table[th.unit[k]]).map(parseFloat).filter((_, i) => keys[i] !== k); if (all.every((x) => x > 60)) console.log(`เตือน: ${th.unit[k]} บุกชนะทุกหน่วย ควรปรับราคา`); }
