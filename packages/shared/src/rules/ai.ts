/** AI เห็นแค่ PlayerView ของตัวเอง และคืนเป็นคำสั่งแบบเดียวกับผู้เล่น จึงโกงไม่ได้ */
import { B, BUILDINGS } from '../balance.ts';
import { DAY, toGameDay } from '../time.ts';
import type { Rng } from '../rng.ts';
import { createRng } from '../rng.ts';
import { NEUTRAL, REBELS, type Army, type BuildingKey, type PlayerView, type ProvinceState, type ResearchKey, type ResourceKey, type UnitKey } from '../types/index.ts';
import { armyUpkeep, boatsOf, canRecruit, mkGroups, unitCost } from './armies.ts';
import { buildCost, canBuild } from './buildings.ts';
import { simulateBattle } from './combat.ts';
import type { Command } from './commands.ts';
import { battleCtx, fighter } from './conquest.ts';
import { alive, armiesAt, armiesOf, isFlooded, provincesOf, stockCap } from './core.ts';
import { canAttack, canAttackProvince, getRelation, hostileAt, sameCoalition, status, warsOf } from './diplomacy.ts';
import { computeDailyIncome } from './economy.ts';
import type { MapIndex } from './map.ts';
import { findPath } from './movement.ts';
import { armyPower, unitCount } from './power.ts';
import { canResearch, researchCost } from './research.ts';
import { commandNavy, harborOf, isSeaside, waterWants } from './navy.ts';
import { hasPort } from './trade.ts';
import { th } from '../i18n/th.ts';

const RESEARCH_ORDER: ResearchKey[] = ['weirs', 'departments', 'treatise', 'fairs', 'provincial', 'matchlock', 'mining', 'gunElephant', 'envoys', 'siegeCannon', 'galley', 'canals', 'newForts', 'tributary', 'royalJunk', 'oceanJunk'];
/** อาณาจักรชายทะเลเรียนต่อเรือก่อน */
const SEA_ORDER: ResearchKey[] = ['weirs', 'galley', ...RESEARCH_ORDER.filter((k) => k !== 'weirs' && k !== 'galley')];
const FAIR: Partial<Record<ResourceKey, number>> = { rice: 1.2, timber: 1.6, iron: 3, gunpowder: 4, forestGoods: 2.5 };

