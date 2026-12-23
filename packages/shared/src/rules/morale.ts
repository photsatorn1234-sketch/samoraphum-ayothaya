import { B } from '../balance.ts';
import { DAY } from '../time.ts';
import { NEUTRAL, REBELS, type GameState, type ProvinceId, type ResourceKey } from '../types/index.ts';
import type { MapIndex } from './map.ts';
import { armiesAt, getModifier, isPlayer, level, type Sim } from './core.ts';
import { hostileAt, warsOf } from './diplomacy.ts';
import { moraleMax } from './armies.ts';
import { spawnRebels } from './conquest.ts';

const M = B.morale;
export type MoraleLine = { key: string; value: number };
/** เป้าขวัญของจังหวัดพร้อมเหตุผลทีละบรรทัด */
export function moraleTarget(s: GameState, m: MapIndex, id: ProvinceId): { target: number; lines: MoraleLine[] } {
  const p = s.provinces[id], pl = p.owner ? s.players[p.owner] : undefined, lines: MoraleLine[] = [];
  const add = (key: string, value: number) => { if (value) lines.push({ key, value }); };
  add('base', M.base);
  if (pl) {
    const seat = s.provinces[pl.capital];
    if (seat?.owner === pl.id && seat.buildings.palace) add('capital', Math.max(0, M.capital - M.capitalPerHop * m.hops(id)[pl.capital]));
    add('temple', M.temple * (p.buildings.temple ?? 0));
    add('walls', M.walls * level(s, p, 'walls'));
    if (m.byId[id].coreOf === pl.kingdom) add('core', M.core);
    if (p.occupiedSince !== undefined && s.time - p.occupiedSince < M.recentCaptureDays * DAY) add('recentCapture', -M.recentCapture);
    if (armiesAt(s, id).some((a) => a.owner === pl.id)) add('garrison', M.garrison);
    add('wars', -M.perExtraWar * Math.max(0, warsOf(s, pl.id).length - 1));
    const zone = new Set([id, ...m.adj[id].map((n) => n.to)]);
    if (Object.values(s.armies).some((a) => a.owner !== NEUTRAL && a.owner !== pl.id && zone.has(a.at) && (a.owner !== REBELS || a.at === id) && hostileAt(s, p, pl.id, a.owner))) add('enemyNear', -M.enemyNear);
    let short = 0;
    for (const k of Object.keys(M.shortage) as ResourceKey[]) if (pl.deficitHours[k]) short += M.shortage[k]! * Math.min(M.shortageMaxDays, Math.ceil(pl.deficitHours[k]! / 24));
    add('shortage', -short);
    for (const e of Object.values(s.effects)) if (e.until > s.time && e.kind !== 'scout' && e.kind !== 'output' && (e.provinceId === id || (e.playerId === pl.id && !e.provinceId))) add(e.kind, e.value);
  }
  return { target: Math.min(100, Math.max(0, lines.reduce((n, l) => n + l.value, 0))), lines };
}
export const rebellionChance = (s: GameState, pid: string | undefined, morale: number) =>
  Math.max(0, M.rebelBelow - morale) * M.rebelPerPoint * getModifier(s, pid, 'rebellion').mult;

export function applyDailyMorale({ s, m }: Sim) {
  for (const p of Object.values(s.provinces)) if (isPlayer(s, p.owner)) {
    const { target } = moraleTarget(s, m, p.id);
    p.morale = Math.min(100, Math.max(0, p.morale + Math.min(M.maxUp, Math.max(-M.maxDown, target - p.morale))));
  }
  for (const a of Object.values(s.armies)) if (isPlayer(s, a.owner) && !s.battles[a.at]) {
    const cap = moraleMax(s, a);
    if (!a.leg && s.provinces[a.at].owner === a.owner && !s.players[a.owner].deficitHours.rice) a.armyMorale += B.army.restMorale;
    a.armyMorale = Math.min(cap, a.armyMorale);
  }
}
export function rollRebellions(sim: Sim) {
  const { s, rng } = sim;
  for (const p of Object.values(s.provinces)) if (isPlayer(s, p.owner)) {
    const c = rebellionChance(s, p.owner, p.morale);
    if (c > 0 && !armiesAt(s, p.id).some((a) => a.owner === REBELS) && rng() < c) spawnRebels(sim, p.id, Math.max(2, Math.round(p.pop / M.rebelPopPerUnit)));
  }
}
