/** ประเมินศึกจากสิ่งที่ผู้เล่นมองเห็นเท่านั้น ใช้ทั้ง AI และคำแนะนำก่อนยกทัพ */
import { B, UNITS } from '../balance.ts';
import { createRng, range } from '../rng.ts';
import { NEUTRAL, type Army, type EdgeKind, type PlayerView, type ProvinceId, type UnitClass } from '../types/index.ts';
import { boatsOf, landCount, mkGroups } from './armies.ts';
import { onWater, simulateBattle } from './combat.ts';
import { battleCtx, fighter } from './conquest.ts';
import { armiesAt } from './core.ts';
import { hostileAt } from './diplomacy.ts';
import type { MapIndex } from './map.ts';
import { edgeBlocked, findPath } from './movement.ts';

/** ทัพที่น่าจะเจอ: ที่เห็นไม่ชัดหรืออยู่ในหมอกใช้ค่าประมาณ */
export function expectedFoes(v: PlayerView, m: MapIndex, prov: ProvinceId, pid = v.me): Army[] {
  const p = v.provinces[prov], def = m.byId[prov], sea = def.terrain === 'sea';
  const foes = armiesAt(v, prov).filter((x) => hostileAt(v, p, pid, x.owner)).map((x) => (x.approx ? { ...x, groups: mkGroups({ [sea ? 'warGalley' : 'levy']: { small: 5, medium: 12, large: 24 }[x.approx] / (sea ? 2 : 1) }) } : x));
  if (p.hidden && !foes.length) return [{ id: '?', owner: p.owner ?? NEUTRAL, groups: mkGroups({ levy: p.owner ? 4 + def.points : B.start.freeGarrisonPerPoint[Math.min(5, def.points)] + 1, archer: def.points >= 5 ? 3 : 0 }), at: prov, path: [], armyMorale: 80, stance: 'defensive', arrivedAt: 0 }];
  return foes;
}
export function expectedCtx(v: PlayerView, m: MapIndex, prov: ProvinceId, foes: Army[]) {
  const ctx = battleCtx(v, m, prov, foes[0].owner);
  if (v.provinces[prov].hidden) ctx.wallLevel = m.byId[prov].points >= 5 ? 2 : 1;
  return ctx;
}

export type ForecastNote = 'walls' | 'flood' | 'mountain' | 'landing' | 'elephants' | 'cavalry' | 'fort' | 'aboard' | 'tired' | 'noGeneral' | 'noPowder' | 'unsure';
export type Forecast = {
  /** โอกาสชนะ 0..1 */ chance: number; /** ส่วนของทัพที่น่าจะเหลือเมื่อชนะ */ left: number;
  /** ไม่มีใครเฝ้า เดินเข้าไปยึดได้ */ empty: boolean; /** เห็นกำลังข้าศึกครบ */ sure: boolean; water: boolean; notes: ForecastNote[];
};
/** รบจำลองหลายครั้ง ณ เวลาที่ทัพไปถึง คืน undefined เมื่อไปไม่ได้ */
export function forecastAttack(v: PlayerView, m: MapIndex, armyIds: string[], prov: ProvinceId, tries = 24): Forecast | undefined {
  const going = armyIds.map((id) => ({ a: v.armies[id], r: findPath(v, m, id, prov) })).flatMap(({ a, r }) => (a && r.ok ? [{ a, ...r.value }] : []));
  if (!going.length) return;
  const p = v.provinces[prov], foes = expectedFoes(v, m, prov), sure = !p.hidden && !foes.some((x) => x.approx);
  const via = ({ a, path }: (typeof going)[number]): EdgeKind | undefined => { const from = path.at(-2) ?? a.leg?.to ?? a.at; return m.adj[from].find((n) => n.to === prov && !edgeBlocked(a, n.edge.kind))?.edge.kind; };
  const mine = going.map((g) => ({ ...g.a, via: via(g) })), notes: ForecastNote[] = [];
  if (!foes.length) return { chance: 1, left: 1, empty: true, sure, water: false, notes: sure ? [] : ['unsure'] };
  // คำนวณ ณ เวลาที่ไปถึง ฤดูอาจเปลี่ยนระหว่างทาง
  const later = { ...v, time: v.time + Math.max(...going.map((g) => g.minutes)) }, ctx = expectedCtx(later, m, prov, foes), att = mine.map((a) => fighter(later, m, a, prov)), rng = createRng(11);
  const water = onWater(att, foes.map((x) => fighter(later, m, x, prov)), ctx), runs = mine.every((a) => a.stance === 'retreatAt30');
  let wins = 0, left = 0;
  for (let i = 0; i < tries; i++) {
    const def = foes.map((x) => { const k = sure || (x.id !== '?' && !x.approx) ? 1 : range(rng, 0.7, 1.4); return fighter(later, m, k === 1 ? x : { ...x, groups: x.groups.map((g) => ({ ...g, count: g.count * k, hpPool: g.hpPool * k })) }, prov); });
    const r = simulateBattle(att, def, ctx, rng);
    if (r.winner === 'att' && !(runs && r.attLeft < B.combat.retreatAt)) { wins++; left += r.attLeft; }
  }
  const total = foes.reduce((n, x) => n + x.groups.reduce((k, g) => k + g.hpPool, 0), 0) || 1, share = (f: (k: UnitClass) => boolean) => foes.reduce((n, x) => n + x.groups.reduce((k, g) => k + (f(UNITS[g.key].cls) ? g.hpPool : 0), 0), 0) / total;
  const boats = mine.some((a) => boatsOf(a).length), bySea = mine.some((a) => a.via === 'river' || a.via === 'sea');
  if (water && mine.some((a) => landCount(a) > boatsOf(a).reduce((n, g) => n + g.count, 0))) notes.push('aboard');
  if (ctx.fort && bySea) notes.push('fort');
  if (!water && ctx.wallLevel >= 2) notes.push('walls');
  if (!water && ctx.flooded && !boats) notes.push('flood');
  if (!water && bySea) notes.push('landing');
  if (!water && share((c) => c === 'elephant') > 0.3) notes.push('elephants');
  if (!water && share((c) => c === 'cavalry') > 0.3) notes.push('cavalry');
  if (!water && ctx.terrain === 'mountain') notes.push('mountain');
  if (att.some((f) => f.noPowder && f.army.groups.some((g) => UNITS[g.key].gun))) notes.push('noPowder');
  if (mine.some((a) => a.armyMorale < 60)) notes.push('tired');
  if (!mine.some((a) => a.groups.some((g) => g.key === 'general'))) notes.push('noGeneral');
  if (!sure) notes.push('unsure');
  return { chance: wins / tries, left: wins ? left / wins : 0, empty: false, sure, water, notes };
}
