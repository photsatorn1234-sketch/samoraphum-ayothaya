import { describe, expect, it } from 'vitest';
import * as g from '../src/index.ts';
import { army, fresh, map, sim, NEUTRAL } from './helpers.ts';
import { test12 } from '../src/maps/test-12.ts';

const D = g.DAY, H = g.HOUR;
const atDay = (day: number) => fresh((s) => { s.time = (day - 1) * D; });
const run = (s: g.GameState, t: number, cb?: Parameters<typeof g.advance>[3]) => g.advance(s, map, t, cb);

describe('rng และนาฬิกา (P1 P2)', () => {
  it('seed เดิมได้ผลเดิม', () => { const a = g.createRng(9), b = g.createRng(9); expect([a(), a(), a()]).toEqual([b(), b(), b()]); });
  it('4x ผ่านไป 6 ชม.จริง = 1 วันในเกม', () => expect(g.nowGameTime({ startedAtReal: 0, speed: 4 }, 6 * 3600e3)).toBe(D));
  it('catch-up 3 วันประมวลครบตามลำดับ', () => {
    const seen: g.ScheduledEvent[] = [];
    run(fresh(), 3 * D, (e) => seen.push(e));
    expect(seen.filter((e) => e.type === 'hour')).toHaveLength(72);
    expect(seen.filter((e) => e.type === 'day')).toHaveLength(3);
    expect(seen.every((e, i) => !i || g.eventOrder(seen[i - 1], e) < 0)).toBe(true);
  });
  it('เดินทีเดียวหรือทีละชั่วโมงได้ state เดียวกัน', () => {
    let a = fresh((s) => { army(s, 'A', 'f1', { swordsman: 6 }); army(s, NEUTRAL, 'f1', { levy: 5 }); });
    const once = run(a, 2 * D);
    for (let t = H; t <= 2 * D; t += H) a = run(a, t);
    expect(a).toEqual(once);
  });
  it('เวลาเท่ากันเรียงตาม id', () => { const s = fresh(); s.events = []; g.schedule(s, 5, 'arrive', 'x'); g.schedule(s, 5, 'arrive', 'y'); g.schedule(s, 4, 'arrive', 'z'); expect(s.events.map((e) => e.ref)).toEqual(['z', 'x', 'y']); });
});

describe('แผนที่ (P3)', () => {
  it('ปฏิเสธเส้นทางผิด', () => expect(() => g.loadMap({ ...test12, edges: [...test12.edges, { a: 'a1', b: 'zz', kind: 'land', lengthKm: 5 }] })).toThrow());
  it('ปฏิเสธกราฟขาด', () => expect(() => g.loadMap({ ...test12, edges: test12.edges.filter((e) => e.kind !== 'sea' && e.a !== 'b3') })).toThrow());
  it('hopDistance ถูกต้อง', () => { expect(g.hopDistance(map, 'a1', 'b1')).toBe(4); expect(g.hopDistance(map, 'a1', 'a1')).toBe(0); });
});

describe('เศรษฐกิจ (P4)', () => {
  it('ขวัญ 100 ผลิตเต็ม ขวัญ 0 ผลิต 25%', () => {
    const s = atDay(4), p = s.provinces.a2;
    p.morale = 100; expect(g.provinceOutput(s, map, p).timber).toBeCloseTo(20);
    p.morale = 0; expect(g.provinceOutput(s, map, p).timber).toBeCloseTo(5);
  });
  it('24 ชั่วโมงรวมเท่ารายวัน', () => {
    const s = fresh((x) => { x.players.A.stock.timber = 0; }), day = g.computeDailyIncome(s, map, 'A').net.timber;
    expect(run(s, D - 1).players.A.stock.timber + day / 24).toBeCloseTo(day, 5);
  });
  it('ขาดข้าวแล้วทัพเสีย HP', () => {
    const s = fresh((x) => { x.players.A.stock.rice = 0; army(x, 'A', 'a1', { levy: 60 }); }), a = Object.keys(s.armies)[0];
    expect(run(s, 10 * H).armies[a].groups[0].hpPool).toBeLessThan(1200);
  });
  it('เมืองที่ยึดมาผลิต 60%', () => { const s = atDay(4); s.provinces.b2.owner = 'A'; s.provinces.b2.morale = 100; expect(g.provinceOutput(s, map, s.provinces.b2).timber).toBeCloseTo(12); });
});

