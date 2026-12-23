/** ตัวช่วยกลาง: บริบทจำลอง คิวเหตุการณ์ การแจ้งเตือน และตัวคูณรวม */
import { B, BUILDINGS, KINGDOMS, RESEARCH } from '../balance.ts';
import { DAY, toGameDay, season } from '../time.ts';
import { th } from '../i18n/th.ts';
import type { Rng } from '../rng.ts';
import type { MapIndex } from './map.ts';
import {
  type Tally,  NEUTRAL, REBELS, type Army, type BuildingKey, type Cost, type EventType, type GameNotification, type GameState, type GameTime, type ModTarget, type NotifyKind,
  type PlayerId, type PlayerState, type Province, type ProvinceState, type ResearchKey, type ResourceKey, type Season, type UnitKey,
} from '../types/index.ts';

/** ภายในใช้ state แบบแก้ในที่ได้ ส่วนฟังก์ชันสาธารณะ (engine.ts) จะ clone ก่อนเสมอ */
export type Sim = { s: GameState; m: MapIndex; rng: Rng };
export type Result<T = undefined> = { ok: true; value?: T } | { ok: false; error: string };
export const ok: Result<never> = { ok: true };
export const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export const newId = (s: GameState, p: string) => `${p}${(s.nextId++).toString(36)}`;

const PRIO: Record<EventType, number> = { hour: 0, day: 1, buildDone: 2, recruitDone: 2, researchDone: 2, arrive: 3, capture: 4, spyArrive: 5, missionDone: 5, aiThink: 6 };
const seq = (id: string) => parseInt(id.slice(1), 36);
export const eventOrder = (a: { at: number; type: EventType; id: string }, b: { at: number; type: EventType; id: string }) =>
  a.at - b.at || PRIO[a.type] - PRIO[b.type] || seq(a.id) - seq(b.id);
export function schedule(s: GameState, at: GameTime, type: EventType, ref = '', ref2?: string): string {
  const e = { id: newId(s, 'e'), at, type, ref, ...(ref2 ? { ref2 } : {}) };
  let lo = 0, hi = s.events.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (eventOrder(s.events[mid], e) <= 0) lo = mid + 1; else hi = mid; }
  s.events.splice(lo, 0, e);
  return e.id;
}
export const cancelEvent = (s: GameState, id: string) => { const i = s.events.findIndex((e) => e.id === id); if (i >= 0) s.events.splice(i, 1); };
export const cancelByRef = (s: GameState, ref: string) => { s.events = s.events.filter((e) => e.ref !== ref); };

export const isPlayer = (s: GameState, id?: string): id is PlayerId => !!id && id !== NEUTRAL && id !== REBELS && !!s.players[id];
export const nameOf = (s: GameState, id?: string) => (!id || id === NEUTRAL ? th.neutral : id === REBELS ? th.rebels : th.kingdom[s.players[id]?.kingdom] ?? th.unknown);
export const alive = (s: GameState) => Object.values(s.players).filter((p) => p.eliminatedAt === undefined);
export const provincesOf = (s: GameState, pid: PlayerId): ProvinceState[] => Object.values(s.provinces).filter((p) => p.owner === pid);
export const armiesAt = (s: GameState, prov: string): Army[] => Object.values(s.armies).filter((a) => a.at === prov && !a.leg);
export const armiesOf = (s: GameState, pid: PlayerId): Army[] => Object.values(s.armies).filter((a) => a.owner === pid);
export const seasonAt = (t: GameTime): Season => season(toGameDay(t));
export const isFlooded = (p: Province, t: GameTime) => p.floodable && seasonAt(t) === 'flood';
export const isCaptured = (m: MapIndex, s: GameState, p: ProvinceState) => !!p.owner && !!s.players[p.owner] && m.byId[p.id].coreOf !== s.players[p.owner].kingdom;

