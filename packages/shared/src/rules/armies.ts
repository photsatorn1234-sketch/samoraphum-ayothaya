import { B, UNITS } from '../balance.ts';
import { th } from '../i18n/th.ts';
import { HOUR } from '../time.ts';
import type { Army, BuildingKey, Cost, GameState, PlayerId, ResourceKey, Stance, UnitGroup, UnitKey } from '../types/index.ts';
import type { MapIndex } from './map.ts';
import { leaderMorale, leaderUpkeep, takeLeader } from './leaders.ts';
import { armiesAt, canPay, fail, getModifier, level, missing, newId, notify, ok, pay, schedule, unitResearch, type Result, type Sim } from './core.ts';

export const mkGroups = (u: Partial<Record<UnitKey, number>>): UnitGroup[] =>
  (Object.keys(u) as UnitKey[]).filter((k) => u[k]).map((k) => ({ key: k, count: u[k]!, hpPool: UNITS[k].hp * u[k]! }));
export const moraleMax = (s: GameState, a: Pick<Army, 'owner' | 'groups' | 'leader'>) =>
  B.army.baseMoraleMax + getModifier(s, a.owner, 'armyMorale.max').add + (a.groups.some((g) => g.key === 'general') ? B.army.generalMorale : 0) + leaderMorale(a);

export function addGroups(into: UnitGroup[], from: UnitGroup[]) {
  for (const g of from) {
    const e = into.find((x) => x.key === g.key);
    if (e) { e.count += g.count; e.hpPool += g.hpPool; } else into.push({ ...g });
  }
}
export function createArmy(s: GameState, owner: string, at: string, groups: UnitGroup[], stance: Stance = 'defensive'): Army {
  const a: Army = { id: newId(s, 'a'), owner, groups, at, path: [], armyMorale: B.army.startMorale, stance, arrivedAt: s.time };
  s.armies[a.id] = a;
  return a;
}
export const isBoat = (k: UnitKey) => UNITS[k].cls === 'boat';
export const boatsOf = (a: Pick<Army, 'groups'>) => a.groups.filter((g) => isBoat(g.key));
export const landCount = (a: Pick<Army, 'groups'>) => a.groups.reduce((n, g) => n + (isBoat(g.key) || g.key === 'general' ? 0 : g.count), 0);

