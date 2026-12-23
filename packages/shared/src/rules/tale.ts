/** โหมดเนื้อเรื่อง: แต่ละด่านคือฉากตั้งต้น เป้าหมาย และจังหวะที่เขียนไว้ อาณาจักรอื่นไม่คิดเอง ข้าศึกเดินตามบท */
import { HEROES, TALE_TEXT } from '../i18n/tale.ts';
import { th } from '../i18n/th.ts';
import { DAY, HOUR, toGameDay } from '../time.ts';
import { NEUTRAL, type Difficulty, type GameState, type Leader, type PlayerId, type ProvinceId, type ResearchKey, type Stock, type TaleState, type UnitKey } from '../types/index.ts';
import { createArmy, landCount, mkGroups } from './armies.ts';
import { onProvinceChanged } from './conquest.ts';
import { armiesOf, fail, newId, ok, provincesOf, tallyOf, type Result, type Sim } from './core.ts';
import { setRelation } from './diplomacy.ts';
import type { MapIndex } from './map.ts';
import { orderMove, removeArmy } from './movement.ts';

type Troops = Partial<Record<UnitKey, number>>;
type Ctx = { sim: Sim; s: GameState; m: MapIndex; t: TaleState; me: PlayerId };
type Beat = { id: string; when: (c: Ctx) => boolean; run?: (c: Ctx) => void };
type Goal = (s: GameState, me: PlayerId) => [number, number];
export type Chapter = { id: string; /** จบด่านเมื่อครบวันนี้ */ days: number; goals: Goal[]; stars: [Goal, Goal]; setup: (c: Ctx) => void; beats: Beat[]; /** เมืองที่กล้องพาไปดูตอนเริ่ม */ view: ProvinceId };

export const TALE_MAP = 'ayothaya-full';
const FOE = 'ai-hon', AYU = 'p001';
/** ข้าศึกมากน้อยตามความยาก */
export const TALE_FORCE: Record<Difficulty, number> = { easy: 0.7, normal: 1, hard: 1.09 };

const own = (id: ProvinceId): Goal => (s, me) => [s.provinces[id].owner === me ? 1 : 0, 1];
const hold = (id: ProvinceId, day: number): Goal => (s, me) => [s.provinces[id].owner === me ? Math.min(day, Math.floor(s.time / DAY)) : 0, day];
const by = (day: number): Goal => (s) => [s.time <= day * DAY ? 1 : 0, 1];
const lostAtMost = (n: number): Goal => (s, me) => [(s.players[me].tally?.citiesLost ?? 0) <= n ? 1 : 0, 1];
const battles = (n: number): Goal => (s, me) => [Math.min(n, s.players[me].tally?.won ?? 0), n];
export const heroFell = (s: GameState, me: PlayerId) => !!s.tale && !!s.players[me].fallen?.some((x) => x.name.endsWith(s.tale!.hero));
const alive: Goal = (s, me) => [heroFell(s, me) ? 0 : 1, 1];

const at = (day: number, hour = 0) => ({ s }: Ctx) => s.time >= (day - 1) * DAY + hour * HOUR;
const mine = (...ids: ProvinceId[]) => ({ s, me }: Ctx) => ids.some((id) => s.provinces[id].owner === me);
const start: Beat = { id: 'open', when: () => true };

