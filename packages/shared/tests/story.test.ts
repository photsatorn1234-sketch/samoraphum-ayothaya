import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  B, DAY, EVENTS, EVENT_TEXT, FEATS, HOUR, LEADER_NAMES, SKILLS, advance, applyCommand, armiesOf, canChoose, choicesOf, createRng, dailyEvents, decide, eventText, featDone, fighter, finishRecruit, forecastAttack, getModifier, leaderLevel, leaderTitle, loadMap, makeLeader,
  mergeArmies, moraleTarget, nameLeaders, newGame, onProvinceChanged, outcomeText, promote, provincesOf, removeArmy, rollEvent, splitArmy, th, viewFor, type GameState, type KingdomId, type Outcome, type PendingEvent, type Sim,
} from '../src/index.ts';
import { army, fresh, map, sim } from './helpers.ts';

const full = loadMap(JSON.parse(readFileSync(new URL('../src/maps/ayothaya-full.json', import.meta.url), 'utf8')));
const india = loadMap(JSON.parse(readFileSync(new URL('../src/maps/india.json', import.meta.url), 'utf8')));
const give = (s: GameState, key: string, over: Partial<PendingEvent> = {}) => { const p = s.players.A, own = provincesOf(s, 'A'); p.event = { id: 'v1', key, at: s.time, expiresAt: s.time + 2 * DAY, size: 1, provinceId: own.find((x) => x.id !== p.capital)!.id, other: 'B', ...over }; return p.event; };
const flat = (l: Outcome[]): Outcome[] => l.flatMap((o) => (o.k === 'luck' ? [o, ...flat(o.good), ...flat(o.bad)] : [o]));