describe('สิ่งก่อสร้าง (P5)', () => {
  it('ราคาและเวลาตามสูตร', () => { expect(g.buildCost('barracks', 3)).toEqual({ timber: Math.round(40 * 2.56), coin: Math.round(60 * 2.56) }); expect(g.buildHours(fresh(), 'A', 'barracks', 2)).toBeCloseTo(16.8); });
  it('สร้างเพนียดในที่ราบถูกปฏิเสธพร้อมเหตุผล', () => { const r = g.canBuild(fresh(), map, 'A', 'a1', 'kraal'); expect(r.ok).toBe(false); if (!r.ok) expect(r.error).toContain('ป่า'); });
  it('สร้างเสร็จตามเวลา ยกเลิกได้คืนครึ่ง', () => {
    const s = fresh(), a = g.applyCommand(s, map, 'A', { type: 'build', provinceId: 'a2', building: 'kraal' }).state;
    expect(run(a, 24 * H).provinces.a2.buildings.kraal).toBe(1);
    expect(g.applyCommand(a, map, 'A', { type: 'cancelBuild', provinceId: 'a2' }).state.players.A.stock.timber).toBe(2000 - 40);
  });
  it('ยึดเมืองแล้ววัดยังอยู่ อย่างอื่นลดหนึ่งระดับ', () => { const p = fresh().provinces.a2; p.buildings = { temple: 2, barracks: 2, walls: 1 }; g.damageOnCapture(p); expect(p.buildings).toEqual({ temple: 2, barracks: 1 }); });
});

describe('กองทัพ (P6)', () => {
  it('ขาดอาคารสร้างไม่ได้', () => expect(g.canRecruit(fresh(), map, 'A', 'a2', 'levy').ok).toBe(false));
  it('แยกแล้วรวมได้เท่าเดิม', () => {
    const s = fresh(), a = army(s, 'A', 'a1', { levy: 10, archer: 3 }), before = structuredClone(a.groups);
    const r = g.splitArmy(sim(s), 'A', a.id, { levy: 4, archer: 1 });
    expect(r.ok && r.value && g.mergeArmies(sim(s), 'A', [a.id, r.value]).ok).toBe(true);
    expect(s.armies[a.id].groups).toEqual(before);
  });
  it('เกณฑ์แล้วหักไพร่และได้ทัพ', () => { const s = fresh(), x = g.applyCommand(s, map, 'A', { type: 'recruit', provinceId: 'a1', unit: 'levy', count: 3 }); expect(x.result.ok).toBe(true); expect(x.state.players.A.manpower).toBe(s.players.A.manpower - 300); expect(g.unitCount(Object.values(run(x.state, 6 * H).armies)[0])).toBe(3); });
  it('แยกจำนวนติดลบหรือเกินไม่ได้', () => { const s = fresh(), a = army(s, 'A', 'a1', { levy: 5 }); expect(g.splitArmy(sim(s), 'A', a.id, { levy: 5 }).ok).toBe(false); expect(g.applyCommand(s, map, 'A', { type: 'splitArmy', armyId: a.id, units: { levy: -3 } }).result.ok).toBe(false); });
});

