/** ลูปจำลอง: รับ state เดิม + เวลา + คำสั่ง แล้วคืน state ใหม่ ไม่อ่านนาฬิกาเครื่อง ไม่สุ่มนอก rng ใน state */
import { B, KINGDOMS, UNITS } from '../balance.ts';
import { th } from '../i18n/th.ts';
import { createRng } from '../rng.ts';
import { DAY, HOUR, season, toGameDay } from '../time.ts';
import { NEUTRAL, type BuildingKey, type Difficulty, type EventType, type GameState, type KingdomId, type Leader, type Pace, type PlayerId, type ResourceKey, type ScheduledEvent, type UnitKey } from '../types/index.ts';
import { addGroups, boatsOf, createArmy, finishRecruit, isBoat, mkGroups } from './armies.ts';
import { think } from './ai.ts';
import { finishBuild } from './buildings.ts';
import { commandSchema, execute, type Command } from './commands.ts';
import { capture, combatTick, navalHour, onProvinceChanged } from './conquest.ts';
import { fail, armiesAt, news, notify, schedule, type Result, type Sim } from './core.ts';
import { dailyDiplomacy, setRelation } from './diplomacy.ts';
import { dailyEvents } from './events.ts';
import { nameLeaders } from './leaders.ts';
import { applyHourlyEconomy, hurt, prune } from './economy.ts';
import { viewFor } from './fog.ts';
import type { MapIndex } from './map.ts';
import { applyDailyMorale, rollRebellions } from './morale.ts';
import { arrive, removeArmy } from './movement.ts';
import { onResearchComplete } from './research.ts';
import { seasonMod } from './seasons.ts';
import { resolveMission, spyArrived } from './spies.ts';
import { dailyTrade, voyageArrived } from './trade.ts';
import { questTick } from './quests.ts';
import { nextHero, setTale, taleTick } from './tale.ts';
import { checkVictory, paced, ranking } from './victory.ts';

declare function structuredClone<T>(v: T): T;
type Handler = (sim: Sim, e: ScheduledEvent) => void;
const handlers = new Map<EventType, Handler>();
export const registerHandler = (type: EventType, fn: Handler) => { handlers.set(type, fn); };

/** ลำดับในชั่วโมงเดียวกัน: ผลิตและหักค่าเลี้ยง -> การรบ -> (arrive) -> (capture) ตามลำดับเหตุการณ์ใน core.ts */
registerHandler('hour', (sim) => {
  const { s, m } = sim, day = toGameDay(s.time);
  applyHourlyEconomy(sim);
  for (const a of Object.values(s.armies)) {
    const p = s.provinces[a.at], loss = !a.leg && a.owner !== (p.owner ?? NEUTRAL) && !boatsOf(a).length ? seasonMod('attrition', m.byId[a.at], day) : 0;
    if (loss) { for (const g of a.groups) hurt(g, loss); if (!prune(a.groups)) removeArmy(s, a.id); }
  }
  // ทัพที่หายเพราะอดอยากหรือน้ำหลากอาจเปลี่ยนผลการยึดเมือง
  for (const p of Object.values(s.provinces)) if (p.capture || s.battles[p.id]) onProvinceChanged(sim, p.id);
  combatTick(sim); navalHour(sim);
  checkVictory(s, m); taleTick(sim); questTick(sim);
  schedule(s, s.time + HOUR, 'hour');
});
registerHandler('day', (sim) => {
  const { s, m, rng } = sim, day = toGameDay(s.time), now = season(day), next = season(day + 1);
  for (const e of Object.values(s.effects)) if (e.until <= s.time) delete s.effects[e.id];
  dailyDiplomacy(sim); dailyTrade(sim); applyDailyMorale(sim);
  // ในโหมดเนื้อเรื่อง เรื่องราวมาจากบทอย่างเดียว
  if (!s.tale) rollRebellions(sim);
  nameLeaders(s);
  if (!s.tale) dailyEvents(sim);
  for (const p of Object.values(s.provinces)) {
    const def = m.byId[p.id];
    if (p.owner || def.terrain === 'sea') continue;
    const g = armiesAt(s, p.id).find((a) => a.owner === NEUTRAL), n = g?.groups.reduce((k, x) => k + x.count, 0) ?? 0;
    if (!s.battles[p.id] && !p.capture && n < B.start.freeGarrisonPerPoint[Math.min(5, def.points)] * 2 && rng() < 0.15) {
      if (g) { const l = g.groups.find((x) => x.key === 'levy'); if (l) { l.count++; l.hpPool += UNITS.levy.hp; } else g.groups.push(...mkGroups({ levy: 1 })); }
      else createArmy(s, NEUTRAL, p.id, mkGroups({ levy: 1 }));
    }
  }
  for (const pl of Object.values(s.players)) {
    if (pl.control === 'human' && s.time - pl.lastSeen >= B.victory.absentDays * DAY) pl.control = 'ai-defend';
    if (pl.control === 'ai' ) continue;
    if (now !== 'flood' && next === 'flood') notify(s, pl.id, 'floodSoon');
    if (now === 'flood' && next !== 'flood') notify(s, pl.id, 'floodEnd');
  }
  if (now !== season(Math.max(1, day - 1)) && now !== 'earlyRain') news(s, now);
  checkVictory(s, m);
  s.news.push({ day, items: s.pendingNews, ranking: ranking(s).map(({ player, points }) => ({ player, points })) });
  s.pendingNews = [];
  questTick(sim, true);
  if (s.news.length > 70) s.news.shift();
  schedule(s, s.time + DAY, 'day');
});
registerHandler('arrive', (sim, e) => { const a = arrive(sim, e.ref); if (a?.voyage) voyageArrived(sim, a); });
registerHandler('capture', (sim, e) => { capture(sim, e.ref, e.id); checkVictory(sim.s, sim.m); taleTick(sim); questTick(sim); });
registerHandler('buildDone', (sim, e) => finishBuild(sim, e.ref, e.id));
registerHandler('recruitDone', (sim, e) => { finishRecruit(sim, e.ref, e.id); onProvinceChanged(sim, e.ref); });
registerHandler('researchDone', (sim, e) => onResearchComplete(sim, e.ref, e.id));
registerHandler('spyArrive', (sim, e) => spyArrived(sim, e.ref));
registerHandler('missionDone', (sim, e) => resolveMission(sim, e.ref));
registerHandler('aiThink', (sim, e) => {
  const { s, m, rng } = sim, p = s.players[e.ref];
  if (!p || p.eliminatedAt !== undefined) return;
  schedule(s, s.time + B.ai.thinkHours[p.difficulty] * HOUR, 'aiThink', p.id);
  if (p.control === 'human' || (s.tale && p.id.startsWith('ai-'))) return;
  for (const c of think(viewFor(s, m, p.id), m, rng, p.control === 'ai-defend')) execute(sim, p.id, c);
});