export function think(v: PlayerView, m: MapIndex, rng: Rng, defendOnly = false): Command[] {
  const pid = v.me, me = v.players[pid], out: Command[] = [], own = provincesOf(v, pid);
  if (!own.length || v.result) return out;
  const plan = me.plan && me.plan.until > v.time ? me.plan : undefined;
  const inc = computeDailyIncome(v, m, pid), day = toGameDay(v.time), wars = warsOf(v, pid), risk = Math.max(1.1, B.ai.risk[me.difficulty] - day * 0.006), cap = stockCap(v, pid);
  const stock = { ...me.stock }, reserve = Math.max(40, inc.upkeep.coin * B.ai.reserveDays * 0.5);
  const spend = (c: Partial<Record<ResourceKey, number>>, k = 1) => { for (const r of Object.keys(c) as ResourceKey[]) stock[r] -= c[r]! * k; };
  const afford = (c: Partial<Record<ResourceKey, number>>, k = 1, keep = reserve) => (Object.keys(c) as ResourceKey[]).every((r) => stock[r] - (r === 'coin' ? keep : 0) >= c[r]! * k);
  const frontier = (p: ProvinceState) => m.adj[p.id].some((n) => { const q = v.provinces[n.to]; return q.owner && q.owner !== pid && !sameCoalition(v, pid, q.owner); });
  const hostileNear = (id: string, hops: number) => Object.values(v.armies).reduce((n, a) => {
    if (a.owner === pid || a.owner === NEUTRAL || (a.owner !== REBELS && !canAttack(v, pid, a.owner))) return n;
    const d = m.hops(id)[a.leg?.to ?? a.at];
    return d <= (a.owner === REBELS ? 0 : hops) ? n + armyPower(a) / (d + 1) : n;
  }, 0);

  // ---- การทูต: ตอบข้อเสนอ ----
  for (const p of Object.values(v.proposals)) {
    if (p.to !== pid) continue;
    // มีที่ปรึกษาคิดอยู่ ให้เวลาตอบเองครึ่งวันก่อน
    if (plan && p.expiresAt - v.time > (B.diplomacy.proposalDays * DAY) / 2) continue;
    const t = me.trust[p.from] ?? 60, them = v.players[p.from], bigger = them.points / Math.max(1, me.points);
    const yes = p.kind === 'peace' || p.kind === 'truce' ? bigger > 0.8 || wars.length > 1 || v.time - getRelation(v, pid, p.from).since > 4 * 1440
      : p.kind === 'passage' ? t >= 60 && bigger < 1.6 : p.kind === 'sharedIntel' ? t >= 65 && bigger < 1.6
      : p.kind === 'coalition' ? t >= 65 && them.points + me.points < 260 : p.kind === 'cedeProvince' || p.kind === 'gift' || p.kind === 'becomeVassal' ? true
      : p.kind === 'demandVassal' ? own.length <= 4 && bigger > 4 : false;
    out.push({ type: 'respondProposal', id: p.id, accept: yes });
  }

  // ---- ตำรา ----
  const ORDER = isSeaside(m, me.capital) ? SEA_ORDER : RESEARCH_ORDER, harbor = harborOf(m, own, me.capital);
  if (!me.researching) {
    const key = ORDER.find((k) => canResearch(v, pid, k).ok);
    if (key && canResearch(v, pid, key).ok) { out.push({ type: 'research', key }); stock.coin -= researchCost(key); }
    else {
      // กันเงินไว้เรียนตำราถัดไป ถ้าราคาไม่เกินรายได้ราว 4 วัน
      const next = ORDER.find((k) => { const c = canResearch(v, pid, k); return !c.ok && c.error.startsWith(th.err.cost); });
      if (next && researchCost(next) < inc.income.coin * 4 && !own.some((p) => hostileNear(p.id, 1))) stock.coin -= researchCost(next) * 0.6;
    }
  }
  // ---- พ่อค้าที่แวะท่าเรือ ----
  const portAt = own.find((p) => hasPort(v, m, p.id));
  if (portAt && me.stock.forestGoods > 150) { const q = Math.min(300, Math.floor(me.stock.forestGoods - 100)); out.push({ type: 'portTrade', provinceId: portAt.id, resource: 'forestGoods', qty: -q }); }
  if (portAt && me.stock.rice < 80 && inc.net.rice < 0 && stock.coin > 150) { out.push({ type: 'portTrade', provinceId: portAt.id, resource: 'rice', qty: 60 }); stock.coin -= 150; }

  // ---- สิ่งก่อสร้าง ----
  const wants: { p: ProvinceState; key: BuildingKey; w: number }[] = [];
  const count = (k: BuildingKey) => own.filter((p) => (p.buildings[k] ?? 0) > 0 || p.build?.key === k).length;
  for (const p of own) {
    if (p.build) continue;
    const def = m.byId[p.id], L = (k: BuildingKey) => p.buildings[k] ?? 0, isCap = p.id === me.capital, big = def.points >= 5;
    const w = (key: BuildingKey, score: number) => { if (score > 0) wants.push({ p, key, w: score }); };
    if (def.resources.includes('rice')) w('dike', (inc.net.rice < 40 ? 10 : 6) - L('dike') * 2);
    w('market', (def.terrain === 'coast' && !portAt ? 11 : 7) - L('market') * 2.5 + p.morale / 50);
    if (p.morale < 55) w('temple', 7 - L('temple') * 2); else if (isCap) w('temple', 3 - L('temple'));
    if (isCap || big) { w('barracks', isCap ? 12 - L('barracks') * 1.8 : 4 - L('barracks') * 2); w('smithy', me.research.includes('matchlock') ? 3 - L('smithy') : 4 - L('smithy') * 3); }
    if (isCap && me.research.includes('matchlock')) w('powderWorks', 8.6 - L('powderWorks') * 2);
    if (def.terrain === 'forest' && count('kraal') < 2) w('kraal', 6.5);
    if (def.resources[0] === 'iron' && inc.net.iron < 20) w('smithy', 3 - L('smithy') * 2);
    if (frontier(p) && (isCap || big || wars.length)) w('walls', (isCap ? 5 : 3) - L('walls') * 1.2);
    for (const [k, score] of waterWants(v, m, p, harbor, wars.length > 0, day)) w(k, score);
    if (def.resources.includes('timber')) w('sawmill', (me.stock.timber < 300 && inc.net.timber < 40 + own.length * 6 ? 8.5 : 2.5) - L('sawmill') * 1.5);
    if (def.resources.includes('iron')) w('ironMine', (me.stock.iron < 150 ? 6.5 : 3) - L('ironMine') * 2);
    if (isCap && day > 6) { w('drillGround', 4.5 - L('drillGround') * 2); w('clinic', (wars.length ? 4.5 : 2.5) - L('clinic') * 2); } else if (big && wars.length && frontier(p)) w('clinic', 3 - L('clinic') * 2);
    if (isCap && isSeaside(m, p.id)) w('powderWorks', 8.4 - L('powderWorks') * 3.5);
    if (inc.net.rice > 30 && me.stock.rice > cap.rice * 0.8) w('granary', 3 - L('granary'));
  }
  wants.sort((a, b) => b.w - a.w);
  let built = 0, saved = false;
  const yards = harbor && isSeaside(m, harbor.id) && (harbor.buildings.shipyard ?? 0) >= 2 ? 200 : 0;
  for (const x of wants) {
    if (built >= 2) break;
    if (stock.coin < reserve + 60) break;
    const can = canBuild({ ...v, players: { ...v.players, [pid]: { ...me, stock: { ...stock, coin: stock.coin - reserve * 0.5 } } } }, m, pid, x.p.id, x.key);
    // เมืองชายทะเลกันไม้ไว้ต่อเรือ
    if (x.w < 0 || (x.w < 8 && yards && stock.timber - (buildCost(x.key, (x.p.buildings[x.key] ?? 0) + 1).timber ?? 0) < yards)) continue;
    // ของสำคัญที่ยังจ่ายไม่ไหว: กันของไว้ให้ก่อนหนึ่งรายการ
    if (!can.ok && !saved && x.w >= 8 && can.error.startsWith(th.err.cost)) { spend(buildCost(x.key, (x.p.buildings[x.key] ?? 0) + 1)); saved = true; continue; }
    if (can.ok) {
      out.push({ type: 'build', provinceId: x.p.id, building: x.key }); built++; spend(buildCost(x.key, (x.p.buildings[x.key] ?? 0) + 1));
      for (const y of wants) if (y !== x && y.p.id === x.p.id) y.w = -1;
    }
  }

  // ---- ตลาดกลาง: ขายของล้น ซื้อของขาด ----
  const orders = Object.values(v.market).filter((o) => o.player === pid);
  if (rng() < 0.25) for (const r of Object.keys(FAIR) as ResourceKey[]) {
    if (orders.some((o) => o.resource === r)) continue;
    if (me.stock[r] > cap[r] * 0.6) out.push({ type: 'placeOrder', side: 'sell', resource: r, qty: Math.floor(me.stock[r] * 0.15), price: +(FAIR[r]! * (0.8 + rng() * 0.3)).toFixed(2) });
    else if (r !== 'forestGoods' && me.stock[r] < 60 && inc.net[r] < 5 && stock.coin > reserve + 250 && (r !== 'gunpowder' || me.research.includes('matchlock'))) { out.push({ type: 'placeOrder', side: 'buy', resource: r, qty: 50, price: +(FAIR[r]! * 1.2).toFixed(2) }); stock.coin -= 75 * FAIR[r]!; }
  }

  // ---- เกณฑ์ทหาร ----
  const riceOk = inc.net.rice > 0 || me.stock.rice + inc.net.rice * 8 > 0, coinOk = inc.net.coin > 0 || me.stock.coin + inc.net.coin * 12 > 0;
  const danger = own.reduce((n, p) => n + hostileNear(p.id, 2), 0);
  const armies = armiesOf(v, pid).filter((a) => !a.voyage && !boatsOf(a).length), myPower = armies.reduce((n, a) => n + armyPower(a), 0);
  if (riceOk && coinOk) {
    const sites = own.filter((p) => (p.buildings.barracks ?? 0) > 0 || (p.buildings.kraal ?? 0) > 0).sort((a, b) => Number(stock.elephant >= 1 && !!b.buildings.kraal) - Number(stock.elephant >= 1 && !!a.buildings.kraal) || Number(b.id === me.capital) - Number(a.id === me.capital));
    const guns = armies.reduce((n, a) => n + (a.groups.find((g) => g.key === 'cannon')?.count ?? 0), 0);
    const keep = reserve + (danger ? 0 : 60);
    for (const p of sites) {
      if (p.recruits.length >= 2) continue;
      const roll = rng(), mix: UnitKey[] = ['gunElephant', 'warElephant', ...(guns < 2 && wars.length ? (['cannon'] as UnitKey[]) : []), ...(stock.coin > 900 ? (['mercenary'] as UnitKey[]) : []), ...(roll < 0.34 ? (['musketeer', 'swordsman', 'archer'] as UnitKey[]) : roll < 0.67 ? (['cavalry', 'musketeer', 'archer', 'swordsman'] as UnitKey[]) : (['swordsman', 'archer', 'cavalry'] as UnitKey[]))];
      let done = false, saving = false;
      for (const k of [...mix, 'levy'] as UnitKey[]) {
        // ออมไว้ซื้อหน่วยดี เว้นแต่มีภัยหรือทัพยังบาง
        if (k === 'levy' && saving && !danger && myPower > 90 + own.length * 6) break;
        const c = unitCost(v, pid, k), n = k === 'levy' ? 3 : 2;
        const q = afford(c, n, keep) ? n : afford(c, 1, keep) ? 1 : 0;
        const can = canRecruit(v, m, pid, p.id, k, Math.max(1, q));
        if (!q && (can.ok || can.error.startsWith(th.err.cost)) && (c.elephant ?? 0) <= stock.elephant && (c.iron ?? 0) <= stock.iron && (c.gunpowder ?? 0) <= stock.gunpowder && (c.rice ?? 0) <= stock.rice) saving = true;
        if (q && can.ok) { out.push({ type: 'recruit', provinceId: p.id, unit: k, count: q }); spend(c, q); done = true; break; }
      }
      if (!done && saving) break;
      if (stock.coin < keep) break;
    }
    if (stock.coin > reserve + 350 && !armies.some((a) => a.groups.some((g) => g.key === 'general')) && canRecruit(v, m, pid, me.capital, 'general').ok) out.push({ type: 'recruit', provinceId: me.capital, unit: 'general', count: 1 });
  }

  // ---- ทัพ ----
  const idle = armies.filter((a) => !a.leg && !v.battles[a.at]).sort((a, b) => armyPower(b) - armyPower(a));
  // ขาดข้าวหรือเงินต่อเนื่อง: ปลดกองที่เล็กที่สุดจนรายวันกลับมาเป็นบวก
  if ((me.deficitHours.rice ?? 0) > 6 || (me.deficitHours.coin ?? 0) > 6) {
    const short: ResourceKey[] = ['rice', 'coin'];
    const need = Object.fromEntries(short.map((k) => [k, me.deficitHours[k] ? -inc.net[k] + 3 : 0])) as Record<ResourceKey, number>;
    for (const a of [...idle].reverse()) {
      if (short.every((k) => need[k] <= 0)) break;
      const up = armyUpkeep(a), total = unitCount(a), biggest = a.groups.filter((g) => g.key !== 'general').sort((x, y) => y.count - x.count)[0];
      if (total <= 3 || !biggest) { out.push({ type: 'disbandArmy', armyId: a.id }); idle.splice(idle.indexOf(a), 1); for (const k of short) need[k] -= up[k] ?? 0; }
    }
    // ยังขาดอยู่: พักสิ่งก่อสร้างที่กินของที่ขาด
    for (const p of own) for (const k of Object.keys(p.buildings) as BuildingKey[]) {
      if (k === 'palace' || !p.buildings[k] || p.disabled?.includes(k)) continue;
      const eats = short.filter((r) => need[r] > 0 && (BUILDINGS[k].upkeep[r] ?? 0) > 0);
      if (!eats.length || (k === 'market' && !eats.includes('rice'))) continue;
      out.push({ type: 'toggleBuilding', provinceId: p.id, building: k });
      for (const r of eats) need[r] -= BUILDINGS[k].upkeep[r]! * p.buildings[k]!;
    }
    // ทัพที่กำลังเดินให้หยุดที่เมืองถัดไป รอบหน้าจะได้ปลดได้
    if (!idle.length && short.some((k) => need[k] > 0)) for (const a of armies) if (a.leg && a.path.length) out.push({ type: 'cancelMove', armyId: a.id });
    // ไม่มีกองเล็กให้ปลดแล้ว: ตัดกำลังทัพใหญ่บางส่วน
    const big = idle.at(-1);
    if (big && short.some((k) => need[k] > 0)) { out.push({ type: 'disbandArmy', armyId: big.id }); idle.pop(); }
  }
  else if (inc.net.rice > 15 && inc.net.coin > 15) {
    const off = own.find((p) => p.disabled?.length);
    if (off) out.push({ type: 'toggleBuilding', provinceId: off.id, building: off.disabled![0] });
  }
  const busy = new Set<string>(), at: Record<string, Army[]> = {};
  for (const a of idle) (at[a.at] ??= []).push(a);
  const garrisonSize = (a: Army) => unitCount(a) <= 2;
  for (const id in at) if (at[id].length > 1) {
    // รวมทัพใหญ่ในเมืองเดียวกัน (กองรักษาเมืองเล็ก ๆ ปล่อยไว้นอกเมืองหลวง)
    const g = at[id].filter((a) => id === me.capital || !garrisonSize(a)), withGen = g.filter((a) => a.groups.some((x) => x.key === 'general'));
    const list = g.filter((a) => !withGen.slice(1).includes(a));
    if (list.length > 1) { out.push({ type: 'mergeArmies', ids: list.map((a) => a.id) }); list.forEach((a) => busy.add(a.id)); }
  }
  const fixed = createRng(7);
  const evalAttack = (a: Army, prov: string) => {
    const p = v.provinces[prov], def = m.byId[prov];
    let foes = armiesAt(v, prov).filter((x) => hostileAt(v, p, pid, x.owner)).map((x) => (x.approx ? { ...x, groups: mkGroups({ [m.byId[prov].terrain === 'sea' ? 'warGalley' : 'levy']: { small: 5, medium: 12, large: 24 }[x.approx] / (m.byId[prov].terrain === 'sea' ? 2 : 1) }) } : x));
    if (p.hidden && !foes.length) foes = [{ id: '?', owner: p.owner ?? NEUTRAL, groups: mkGroups({ levy: p.owner ? 4 + def.points : B.start.freeGarrisonPerPoint[Math.min(5, def.points)] + 1, archer: def.points >= 5 ? 3 : 0 }), at: prov, path: [], armyMorale: 80, stance: 'defensive', arrivedAt: 0 }];
    if (!foes.length) return { win: true, left: 1 };
    const ctx = battleCtx(v, m, prov, foes[0].owner);
    if (p.hidden) ctx.wallLevel = def.points >= 5 ? 2 : 1;
    fixed.state = 7;
    const r = simulateBattle([fighter(v, m, a, prov)], foes.map((x) => fighter(v, m, x, prov)), ctx, fixed);
    return { win: r.winner === 'att', left: r.attLeft };
  };
  // ตั้งรับจุดเสี่ยงก่อน
  const threatened = own.map((p) => ({ p, t: hostileNear(p.id, 1) * (p.id === me.capital ? 3 : 1) * (1 + m.byId[p.id].points / 5) })).filter((x) => x.t > 0).sort((a, b) => b.t - a.t);
  for (const { p } of threatened.slice(0, 3)) {
    const foe = Object.values(v.armies).filter((x) => m.hops(p.id)[x.leg?.to ?? x.at] <= 1 && (x.owner === REBELS ? x.at === p.id : x.owner !== NEUTRAL && canAttack(v, pid, x.owner))).reduce((n, x) => n + armyPower(x), 0);
    const here = idle.filter((a) => a.at === p.id).reduce((n, a) => n + armyPower(a), 0);
    if (here > foe * 1.1) { idle.filter((a) => a.at === p.id && here < foe * 2).forEach((a) => busy.add(a.id)); continue; }
    const helper = idle.find((a) => !busy.has(a.id) && a.at !== p.id && armyPower(a) + here > foe * 0.9 && m.hops(p.id)[a.at] <= 5);
    if (helper && findPath(v, m, helper.id, p.id).ok) { out.push({ type: 'moveArmy', armyId: helper.id, target: p.id }); busy.add(helper.id); }
  }
  const margin = 1 - 1 / risk, aims = new Set(plan?.targets), targeted = new Set(armiesOf(v, pid).map((a) => a.path.at(-1) ?? a.leg?.to).filter(Boolean));
  commandNavy({ v, m, out, busy, targeted, aims, margin, attack: !defendOnly && plan?.stance !== 'defend', evalAttack, afford, spend, reserve, chance: rng });
  if (defendOnly) return out;
  for (const id of plan?.hold ?? []) {
    if (v.provinces[id].owner !== pid) continue;
    const there = idle.find((a) => a.at === id && !garrisonSize(a));
    if (there) { busy.add(there.id); continue; }
    if (armies.some((a) => (a.path.at(-1) ?? a.leg?.to) === id && !garrisonSize(a))) continue;
    const guard = idle.filter((a) => !busy.has(a.id) && !garrisonSize(a) && findPath(v, m, a.id, id).ok).sort((a, b) => m.hops(id)[a.at] - m.hops(id)[b.at])[0];
    if (guard) { out.push({ type: 'moveArmy', armyId: guard.id, target: id }); busy.add(guard.id); }
  }
  if (plan?.stance === 'defend') return out;

  // รุก
  let blocked = 0;
  for (const a of idle) {
    if (busy.has(a.id) || garrisonSize(a) || a.armyMorale < 45) continue;
    const near = m.hops(a.at), options: { id: string; score: number; left: number }[] = [];
    for (const p of Object.values(v.provinces)) {
      const d = near[p.id], def = m.byId[p.id];
      if (d > (aims.has(p.id) ? 10 : 5) || p.owner === pid || def.terrain === 'sea' || targeted.has(p.id) || !canAttackProvince(v, pid, p)) continue;
      if (isFlooded(def, v.time + 720) && p.owner) continue;
      const pts = def.points + (def.coreOf === me.kingdom ? 3 : 0) + (p.owner ? 1 : 0) + own.filter((o) => m.adj[p.id].some((n) => n.to === o.id)).length * 0.3;
      options.push({ id: p.id, score: (pts / (d + 0.7)) * (aims.has(p.id) ? (plan!.stance === 'attack' ? 12 : 4) : 1), left: 0 });
    }
    options.sort((x, y) => y.score - x.score);
    let go: string | undefined, best = 0;
    for (const o of options.slice(0, 8)) {
      const e = evalAttack(a, o.id);
      if (!e.win || e.left < (plan?.stance === 'attack' && aims.has(o.id) ? Math.min(margin, 0.12) : margin)) continue;
      const path = findPath(v, m, a.id, o.id);
      if (!path.ok) continue;
      const score = (o.score * e.left * 1000) / (600 + path.value.minutes);
      if (score > best) { best = score; go = o.id; }
    }
    if (go) {
      const loose = a.groups.find((g) => g.key === 'levy' && g.count >= 2);
      // ทิ้งกองเล็กไว้เฝ้าเมืองที่เพิ่งได้มา
      if (unitCount(a) >= 9 && loose && v.provinces[a.at].owner === pid && !armiesAt(v, a.at).some((x) => x !== a && x.owner === pid)) out.push({ type: 'splitArmy', armyId: a.id, units: { levy: 1 } });
      out.push({ type: 'moveArmy', armyId: a.id, target: go }); targeted.add(go); busy.add(a.id);
    } else {
      blocked++;
      // รวมพลกับทัพหลัก
      const hub = idle.find((x) => x !== a && armyPower(x) > armyPower(a) && v.provinces[x.at].owner === pid) ?? undefined;
      const dest = hub?.at ?? me.capital;
      if (dest !== a.at && v.provinces[dest].owner === pid && findPath(v, m, a.id, dest).ok) out.push({ type: 'moveArmy', armyId: a.id, target: dest });
    }
  }

  // มีแผนอยู่ เรื่องสงครามและสงบศึกให้ผู้วางแผนตัดสิน
  if (plan) return out;
  // ---- เลือกศึก ----
  const others = alive(v).filter((p) => p.id !== pid);
  const leader = others.reduce((x, y) => (y.points > x.points ? y : x), others[0]);
  if (!others.length) return out;
  const grace = B.ai.grace[me.difficulty];
  // คู่แข่งที่นำห่างน่ากลัวที่สุด มีเรือก็ยกไปถึงได้แม้ชายแดนไม่ติดกัน
  const bySea = !!harbor && isSeaside(m, harbor.id) && (harbor.buildings.shipyard ?? 0) >= 2;
  const maxWars = me.points > leader.points && day > 25 ? 2 : 1;
  if (wars.length < maxWars && day >= grace && blocked && rng() < 0.16) {
    const cand = others.filter((o) => ['peace', 'embargo', 'passage'].includes(status(v, pid, o.id)) && !sameCoalition(v, pid, o.id) && (own.some((p) => m.adj[p.id].some((n) => v.provinces[n.to].owner === o.id)) || (o === leader && bySea && Object.values(v.provinces).some((p) => p.owner === o.id && isSeaside(m, p.id)))))
      .map((o) => ({ o, w: (100 - (me.trust[o.id] ?? 60)) / 50 + me.points / Math.max(5, o.points) + (o === leader && day > 18 && o.points > me.points * 1.15 ? 1.2 : 0) + rng() * 0.6 - (status(v, pid, o.id) === 'passage' ? 1.5 : 0) })).sort((x, y) => y.w - x.w)[0];
    const seen = cand ? Object.values(v.armies).filter((a) => a.owner === cand.o.id).reduce((n, a) => n + armyPower(a), 0) : 0;
    if (cand && cand.w > (day > 20 ? 1.3 : 1.6) && myPower > Math.max(120, seen * risk)) out.push({ type: 'setRelation', to: cand.o.id, relation: 'war' });
  }
  for (const w of wars) {
    const since = v.time - getRelation(v, pid, w.id).since, losing = w.points > me.points * 1.5 || hostileNear(me.capital, 2) > myPower;
    if ((losing || wars.length > 1 || since > 15 * 1440) && since > 1440 && rng() < 0.04 && !Object.values(v.proposals).some((p) => p.from === pid && p.to === w.id)) out.push({ type: 'propose', to: w.id, kind: 'peace' });
  }
  if (rng() < 0.01) {
    const pal = others.find((o) => status(v, pid, o.id) === 'peace' && o !== leader && (me.trust[o.id] ?? 60) >= 60);
    if (pal && leader.points > me.points * 1.5) out.push({ type: 'propose', to: pal.id, kind: rng() < 0.4 && !pal.coalition ? 'coalition' : 'passage' });
  }
  return out;
}
