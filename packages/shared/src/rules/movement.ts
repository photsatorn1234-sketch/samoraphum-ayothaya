import { B, UNITS } from '../balance.ts';
import { th } from '../i18n/th.ts';
import { HOUR, toGameDay } from '../time.ts';
import type { Army, Edge, EdgeKind, GameState, PlayerId, Pt, ProvinceId, ProvinceState } from '../types/index.ts';
import type { MapIndex } from './map.ts';
import { armiesAt, cancelByRef, fail, getModifier, isPlayer, level, notify, ok, schedule, type Result, type Sim } from './core.ts';
import { boatsOf, carryOf, landCount } from './armies.ts';
import { canAttackProvince, canPass, hostileAt } from './diplomacy.ts';
import { seasonMod } from './seasons.ts';
import { leaderLost, leaderSpeed } from './leaders.ts';
import { onProvinceChanged } from './conquest.ts';

export function armySpeed(s: GameState, a: Army, water: boolean): number {
  const boats = boatsOf(a), use = water ? boats : a.groups.filter((g) => g.key !== 'general');
  return Math.min(...use.map((g) => UNITS[g.key].speedKmh)) * leaderSpeed(a) * (water ? getModifier(s, a.owner, 'speed.boat').mult : 1);
}
/** ใช้เส้นทางนี้ได้ไหม คืนข้อความถ้าไม่ได้ */
export function edgeBlocked(a: Army, kind: EdgeKind): string | undefined {
  const boats = boatsOf(a);
  if (kind === 'land' || kind === 'pass') return boats.length ? th.err.boats : undefined;
  if (!boats.length || carryOf(boats) < landCount(a)) return th.err.needBoats;
  if (kind === 'sea' && boats.some((g) => !UNITS[g.key].seagoing)) return th.err.needBoats;
  return undefined;
}
export function edgeMinutes(s: GameState, m: MapIndex, a: Army, e: Edge, from: ProvinceId, at = s.time): number {
  const to = e.a === from ? e.b : e.a, ps = [m.byId[from], m.byId[to]], day = toGameDay(at), water = e.kind === 'river' || e.kind === 'sea';
  const avg = (f: (p: (typeof ps)[number]) => number) => (f(ps[0]) + f(ps[1])) / 2;
  const terrain = water ? 1 : e.kind === 'pass' ? B.move.pass : avg((p) => B.move.terrain[p.terrain]);
  const road = 1 + B.build.roadSpeed * avg((p) => (s.provinces[p.id].hidden ? 0 : level(s, s.provinces[p.id], 'road')));
  const kind = water ? 'move.boat' : 'move.land';
  return Math.max(1, Math.round((e.lengthKm / (armySpeed(s, a, water) * terrain * road * avg((p) => seasonMod(kind, p, day)))) * HOUR));
}
export function canEnter(s: GameState, m: MapIndex, who: string, p: ProvinceState, final: boolean): boolean {
  if (m.byId[p.id].terrain === 'sea' || !isPlayer(s, who) || p.owner === who || p.vassalOf === who) return true;
  if (p.owner) return canPass(s, who, p.owner);
  if (final) return canAttackProvince(s, who, p) || (!!p.vassalOf && canPass(s, who, p.vassalOf));
  return !!p.vassalOf && canPass(s, who, p.vassalOf);
}
export type Path = { path: ProvinceId[]; minutes: number };
/** A* โดยใช้เวลาเดินทางเป็นต้นทุน (ระยะเส้นตรงบนแผนที่ใช้เป็นขอบล่างไม่ได้แม่น จึงใช้ค่าประเมิน 0 ซึ่งให้คำตอบดีที่สุดเสมอ) */
export function findPath(s: GameState, m: MapIndex, armyId: string, target: ProvinceId, force = false): { ok: true; value: Path } | { ok: false; error: string } {
  const a = s.armies[armyId], start = a?.leg?.to ?? a?.at;
  if (!a || !m.byId[target]) return fail(th.err.invalid);
  if (start === target) return fail(th.err.nothing);
  if (!canEnter(s, m, a.owner, s.provinces[target], true) && !force) return fail(th.err.noPass);
  const cost: Record<string, number> = { [start]: 0 }, prev: Record<string, string> = {}, done = new Set<string>();
  const open = [start];
  let why = '';
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (cost[open[i]] < cost[open[bi]]) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (cur === target) break;
    if (done.has(cur)) continue;
    done.add(cur);
    for (const { to, edge } of m.adj[cur]) {
      if (done.has(to)) continue;
      const blocked = edgeBlocked(a, edge.kind);
      if (blocked) { why ||= blocked; continue; }
      if (to !== target && !canEnter(s, m, a.owner, s.provinces[to], false)) continue;
      const c = cost[cur] + edgeMinutes(s, m, a, edge, cur);
      if (cost[to] === undefined || c < cost[to]) { cost[to] = c; prev[to] = cur; open.push(to); }
    }
  }
  if (cost[target] === undefined) return fail(why === th.err.boats ? why : why && m.byId[target].terrain === 'sea' ? why : th.err.noPath);
  const path = [target];
  while (prev[path[0]] !== start) path.unshift(prev[path[0]]);
  return { ok: true, value: { path, minutes: cost[target] + (a.leg ? a.leg.arriveAt - s.time : 0) } };
}
function startLeg({ s, m }: Sim, a: Army) {
  const to = a.path[0];
  const opts = m.adj[a.at].filter((n) => n.to === to && !edgeBlocked(a, n.edge.kind)).map((n) => ({ e: n.edge, t: edgeMinutes(s, m, a, n.edge, a.at) })).sort((x, y) => x.t - y.t);
  if (!opts.length) { a.path = []; return; }
  a.path.shift();
  a.leg = { from: a.at, to, kind: opts[0].e.kind, departAt: s.time, arriveAt: s.time + opts[0].t };
  schedule(s, a.leg.arriveAt, 'arrive', a.id);
}
export function setCourse(sim: Sim, a: Army, path: ProvinceId[]) {
  a.path = [...path];
  if (a.leg) return;
  const from = a.at;
  startLeg(sim, a);
  delete a.startHp;
  onProvinceChanged(sim, from);
}
export function orderMove(sim: Sim, pid: PlayerId, armyId: string, target: ProvinceId): Result {
  const a = sim.s.armies[armyId];
  if (a?.owner !== pid) return fail(th.err.notYourArmy);
  if (a.voyage) return fail(th.err.onVoyage);
  if (a.leg?.to === target) { a.path = []; return ok; }
  const r = findPath(sim.s, sim.m, armyId, target);
  if (!r.ok) return r;
  setCourse(sim, a, r.value.path);
  return ok;
}
/** หยุดที่จังหวัดถัดไป ไม่หยุดกลางทาง */
export function cancelMove({ s }: Sim, pid: PlayerId, armyId: string): Result {
  const a = s.armies[armyId];
  if (a?.owner !== pid) return fail(th.err.notYourArmy);
  if (a.voyage) return fail(th.err.onVoyage);
  a.path = [];
  return ok;
}
export function arrive(sim: Sim, armyId: string): Army | undefined {
  const { s, m } = sim, a = s.armies[armyId];
  if (!a?.leg || a.leg.arriveAt !== s.time) return;
  a.at = a.leg.to; a.via = a.leg.kind; a.arrivedAt = s.time;
  delete a.leg;
  const prov = s.provinces[a.at], met = armiesAt(s, a.at).some((x) => x !== a && hostileAt(s, prov, a.owner, x.owner));
  if (met) a.path = [];
  else if (a.path.length) {
    if (canEnter(s, m, a.owner, s.provinces[a.path[0]], a.path.length === 1)) { startLeg(sim, a); if (a.leg) return a; } else a.path = [];
  }
  if (!a.voyage) notify(s, a.owner, 'armyArrived', { province: m.byId[a.at].name }, a.at);
  onProvinceChanged(sim, a.at);
  return a;
}
/** ตำแหน่งบนจอ ณ เวลาใด ๆ ไคลเอนต์เรียกทุกเฟรม */
export function positionAt(m: MapIndex, a: Army, t: number): Pt {
  const p = m.byId[a.at].center;
  if (!a.leg) return p;
  const f = m.byId[a.leg.from].center, g = m.byId[a.leg.to].center, k = Math.min(1, Math.max(0, (t - a.leg.departAt) / (a.leg.arriveAt - a.leg.departAt)));
  return { x: f.x + (g.x - f.x) * k, y: f.y + (g.y - f.y) * k };
}
export const removeArmy = (s: GameState, id: string) => { const a = s.armies[id]; if (a) leaderLost(s, a); delete s.armies[id]; cancelByRef(s, id); };