const scaled = (c: Ctx, u: Troops): Troops => Object.fromEntries(Object.entries(u).map(([k, n]) => [k, k === 'general' ? n : Math.max(1, Math.round(n! * TALE_FORCE[c.s.startedDifficulty]))]));
/** ส่งทัพข้าศึกออกเดิน ถึงแล้วบุกต่อไปยังเมืองใกล้ที่สุดเอง */
function wave(c: Ctx, from: ProvinceId, to: ProvinceId, u: Troops) {
  const a = createArmy(c.s, FOE, from, mkGroups(scaled(c, u)), 'aggressive');
  a.armyMorale = 100; c.t.waves.push(a.id);
  onProvinceChanged(c.sim, from);
  orderMove(c.sim, FOE, a.id, to);
}
/** ยกเมืองให้ใครก็ได้พร้อมกองรักษาเมือง ล้างทัพเดิม */
function hand(c: Ctx, id: ProvinceId, to: PlayerId, u: Troops, walls = 0) {
  const { s } = c, p = s.provinces[id];
  for (const a of Object.values(s.armies)) if (a.at === id) removeArmy(s, a.id);
  if (to === NEUTRAL) delete p.owner; else p.owner = to;
  p.morale = 60;
  if (walls) p.buildings.walls = walls;
  createArmy(s, to, id, mkGroups(to === c.me ? u : scaled(c, u)));
}
/** ทัพของแม่ทัพคู่ใจไปรออยู่ที่เมืองเปิดเรื่อง */
function post(c: Ctx, id: ProvinceId, more: Troops = {}) {
  const a = armiesOf(c.s, c.me).find((x) => x.groups.some((g) => g.key === 'general'))!;
  for (const x of armiesOf(c.s, c.me)) if (x !== a && x.at === id) { a.groups.push(...x.groups); removeArmy(c.s, x.id); }
  a.at = id; a.groups.push(...mkGroups(more));
  a.armyMorale = 100;
}
function give(c: Ctx, stock: Partial<Stock>, manpower: number, research: ResearchKey[] = []) {
  const p = c.s.players[c.me];
  Object.assign(p.stock, stock); p.manpower = manpower; p.research = [...new Set([...p.research, ...research])];
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'tale1', days: 6, view: 'p007', goals: [hold('p007', 6)], stars: [lostAtMost(0), alive],
    setup: (c) => { hand(c, 'p147', FOE, { levy: 3 }); post(c, 'p007', { archer: 1 }); give(c, { rice: 900, coin: 1100 }, 2800); wave(c, 'p147', 'p007', { levy: 6, archer: 2 }); },
    beats: [start, { id: 'dust', when: at(2, 12) }, { id: 'second', when: at(2, 18), run: (c) => wave(c, 'p147', 'p007', { levy: 11, swordsman: 6, archer: 6, general: 1 }) }, { id: 'drums', when: at(5) }],
  },
  {
    id: 'tale2', days: 10, view: 'p144', goals: [own('p144'), own('p145'), by(10)], stars: [by(5), alive],
    setup: (c) => {
      hand(c, 'p144', NEUTRAL, { levy: 7, swordsman: 1, archer: 2 }, 1); hand(c, 'p145', NEUTRAL, { levy: 10, swordsman: 3, archer: 4 }, 2);
      post(c, 'p007', { swordsman: 2, archer: 3 }); hand(c, 'p006', c.me, { levy: 4, swordsman: 1, archer: 2 }); give(c, { rice: 1000, timber: 500, iron: 260, coin: 1100 }, 2800, ['weirs']);
    },
    beats: [start, { id: 'tavoy', when: (c) => mine('p144')(c) }, { id: 'raid', when: at(3), run: (c) => wave(c, 'p020', 'p144', { levy: 6, swordsman: 3, archer: 3 }) }, { id: 'clouds', when: at(6) }],
  },
  {
    id: 'tale3', days: 9, view: 'p001', goals: [own('p002'), own('p003'), own('p008'), by(9)], stars: [by(4), lostAtMost(0)],
    setup: (c) => {
      hand(c, 'p002', FOE, { levy: 7, swordsman: 1, archer: 2 }, 1); hand(c, 'p003', FOE, { levy: 7, swordsman: 2, archer: 3 }, 1); hand(c, 'p008', FOE, { levy: 9, swordsman: 3, archer: 4 }, 1); hand(c, 'p086', FOE, { levy: 3 });
      post(c, AYU, { levy: 2, swordsman: 3, archer: 3 }); give(c, { rice: 1300, timber: 700, iron: 400, coin: 1500 }, 3200, ['weirs', 'departments']);
    },
    beats: [start, { id: 'first', when: (c) => mine('p002', 'p003', 'p008')(c) }, { id: 'strike', when: at(2, 6), run: (c) => wave(c, 'p008', AYU, { levy: 6, swordsman: 3, archer: 2 }) }],
  },
  {
    id: 'tale4', days: 8, view: 'p001', goals: [hold(AYU, 8)], stars: [lostAtMost(2), battles(4)],
    setup: (c) => {
      hand(c, 'p086', FOE, { levy: 4 }); hand(c, 'p147', FOE, { levy: 3 }); hand(c, 'p090', FOE, { levy: 3 });
      post(c, AYU, { levy: 4, swordsman: 4, archer: 5 }); c.s.provinces[AYU].buildings.walls = 2;
      give(c, { rice: 1700, timber: 900, iron: 600, gunpowder: 150, coin: 2000 }, 4200, ['weirs', 'departments', 'treatise']);
      wave(c, 'p086', 'p008', { levy: 7, swordsman: 3, archer: 3 });
    },
    beats: [
      start, { id: 'west', when: at(2), run: (c) => wave(c, 'p147', 'p007', { levy: 9, swordsman: 5, archer: 4, general: 1 }) },
      { id: 'chan', when: at(4) }, { id: 'mid', when: at(4, 6), run: (c) => wave(c, 'p090', AYU, { levy: 11, swordsman: 7, archer: 5 }) },
      { id: 'last', when: at(6), run: (c) => wave(c, 'p086', AYU, { levy: 12, swordsman: 9, archer: 7, general: 1 }) },
    ],
  },
  {
    id: 'tale5', days: 16, view: 'p147', goals: [own('p012'), own('p011'), by(16)], stars: [by(10), alive],
    setup: (c) => {
      hand(c, 'p147', c.me, { levy: 4, archer: 2 }); post(c, 'p147', { levy: 6, swordsman: 11, archer: 10, cavalry: 2 }); hand(c, 'p020', FOE, { levy: 4, archer: 1 });
      hand(c, 'p012', FOE, { levy: 9, swordsman: 3, archer: 5 }, 1); hand(c, 'p017', FOE, { levy: 6, swordsman: 2, archer: 3 }); hand(c, 'p011', FOE, { levy: 10, swordsman: 5, archer: 5, general: 1 }, 2);
      give(c, { rice: 2300, timber: 1000, iron: 800, elephant: 8, gunpowder: 200, coin: 2600 }, 5000, ['weirs', 'departments', 'treatise']);
    },
    beats: [
      start, { id: 'coast', when: mine('p012') }, { id: 'chon', when: at(4, 6), run: (c) => wave(c, 'p017', 'p012', { levy: 7, swordsman: 4, archer: 3 }) },
      { id: 'gate', when: ({ s, me }) => armiesOf(s, me).some((a) => (a.leg?.to ?? a.at) === 'p011') },
    ],
  },
];
export const chapterOf = (id?: string) => CHAPTERS.find((c) => c.id === id);

