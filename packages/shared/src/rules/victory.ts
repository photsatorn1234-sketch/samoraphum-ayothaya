import { B } from '../balance.ts';
import { toGameDay } from '../time.ts';
import type { GameState, Pace, PlayerId, RoundResult } from '../types/index.ts';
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
export const tempo = (pace: Pace | undefined) => (pace ? B[pace].tempo : 1);
/** วันที่ของรอบเต็ม แปลงเป็นวันของรอบนี้ */
export const paced = (day: number, pace: Pace | undefined) => Math.max(1, Math.round(day / tempo(pace)));
export const lastDay = (pace: Pace | undefined) => paced(B.victory.lastDay, pace);
export const victoryShare = (day: number, pace: Pace | undefined, kind: 'solo' | 'coalition' = 'solo') => { const V = B.victory, ease = Math.max(0, day - paced(V.easeFrom, pace)) * V.easePerDay * tempo(pace); return Math.max((pace ? B[pace].floor : V.floor) + V[kind] - V.solo, V[kind] - ease); };
export const pointsToWin = (m: MapIndex, day: number, pace: Pace | undefined, kind: 'solo' | 'coalition' = 'solo') => Math.ceil(mapPoints(m) * victoryShare(day, pace, kind) - 1e-9);
export function checkVictory(s: GameState, m: MapIndex) {
  for (const p of Object.values(s.players)) p.points = powerPoints(s, m, p.id);
  if (s.result || s.tale) return;
  const day = toGameDay(s.time), rank = ranking(s), end = (winners: PlayerId[], reason: RoundResult['reason']) => { s.result = { winners, reason, day, ranking: rank }; };
  if (day > lastDay(s.pace)) return end([rank[0].player], 'time');
  if (rank[0].points >= pointsToWin(m, day, s.pace)) return end([rank[0].player], 'solo');
  for (const c of Object.values(s.coalitions)) if (c.members.reduce((n, x) => n + s.players[x].points, 0) >= pointsToWin(m, day, s.pace, 'coalition')) return end([...c.members], 'coalition');
}