const URGENT: NotifyKind[] = ['attacked', 'cityTaken', 'cityLost', 'warDeclared', 'vassalAttacked', 'eliminated', 'blockaded', 'leaderFell'];
const LOW: NotifyKind[] = ['armyArrived', 'recruitDone', 'marketTrade', 'voyageHome'];
export function notify(s: GameState, playerId: string | undefined, kind: NotifyKind, params: GameNotification['params'] = {}, provinceId?: string) {
  if (!isPlayer(s, playerId) || s.players[playerId].control === 'ai') return;
  const same = s.notifications.find((n) => n.playerId === playerId && !n.read && n.kind === kind && n.provinceId === provinceId && s.time - n.createdAt < DAY / 4 && kind !== 'proposal' && JSON.stringify(n.params) === JSON.stringify(params));
  if (same) { same.count = (same.count ?? 1) + 1; same.createdAt = s.time; return; }
  s.notifications.push({
    id: newId(s, 'n'), playerId, kind, priority: URGENT.includes(kind) ? 'urgent' : LOW.includes(kind) ? 'low' : 'normal', params, ...(provinceId ? { provinceId } : {}), createdAt: s.time,
  });
  const mine = s.notifications.filter((n) => n.playerId === playerId);
  if (mine.length > 60) s.notifications.splice(s.notifications.indexOf(mine[0]), 1);
}
/** สถิติของรอบนี้ เซฟเก่าที่ยังไม่มีเริ่มนับจากศูนย์ */
export const tallyOf = (p: PlayerState): Tally => (p.tally ??= { won: 0, lost: 0, sea: 0, taken: 0, citiesLost: 0, felled: 0, events: 0 });
export const news = (s: GameState, kind: string, params: Record<string, string | number> = {}) => { s.pendingNews.push({ kind, params }); };

export const canPay = (p: PlayerState, c: Cost, times = 1) => (Object.keys(c) as ResourceKey[]).every((k) => p.stock[k] + 1e-6 >= (c[k] ?? 0) * times);
export const pay = (p: PlayerState, c: Cost, times = 1) => { for (const k of Object.keys(c) as ResourceKey[]) p.stock[k] -= (c[k] ?? 0) * times; };
export const missing = (p: PlayerState, c: Cost, times = 1) =>
  (Object.keys(c) as ResourceKey[]).filter((k) => p.stock[k] < (c[k] ?? 0) * times).map((k) => `${th.resource[k]} ${Math.ceil((c[k] ?? 0) * times - p.stock[k])}`).join(', ');
export function gain(s: GameState, p: PlayerState, k: ResourceKey, n: number) {
  p.stock[k] = Math.min(Math.max(p.stock[k], stockCap(s, p.id)[k]), p.stock[k] + n);
}
/** คลังรวมของอาณาจักร เพิ่มตามจำนวนเมืองและยุ้งฉาง */
export function stockCap(s: GameState, pid: PlayerId): Record<ResourceKey, number> {
  const own = provincesOf(s, pid), cap = { ...B.economy.cap };
  for (const k of Object.keys(cap) as ResourceKey[]) cap[k] += B.economy.capPerProvince[k] * own.length;
  for (const p of own) cap.rice += level(s, p, 'granary') * B.economy.granaryCap;
  return cap;
}

/** ระดับที่ใช้งานได้จริง: 0 ถ้าถูกปิด หรือเจ้าของขาดเงินจนไม่มีค่าบำรุง */
export function level(s: GameState, p: ProvinceState, key: BuildingKey): number {
  const n = p.buildings[key] ?? 0;
  if (!n || p.disabled?.includes(key)) return 0;
  const o = p.owner ? s.players[p.owner] : undefined;
  if (o?.deficitHours.coin && BUILDINGS[key].upkeep.coin) return 0;
  return n;
}

/** จุดเดียวที่รวมผลจากอาณาจักรและตำรา ทุกระบบที่มีตัวคูณต้องเรียกผ่านที่นี่ */
export function getModifier(s: GameState, pid: PlayerId | undefined, target: ModTarget): { mult: number; add: number } {
  const out = { mult: 1, add: 0 }, p = pid ? s.players[pid] : undefined;
  if (!p) return out;
  for (const e of [...KINGDOMS[p.kingdom].effects, ...p.research.flatMap((k) => RESEARCH[k].effects)]) {
    if (e.kind === 'mult' && e.target === target) out.mult *= e.value;
    if (e.kind === 'add' && e.target === target) out.add += e.value;
  }
  for (const k in s.effects) { const e = s.effects[k]; if (e.kind === 'output' && e.target === target && e.playerId === pid && e.until > s.time) out.mult *= e.value; }
  return out;
}
export const unitResearch = (p: PlayerState, key: UnitKey, need?: ResearchKey) => !need || p.research.some((r) => RESEARCH[r].effects.some((e) => e.kind === 'unlockUnit' && e.unit === key));
export const hasFeature = (p: PlayerState, f: 'canal' | 'tributeRate') => p.research.some((r) => RESEARCH[r].effects.some((e) => e.kind === 'unlockFeature' && e.feature === f));

export const addEffect = (s: GameState, e: Omit<GameState['effects'][string], 'id'>) => { const id = newId(s, 'x'); s.effects[id] = { id, ...e }; };