/** แม่ทัพของด่านนี้: คนเดิมจากด่านก่อน หรือคนใหม่ที่รับช่วงเมื่อคนเดิมสิ้นชีพ */
export function nextHero(before: Leader | undefined, lost: string[] = []): Omit<Leader, 'id'> {
  if (before) return { name: before.name, skill: before.skill, xp: before.xp, wins: before.wins };
  return { name: HEROES.find((n) => !lost.includes(n)) ?? HEROES[0], skill: lost.length ? 'charger' : 'guardian', xp: lost.length ? 3 : 0, wins: 0 };
}
/** เปลี่ยนเกมใหม่ให้เป็นฉากของด่าน */
export function setTale(sim: Sim, id: string, me: PlayerId, hero: Omit<Leader, 'id'>) {
  const { s, m } = sim, ch = chapterOf(id)!, t: TaleState = { id, hero: hero.name, told: [], read: 0, fired: [], waves: [] };
  s.tale = t;
  for (const p of Object.values(s.players)) if (p.id !== me) setRelation(s, me, p.id, p.id === FOE ? 'war' : 'peace');
  // ข้าศึกในบทไม่ต้องหาเสบียงเอง
  s.players[FOE].stock = { rice: 1e6, timber: 1e6, iron: 1e6, elephant: 1e3, gunpowder: 1e6, forestGoods: 1e6, coin: 1e6 };
  tallyOf(s.players[me]);
  const a = armiesOf(s, me).find((x) => x.groups.some((g) => g.key === 'general'))!;
  a.leader = { id: newId(s, 'g'), ...hero };
  const c: Ctx = { sim, s, m, t, me };
  ch.setup(c); taleTick(sim, me);
}
const complete = (g: Goal, s: GameState, me: PlayerId) => { const [a, b] = g(s, me); return a >= b; };
export type TaleGoal = { text: string; at: number; need: number; done: boolean };
/** เป้าหมายและดาวของด่านที่เล่นอยู่ ใช้ได้ทั้งกับ state จริงและมุมมองผู้เล่น */
export function taleGoals(s: GameState, me: PlayerId): { goals: TaleGoal[]; stars: TaleGoal[] } | undefined {
  const ch = chapterOf(s.tale?.id);
  if (!ch) return;
  const t = TALE_TEXT[ch.id], row = (g: Goal, text: string): TaleGoal => { const [a, b] = g(s, me); return { text: text.replace('{hero}', s.tale!.hero), at: a, need: b, done: a >= b }; };
  return { goals: ch.goals.map((g, i) => row(g, t.goals[i])), stars: ch.stars.map((g, i) => row(g, t.stars[i])) };
}
/** ชนะได้หนึ่งดาว บวกอีกดาวต่อเงื่อนไขพิเศษ */
export const taleStars = (s: GameState, me: PlayerId) => (s.result?.winners.includes(me) ? 1 + (taleGoals(s, me)?.stars.filter((g) => g.done).length ?? 0) : 0);

