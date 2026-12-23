import { B } from '../balance.ts';
import { toGameDay } from '../time.ts';
import type { GameState, PlayerId, RoundResult } from '../types/index.ts';
import type { MapIndex } from './map.ts';
import { provincesOf } from './core.ts';

const totals = new WeakMap<MapIndex, number>();
export function mapPoints(m: MapIndex) {
  let t = totals.get(m);
  if (t === undefined) totals.set(m, (t = m.def.provinces.reduce((n, p) => n + (p.terrain === 'sea' ? 0 : p.points), 0)));
  return t;
}
export const powerPoints = (s: GameState, m: MapIndex, pid: PlayerId) => provincesOf(s, pid).reduce((n, p) => n + m.byId[p.id].points, 0);
export const ranking = (s: GameState): RoundResult['ranking'] =>
  Object.values(s.players).map((p) => ({ player: p.id, points: p.points, provinces: provincesOf(s, p.id).length })).sort((a, b) => b.points - a.points || b.provinces - a.provinces);
/** สัดส่วนคะแนนที่ต้องมีเพื่อชนะในวันนี้ */
export const victoryShare = (day: number, kind: 'solo' | 'coalition' = 'solo') => { const V = B.victory, ease = Math.max(0, day - V.easeFrom) * V.easePerDay; return Math.max(V.floor + V[kind] - V.solo, V[kind] - ease); };
export const pointsToWin = (m: MapIndex, day: number, kind: 'solo' | 'coalition' = 'solo') => Math.ceil(mapPoints(m) * victoryShare(day, kind) - 1e-9);
export function checkVictory(s: GameState, m: MapIndex) {
  for (const p of Object.values(s.players)) p.points = powerPoints(s, m, p.id);
  if (s.result) return;
  const day = toGameDay(s.time), rank = ranking(s), end = (winners: PlayerId[], reason: RoundResult['reason']) => { s.result = { winners, reason, day, ranking: rank }; };
  if (day > B.victory.lastDay) return end([rank[0].player], 'time');
  if (rank[0].points >= pointsToWin(m, day)) return end([rank[0].player], 'solo');
  for (const c of Object.values(s.coalitions)) if (c.members.reduce((n, x) => n + s.players[x].points, 0) >= pointsToWin(m, day, 'coalition')) return end([...c.members], 'coalition');
}
