import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as g from '../src/index.ts';
import { army, fresh, map, sim } from './helpers.ts';

const D = g.DAY, H = g.HOUR;
const war = (over: (s: g.GameState) => void) => fresh((s) => { g.setRelation(s, 'A', 'B', 'war'); over(s); });
const run = (s: g.GameState, t: number) => g.advance(s, map, t);
const count = (s: g.GameState, id: string, k: g.UnitKey) => s.armies[id]?.groups.find((x) => x.key === k)?.count ?? 0;

describe('สิ่งก่อสร้างใหม่', () => {
  it('สร้างได้เฉพาะเมืองที่มีทรัพยากรหรือทางน้ำ', () => {
    expect(g.siteBlock(map, 'a1', 'ironMine')).toBeTruthy(); expect(g.siteBlock(map, 'a3', 'ironMine')).toBeUndefined();
    expect(g.siteBlock(map, 'a2', 'customs')).toBeTruthy(); expect(g.siteBlock(map, 'a4', 'customs')).toBeUndefined();
    const s = fresh(); expect(g.canBuild(s, map, 'A', 'a1', 'ironMine').ok).toBe(false);
  });
  it('โรงเลื่อยเพิ่มไม้ ขนอนกับสะพานปลาเพิ่มรายได้ และหยุดเมื่อถูกปิดปากน้ำ', () => {
    const base = g.computeDailyIncome(fresh(), map, 'A').net;
    const built = (more?: string) => g.computeDailyIncome(fresh((s) => { s.provinces.a2.buildings.sawmill = 2; s.provinces.a4.buildings.customs = 2; s.provinces.a4.buildings.fishery = 2; if (more) s.provinces.a4.blockade = more; }), map, 'A').net;
    expect(built().timber).toBeGreaterThan(base.timber); expect(built().coin).toBeGreaterThan(built('B').coin); expect(built().rice).toBeGreaterThan(built('B').rice);
  });
  it('สนามฝึกทำให้เกณฑ์เร็วขึ้น', () => { const s = fresh(), a = g.recruitHours(s, 'a1', 'swordsman'); s.provinces.a1.buildings.drillGround = 2; expect(g.recruitHours(s, 'a1', 'swordsman')).toBeLessThan(a); });
});