describe('เหตุการณ์สุ่ม', () => {
  it('ทุกเหตุการณ์มีข้อความครบ สามทางเลือกต่างกัน และข้อสุดท้ายไม่ต้องใช้คลังเว้นแต่ปล่อยให้เสีย', () => {
    expect(new Set(EVENTS.map((e) => e.key)).size).toBe(EVENTS.length);
    for (const e of EVENTS) {
      const t = EVENT_TEXT[e.key]; expect(t, e.key).toBeTruthy(); expect(t.choices).toHaveLength(3); expect(e.choices).toHaveLength(3);
      expect(new Set(e.choices.map((c) => JSON.stringify(c))).size).toBe(3);
      for (const c of e.choices) { expect(c.length).toBeGreaterThan(0); for (const o of flat(c)) expect(outcomeText(o).text).not.toMatch(/undefined|NaN/); }
    }
    expect(Object.keys(EVENT_TEXT).sort()).toEqual(EVENTS.map((e) => e.key).sort());
  });
  it('ทุกทางเลือกของทุกเหตุการณ์ใช้ได้จริง ไม่ทำให้ค่าติดลบ และปิดเหตุการณ์', () => {
    for (const e of EVENTS) for (let i = 0; i < 3; i++) for (const poor of [false, true]) {
      const s = fresh((x) => { if (poor) for (const k of Object.keys(x.players.A.stock) as 'rice'[]) x.players.A.stock[k] = 0; }); army(s, 'A', s.players.A.capital, { levy: 5, general: 1 }); nameLeaders(s);
      const v = give(s, e.key), ok = canChoose(s, 'A', i).ok, r = decide(sim(s), 'A', v.id, i);
      expect(r.ok).toBe(ok); if (i === 2 || !poor) expect(ok, `${e.key} ${i}`).toBe(true);
      if (!ok) { expect(s.players.A.event).toBeTruthy(); continue; }
      expect(s.players.A.event).toBeUndefined(); expect(Math.min(s.players.A.manpower, ...Object.values(s.players.A.stock))).toBeGreaterThanOrEqual(0);
      for (const p of Object.values(s.provinces)) { expect(p.morale).toBeGreaterThanOrEqual(0); expect(p.morale).toBeLessThanOrEqual(100); }
      expect(s.players.A.tally!.events).toBe(1); expect(s.notifications.some((n) => n.kind === 'eventDone')).toBe(true);
    }
  });
  it('ผลที่แสดงคือผลที่ได้ ขยายตามขนาดอาณาจักร และผลชั่วคราวหมดอายุ', () => {
    const s = fresh(), v = give(s, 'guild', { size: 2 }), shown = choicesOf(v)[0], coin = s.players.A.stock.coin;
    expect(shown[0]).toMatchObject({ k: 'stock', r: 'coin', n: -340 });
    decide(sim(s), 'A', v.id, 0); expect(s.players.A.stock.coin).toBe(coin - 340);
    const base = getModifier(fresh(), 'A', 'production.coin').mult; expect(getModifier(s, 'A', 'production.coin').mult).toBeCloseTo(base * 1.2);
    expect(getModifier(s, 'B', 'production.coin').mult).toBeCloseTo(getModifier(fresh(), 'B', 'production.coin').mult);
    s.time += 7 * DAY; expect(getModifier(s, 'A', 'production.coin').mult).toBeCloseTo(base);
  });
  it('ขวัญเปลี่ยนทันทีและอยู่ในเหตุผลของเป้าขวัญ', () => {
    const s = fresh(), v = give(s, 'monks'), id = v.provinceId!, was = s.provinces[id].morale; decide(sim(s), 'A', v.id, 0);
    expect(s.provinces[id].morale).toBe(was + 14); expect(moraleTarget(s, map, id).lines.find((l) => l.key === 'event')?.value).toBe(14); expect(th.morale.event).toBeTruthy();
  });
  it('ไม่เลือกภายในเวลาได้ผลข้อสุดท้าย ไม่เกิดซ้อน ไม่ซ้ำติดกัน และเมืองที่หายไปยกเลิกเหตุการณ์', () => {
    const s = fresh(); s.players.B.control = 'human'; const v = give(s, 'comet'); s.time += DAY; dailyEvents(sim(s)); expect(s.players.A.event?.id).toBe(v.id);
    s.time += DAY; dailyEvents(sim(s)); expect(s.players.A.event).toBeUndefined(); expect(s.players.A.nextEvent!).toBeGreaterThanOrEqual(3 + B.events.gapMin);
    const c = give(s, 'plague'); s.provinces[c.provinceId!].owner = 'B'; dailyEvents(sim(s)); expect(s.players.A.event).toBeUndefined();
    const keys: string[] = [], z = sim(fresh()); for (let i = 0; i < 24; i++) keys.push(rollEvent(z, z.s.players.A)!.key);
    keys.forEach((k, i) => expect(keys.slice(Math.max(0, i - 5), i)).not.toContain(k)); expect(new Set(keys).size).toBeGreaterThan(9);
  });
  it('คำสั่งผิดเหตุการณ์หรือผิดข้อถูกปฏิเสธ และผู้เล่นอื่นมองไม่เห็นเหตุการณ์ของเรา', () => {
    const s = fresh(); give(s, 'tax');
    expect(applyCommand(s, map, 'A', { type: 'decide', id: 'x', choice: 0 }).result.ok).toBe(false); expect(applyCommand(s, map, 'A', { type: 'decide', id: 'v1', choice: 3 }).result.ok).toBe(false); expect(applyCommand(s, map, 'B', { type: 'decide', id: 'v1', choice: 0 }).result.ok).toBe(false);
    expect(viewFor(s, map, 'B').players.A.event).toBeUndefined(); expect(eventText(viewFor(s, map, 'A'), map, s.players.A.event!).title).not.toContain('{');
    expect(applyCommand(s, map, 'A', { type: 'decide', id: 'v1', choice: 1 }).result.ok).toBe(true);
  });
  it('เกมเต็มแผนที่: เกิดกับทุกอาณาจักรเป็นระยะ และสอง seed ได้เรื่องไม่เหมือนกัน', () => {
    const seen = [5, 6].map((seed) => { let s = newGame(full, seed, [{ id: 'me', name: 'ฉัน', kingdom: 'lan', control: 'human' }]); const keys: string[] = []; for (let d = 0; d < 20; d++) { s = advance(s, full, s.time + DAY); s.players.me.lastSeen = s.time; const e = s.players.me.event; if (e && s.time - e.at < DAY) keys.push(e.key); } expect(Object.values(s.players).filter((p) => p.control === 'ai' && p.eliminatedAt === undefined).every((p) => (p.tally?.events ?? 0) >= 2)).toBe(true); return keys; });
    expect(seen[0].length).toBeGreaterThanOrEqual(3); expect(seen[0].length).toBeLessThanOrEqual(7); expect(seen[0]).not.toEqual(seen[1]);
  }, 30000);
});

