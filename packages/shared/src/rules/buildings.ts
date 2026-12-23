import { B, BUILDINGS } from '../balance.ts';
import { th } from '../i18n/th.ts';
import { HOUR } from '../time.ts';
import type { BuildingKey, Cost, GameState, PlayerId, ProvinceState, ResourceKey } from '../types/index.ts';
import type { MapIndex } from './map.ts';
import { cancelEvent, canPay, fail, gain, getModifier, missing, news, nameOf, notify, ok, pay, provincesOf, schedule, type Result, type Sim } from './core.ts';

export const buildCost = (key: BuildingKey, lvl: number): Cost =>
  Object.fromEntries(Object.entries(BUILDINGS[key].baseCost).map(([k, v]) => [k, Math.round(v! * B.build.costGrowth ** (lvl - 1))]));
export const buildHours = (s: GameState, pid: PlayerId | undefined, key: BuildingKey, lvl: number) =>
  BUILDINGS[key].baseHours * B.build.timeGrowth ** (lvl - 1) * (key === 'temple' ? getModifier(s, pid, 'buildTime.temple').mult : 1);

/** เหตุผลที่ทำเลนี้สร้างไม่ได้ไม่ว่าเมื่อไร */
export function siteBlock(m: MapIndex, provinceId: string, key: BuildingKey): string | undefined {
  const def = m.byId[provinceId], d = BUILDINGS[key];
  if (d.terrainAllowed && !d.terrainAllowed.includes(def.terrain)) return `${th.err.terrain}: ต้องเป็น${d.terrainAllowed.map((t) => th.terrain[t]).join(' ')}`;
  if (d.needsWater && !def.riverside && def.terrain !== 'coast' && !m.adj[provinceId].some((n) => n.edge.kind === 'sea')) return th.err.needWater;
  if (d.needsResource && !def.resources.includes(d.needsResource)) return `${th.err.noSite}${th.resource[d.needsResource]}`;
  return undefined;
}
/** คืนเหตุผลภาษาไทยถ้าสร้างไม่ได้ */
export function canBuild(s: GameState, m: MapIndex, pid: PlayerId, provinceId: string, key: BuildingKey): Result {
  const p = s.provinces[provinceId], d = BUILDINGS[key], pl = s.players[pid];
  if (!p || p.owner !== pid) return fail(th.err.notYours);
  if (key === 'palace') return fail(th.err.invalid);
  const lvl = (p.buildings[key] ?? 0) + 1;
  if (lvl > d.maxLevel) return fail(th.err.maxLevel);
  const site = siteBlock(m, provinceId, key);
  if (site) return fail(site);
  if (p.build) return fail(th.err.busy);
  const own = provincesOf(s, pid);
  if (own.filter((x) => x.build).length >= own.length) return fail(th.err.queueFull);
  const c = buildCost(key, lvl);
  if (!canPay(pl, c)) return fail(`${th.err.cost}: ขาด ${missing(pl, c)}`);
  return ok;
}
export function orderBuild({ s, m }: Sim, pid: PlayerId, provinceId: string, key: BuildingKey): Result {
  const c = canBuild(s, m, pid, provinceId, key);
  if (!c.ok) return c;
  const p = s.provinces[provinceId], lvl = (p.buildings[key] ?? 0) + 1, paid = buildCost(key, lvl);
  pay(s.players[pid], paid);
  const finishAt = s.time + Math.round(buildHours(s, pid, key, lvl) * HOUR);
  p.build = { id: schedule(s, finishAt, 'buildDone', provinceId), key, targetLevel: lvl, finishAt, paid };
  return ok;
}
export function cancelBuild({ s }: Sim, pid: PlayerId, provinceId: string): Result {
  const p = s.provinces[provinceId];
  if (p?.owner !== pid || !p.build) return fail(th.err.nothing);
  for (const k of Object.keys(p.build.paid) as ResourceKey[]) gain(s, s.players[pid], k, p.build.paid[k]! * B.build.refund);
  cancelEvent(s, p.build.id);
  delete p.build;
  return ok;
}
export function toggleBuilding({ s }: Sim, pid: PlayerId, provinceId: string, key: BuildingKey): Result {
  const p = s.provinces[provinceId];
  if (p?.owner !== pid || !p.buildings[key]) return fail(th.err.nothing);
  const d = p.disabled ?? [];
  p.disabled = d.includes(key) ? d.filter((k) => k !== key) : [...d, key];
  return ok;
}
export function finishBuild({ s, m }: Sim, provinceId: string, eventId: string) {
  const p = s.provinces[provinceId], b = p.build;
  if (!b || b.id !== eventId || !p.owner) return;
  delete p.build;
  if (b.key === 'palace') {
    const old = s.provinces[s.players[p.owner].capital];
    if (old?.owner === p.owner) delete old.buildings.palace;
    s.players[p.owner].capital = provinceId;
  }
  p.buildings[b.key] = b.targetLevel;
  if (b.key === 'walls') p.wallDamage = 0;
  const params = { building: th.building[b.key], level: b.targetLevel, province: m.byId[provinceId].name };
  notify(s, p.owner, 'buildDone', params, provinceId);
  if (b.targetLevel >= BUILDINGS[b.key].maxLevel && b.targetLevel >= 3) news(s, 'bigBuild', { a: nameOf(s, p.owner), ...params });
}
/** ย้ายวังไปเมืองใหม่ */
export function moveCapital({ s }: Sim, pid: PlayerId, provinceId: string): Result {
  const p = s.provinces[provinceId], pl = s.players[pid];
  if (p?.owner !== pid) return fail(th.err.notYours);
  if (pl.capital === provinceId && p.buildings.palace) return fail(th.err.done);
  if (p.build) return fail(th.err.busy);
  const c = BUILDINGS.palace.baseCost;
  if (!canPay(pl, c)) return fail(`${th.err.cost}: ขาด ${missing(pl, c)}`);
  pay(pl, c);
  const finishAt = s.time + B.build.movePalaceHours * HOUR;
  p.build = { id: schedule(s, finishAt, 'buildDone', provinceId), key: 'palace', targetLevel: 1, finishAt, paid: c };
  return ok;
}
/** ลดทุกอย่างลงหนึ่งระดับเมื่อเมืองเปลี่ยนมือ ยกเว้นวัด */
export function damageOnCapture(p: ProvinceState) {
  for (const k of Object.keys(p.buildings) as BuildingKey[]) {
    if (BUILDINGS[k].indestructible) continue;
    const n = (p.buildings[k] ?? 0) - B.combat.captureBuildingLoss;
    if (n > 0 && k !== 'palace') p.buildings[k] = n; else delete p.buildings[k];
  }
}