/** จำนวนกองบกที่เรือในทัพบรรทุกได้ */
export const carryOf = (groups: UnitGroup[]) => groups.reduce((n, g) => n + g.count * (UNITS[g.key].carry ?? 0), 0);
/** เวลาเกณฑ์ในเมืองนี้ (ชั่วโมง) สนามฝึกช่วยให้เร็วขึ้น */
export const recruitHours = (s: GameState, provinceId: string, key: UnitKey) => UNITS[key].hours * (1 - B.support.drillSpeed * level(s, s.provinces[provinceId], 'drillGround'));
export function unitCost(s: GameState, pid: PlayerId, key: UnitKey): Cost {
  const mul = key === 'general' ? getModifier(s, pid, 'cost.general').mult : key === 'raftBoat' ? getModifier(s, pid, 'cost.raftBoat').mult : 1;
  return Object.fromEntries(Object.entries(UNITS[key].cost).map(([k, v]) => [k, Math.round(v! * mul)]));
}
export function canRecruit(s: GameState, m: MapIndex, pid: PlayerId, provinceId: string, key: UnitKey, count = 1): Result {
  const p = s.provinces[provinceId], d = UNITS[key], pl = s.players[pid];
  if (p?.owner !== pid) return fail(th.err.notYours);
  for (const b of Object.keys(d.requires.buildings) as BuildingKey[])
    if ((b === 'palace' ? p.buildings.palace ?? 0 : level(s, p, b)) < d.requires.buildings[b]!) return fail(`${th.err.needBuilding}${th.building[b]}ระดับ ${d.requires.buildings[b]}`);
  if (key === 'mercenary' && !m.adj[provinceId].some((n) => n.edge.kind === 'sea')) return fail(th.err.needPort);
  if (!unitResearch(pl, key, d.requires.research)) return fail(`${th.err.needResearch}${th.research[d.requires.research!]}`);
  if (pl.deficitHours.rice && d.cost.rice) return fail(th.err.noRice);
  if (pl.manpower < d.manpower * count) return fail(th.err.manpower);
  if (p.recruits.length >= 4) return fail(th.err.tooMany);
  const c = unitCost(s, pid, key);
  if (!canPay(pl, c, count)) return fail(`${th.err.cost}: ขาด ${missing(pl, c, count)}`);
  return ok;
}
/** หน่วยในคำสั่งเดียวกันฝึกพร้อมกัน แต่คำสั่งในเมืองเดียวกันต่อคิวกัน */
export function orderRecruit({ s, m }: Sim, pid: PlayerId, provinceId: string, key: UnitKey, count: number): Result {
  if (!Number.isInteger(count) || count < 1 || count > B.army.maxRecruitBatch || (key === 'general' && count > 1)) return fail(th.err.invalid);
  const c = canRecruit(s, m, pid, provinceId, key, count);
  if (!c.ok) return c;
  pay(s.players[pid], unitCost(s, pid, key), count);
  s.players[pid].manpower -= UNITS[key].manpower * count;
  const q = s.provinces[provinceId].recruits, start = Math.max(s.time, ...q.map((r) => r.finishAt)), finishAt = start + Math.round(recruitHours(s, provinceId, key) * HOUR);
  q.push({ id: schedule(s, finishAt, 'recruitDone', provinceId), key, count, finishAt });
  return ok;
}
export function finishRecruit({ s, m, rng }: Sim, provinceId: string, eventId: string) {
  const p = s.provinces[provinceId], r = p.recruits.find((x) => x.id === eventId);
  if (!r || !p.owner) return;
  p.recruits = p.recruits.filter((x) => x !== r);
  const groups = mkGroups({ [r.key]: r.count });
  // เข้ากองที่จอดอยู่ เว้นแต่จะทำให้เรือกับทัพบกปนกันจนเดินไม่ได้
  const host = armiesAt(s, provinceId).find((a) => a.owner === p.owner && !a.voyage && (r.key === 'general' ? landCount(a) > 0 && !a.groups.some((g) => g.key === 'general') : boatsOf(a).length > 0 === isBoat(r.key)));
  const fresh = B.army.startMorale + B.support.drillMorale * level(s, p, 'drillGround');
  if (host) {
    const n = host.groups.reduce((k, g) => k + (g.key === 'general' ? 0 : g.count), 0);
    if (fresh > host.armyMorale && r.key !== 'general') host.armyMorale += ((fresh - host.armyMorale) * r.count) / (n + r.count);
    addGroups(host.groups, groups);
  } else if (r.key !== 'general') createArmy(s, p.owner, provinceId, groups).armyMorale = fresh;
  else { const a = createArmy(s, p.owner, provinceId, [...mkGroups({ levy: 1 }), ...groups]); a.stance = 'defensive'; }
  if (r.key === 'general') {
    const a = armiesAt(s, provinceId).find((x) => x.owner === p.owner && !x.leader && x.groups.some((g) => g.key === 'general'));
    if (a) a.leader = takeLeader(s, p.owner, rng);
  }
  notify(s, p.owner, 'recruitDone', { unit: th.unit[r.key], count: r.count, province: m.byId[provinceId].name }, provinceId);
}