describe('การเคลื่อนทัพ (P7)', () => {
  it('ETA ตรงสูตร และถึงตรงเวลา', () => {
    const s = fresh((x) => { x.provinces.a1.buildings.road = 0; }), a = army(s, 'A', 'a1', { levy: 2 }), r = g.findPath(s, map, a.id, 'a2');
    const want = Math.round((80 / (4 * 0.85)) * 60);
    expect(r.ok && r.value.minutes).toBe(want);
    const n = g.applyCommand(s, map, 'A', { type: 'moveArmy', armyId: a.id, target: 'a2' }).state;
    expect(run(n, want - 1).armies[a.id].leg).toBeDefined();
    expect(run(n, want).armies[a.id]).toMatchObject({ at: 'a2' });
  });
  it('ทัพบกข้ามน้ำไม่ได้ถ้าไม่มีเรือ มีเรือแล้วไปได้', () => {
    const s = fresh(), a = army(s, 'A', 'a1', { levy: 2 }), b = army(s, 'A', 'a1', { levy: 2, raftBoat: 1 });
    const x = g.findPath(s, map, a.id, 'a3'), y = g.findPath(s, map, b.id, 'a3');
    expect(x.ok && x.value.path).toEqual(['a2', 'a3']); expect(y.ok && y.value.path).toEqual(['a3']);
    expect(g.edgeBlocked(a, 'river')).toBeTruthy();
  });
  it('น้ำหลากทัพบกช้าลงครึ่งหนึ่ง', () => { const s = fresh(), a = army(s, 'A', 'a1', { levy: 1 }), e = { a: 'a1', b: 'a3', kind: 'land', lengthKm: 80 } as const; expect(g.edgeMinutes(s, map, a, e, 'a1', 10 * D) / g.edgeMinutes(s, map, a, e, 'a1', 0)).toBeCloseTo(2, 1); });
  it('เข้าเมืองคนอื่นในยามปกติไม่ได้', () => { const s = fresh(), a = army(s, 'A', 'f1', { levy: 1 }); expect(g.findPath(s, map, a.id, 'b2').ok).toBe(false); });
});

const F = (u: Partial<Record<g.UnitKey, number>>, mult = 1): g.Fighter => ({ army: { groups: g.mkGroups(u), armyMorale: 100 }, mult, noPowder: false });
const ctx = (o: Partial<g.BattleCtx> = {}): g.BattleCtx => ({ terrain: 'lowland', flooded: false, attackerAtkFlood: 1, wallLevel: 0, wallEffect: 1, atSea: false, ...o });
describe('การรบ (P8)', () => {
  it('ไพร่ราบตั้งรับชนะม้าจำนวนเท่ากัน', () => { let w = 0; for (let i = 0; i < 100; i++) if (g.simulateBattle([F({ cavalry: 6 })], [F({ levy: 6 })], ctx(), g.createRng(i)).winner === 'def') w++; expect(w).toBeGreaterThan(85); });
  it('กำแพงระดับ 5 ลดความเสียหาย 60%', () => expect(g.wallReduction({ wallLevel: 5, wallEffect: 1 })).toBeCloseTo(0.6));
  it('ผลตอบแทนลดลงเมื่อทัพใหญ่', () => { expect(g.effCount(8)).toBe(8); expect(g.effCount(20)).toBe(14); expect(g.effCount(30)).toBe(16); });
  it('seed เดิมผลเดิม', () => { const f = () => g.simulateBattle([F({ warElephant: 3 })], [F({ musketeer: 5 })], ctx(), g.createRng(3)); expect(f()).toEqual(f()); });
  it('ยึดเมืองทั่วไป 1 ชม. เมืองหลวง 6 ชม.', () => {
    const s = fresh((x) => { g.setRelation(x, 'A', 'B', 'war'); }), S = sim(s);
    army(s, 'A', 'b1', { swordsman: 3 }); army(s, 'A', 'b2', { swordsman: 3 }); g.onProvinceChanged(S, 'b1'); g.onProvinceChanged(S, 'b2');
    expect(run(s, H).provinces.b2.owner).toBe('A'); expect(run(s, 6 * H - 1).provinces.b1.owner).toBe('B'); expect(run(s, 6 * H).provinces.b1.owner).toBe('A');
  });
  it('รบกับเมืองอิสระบนแผนที่จนยึดได้ มีรายงานการรบ', () => {
    const s = fresh(); army(s, NEUTRAL, 'f1', { levy: 3 }); const a = army(s, 'A', 'a2', { swordsman: 6, archer: 4 });
    const e = run(g.applyCommand(s, map, 'A', { type: 'moveArmy', armyId: a.id, target: 'f1' }).state, 3 * D);
    expect(e.provinces.f1.owner).toBe('A'); expect(e.reports[0].winner).toBe('att'); expect(e.reports[0].def.losses.levy).toBe(3);
  });
});