const open = (state: GameState, m: MapIndex): Sim => { const s = structuredClone(state); return { s, m, rng: createRng(s.rng) }; };
const close = (sim: Sim) => { sim.s.rng = sim.rng.state; return sim.s; };

/** เดินเวลาไปถึง to โดยประมวลเหตุการณ์ที่ค้างทีละตัวตามลำดับ ไม่ข้าม */
export function advance(state: GameState, m: MapIndex, to: number, onEvent?: (e: ScheduledEvent, s: GameState) => void): GameState {
  if (to <= state.time || state.result) return state;
  if (!state.events.length || state.events[0].at > to) return { ...state, time: to };
  const sim = open(state, m), { s } = sim;
  while (s.events.length && s.events[0].at <= to && !s.result) {
    const e = s.events.shift()!;
    s.time = e.at;
    handlers.get(e.type)?.(sim, e);
    onEvent?.(e, s);
  }
  if (!s.result) s.time = to;
  return close(sim);
}
export function applyCommand(state: GameState, m: MapIndex, pid: PlayerId, raw: unknown): { state: GameState; result: Result<unknown> } {
  const c = commandSchema.safeParse(raw);
  if (!c.success) return { state, result: fail(th.err.invalid) };
  const sim = open(state, m), result = execute(sim, pid, c.data as Command);
  if (!result.ok) return { state, result };
  sim.s.players[pid].lastSeen = sim.s.time;
  return { state: close(sim), result };
}
/** เริ่มด่านในโหมดเนื้อเรื่อง hero = แม่ทัพที่ตามมาจากด่านก่อน, lost = ชื่อแม่ทัพที่สิ้นชีพไปแล้ว */
export function newTale(m: MapIndex, seed: number, id: string, me: Seat, difficulty: Difficulty, hero?: Leader, lost?: string[]): GameState {
  const sim: Sim = { s: newGame(m, seed, [me], difficulty), m, rng: createRng(seed) };
  setTale(sim, id, me.id, nextHero(hero, lost));
  return sim.s;
}
/** ผู้เล่นกลับมา: คืนการควบคุมทันที */
export function touch(state: GameState, pid: PlayerId): GameState {
  const p = state.players[pid];
  if (!p || (p.control === 'human' && state.time - p.lastSeen < HOUR)) return state;
  return { ...state, players: { ...state.players, [pid]: { ...p, control: 'human', lastSeen: state.time } } };
}

