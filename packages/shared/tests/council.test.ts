import { describe, expect, it } from 'vitest';
import json from '../src/maps/ayothaya-full.json';
import * as g from '../src/index.ts';
const map = g.loadMap(json), start = (d = 1) => g.advance(g.newGame(map, 5, [{ id: 'me', name: 'ก', kingdom: 'ayu', control: 'human' }]), map, (d - 1) * g.DAY + 60);
const none: g.Decision = { stance: 'balanced', targets: [], hold: [], diplomacy: [], answers: [], letters: [], plan: '' };
const run = (s: g.GameState, id: string, d: Partial<g.Decision>) => { const errs: string[] = []; for (const c of g.decisionCommands(g.viewFor(s, map, id), map, { ...none, ...d })) { const r = g.applyCommand(s, map, id, c); s = r.state; if (!r.result.ok) errs.push(r.result.error); } return { s, errs }; };

describe('ที่ปรึกษากษัตริย์ AI', () => {
  it('สรุปสถานการณ์ไม่รั่วสิ่งที่อาณาจักรนั้นมองไม่เห็น', () => {
    const s = start(3), t = structuredClone(s), seen = new Set(g.viewFor(s, map, 'ai-hon').visible);
    t.players.me.stock.coin = 98765; t.players.me.plan = { stance: 'attack', targets: [], hold: [], note: 'แผนลับ', until: 1e9 };
    t.chat.push({ id: 'x', from: 'me', to: 'ai-lan', text: 'ความลับถึงล้านนา', at: t.time });
    for (const a of Object.values(t.armies)) if (a.owner === 'me' && !seen.has(a.at)) a.groups = g.mkGroups({ warElephant: 70 });
    expect(g.briefing(g.viewFor(t, map, 'ai-hon'), map)).toBe(g.briefing(g.viewFor(s, map, 'ai-hon'), map));
    expect(g.briefing(g.viewFor(t, map, 'ai-lan'), map)).toContain('ความลับถึงล้านนา');
    expect(g.viewFor(t, map, 'ai-hon').players.me.plan).toBeUndefined();
  });
  it('รหัสมั่ว เมืองคนอื่น และข้อความยาว ถูกตัดทิ้งโดยเกมไม่เสีย', () => {
    const s = start(2), cap = s.players['ai-hon'].capital;
    const { s: t, errs } = run(s, 'ai-hon', { targets: ['ไม่มี', cap, `ชื่อ[${s.players.me.capital}]`], hold: [s.players.me.capital, cap], answers: [{ id: 'zz', accept: true }], diplomacy: [{ to: 'ไม่มี', act: 'war', coin: 0 }, { to: 'ai-hon', act: 'war', coin: 0 }], letters: [{ to: 'me', text: 'ก'.repeat(900) }, { to: 'ผี', text: 'x' }] });
    expect(errs).toEqual([]);
    expect(t.players['ai-hon'].plan).toMatchObject({ targets: [s.players.me.capital], hold: [cap] });
    expect(t.chat.map((c) => c.to)).toEqual(['me']); expect(t.chat[0].text.length).toBeLessThanOrEqual(300);
  });
  it('ประกาศสงครามได้หลังช่วงผ่อนผันเท่านั้น', () => {
    const war = { diplomacy: [{ to: 'me', act: 'war' as const, coin: 0 }] };
    expect(g.status(run(start(2), 'ai-hon', war).s, 'ai-hon', 'me')).toBe('peace');
    expect(g.status(run(start(9), 'ai-hon', war).s, 'ai-hon', 'me')).toBe('war');
  });
  it('สั่งตั้งรับแล้วไม่ออกตีเมืองใหม่ สั่งบุกแล้วมุ่งเมืองเป้าหมาย', () => {
    const base = g.newGame(map, 5, []), id = 'ai-hon';
    const marches = (s: g.GameState) => { const v = g.viewFor(s, map, id); return g.think(v, map, g.createRng(3)).flatMap((c) => (c.type === 'moveArmy' && v.provinces[c.target].owner !== id ? [c.target] : [])); };
    const free = marches(base); expect(free.length).toBeGreaterThan(0);
    expect(marches(run(base, id, { stance: 'defend' }).s)).toEqual([]);
    // เลือกเมืองอิสระอ่อนที่ AI แบบเดิมไม่ได้เลือก
    const v = g.viewFor(base, map, id), own = g.provincesOf(v, id), near = [...new Set(own.flatMap((p) => map.adj[p.id].map((x) => x.to)))].filter((x) => !v.provinces[x].owner && map.byId[x].terrain !== 'sea' && !free.includes(x) && map.byId[x].points <= 1);
    expect(near.some((x) => marches(run(base, id, { stance: 'attack', targets: [x] }).s).includes(x))).toBe(true);
  });
  it('ขอสงบศึกในคำตอบกลายเป็นข้อเสนอจริงให้ผู้เล่นตอบ', () => {
    const s = g.applyCommand(start(2), map, 'me', { type: 'setRelation', to: 'ai-hon', relation: 'war' }).state;
    const t = run(s, 'ai-hon', { diplomacy: [{ to: 'me', act: 'offerPeace', coin: 0 }], letters: [{ to: 'me', text: 'ขอสงบศึก' }] }).s;
    expect(Object.values(t.proposals)).toMatchObject([{ from: 'ai-hon', to: 'me', kind: 'peace' }]);
  });
  it('รูปแบบคำตอบที่ส่ง API ตรงกับตัวตรวจ และเลือกผู้ตอบถูกคน', () => {
    expect([...g.decisionJsonSchema.required].sort()).toEqual(Object.keys(g.decisionSchema.shape).sort());
    const v = g.viewFor(start(2), map, 'me');
    expect(g.councilsFor(v, map, { type: 'chat', to: 'ai-pat', text: 'x' })).toEqual(['ai-pat']);
    expect(g.councilsFor(v, map, { type: 'chat', to: 'all', text: 'x' })).toHaveLength(2);
    expect(g.councilsFor(v, map, { type: 'research', key: 'weirs' })).toEqual([]);
  });
  it('เล่นยาวโดยเปลี่ยนแผนเรื่อย ๆ เกมไม่พัง', () => {
    let s = start(1); const rng = g.createRng(9), ids = Object.keys(map.byId);
    for (let d = 1; d < 25 && !s.result; d++) {
      s = g.advance(s, map, d * g.DAY + 90);
      for (const p of g.alive(s)) if (p.control === 'ai') s = run(s, p.id, { stance: (['attack', 'defend', 'balanced'] as const)[Math.floor(rng() * 3)], targets: [0, 1, 2].map(() => ids[Math.floor(rng() * ids.length)]), hold: g.provincesOf(s, p.id).slice(0, 2).map((x) => x.id), diplomacy: rng() < 0.2 ? [{ to: 'me', act: 'war', coin: 0 }] : [] }).s;
    }
    expect(g.toGameDay(s.time)).toBeGreaterThan(20);
    for (const p of g.alive(s)) expect(g.briefing(g.viewFor(s, map, p.id), map)).not.toMatch(/undefined|NaN|\{/);
  }, 20000);
});