describe('ขวัญและกบฏ (P9)', () => {
  it('เมืองหลวงสงบขึ้นถึง 85+', () => { const s = fresh(); army(s, 'A', 'a1', { levy: 1 }); expect(g.moraleTarget(s, map, 'a1').target).toBeGreaterThanOrEqual(85); });
  it('ขวัญ 10 มีโอกาสกบฏ 30%', () => expect(g.rebellionChance(fresh(), 'A', 10)).toBeCloseTo(0.3));
  it('กบฏคืนเมืองให้เจ้าของเดิม', () => { const s = fresh((x) => { x.provinces.b2.owner = 'A'; }); g.spawnRebels(sim(s), 'b2', 5); expect(run(s, 12 * H).provinces.b2.owner).toBe('B'); });
  it('กบฏในเมืองตัวเองกลายเป็นเมืองอิสระ', () => { const s = fresh(); g.spawnRebels(sim(s), 'a2', 5); expect(run(s, 12 * H).provinces.a2.owner).toBeUndefined(); });
});

describe('ฤดูกาล (P10)', () => {
  it('เดือน 11 คือน้ำหลาก', () => { expect(g.season(11)).toBe('flood'); expect(g.lunarMonth(13)).toBe(1); });
  it('ล้อมเมืองน้ำท่วม 24 ชม. เสีย HP ราว 21%', () => {
    const s = fresh((x) => { x.time = 9 * D; x.events = []; g.schedule(x, 9 * D + H, 'hour'); g.setRelation(x, 'A', 'B', 'truce'); }), a = army(s, 'B', 'a1', { levy: 10 });
    expect(1 - run(s, 10 * D).armies[a.id].groups[0].hpPool / (g.UNITS.levy.hp * 10)).toBeCloseTo(0.214, 2);
  });
});

describe('ตำรา (P11)', () => {
  it('ขั้น 3 ก่อนวันที่ 12 ไม่ได้', () => { const s = fresh(); s.players.A.research = ['treatise', 'matchlock']; expect(g.canResearch(s, 'A', 'gunElephant').ok).toBe(false); s.time = 11 * D; expect(g.canResearch(s, 'A', 'gunElephant').ok).toBe(true); });
  it('ได้ปืนไฟแล้วเกณฑ์ทหารปืนไฟได้', () => { const s = fresh(); Object.assign(s.provinces.a1.buildings, { barracks: 3, powderWorks: 1 }); expect(g.canRecruit(s, map, 'A', 'a1', 'musketeer').ok).toBe(false); s.players.A.research = ['treatise', 'matchlock']; expect(g.canRecruit(s, map, 'A', 'a1', 'musketeer').ok).toBe(true); });
  it('getModifier รวมอาณาจักรและตำรา', () => { const s = fresh(); s.players.A.research = ['weirs', 'fairs']; expect(g.getModifier(s, 'A', 'production.coin').mult).toBeCloseTo(1.265); expect(g.getModifier(s, 'A', 'production.rice').mult).toBeCloseTo(1.155); });
});

describe('การทูต (P12)', () => {
  it('พักรบแล้วโจมตีไม่ได้', () => { const s = fresh(); g.setRelation(s, 'A', 'B', 'truce'); expect(g.canAttack(s, 'A', 'B')).toBe(false); });
  it('บรรณาการโอน 15%', () => {
    const s = fresh((x) => { g.setRelation(x, 'A', 'B', 'vassal', { suzerain: 'A', tributeRate: 0.15 }); x.players.A.stock.iron = 0; }), a = g.computeDailyIncome(s, map, 'A').net.iron, b = g.computeDailyIncome(s, map, 'B').income.iron;
    expect(run(s, H).players.A.stock.iron).toBeCloseTo((a + b * 0.15) / 24, 5);
  });
  it('ทรยศโดนโทษขวัญ แข็งเมืองได้ขวัญ', () => {
    const s = fresh(); g.setRelation(s, 'A', 'B', 'passage'); g.declareRelation(sim(s), 'A', 'B', 'war'); expect(g.moraleTarget(s, map, 'a2').lines).toContainEqual({ key: 'betrayal', value: -5 });
    const t = fresh(); g.setRelation(t, 'A', 'B', 'vassal', { suzerain: 'B' }); g.declareRelation(sim(t), 'A', 'B', 'war'); expect(g.moraleTarget(t, map, 'a2').lines).toContainEqual({ key: 'freedom', value: 10 });
  });
  it('เสนอและตอบรับ', () => { let s = g.applyCommand(fresh(), map, 'A', { type: 'propose', to: 'B', kind: 'sharedIntel' }).state; const id = Object.keys(s.proposals)[0]; expect(g.applyCommand(s, map, 'A', { type: 'respondProposal', id, accept: true }).result.ok).toBe(false); s = g.applyCommand(s, map, 'B', { type: 'respondProposal', id, accept: true }).state; expect(g.status(s, 'A', 'B')).toBe('sharedIntel'); });
  it('เงินกำนัล 500 ได้เมืองอิสระเป็นประเทศราช', () => { const s = fresh(); army(s, NEUTRAL, 'f1', { levy: 5 }); expect(g.vassalizeCity(sim(s), 'A', 'f1', 100).ok).toBe(false); expect(g.vassalizeCity(sim(s), 'A', 'f1', 500).ok).toBe(true); });
});

