import { B, RESEARCH } from '../balance.ts';
import { th } from '../i18n/th.ts';
import { HOUR, toGameDay } from '../time.ts';
import type { GameState, PlayerId, ResearchKey } from '../types/index.ts';
import { paced } from './victory.ts';
import { fail, notify, ok, provincesOf, schedule, type Result, type Sim } from './core.ts';

const R = B.research;
export const researchCost = (k: ResearchKey) => R.costPerTier2 * RESEARCH[k].tier ** 2;
export const researchHours = (s: GameState, pid: PlayerId, k: ResearchKey) =>
  R.hoursPerTier * RESEARCH[k].tier * Math.max(R.minTime, 1 - R.templeSpeed * provincesOf(s, pid).reduce((n, p) => n + (p.buildings.temple ?? 0), 0));
export function canResearch(s: GameState, pid: PlayerId, k: ResearchKey): Result {
  const p = s.players[pid], d = RESEARCH[k];
  if (p.research.includes(k)) return fail(th.err.done);
  const from = paced(d.unlockDay, s.pace);
  if (toGameDay(s.time) < from) return fail(`${th.err.researchLocked} (วันที่ ${from})`);
  if (d.tier > 1 && !p.research.some((x) => RESEARCH[x].branch === d.branch && RESEARCH[x].tier === d.tier - 1)) return fail(th.err.researchPrev);
  if (p.researching) return fail(th.err.researchBusy);
  if (p.stock.coin < researchCost(k)) return fail(`${th.err.cost}: ขาด เงิน ${Math.ceil(researchCost(k) - p.stock.coin)}`);
  return ok;
}
export const availableResearch = (s: GameState, pid: PlayerId) => (Object.keys(RESEARCH) as ResearchKey[]).filter((k) => canResearch(s, pid, k).ok);
export function startResearch({ s }: Sim, pid: PlayerId, k: ResearchKey): Result {
  const c = canResearch(s, pid, k);
  if (!c.ok) return c;
  const p = s.players[pid], finishAt = s.time + Math.round(researchHours(s, pid, k) * HOUR);
  p.stock.coin -= researchCost(k);
  p.researching = { key: k, finishAt, eventId: schedule(s, finishAt, 'researchDone', pid) };
  return ok;
}
export function onResearchComplete({ s }: Sim, pid: PlayerId, eventId: string) {
  const p = s.players[pid];
  if (p.researching?.eventId !== eventId) return;
  p.research.push(p.researching.key);
  notify(s, pid, 'researchDone', { research: th.research[p.researching.key] });
  delete p.researching;
}
