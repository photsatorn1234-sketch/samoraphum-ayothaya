/** ทัพเรือของ AI: ต่อเรือ ขนทัพข้ามน้ำไปตี ไล่เรือข้าศึก และปิดปากน้ำ คืนเป็นคำสั่งแบบเดียวกับผู้เล่น */
import { UNITS } from '../balance.ts';
import type { Army, Cost, PlayerView, ProvinceId, ProvinceState, UnitKey } from '../types/index.ts';
import { addGroups, boatsOf, canRecruit, carryOf, landCount, mkGroups, unitCost } from './armies.ts';
import type { Command } from './commands.ts';
import { armiesAt, armiesOf, provincesOf } from './core.ts';
import { canAttack, canAttackProvince, warsOf } from './diplomacy.ts';
import type { MapIndex } from './map.ts';
import { findPath } from './movement.ts';
import { armyPower, unitCount } from './power.ts';

export const isSeaside = (m: MapIndex, id: ProvinceId) => m.adj[id].some((n) => n.edge.kind === 'sea') && m.byId[id].terrain !== 'sea';
const onWaterway = (m: MapIndex, id: ProvinceId) => m.adj[id].some((n) => n.edge.kind === 'sea' || n.edge.kind === 'river');
/** เมืองที่ควรเป็นอู่ทัพเรือ: เมืองหลวงถ้าติดน้ำเพราะทัพรวมพลที่นั่น ไม่อย่างนั้นเมืองชายทะเลที่สำคัญที่สุด */
export function harborOf(m: MapIndex, own: ProvinceState[], capital: ProvinceId): ProvinceState | undefined {
  const cap = own.find((p) => p.id === capital);
  if (cap && onWaterway(m, cap.id)) return cap;
  return own.filter((p) => isSeaside(m, p.id)).sort((a, b) => m.byId[b.id].points - m.byId[a.id].points || (a.id < b.id ? -1 : 1))[0];
}
type Tools = {
  v: PlayerView; m: MapIndex; out: Command[]; busy: Set<string>; targeted: Set<string | undefined>; aims: Set<string>; margin: number; attack: boolean;
  evalAttack: (a: Army, prov: string) => { win: boolean; left: number }; afford: (c: Cost, k?: number, keep?: number) => boolean; spend: (c: Cost, k?: number) => void; reserve: number; chance: () => number;
};
export function commandNavy(t: Tools) {
  const { v, m, out, busy, targeted, aims, margin, evalAttack, afford, spend, reserve } = t, pid = v.me, me = v.players[pid], own = provincesOf(v, pid);
  const boats = armiesOf(v, pid).filter((a) => !a.voyage && !a.leg && !v.battles[a.at] && boatsOf(a).length);
  const move = (a: Army, to: string) => { out.push({ type: 'moveArmy', armyId: a.id, target: to }); busy.add(a.id); targeted.add(to); };
  const strike = (a: Army) => {
    const near = m.hops(a.at), view = v.armies[a.id] === a ? v : { ...v, armies: { ...v.armies, [a.id]: a } };
    const list = Object.values(v.provinces).filter((p) => near[p.id] <= (aims.has(p.id) ? 12 : 7) && p.owner !== pid && m.byId[p.id].terrain !== 'sea' && !targeted.has(p.id) && onWaterway(m, p.id) && canAttackProvince(v, pid, p))
      .map((p) => { const d = m.byId[p.id]; return { id: p.id, score: ((d.points + (d.coreOf === me.kingdom ? 3 : 0) + (p.owner ? 1 : 0)) / (near[p.id] + 1)) * (aims.has(p.id) ? 6 : 1) }; }).sort((x, y) => y.score - x.score || (x.id < y.id ? -1 : 1));
    let best: { id: string; score: number; minutes: number } | undefined;
    for (const o of list.slice(0, 8)) {
      const path = findPath(view, m, a.id, o.id);
      if (!path.ok) continue;
      const e = evalAttack({ ...a, via: 'sea' }, o.id), score = (o.score * e.left * 1000) / (900 + path.value.minutes);
      if (e.win && e.left >= margin && score > (best?.score ?? 0)) best = { id: o.id, score, minutes: path.value.minutes };
    }
    return best;
  };

  // ทัพที่อยู่บนเรือ: ตีเมืองริมน้ำต่อ หรือขึ้นบก หรือกลับฝั่ง
  for (const a of boats.filter((x) => landCount(x) > 0)) {
    busy.add(a.id);
    const go = t.attack && a.armyMorale >= 45 ? strike(a) : undefined;
    if (go) { move(a, go.id); continue; }
    if (v.provinces[a.at].owner === pid) { out.push({ type: 'splitArmy', armyId: a.id, units: Object.fromEntries(boatsOf(a).map((g) => [g.key, g.count])) }); continue; }
    const home = own.filter((p) => onWaterway(m, p.id)).sort((x, y) => m.hops(a.at)[x.id] - m.hops(a.at)[y.id]).slice(0, 5).find((p) => findPath(v, m, a.id, p.id).ok);
    if (home) move(a, home.id);
  }

  // รวมเรือที่จอดเมืองเดียวกันเป็นกองเดียว
  const fleets: Army[] = [];
  for (const a of boats.filter((x) => !landCount(x))) {
    const mate = fleets.find((f) => f.at === a.at);
    if (!mate) { fleets.push(a); continue; }
    out.push({ type: 'mergeArmies', ids: [mate.id, a.id] }); busy.add(mate.id); busy.add(a.id);
  }
  const harbor = harborOf(m, own, me.capital), wars = new Set(warsOf(v, pid).map((p) => p.id));
  const canMake = (k: UnitKey) => !!harbor && canRecruit({ ...v, players: { ...v.players, [pid]: { ...me, stock: { ...me.stock, rice: 9e4, timber: 9e4, iron: 9e4, gunpowder: 9e4, coin: 9e4 } } } }, m, pid, harbor.id, k).ok;

  // ยกพลข้ามน้ำ: เทียบกับเดินบก ถ้าทางน้ำไปถึงที่ที่เดินไม่ถึงหรือเร็วกว่ามากจึงต่อเรือ
  // recall: มีเป้าหมายแต่ไม่มีเรือที่ท่า เรียกกองเรือกลับมารับ | wait: ทัพรออยู่ กองเรือที่ท่ายังไม่ออกลาดตระเวน
  let recall = false, wait = false;
  if (harbor && t.attack) {
    const troops = armiesOf(v, pid).filter((a) => a.at === harbor.id && !a.leg && !a.voyage && !busy.has(a.id) && !v.battles[a.at] && !boatsOf(a).length && landCount(a) >= 5 && a.armyMorale >= 60).sort((a, b) => armyPower(b) - armyPower(a))[0];
    const seaside = isSeaside(m, harbor.id), kit: UnitKey | undefined = canMake('warGalley') ? 'warGalley' : !seaside && canMake('raftBoat') ? 'raftBoat' : undefined;
    if (troops && kit && t.chance() >= 0.6) wait = true;
    else if (troops && kit) {
      const dock = fleets.find((f) => f.at === harbor.id && !busy.has(f.id)), usable = dock && (!seaside || dock.groups.every((g) => UNITS[g.key].seagoing)) ? dock : undefined;
      const coming = harbor.recruits.reduce((n, r) => n + r.count * (UNITS[r.key].carry ?? 0), 0), space = usable ? carryOf(usable.groups) : 0, load = Math.min(space >= 8 ? space : 14, 14, landCount(troops)), need = load - space, extra = Math.max(0, Math.ceil(need / UNITS[kit].carry!));
      // ลงเรือไม่เกิน 14 กอง เลือกหน่วยแข็งแรงก่อน ที่เหลือเฝ้าเมือง
      const trial: Army = { ...troops, groups: [] }, stay: Partial<Record<UnitKey, number>> = {};
      let room = load;
      for (const g of [...troops.groups].sort((a, b) => UNITS[b.key].atk * UNITS[b.key].hp - UNITS[a.key].atk * UNITS[a.key].hp)) {
        const n = g.key === 'general' ? g.count : Math.min(g.count, room);
        if (g.key !== 'general') room -= n;
        if (n) trial.groups.push({ key: g.key, count: n, hpPool: (g.hpPool * n) / g.count });
        if (n < g.count) stay[g.key] = g.count - n;
      }
      if (usable) addGroups(trial.groups, usable.groups);
      if (extra) addGroups(trial.groups, mkGroups({ [kit]: extra }));
      const go = strike(trial), walk = go && findPath(v, m, troops.id, go.id);
      if (go && !(walk && walk.ok && walk.value.minutes < go.minutes * 1.3)) {
        if (!extra && usable) { out.push({ type: 'mergeArmies', ids: [troops.id, usable.id] }); if (Object.keys(stay).length) out.push({ type: 'splitArmy', armyId: troops.id, units: stay }); busy.add(troops.id); busy.add(usable.id); }
        else if (!usable && fleets.some((f) => !busy.has(f.id) && f.groups.every((g) => !seaside || UNITS[g.key].seagoing) && carryOf(f.groups) >= 8)) { recall = true; busy.add(troops.id); }
        else if (coming >= need) busy.add(troops.id);
        else if (extra <= 5 && harbor.recruits.length < 3 && afford(unitCost(v, pid, kit), extra, reserve)) { out.push({ type: 'recruit', provinceId: harbor.id, unit: kit, count: extra }); spend(unitCost(v, pid, kit), extra); busy.add(troops.id); }
      }
    }
  }

  // เสบียงหรือเงินขาดนาน: ปลดระวางเรือที่ว่าง แล้วไม่ออกลาดตระเวนจนกว่าจะฟื้น
  const broke = (me.deficitHours.coin ?? 0) > 6 || (me.deficitHours.rice ?? 0) > 6;
  if (broke) { const old = fleets.filter((f) => !busy.has(f.id)).sort((a, b) => unitCount(a) - unitCount(b))[0]; if (old) { out.push({ type: 'disbandArmy', armyId: old.id }); busy.add(old.id); } }
  // กองเรือศึก
  const foeBoats = (id: string) => armiesAt(v, id).filter((a) => a.owner !== pid && v.players[a.owner] && canAttack(v, pid, a.owner));
  for (const f of fleets) {
    if (broke || busy.has(f.id) || !f.groups.some((g) => UNITS[g.key].gun)) continue;
    if (wait && f.at === harbor?.id) { busy.add(f.id); continue; }
    const near = m.hops(f.at);
    const zones = m.def.provinces.filter((p) => p.terrain === 'sea' && near[p.id] <= 7).map((z) => {
      const foes = foeBoats(z.id), side = m.adj[z.id].map((n) => v.provinces[n.to]);
      const guard = foes.length && side.some((p) => p.owner === pid) ? 6 : 0, choke = side.reduce((n, p) => n + (p.owner && wars.has(p.owner) ? m.byId[p.id].points : 0), 0);
      return { id: z.id, foes, w: (guard + choke) / (near[z.id] + 1.5) };
    }).filter((z) => z.w > 0).sort((a, b) => b.w - a.w);
    const go = zones.slice(0, recall ? 0 : 3).find((z) => { if (!z.foes.length) return true; const e = evalAttack(f, z.id); return e.win && e.left > 0.3; });
    if (go) { if (go.id !== f.at) move(f, go.id); else busy.add(f.id); } else if (harbor && f.at !== harbor.id && findPath(v, m, f.id, harbor.id).ok) move(f, harbor.id);
  }
  // ต่อเรือรบเพิ่มเมื่อมีศึกกับเมืองชายทะเล หรือมีเรือข้าศึกมาป้วนเปี้ยน
  if (harbor && !broke && harbor.recruits.length < 2) {
    const zone = [harbor.id, ...m.adj[harbor.id].map((n) => n.to)], raiders = zone.reduce((n, id) => n + foeBoats(id).filter((a) => boatsOf(a).length || a.approx).length, 0) + own.filter((p) => p.blockade).length;
    const rival = isSeaside(m, harbor.id) && Object.values(v.provinces).some((p) => p.owner && wars.has(p.owner) && isSeaside(m, p.id) && m.hops(harbor.id)[p.id] <= 7);
    const guns = armiesOf(v, pid).reduce((n, a) => n + a.groups.reduce((k, g) => k + (UNITS[g.key].cls === 'boat' && UNITS[g.key].gun ? g.count : 0), 0), 0), want = raiders ? 6 : rival ? 5 : isSeaside(m, harbor.id) ? 3 : 0;
    if (guns < want) {
      const k = (raiders && !isSeaside(m, harbor.id) ? (['fireRaft', 'gunship', 'warGalley'] as UnitKey[]) : (['gunship', 'warGalley'] as UnitKey[])).find((x) => canMake(x) && afford(unitCost(v, pid, x), 1, reserve + (raiders ? 0 : 60)));
      if (k) { out.push({ type: 'recruit', provinceId: harbor.id, unit: k, count: 1 }); spend(unitCost(v, pid, k)); }
    }
  }
}
/** คะแนนความอยากสร้างของสิ่งก่อสร้างทางน้ำ */
export function waterWants(v: PlayerView, m: MapIndex, p: ProvinceState, harbor: ProvinceState | undefined, atWar: boolean, day: number): [('shipyard' | 'riverFort' | 'customs' | 'fishery'), number][] {
  const L = (k: 'shipyard' | 'riverFort' | 'customs' | 'fishery') => p.buildings[k] ?? 0, sea = isSeaside(m, p.id), pid = v.me;
  const raiders = [p.id, ...m.adj[p.id].filter((n) => n.edge.kind === 'sea' || n.edge.kind === 'river').map((n) => n.to)].some((id) => armiesAt(v, id).some((a) => a.owner !== pid && boatsOf(a).length && v.players[a.owner] && canAttack(v, pid, a.owner)));
  return [
    ['shipyard', p === harbor ? (sea ? 9.6 : day > 8 ? 4.5 : 0) - L('shipyard') * (sea ? 1.5 : 3) : 0],
    ['riverFort', raiders ? 6 - L('riverFort') * 2 : atWar && (sea || p === harbor) && m.byId[p.id].points >= 5 ? 3 - L('riverFort') * 1.5 : 0],
    ['customs', (v.players[pid].stock.forestGoods > 200 && !Object.values(v.provinces).some((q) => q.owner === pid && q.buildings.customs) ? 9 : 6.4) - L('customs') * 2 + p.morale / 100], ['fishery', 5.2 - L('fishery') * 2 + p.morale / 100],
  ];
}