describe('การค้า (P13)', () => {
  const wealth = (s: g.GameState, k: g.ResourceKey) => Object.values(s.players).reduce((n, p) => n + p.stock[k], 0) + Object.values(s.market).reduce((n, o) => n + (o.side === 'sell' ? (o.resource === k ? o.qty : 0) : k === 'coin' ? o.qty * o.pricePerUnit : 0), 0);
  it('จับคู่ตามราคา และไม่เกิดของเกินจริง', () => {
    const s = fresh(), S = sim(s), rice = wealth(s, 'rice'), coin = wealth(s, 'coin');
    g.placeOrder(S, 'A', 'sell', 'rice', 100, 3); g.placeOrder(S, 'A', 'sell', 'rice', 100, 2); g.placeOrder(S, 'B', 'buy', 'rice', 150, 3);
    expect(s.trades.map((t) => [t.qty, t.price])).toEqual([[100, 2], [50, 3]]);
    expect(wealth(s, 'rice')).toBeCloseTo(rice); expect(wealth(s, 'coin')).toBeCloseTo(coin - 350 * 0.05);
  });
  it('คู่สงครามไม่จับคู่', () => { const s = fresh(), S = sim(s); g.setRelation(s, 'A', 'B', 'war'); g.placeOrder(S, 'A', 'sell', 'rice', 10, 1); g.placeOrder(S, 'B', 'buy', 'rice', 10, 5); expect(s.trades).toHaveLength(0); });
  it('ขายมากแล้วราคาตก', () => { const s = fresh(), a = g.quoteForeign(s, 'A', 'china', 'forestGoods', -100)!; s.ports.china.forestGoods = -1500; expect(g.quoteForeign(s, 'A', 'china', 'forestGoods', -100)!).toBeLessThan(a); });
  it('เรือสำเภาไปค้าแล้วกลับมาพร้อมของ', () => {
    const s = fresh((x) => { x.provinces.a4.buildings.market = 1; x.players.A.stock.gunpowder = 0; }), a = army(s, 'A', 'a4', { junk: 1 });
    const r = g.applyCommand(s, map, 'A', { type: 'sendVoyage', armyId: a.id, portId: 'china', cargo: { forestGoods: 200 }, buy: { gunpowder: 100 } });
    expect(r.result).toEqual({ ok: true });
    const e = run(r.state, 5 * D); expect(e.armies[a.id].voyage).toBeUndefined(); expect(e.armies[a.id].at).toBe('a4'); expect(e.players.A.stock.gunpowder).toBeCloseTo(100);
  });
});

