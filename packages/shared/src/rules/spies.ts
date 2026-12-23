import { B, MISSIONS } from '../balance.ts';
import { th } from '../i18n/th.ts';
import { DAY, HOUR } from '../time.ts';
import type { BuildingKey, GameState, MissionKind, PlayerId, ProvinceId } from '../types/index.ts';
import type { MapIndex } from './map.ts';
import { addEffect, armiesAt, fail, getModifier, isPlayer, level, nameOf, newId, news, notify, ok, schedule, type Result, type Sim } from './core.ts';

const S = B.spy;
export const spyCost = (s: GameState, pid: PlayerId) => Math.round(S.cost * getModifier(s, pid, 'cost.spy').mult);
export function hireSpy({ s }: Sim, pid: PlayerId): Result {
  const p = s.players[pid], c = spyCost(s, pid);
  if (p.stock.coin < c) return fail(th.err.cost);
  if (Object.values(s.spies).filter((x) => x.owner === pid).length >= 10) return fail(th.err.tooMany);
  p.stock.coin -= c;
  const id = newId(s, 's');
  s.spies[id] = { id, owner: pid, location: p.capital, skill: 0 };
  return ok;
}
export function spyTravelMinutes(m: MapIndex, from: ProvinceId, to: ProvinceId) {
  const a = m.byId[from].center, b = m.byId[to].center, near = m.adj[from][0], c = m.byId[near.to].center;
  const kmPerPx = near.edge.lengthKm / Math.max(1, Math.hypot(a.x - c.x, a.y - c.y));
  return Math.max(HOUR, Math.round((Math.hypot(a.x - b.x, a.y - b.y) * kmPerPx * HOUR) / S.kmh));
}
export function moveSpy({ s, m }: Sim, pid: PlayerId, spyId: string, to: ProvinceId): Result {
  const x = s.spies[spyId];
  if (x?.owner !== pid || !m.byId[to] || m.byId[to].terrain === 'sea') return fail(th.err.invalid);
  if (x.travel || x.mission) return fail(th.err.spyBusy);
  if (x.location === to) return fail(th.err.nothing);
  x.travel = { to, arriveAt: s.time + spyTravelMinutes(m, x.location, to) };
  schedule(s, x.travel.arriveAt, 'spyArrive', spyId);
  return ok;
}
export function spyArrived({ s }: Sim, id: string) {
  const x = s.spies[id];
  if (x?.travel && x.travel.arriveAt === s.time) { x.location = x.travel.to; delete x.travel; }
}
const counters = (s: GameState, prov: ProvinceId, foe: PlayerId) =>
  Object.values(s.spies).filter((x) => x.owner !== foe && x.owner === s.provinces[prov].owner && x.location === prov && x.mission?.kind === 'counterIntel').length;
export function missionChance(s: GameState, spyId: string, kind: MissionKind): number {
  const x = s.spies[spyId], p = s.provinces[x.location];
  const v = MISSIONS[kind].base * (1 + S.perSkill * x.skill) * (1 - S.perOutpost * (p.owner ? level(s, p, 'outpost') : 0)) * (1 - S.perCounter * counters(s, x.location, x.owner));
  return Math.min(S.max, Math.max(S.min, v));
}
export function startMission({ s }: Sim, pid: PlayerId, spyId: string, kind: MissionKind): Result {
  const x = s.spies[spyId], own = x && s.provinces[x.location].owner === pid;
  if (x?.owner !== pid) return fail(th.err.invalid);
  if (x.travel || (x.mission && x.mission.kind !== 'counterIntel')) return fail(th.err.spyBusy);
  if (kind === 'counterIntel') {
    if (!own) return fail(th.err.notYours);
    if (x.mission) { delete x.mission; return ok; }
    x.mission = { kind, startedAt: s.time, endsAt: Infinity as number };
    x.mission.endsAt = Number.MAX_SAFE_INTEGER;
    return ok;
  }
  if (own) return fail(th.err.invalid);
  if (kind !== 'scout' && !isPlayer(s, s.provinces[x.location].owner)) return fail(th.err.invalid);
  x.mission = { kind, startedAt: s.time, endsAt: s.time + S.missionHours * HOUR };
  schedule(s, x.mission.endsAt, 'missionDone', spyId);
  return ok;
}
export function resolveMission({ s, m, rng }: Sim, spyId: string) {
  const x = s.spies[spyId];
  if (!x?.mission || x.mission.endsAt !== s.time) return;
  const kind = x.mission.kind, prov = x.location, p = s.provinces[prov], victim = p.owner, province = m.byId[prov].name;
  delete x.mission;
  if (victim === x.owner) return;
  const params = { mission: th.mission[kind], province };
  if (rng() >= missionChance(s, spyId, kind)) {
    if (rng() < S.caughtOnFail) {
      notify(s, x.owner, 'spyCaught', params, prov);
      const known = rng() < S.exposedOnCaught;
      if (known && victim) news(s, 'spyCaught', { a: nameOf(s, x.owner), b: nameOf(s, victim) });
      notify(s, victim, 'enemySpyCaught', { province, player: known ? nameOf(s, x.owner) : th.unknown }, prov);
      delete s.spies[spyId];
    } else notify(s, x.owner, 'spyFailed', params, prov);
    return;
  }
  x.skill = Math.min(S.maxSkill, x.skill + 1);
  const until = s.time + S.effectDays * DAY;
  switch (kind) {
    case 'scout': addEffect(s, { kind: 'scout', provinceId: prov, playerId: x.owner, value: S.scoutHops, until: s.time + S.scoutHours * HOUR }); break;
    case 'burnGranary':
      if (isPlayer(s, victim)) s.players[victim].stock.rice *= 1 - S.burn * (1 - S.granaryGuard * level(s, p, 'granary'));
      addEffect(s, { kind: 'burn', provinceId: prov, value: -S.burnMorale, until }); p.morale = Math.max(0, p.morale - S.burnMorale); break;
    case 'incite': addEffect(s, { kind: 'incite', provinceId: prov, value: -S.incite, until }); p.morale = Math.max(0, p.morale - S.incite); break;
    case 'sabotage': {
      const opts = (Object.keys(p.buildings) as BuildingKey[]).filter((k) => k !== 'temple' && k !== 'palace' && p.buildings[k]! > 0).sort();
      if (opts.length) { const k = opts[Math.floor(rng() * opts.length)]; p.buildings[k]!--; if (!p.buildings[k]) delete p.buildings[k]; }
      break;
    }
    case 'demoralize': for (const a of armiesAt(s, prov)) if (a.owner !== x.owner) a.armyMorale = Math.max(0, a.armyMorale - S.demoralize); break;
    case 'counterIntel': break;
  }
  notify(s, x.owner, 'spySuccess', params, prov);
}