describe('แม่ทัพ', () => {
  const pair = () => { const s = fresh(), id = s.players.A.capital, a = army(s, 'A', id, { swordsman: 10, general: 1 }); nameLeaders(s); return { s, id, a }; };
  it('ทุกอาณาจักรเริ่มพร้อมแม่ทัพที่มีชื่อ ชื่อไม่ซ้ำ และเซฟเก่าที่ไม่มีข้อมูลได้ชื่อเอง', () => {
    const s = newGame(full, 9, []); for (const p of Object.values(s.players)) { const a = armiesOf(s, p.id).find((x) => x.leader)!; expect(leaderTitle(s, p.id, a.leader!)).toBe(LEADER_NAMES[p.kingdom].ranks[0] + a.leader!.name); }
    for (const k of Object.keys(LEADER_NAMES) as KingdomId[]) expect(new Set(LEADER_NAMES[k].names).size).toBe(12);
    for (const a of Object.values(s.armies)) delete a.leader; const n = advance(s, full, DAY + 1); for (const a of Object.values(n.armies)) if (n.players[a.owner]) expect(!!a.leader).toBe(a.groups.some((g) => g.key === 'general'));
  });
  it('ความสามารถมีผลตรงที่บอก และขั้นสูงขึ้นแรงขึ้น', () => {
    const { s, a, id } = pair(), foe = provincesOf(s, 'B')[0].id, mult = (at: string) => fighter(s, map, a, at).mult;
    a.leader!.skill = 'swift'; const plain = [mult(id), mult(foe)];
    a.leader!.skill = 'guardian'; expect(mult(id)).toBeGreaterThan(plain[0]); expect(mult(foe)).toBeCloseTo(plain[1]);
    a.leader!.skill = 'charger'; expect(mult(foe)).toBeGreaterThan(plain[1]); expect(mult(id)).toBeCloseTo(plain[0]);
    const was = mult(foe); a.leader!.xp = B.leader.xp[3]; expect(leaderLevel(a.leader!)).toBe(4); expect(mult(foe)).toBeGreaterThan(was); expect(SKILLS.every((k) => th.leaderSkill[k])).toBe(true);
  });
  it('ชนะศึกแล้วเลื่อนขั้น แจ้งผู้เล่น และจำคนเก่งที่สุดไว้', () => {
    const { s, a } = pair(); promote({ s, m: map }, a, B.leader.xp[1], true); expect(a.leader!.wins).toBe(1); expect(s.notifications.at(-1)?.kind).toBe('leaderUp'); expect(s.players.A.tally!.best).toMatchObject({ level: 2, wins: 1 });
  });
  it('รบจริงแล้วชนะได้ประสบการณ์และสถิติ ฝ่ายแพ้เสียแม่ทัพ', () => {
    const s = fresh(), at = s.players.A.capital; army(s, 'A', at, { swordsman: 14, general: 1 }); army(s, 'B', at, { levy: 3, general: 1 }); nameLeaders(s);
    s.relations[['A', 'B'].sort().join('|')] = { a: 'A', b: 'B', status: 'war', since: 0 }; onProvinceChanged(sim(s), at);
    const n = advance(s, map, 30 * HOUR), a = armiesOf(n, 'A').find((x) => x.leader)!; expect(a.leader!.wins).toBe(1); expect(n.players.A.tally!.won).toBe(1); expect(n.players.B.tally!.lost).toBe(1);
    expect((n.players.B.bench?.length ?? 0) + (n.players.B.fallen?.length ?? 0)).toBe(1);
  });
  it('ทัพแตก: บางคนรอดบางคนตาย คนที่รอดกลับมาคุมทัพด้วยตัวตนเดิม', () => {
    let fled = 0; const N = 200;
    for (let i = 0; i < N; i++) { const s = fresh(); s.time = i * 61; const a = army(s, 'A', s.players.A.capital, { levy: 1, general: 1 }); a.leader = { ...makeLeader(s, 'A', createRng(i)), xp: 4 }; removeArmy(s, a.id); const p = s.players.A; expect((p.bench?.length ?? 0) + (p.fallen?.length ?? 0)).toBe(1); fled += p.bench?.length ?? 0;
      if (p.bench?.length) { const back = p.bench[0], z: Sim = sim(s); army(s, 'A', p.capital, { levy: 2 }); s.provinces[p.capital].recruits = [{ id: 'r', key: 'general', count: 1, finishAt: s.time }]; finishRecruit(z, p.capital, 'r'); expect(armiesOf(s, 'A').find((x) => x.leader)?.leader).toEqual(back); expect(p.bench).toHaveLength(0); } }
    expect(fled / N).toBeGreaterThan(0.28); expect(fled / N).toBeLessThan(0.52);
  });
  it('แยกและรวมทัพ แม่ทัพไปกับกองที่มีเขาเสมอ และศัตรูที่เห็นไม่ชัดไม่รู้ชื่อ', () => {
    const { s, a } = pair(), l = a.leader!, r = splitArmy(sim(s), 'A', a.id, { swordsman: 4, general: 1 }); expect(r.ok).toBe(true);
    const b = s.armies[(r as { value: string }).value]; expect(b.leader).toEqual(l); expect(a.leader).toBeUndefined(); expect(mergeArmies(sim(s), 'A', [a.id, b.id]).ok).toBe(true); expect(s.armies[a.id].leader).toEqual(l);
    for (const x of Object.values(viewFor(s, map, 'B').armies)) if (x.approx) expect(x.leader).toBeUndefined();
    const g = newGame(full, 3, [{ id: 'me', name: 'ฉัน', kingdom: 'ava', control: 'human' }]), v = viewFor(g, full, 'me'), t = Object.values(v.provinces).find((p) => !p.owner && full.byId[p.id].terrain !== 'sea' && !p.hidden)!; expect(forecastAttack(v, full, [armiesOf(v, 'me').find((x) => x.leader)!.id], t.id)).toBeTruthy();
  });
});