describe('การรบทางน้ำ', () => {
  it('เรือรับความเสียหายก่อนคนบนเรือ และรายงานเป็นศึกทางน้ำ', () => {
    let a = '', b = '';
    const s0 = war((x) => { a = army(x, 'A', 's1', { warGalley: 6, swordsman: 6 }).id; b = army(x, 'B', 's1', { warGalley: 6, swordsman: 6 }).id; g.onProvinceChanged(sim(x), 's1'); });
    let s = s0; for (let h = 1; h <= 4 && s.armies[a] && s.armies[b]; h++) s = run(s, h * H + 1);
    expect(s.battles.s1?.naval).toBe(true);
    for (const id of [a, b]) { const of = (k: g.UnitKey) => s.armies[id].groups.find((x) => x.key === k)?.hpPool ?? 0; expect(of('warGalley')).toBeLessThan(6 * g.UNITS.warGalley.hp); expect(of('swordsman')).toBe(6 * g.UNITS.swordsman.hp); }
    s = run(s, 6 * D); expect(s.players.A && Object.values(s.battles)).toHaveLength(0);
  });
  it('คนเกินเรือกลางทะเลจมน้ำจนเหลือเท่าที่บรรทุกได้', () => {
    let id = ''; const s = run(war((x) => { id = army(x, 'A', 's1', { warGalley: 1, levy: 12 }).id; }), 5 * D), left = s.armies[id];
    expect(count(s, id, 'levy')).toBeLessThan(12); if (left) expect(g.landCount(left)).toBeLessThanOrEqual(g.carryOf(left.groups));
  });
  it('แยกเรือออกกลางทะเลแล้วทิ้งคนไว้ไม่ได้', () => {
    let id = ''; const s = war((x) => { id = army(x, 'A', 's1', { warGalley: 3, levy: 4 }).id; }), r = g.execute({ s, m: map, rng: g.createRng(1) }, 'A', { type: 'splitArmy', armyId: id, units: { warGalley: 3 } });
    expect(r.ok).toBe(false);
  });
  it('เรือรบจอดหน้าเมือง = ปิดปากน้ำ เรือเจ้าบ้านมาขวางหรือถอยไปก็เปิด', () => {
    let id = ''; const s = run(war((x) => { x.provinces.b4.buildings.customs = 1; id = army(x, 'A', 's2', { warGalley: 3 }).id; }), 2 * H);
    expect(s.provinces.b4.blockade).toBe('A'); expect(g.viewFor(s, map, 'B').notifications.some((n) => n.kind === 'blockaded')).toBe(true);
    delete s.armies[id]; expect(run(s, 4 * H).provinces.b4.blockade).toBeUndefined();
    const peace = run(fresh((x) => { x.provinces.b4.buildings.customs = 1; army(x, 'A', 's2', { warGalley: 3 }); }), 2 * H); expect(peace.provinces.b4.blockade).toBeUndefined();
  });
  it('ป้อมปืนริมน้ำยิงเรือข้าศึกที่เข้ามา', () => {
    const hp = (fort: number) => { let id = ''; const s = run(war((x) => { x.provinces.b4.buildings.riverFort = fort; id = army(x, 'A', 'b4', { warGalley: 4 }).id; }), 3 * H); return s.armies[id]?.groups[0].hpPool ?? 0; };
    expect(hp(2)).toBeLessThan(hp(0));
  });
});

describe('สมดุลของรอบ', () => {
  const full = g.loadMap(JSON.parse(readFileSync(new URL('../src/maps/ayothaya-full.json', import.meta.url), 'utf8')) as g.MapDef);
  it('คะแนนที่ต้องใช้ชนะเริ่มที่ครึ่งแผ่นดิน แล้วลดลงถึงขั้นต่ำ', () => {
    const t = g.mapPoints(full), at = [1, 18, 25, 40, 60].map((d) => g.pointsToWin(full, d));
    expect(at[0]).toBe(Math.ceil(t / 2)); expect(at[1]).toBe(at[0]); expect(at[2]).toBeLessThan(at[1]); expect(at[3]).toBeLessThan(at[2]); expect(at[4]).toBe(Math.ceil(t * g.B.victory.floor));
  });
  it('อาณาจักรที่ชายแดนติดกันเริ่มด้วยพักรบ แล้วหมดอายุเอง', () => {
    const s = g.newGame(full, 3, []); expect(g.getRelation(s, 'ai-nst', 'ai-pat').status).toBe('truce'); expect(g.getRelation(s, 'ai-ayu', 'ai-pat').status).toBe('peace');
    expect(g.getRelation(s, 'ai-nst', 'ai-pat').truceUntil).toBe(g.B.diplomacy.startTruce * D);
  });
  it('AI ต่อเรือรบและใช้สิ่งก่อสร้างใหม่เอง', () => {
    let s = g.newGame(full, 5, []), ships = 0, shut = 0; for (let d = 5; d <= 35; d += 2) { s = g.advance(s, full, d * D); ships = Math.max(ships, Object.values(s.armies).filter((a) => g.boatsOf(a).length && a.owner !== 'ai-pat').length); shut += Object.values(s.provinces).filter((p) => p.blockade).length; }
    expect(ships).toBeGreaterThan(1); expect(shut).toBeGreaterThan(0);
    const all = Object.values(s.provinces).filter((p) => p.owner).flatMap((p) => Object.keys(p.buildings)); for (const k of ['sawmill', 'fishery', 'customs', 'drillGround']) expect(all).toContain(k);
  }, 30000);
});