describe('จารชน (P14)', () => {
  const spy = (s: g.GameState, at: string, skill = 0) => { s.spies.s1 = { id: 's1', owner: 'A', location: at, skill }; };
  it('โอกาสอยู่ในช่วง 0.05..0.9', () => { const s = fresh(); spy(s, 'b1', 5); expect(g.missionChance(s, 's1', 'scout')).toBe(0.9); s.provinces.b1.buildings.outpost = 3; for (let i = 0; i < 8; i++) s.spies[`c${i}`] = { id: `c${i}`, owner: 'B', location: 'b1', skill: 0, mission: { kind: 'counterIntel', startedAt: 0, endsAt: 1e12 } }; expect(g.missionChance(s, 's1', 'sabotage')).toBe(0.05); });
  it('บ่อนทำลายไม่โดนวัดหรือวัง', () => { for (let i = 0; i < 60; i++) { const s = fresh(); spy(s, 'b1'); s.provinces.b1.buildings = { temple: 2, palace: 1, market: 1 }; s.spies.s1.mission = { kind: 'sabotage', startedAt: 0, endsAt: 0 }; g.resolveMission({ s, m: map, rng: g.createRng(i) }, 's1'); expect(s.provinces.b1.buildings).toMatchObject({ temple: 2, palace: 1 }); } });
  it('สืบข่าวเปิดหมอก 24 ชม.', () => { const s = fresh(); expect(g.viewFor(s, map, 'A').provinces.b1.hidden).toBe(true); g.addEffect(s, { kind: 'scout', playerId: 'A', provinceId: 'b1', value: 2, until: D }); expect(g.viewFor(s, map, 'A').provinces.b1.hidden).toBeUndefined(); s.time = D; expect(g.viewFor(s, map, 'A').provinces.b1.hidden).toBe(true); });
});

describe('หมอกสงคราม (P15)', () => {
  it('ไม่ส่งข้อมูลที่ไม่ควรเห็น', () => {
    const s = fresh(); const e = army(s, 'B', 'b1', { levy: 7 }), v = g.viewFor(s, map, 'A');
    expect(v.armies[e.id]).toBeUndefined(); expect(v.players.B.stock.coin).toBe(0); expect(v.events).toHaveLength(0); expect(v.rng).toBe(0); expect(v.provinces.b1.buildings).toEqual({});
  });
  it('แบ่งปันข่าวสารแล้วเห็นของพันธมิตร', () => { const s = fresh(), e = army(s, 'B', 'b1', { levy: 7 }); g.setRelation(s, 'A', 'B', 'sharedIntel'); expect(g.viewFor(s, map, 'A').armies[e.id]).toBeDefined(); });
  it('delta ประกอบกลับได้ view เดิม', () => { const s = fresh(), a = g.viewFor(s, map, 'A'), b = g.viewFor(run(s, 2 * D), map, 'A'); expect(g.applyDelta(a, JSON.parse(JSON.stringify(g.diffView(a, b))))).toEqual(b); });
  it('ข่าวรายวันไม่มีข้อมูลทัพ', () => { const s = fresh(); army(s, 'B', 'b1', { levy: 7 }); expect(JSON.stringify(run(s, D).news)).not.toContain('levy'); });
});

describe('ชัยชนะ (P17)', () => {
  it('ถึง 50% แล้วจบทันที', () => { const s = fresh(); for (const p of ['f1', 'f2', 'b2', 'b3', 'b4']) s.provinces[p].owner = 'A'; expect(run(s, H).result).toMatchObject({ winners: ['A'], reason: 'solo' }); });
  it('ครบวันที่ 60 คะแนนสูงสุดชนะ', () => { const s = fresh((x) => { x.time = 60 * D - 1; x.events = []; g.schedule(x, 60 * D, 'day'); x.provinces.f2.owner = 'B'; }); expect(run(s, 60 * D).result).toMatchObject({ winners: ['B'], reason: 'time' }); });
  it('หายไป 3 วัน AI คุมแทน กลับมาได้คืนทันที', () => { const s = fresh((x) => { x.players.A.lastSeen = 0; }), e = run(s, 3 * D); expect(e.players.A.control).toBe('ai-defend'); expect(g.touch(e, 'A').players.A.control).toBe('human'); });
});

it('คำสั่งผิดรูปแบบไม่ทำให้ล้ม', () => { const s = fresh(); for (const c of [null, 5, {}, { type: 'x' }, { type: 'moveArmy', armyId: 'q', target: 'a1' }, { type: 'moveArmy', armyId: '__proto__', target: 'constructor' }, { type: 'build', provinceId: 'nope', building: 'market' }]) expect(g.applyCommand(s, map, 'A', c).result.ok).toBe(false); });