const mine = (s: GameState, pid: PlayerId, id: string): Army | string => {
  const a = s.armies[id];
  if (a?.owner !== pid) return th.err.notYourArmy;
  if (a.leg) return th.err.moving;
  if (a.voyage) return th.err.onVoyage;
  return a;
};
export function splitArmy({ s, m }: Sim, pid: PlayerId, armyId: string, take: Partial<Record<UnitKey, number>>): Result<string> {
  const a = mine(s, pid, armyId);
  if (typeof a === 'string') return fail(a);
  const keys = (Object.keys(take) as UnitKey[]).filter((k) => take[k]! > 0), groups: UnitGroup[] = [];
  const total = a.groups.reduce((n, g) => n + (g.key === 'general' ? 0 : g.count), 0), taken = keys.reduce((n, k) => n + (k === 'general' ? 0 : take[k]!), 0);
  if (!taken || taken >= total) return fail(th.err.badSplit);
  for (const k of keys) { const g = a.groups.find((x) => x.key === k); if (!g || !Number.isInteger(take[k]) || take[k]! > g.count) return fail(th.err.badSplit); }
  if (m.byId[a.at].terrain === 'sea') {
    const part = keys.map((k) => ({ key: k, count: take[k]!, hpPool: 0 })), rest = a.groups.map((g) => ({ ...g, count: g.count - (take[g.key] ?? 0) }));
    for (const g of [part, rest]) if (carryOf(g) < landCount({ groups: g })) return fail(th.err.drown);
  }
  for (const k of keys) {
    const g = a.groups.find((x) => x.key === k)!, hp = (g.hpPool * take[k]!) / g.count;
    groups.push({ key: k, count: take[k]!, hpPool: hp });
    g.count -= take[k]!; g.hpPool -= hp;
  }
  a.groups = a.groups.filter((g) => g.count > 0);
  const b = createArmy(s, pid, a.at, groups, a.stance);
  b.armyMorale = a.armyMorale; b.arrivedAt = a.arrivedAt;
  if (a.via) b.via = a.via;
  if (a.leader && groups.some((g) => g.key === 'general')) { b.leader = a.leader; delete a.leader; }
  return { ok: true, value: b.id };
}
export function mergeArmies({ s }: Sim, pid: PlayerId, ids: string[]): Result {
  const list = [...new Set(ids)].map((id) => mine(s, pid, id)), bad = list.find((x) => typeof x === 'string') as string | undefined;
  if (bad) return fail(bad);
  const arr = list as Army[];
  if (arr.length < 2) return fail(th.err.nothing);
  if (arr.some((a) => a.at !== arr[0].at)) return fail(th.err.sameProvince);
  if (arr.filter((a) => a.groups.some((g) => g.key === 'general')).length > 1) return fail(th.err.oneGeneral);
  const hp = (a: Army) => a.groups.reduce((n, g) => n + g.hpPool, 0), total = arr.reduce((n, a) => n + hp(a), 0) || 1;
  arr[0].armyMorale = arr.reduce((n, a) => n + a.armyMorale * hp(a), 0) / total;
  const leader = arr.find((a) => a.leader)?.leader; if (leader) arr[0].leader = leader;
  for (const a of arr.slice(1)) { addGroups(arr[0].groups, a.groups); delete s.armies[a.id]; }
  return ok;
}
export function disbandArmy({ s }: Sim, pid: PlayerId, armyId: string): Result {
  const a = mine(s, pid, armyId);
  if (typeof a === 'string') return fail(a);
  s.players[pid].manpower += a.groups.reduce((n, g) => n + g.count * UNITS[g.key].manpower, 0) * B.army.disbandRefund;
  if (a.leader) (s.players[pid].bench ??= []).push(a.leader);
  delete s.armies[armyId];
  return ok;
}
export function setStance({ s }: Sim, pid: PlayerId, armyId: string, stance: Stance): Result {
  if (s.armies[armyId]?.owner !== pid) return fail(th.err.notYourArmy);
  s.armies[armyId].stance = stance;
  return ok;
}
export const armyUpkeep = (a: Army): Cost => {
  const c: Cost = {};
  for (const g of a.groups) for (const k of Object.keys(UNITS[g.key].upkeep) as ResourceKey[]) c[k] = (c[k] ?? 0) + UNITS[g.key].upkeep[k]! * g.count * (k === 'rice' ? leaderUpkeep(a) : 1);
  return c;
};