export type Seat = { id: PlayerId; name: string; kingdom: KingdomId; control: 'human' | 'ai'; difficulty?: Difficulty };
export function newGame(m: MapIndex, seed: number, seats: Seat[], difficulty: Difficulty = 'normal', pace?: Pace): GameState {
  const s: GameState = {
    mapId: m.def.id, time: 0, rng: seed | 0, nextId: 1, startedDifficulty: difficulty, ...(pace && { pace }), players: {}, provinces: {}, armies: {}, events: [], relations: {}, proposals: {}, coalitions: {},
    market: {}, trades: [], ports: { china: {}, japan: {}, malacca: {}, india: {} }, spies: {}, effects: {}, battles: {}, reports: [], notifications: [], news: [], pendingNews: [], chat: [],
  };
  const all: Seat[] = m.def.kingdoms.map((k) => seats.find((x) => x.kingdom === k) ?? { id: `ai-${k}`, name: th.kingdom[k], kingdom: k, control: 'ai' });
  const S = B.start, P = pace && B[pace];
  for (const p of m.def.provinces) {
    const seat = all.find((x) => x.kingdom === p.coreOf), pts = Math.min(5, p.points);
    s.provinces[p.id] = { id: p.id, morale: S.morale, pop: p.basePop, buildings: {}, recruits: [], ...(seat ? { owner: seat.id } : {}) };
    if (p.terrain === 'sea') continue;
    if (!seat) {
      if (S.freeWalls[pts]) s.provinces[p.id].buildings.walls = S.freeWalls[pts];
      createArmy(s, NEUTRAL, p.id, mkGroups({ levy: S.freeGarrisonPerPoint[pts], archer: S.freeArcherPerPoint[pts] }));
    }
  }
  all.forEach((seat, i) => {
    const cap = m.def.provinces.find((p) => p.isCapitalOf === seat.kingdom)!;
    const boost = P ? P.boost[seat.kingdom] : 0, stock = { ...S.stock };
    if (P) for (const r of Object.keys(stock) as ResourceKey[]) stock[r] = Math.round(stock[r] * (1 + P.stock * boost));
    s.players[seat.id] = {
      id: seat.id, name: seat.name, kingdom: seat.kingdom, control: seat.control, difficulty: seat.difficulty ?? difficulty, capital: cap.id, stock, manpower: Math.round(S.manpower * (1 + (P?.manpower ?? 0) * boost)),
      deficitHours: {}, research: [...(KINGDOMS[seat.kingdom].startResearch ?? [])], points: 0, lastSeen: 0, trust: {},
    };
    const b = { ...S.capitalBuildings, ...KINGDOMS[seat.kingdom].startBuildings } as Partial<Record<BuildingKey, number>>;
    if (b.shipyard && !cap.riverside && cap.terrain !== 'coast') delete b.shipyard;
    s.provinces[cap.id].buildings = b; s.provinces[cap.id].morale = 80;
    const extra = KINGDOMS[seat.kingdom].startUnits ?? {}, army = createArmy(s, seat.id, cap.id, mkGroups(S.capitalArmy)), fleet = (Object.keys(extra) as UnitKey[]).filter(isBoat);
    addGroups(army.groups, mkGroups(Object.fromEntries(Object.entries(extra).filter(([k]) => !isBoat(k as UnitKey)))));
    if (P) addGroups(army.groups, mkGroups(Object.fromEntries(Object.entries(P.army).map(([u, n]) => [u, Math.round(n * boost)]))));
    if (fleet.length) createArmy(s, seat.id, cap.id, mkGroups(Object.fromEntries(fleet.map((k) => [k, extra[k]]))));
    // กองรักษาชายแดน: เมืองของตัวเองที่ห่างจากเมืองหลวงที่สุด
    m.def.provinces.filter((p) => p.coreOf === seat.kingdom && p !== cap).sort((x, y) => m.hops(cap.id)[y.id] - m.hops(cap.id)[x.id] || (x.id < y.id ? -1 : 1)).slice(0, S.garrisons)
      .forEach((p) => createArmy(s, seat.id, p.id, mkGroups(S.garrison)));
    schedule(s, HOUR + i * 7, 'aiThink', seat.id);
  });
  nameLeaders(s);
  // ชายแดนติดกันเริ่มด้วยพักรบ ไม่ให้ใครถูกกลืนก่อนตั้งตัว
  for (const e of m.def.edges) {
    const [a, b] = [m.byId[e.a].coreOf, m.byId[e.b].coreOf].map((k) => k && Object.values(s.players).find((p) => p.kingdom === k)?.id);
    if (a && b && a !== b) setRelation(s, a, b, 'truce', { truceUntil: paced(B.diplomacy.startTruce, pace) * DAY });
  }
  schedule(s, HOUR, 'hour'); schedule(s, DAY, 'day');
  checkVictory(s, m);
  return s;
}