/** เดินบท: เล่นฉากที่ถึงเวลา ขยับทัพข้าศึก แล้วตัดสินผลด่าน */
export function taleTick(sim: Sim, who?: PlayerId) {
  const { s, m } = sim, t = s.tale, ch = chapterOf(t?.id);
  if (!t || !ch || s.result) return;
  const me = who ?? Object.values(s.players).find((p) => !p.id.startsWith('ai-'))!.id, c: Ctx = { sim, s, m, t, me };
  for (const b of ch.beats) {
    if (t.fired.includes(b.id) || !b.when(c)) continue;
    t.fired.push(b.id); b.run?.(c);
    if (TALE_TEXT[ch.id].beats[b.id]) t.told.push(b.id);
  }
  t.waves = t.waves.filter((id) => s.armies[id]);
  for (const id of t.waves) {
    const a = s.armies[id];
    if (a.leg || a.path.length || s.battles[a.at] || s.provinces[a.at].capture || !landCount(a) || s.provinces[a.at].owner === me) continue;
    const hops = m.hops(a.at), next = provincesOf(s, me).sort((x, y) => hops[x.id] - hops[y.id] || m.byId[y.id].points - m.byId[x.id].points)[0];
    if (next) orderMove(sim, FOE, id, next.id);
  }
  const end = (won: boolean) => { s.result = { winners: [won ? me : FOE], reason: 'tale', day: toGameDay(Math.max(0, s.time - 1)), ranking: [] }; };
  if (s.provinces[AYU].owner !== me) return end(false);
  if (ch.goals.every((g) => complete(g, s, me))) return end(true);
  if (s.time >= ch.days * DAY) end(false);
}
/** ฟังบทถึงฉากไหนแล้ว */
export function hear(s: GameState, n: number): Result { if (!s.tale) return fail(th.err.invalid); s.tale.read = Math.max(s.tale.read, Math.min(n, s.tale.told.length)); return ok; }
/** แม่ทัพคู่ใจหลังจบด่าน ไม่มีค่า = สิ้นชีพแล้ว */
export function heroAfter(s: GameState, me: PlayerId): Leader | undefined {
  const n = s.tale?.hero, p = s.players[me];
  return [...armiesOf(s, me).map((a) => a.leader), ...(p.bench ?? [])].find((l) => l?.name === n);
}
/** คำสั่งที่บทของด่านกำหนดไว้แล้ว เปลี่ยนไม่ได้ */
export const TALE_FIXED = ['setRelation', 'propose', 'respondProposal', 'leaveCoalition', 'vassalizeCity', 'moveCapital'];

/** ผลที่ดีที่สุดของแต่ละด่าน hero = แม่ทัพหลังจบด่าน ไม่มีค่า = สิ้นชีพ, lost = ชื่อคนที่จากไปแล้ว */
export type Cleared = { stars: number; day: number; hero?: Leader; lost: string[] };
export type TaleMemo = Record<string, Cleared>;
/** ดาวมากกว่าชนะ ถ้าเท่ากันแม่ทัพที่เก่งกว่าชนะ ถ้าเท่ากันอีกเก็บของเดิม */
const better = (now: Cleared, old?: Cleared) => !old || now.stars > old.stars || (now.stars === old.stars && (now.hero?.xp ?? -1) > (old.hero?.xp ?? -1));
/** รวมความคืบหน้าสองชุด ใช้ทั้งในเครื่องและบนบัญชี จึงไม่มีเครื่องไหนทับผลที่ดีกว่า */
export const mergeTale = (old: TaleMemo, more: TaleMemo): TaleMemo => ({ ...old, ...Object.fromEntries(Object.entries(more).filter(([id, c]) => better(c, old[id]))) });