describe('ภารกิจ', () => {
  it('มีข้อความครบ แต่ละอาณาจักรมีของตัวเองสองอย่าง และเริ่มเกมยังไม่ได้เหรียญ', () => {
    for (const f of FEATS) expect(th.feat[f.id], f.id).toHaveLength(2);
    expect(new Set(FEATS.map((f) => f.id)).size).toBe(FEATS.length); expect(Object.keys(th.feat).length).toBe(FEATS.length);
    for (const k of Object.keys(LEADER_NAMES) as KingdomId[]) { const on = full.def.kingdoms.includes(k) ? full : india; expect(FEATS.filter((f) => f.kingdom === k)).toHaveLength(2); const v = viewFor(newGame(on, 1, [{ id: 'me', name: 'ฉัน', kingdom: k, control: 'human' }]), on, 'me'); expect(FEATS.filter((f) => featDone(f, v, on)).map((f) => f.id)).toEqual([]); }
  });
  it('ชนะด้วยล้านนาได้เฉพาะเหรียญล้านนา และแพ้ไม่ได้เหรียญชนะ', () => {
    const s = newGame(full, 1, [{ id: 'me', name: 'ฉัน', kingdom: 'lan', control: 'human' }], 'hard'), done = () => FEATS.filter((f) => featDone(f, viewFor(s, full, 'me'), full)).map((f) => f.id);
    s.time = 32 * DAY; s.players.me.tally = { won: 0, lost: 0, sea: 0, taken: 0, citiesLost: 0, felled: 0, events: 0 }; s.result = { winners: ['me'], reason: 'solo', day: 33, ranking: [] };
    expect(done().sort()).toEqual(['survivor', 'swift', 'untouched', 'win-lan', 'winHard', 'winNormal'].sort());
    s.result.winners = ['ai-ayu']; expect(done()).toEqual(['survivor']);
  });
});
