import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as g from '../src/index.ts';
const map = g.loadMap(JSON.parse(readFileSync(new URL('../src/maps/ayothaya-full.json', import.meta.url), 'utf8')));
it('แผนที่เต็ม: 8 อาณาจักร อาณาจักรละ 10 เมือง ทุกฝ่ายมีข้าว ไม้ เหล็ก', () => {
  for (const k of map.def.kingdoms) { const p = map.def.provinces.filter((x) => x.coreOf === k); expect(p).toHaveLength(10); for (const r of ['rice', 'timber', 'iron']) expect(p.some((x) => x.resources.includes(r as g.ResourceKey)), `${k} ${r}`).toBe(true); }
});
it('AI 8 ตัว 30 วัน ไม่มี error คลังไม่ติดลบเกิน 2 วัน และ state สมบูรณ์', () => {
  let worst = 0;
  const s = g.advance(g.newGame(map, 5, []), map, 30 * g.DAY, (e, x) => { if (e.type === 'hour') for (const p of Object.values(x.players)) worst = Math.max(worst, p.deficitHours.rice ?? 0, p.deficitHours.coin ?? 0); });
  expect(worst).toBeLessThanOrEqual(48);
  expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  for (const p of Object.values(s.players)) for (const v of Object.values(p.stock)) expect(v).toBeGreaterThanOrEqual(-1e-6);
  for (const a of Object.values(s.armies)) for (const u of a.groups) { expect(u.count).toBeGreaterThan(0); expect(Number.isFinite(u.hpPool)).toBe(true); }
  expect(s.news.some((n) => n.items.some((i) => i.kind === 'captured'))).toBe(true);
}, 60000);
it('AI ตัดสินใจจาก view เท่านั้น: ข้อมูลที่ซ่อนอยู่เปลี่ยน คำสั่งไม่เปลี่ยน', () => {
  const s = g.advance(g.newGame(map, 5, []), map, 2 * g.DAY), t = structuredClone(s), v = g.viewFor(s, map, 'ai-ayu'), seen = new Set(v.visible);
  t.players['ai-pat'].stock.coin = 99999; for (const a of Object.values(t.armies)) if (a.owner === 'ai-pat' && !seen.has(a.at)) a.groups = g.mkGroups({ warElephant: 50 });
  expect(g.think(g.viewFor(t, map, 'ai-ayu'), map, g.createRng(1))).toEqual(g.think(v, map, g.createRng(1)));
});

const india = g.loadMap(JSON.parse(readFileSync(new URL('../src/maps/india.json', import.meta.url), 'utf8')));
it('แผนที่ชมพูทวีป: 8 อาณาจักรใหม่ อาณาจักรละ 10 เมือง มีข้าว ไม้ เหล็กครบ และเกาะลังกาถึงได้ทางทะเลเท่านั้น', () => {
  expect(india.def.kingdoms).toHaveLength(8); expect(india.def.kingdoms.filter((k) => map.def.kingdoms.includes(k))).toEqual([]);
  expect(new Set(india.def.provinces.map((p) => p.name)).size).toBe(india.def.provinces.length);
  for (const k of india.def.kingdoms) { const p = india.def.provinces.filter((x) => x.coreOf === k); expect(p, k).toHaveLength(10); expect(p.filter((x) => x.isCapitalOf === k), k).toHaveLength(1); for (const r of ['rice', 'timber', 'iron']) expect(p.some((x) => x.resources.includes(r as g.ResourceKey)), `${k} ${r}`).toBe(true); }
  const lanka = new Set(india.def.provinces.filter((p) => p.coreOf === 'slk').map((p) => p.id));
  for (const e of india.def.edges) if (lanka.has(e.a) !== lanka.has(e.b)) expect(e.kind).toBe('sea');
});
it('แผนที่ชมพูทวีป: AI เล่นรอบสั้นจนจบโดย state สมบูรณ์ และลังกาข้ามทะเลไปยึดเมืองได้', () => {
  let s = g.newGame(india, 3, [], 'normal', 'short'), crossed = false;
  while (!s.result && g.toGameDay(s.time) < 30) { s = g.advance(s, india, s.time + g.DAY); crossed ||= Object.values(s.provinces).some((p) => p.owner === 'ai-slk' && g.isCaptured(india, s, p)); }
  expect(s.result).toBeTruthy(); expect(crossed).toBe(true); expect(JSON.parse(JSON.stringify(s))).toEqual(s);
});
