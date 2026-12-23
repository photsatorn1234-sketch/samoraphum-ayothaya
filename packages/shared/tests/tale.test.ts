import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHAPTERS, DAY, FEATS, HOUR, TALE_TEXT, advance, applyCommand, armiesOf, featDone, heroAfter, heroFell, loadMap, newGame, newTale, provincesOf, questProgress, questReward, questTick, taleGoals, taleStars, toGameDay, viewFor, type GameState, type Leader } from '../src/index.ts';
import { fresh, map as small, sim } from './helpers.ts';
const map = loadMap(JSON.parse(readFileSync(new URL('../src/maps/ayothaya-full.json', import.meta.url), 'utf8')));
const me = { id: 'me', name: 'ฉัน', kingdom: 'ayu', control: 'human' } as const, tale = (id: string, hero?: Leader, lost?: string[]) => newTale(map, 7, id, me, 'normal', hero, lost);
const run = (s: GameState, days: number) => { for (let i = 0; i < days * 4 && !s.result; i++) { s = advance(s, map, s.time + 6 * HOUR); s.players.me.lastSeen = s.time; } return s; };

describe('โหมดเนื้อเรื่อง', () => {
  it('ทุกด่านมีบทครบ เป้าหมายและดาวตรงจำนวน เริ่มด้วยฉากเปิดและแม่ทัพคู่ใจ', () => {
    expect(Object.keys(TALE_TEXT)).toEqual(CHAPTERS.map((c) => c.id));
    for (const c of CHAPTERS) {
      const t = TALE_TEXT[c.id], s = tale(c.id), g = taleGoals(s, 'me')!;
      expect(t.goals, c.id).toHaveLength(c.goals.length); expect(g.stars).toHaveLength(2); expect(t.won.length * t.lost.length).toBeGreaterThan(0);
      expect(Object.keys(t.beats).every((k) => c.beats.some((b) => b.id === k)), c.id).toBe(true);
      expect(s.tale).toMatchObject({ told: ['open'], read: 0 }); expect(s.result).toBeUndefined();
      expect(armiesOf(s, 'me').filter((a) => a.leader?.name === s.tale!.hero)).toHaveLength(1);
      expect(g.goals.some((x) => !x.done)).toBe(true); expect(JSON.stringify(g)).not.toContain('{hero}');
    }
  });
  it('ไม่สั่งอะไรเลยแพ้ทุกด่าน และจบตรงเวลา', () => {
    for (const c of CHAPTERS) { const s = run(tale(c.id), c.days + 1); expect(s.result?.winners, c.id).toEqual(['ai-hon']); expect(s.result!.reason).toBe('tale'); expect(s.time).toBeLessThanOrEqual(c.days * DAY); expect(taleStars(s, 'me')).toBe(0); }
  });
  it('ถึงเป้าหมายแล้วชนะทันที ได้ดาวตามเงื่อนไข ได้เหรียญของด่านเท่านั้น', () => {
    let s = tale('tale2'); for (const id of ['p144', 'p145']) { for (const a of Object.values(s.armies)) if (a.at === id) delete s.armies[a.id]; s.provinces[id].owner = 'me'; }
    s = run(s, 1); expect(s.result?.winners).toEqual(['me']); expect(taleStars(s, 'me')).toBe(3); expect(s.tale!.told).toContain('tavoy');
    expect(FEATS.filter((f) => featDone(f, viewFor(s, map, 'me'), map)).map((f) => f.id)).toEqual(['tale2']);
    s.players.me.tally!.citiesLost = 9; (s.players.me.fallen ??= []).push({ name: `ขุน${s.tale!.hero}`, level: 1, wins: 0, at: 0, provinceId: 'p001' });
    expect(heroFell(s, 'me')).toBe(true); expect(taleStars(s, 'me')).toBe(2);
    expect(FEATS.some((f) => f.tale && featDone(f, viewFor(newGame(map, 1, [me]), map, 'me'), map))).toBe(false);
  });
  it('แม่ทัพตามไปด่านถัดไปพร้อมประสบการณ์ ถ้าสิ้นชีพมีคนใหม่รับช่วง', () => {
    const a = tale('tale1'), l = heroAfter(a, 'me')!; l.xp = 9; l.wins = 4;
    expect(heroAfter(tale('tale2', l), 'me')).toMatchObject({ name: l.name, xp: 9, wins: 4 });
    const b = tale('tale2', undefined, [l.name]); expect(b.tale!.hero).not.toBe(l.name); expect(heroAfter(b, 'me')!.name).toBe(b.tale!.hero);
  });
  it('เปลี่ยนคู่ศึกกลางด่านไม่ได้ อาณาจักรอื่นอยู่เฉย และจำได้ว่าฟังบทถึงไหน', () => {
    let s = tale('tale4');
    expect(applyCommand(s, map, 'me', { type: 'setRelation', to: 'ai-ava', relation: 'war' }).result.ok).toBe(false);
    expect(applyCommand(s, map, 'me', { type: 'propose', to: 'ai-hon', kind: 'peace' }).result.ok).toBe(false);
    s = applyCommand(s, map, 'me', { type: 'hear', n: 99 }).state; expect(s.tale!.read).toBe(1);
    s = run(s, 3); expect(provincesOf(s, 'ai-ava')).toHaveLength(10); expect(s.players.me.event).toBeUndefined(); expect(s.players.me.quest).toBeUndefined();
    expect(viewFor(s, map, 'me').tale).toMatchObject({ waves: [], fired: [] });
  });
});
describe('เป้าหมายเล็ก ๆ', () => {
  it('แจกให้ผู้เล่นจริงเท่านั้น ทำสำเร็จได้ของ แล้วมีเป้าหมายใหม่ที่ไม่ซ้ำแบบเดิม', () => {
    let s = newGame(map, 5, [me]);
    s = run(s, 1.25); const q = s.players.me.quest!; expect(q).toBeDefined(); expect(Object.values(s.players).filter((p) => p.quest)).toHaveLength(1);
    expect(viewFor(s, map, 'ai-hon').players.me.quest).toBeUndefined();
    const x = fresh(); x.time = 2 * DAY; x.players.A.quest = { id: 'q', kind: 'build', base: 0, need: 2, at: 0, until: 5 * DAY, size: 1 };
    const coin = x.players.A.stock.coin; expect(questProgress(x, 'A', x.players.A.quest)).toEqual([2, 2]); questTick(sim(x));
    expect(x.players.A.quest).toBeUndefined(); expect(x.players.A.stock.coin).toBe(coin + 100); expect(x.players.A.questsDone).toBe(1); expect(x.notifications.some((n) => n.kind === 'questDone')).toBe(true);
    x.players.A.lastQuest = 'build'; x.time = 4 * DAY; for (let i = 0; i < 6; i++) { delete x.players.A.quest; x.players.A.lastQuest = 'build'; x.rng += 99; questTick(sim(x), true); expect(x.players.A.quest!.kind).not.toBe('build'); }
  });
  it('หมดเวลาแล้วหายไปโดยไม่เสียอะไร และรักษาเมืองไว้ได้ครบเวลาจึงสำเร็จ', () => {
    const x = fresh(), p = x.players.A; x.time = 5 * DAY; p.quest = { id: 'q', kind: 'win', base: 0, need: 1, at: 0, until: 5 * DAY, size: 1 };
    const was = JSON.stringify(p.stock); questTick(sim(x)); expect(p.quest).toBeUndefined(); expect(JSON.stringify(p.stock)).toBe(was); expect(p.nextQuest).toBe(toGameDay(x.time) + 1);
    p.quest = { id: 'q', kind: 'hold', base: 0, need: 1, at: 0, until: 6 * DAY, size: 1 }; questTick(sim(x)); expect(p.quest).toBeDefined(); x.time = 6 * DAY; questTick(sim(x)); expect(p.questsDone).toBe(1);
    expect(questReward({ kind: 'take', size: 1 })[0]).toEqual({ k: 'stock', r: 'elephant', n: 2 }); expect(small.def.id).toBeTruthy();
  });
});
