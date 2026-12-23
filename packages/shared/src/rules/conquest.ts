/** การรบบนแผนที่ การยึดเมือง และการถอย */
import { B, UNITS } from '../balance.ts';
import { th } from '../i18n/th.ts';
import { HOUR, toGameDay } from '../time.ts';
import { NEUTRAL, REBELS, type Army, type BattleSide, type GameState, type ProvinceId, type UnitKey } from '../types/index.ts';
import { damageOnCapture } from './buildings.ts';
import { drown, fightRound, fortDamage, shell, type BattleCtx, type Fighter } from './combat.ts';
import { alive, armiesAt, cancelEvent, gain, getModifier, isFlooded, isPlayer, level, nameOf, newId, news, notify, provincesOf, schedule, tallyOf, type Sim } from './core.ts';
import { leaderBonus, leaderLost, promote } from './leaders.ts';
import { canAttack, canAttackProvince, hostileAt } from './diplomacy.ts';
import type { MapIndex } from './map.ts';
import { findPath, removeArmy, setCourse } from './movement.ts';
import { armyHp } from './power.ts';
import { addGroups, boatsOf, carryOf, landCount, mkGroups } from './armies.ts';
import { seasonMod } from './seasons.ts';
import type { ResourceKey } from '../types/index.ts';

export function battleCtx(s: GameState, m: MapIndex, prov: ProvinceId, defender: string): BattleCtx {
  const d = m.byId[prov], p = s.provinces[prov], holds = (p.owner ?? NEUTRAL) === defender || (defender === p.vassalOf);
  return {
    terrain: d.terrain, flooded: isFlooded(d, s.time), attackerAtkFlood: seasonMod('attackerAtk', d, toGameDay(s.time)), atSea: d.terrain === 'sea',
    fort: holds && p.owner ? level(s, p, 'riverFort') : 0,
    wallLevel: holds ? (p.owner ? level(s, p, 'walls') : p.buildings.walls ?? 0) : 0, wallEffect: getModifier(s, p.owner, 'walls.effect').mult,
  };
}
/** อาณาจักรที่ชำนาญภูเขาหรือชายฝั่ง */
const homeGround = (s: GameState, m: MapIndex, owner: string, prov: string) => { const t = m.byId[prov].terrain; return t === 'mountain' || t === 'coast' ? getModifier(s, owner, `combat.${t}`).mult : 1; };
export const fighter = (s: GameState, m: MapIndex, a: Army, prov: ProvinceId): Fighter => ({
  army: a, noPowder: isPlayer(s, a.owner) && !!s.players[a.owner].deficitHours.gunpowder,
  mult: (a.groups.some((g) => g.key === 'general') ? 1 + B.army.generalBonus + leaderBonus(s, m, a, prov) : 1) * homeGround(s, m, a.owner, prov),
});

/** แบ่งฝ่ายในจังหวัด: เจ้าเมือง (หรือผู้มาก่อน) เป็นฝ่ายรับ */
export function sidesAt(s: GameState, prov: ProvinceId): { att: Army[]; def: Army[] } | undefined {
  const p = s.provinces[prov], here = armiesAt(s, prov);
  if (here.length < 2) return;
  const order = [...here].sort((a, b) => Number(b.owner === (p.owner ?? NEUTRAL)) - Number(a.owner === (p.owner ?? NEUTRAL)) || a.arrivedAt - b.arrivedAt);
  for (const lead of order) {
    const att = here.filter((a) => hostileAt(s, p, lead.owner, a.owner));
    if (att.length) return { att, def: here.filter((a) => !att.includes(a) && (a.owner === lead.owner || att.some((x) => hostileAt(s, p, x.owner, a.owner)))) };
  }
  return;
}
const tally = (list: Army[]) => { const o: Partial<Record<UnitKey, number>> = {}; for (const a of list) for (const g of a.groups) o[g.key] = (o[g.key] ?? 0) + g.count; return o; };
const mkSide = (list: Army[]): BattleSide => ({ owners: [...new Set(list.map((a) => a.owner))], start: tally(list), losses: {} });

/** เรียกทุกครั้งที่ทัพเข้า ออก หรือหายไปจากจังหวัด */
export function onProvinceChanged(sim: Sim, prov: ProvinceId) {
  const { s, m } = sim, sides = sidesAt(s, prov), b = s.battles[prov];
  if (sides) {
    if (!b) {
      s.battles[prov] = { id: newId(s, 'b'), provinceId: prov, startedAt: s.time, rounds: 0, defender: sides.def[0].owner, att: mkSide(sides.att), def: mkSide(sides.def) };
      const enemy = nameOf(s, sides.att[0].owner), province = m.byId[prov].name;
      for (const o of new Set(sides.def.map((a) => a.owner))) notify(s, o, 'attacked', { province, enemy }, prov);
      alertSuzerain(sim, prov);
    } else {
      // กำลังเสริมที่เข้ามาระหว่างรบ: ปรับยอดตั้งต้นให้รวมด้วย
      for (const [side, list] of [[b.att, sides.att], [b.def, sides.def]] as const) {
        const now = tally(list);
        for (const a of list) if (!side.owners.includes(a.owner)) side.owners.push(a.owner);
        for (const k of Object.keys(now) as UnitKey[]) side.start[k] = Math.max(side.start[k] ?? 0, now[k]! + (side.losses[k] ?? 0));
      }
    }
    for (const a of [...sides.att, ...sides.def]) a.startHp ??= armyHp(a);
  } else if (b) endBattle(sim, prov);
  updateCapture(sim, prov);
}
function alertSuzerain({ s, m }: Sim, prov: ProvinceId) {
  const p = s.provinces[prov];
  for (const r of Object.values(s.relations)) if (p.owner && r.status === 'vassal' && r.suzerain && r.suzerain !== p.owner && (r.a === p.owner || r.b === p.owner))
    notify(s, r.suzerain, 'vassalAttacked', { player: nameOf(s, p.owner), province: m.byId[prov].name }, prov);
}
function endBattle({ s, m, rng }: Sim, prov: ProvinceId) {
  const b = s.battles[prov];
  delete s.battles[prov];
  if (!b.rounds) return;
  const here = armiesAt(s, prov), has = (x: BattleSide) => here.some((a) => x.owners.includes(a.owner));
  const winner = has(b.att) && !has(b.def) ? 'att' : has(b.def) && !has(b.att) ? 'def' : 'draw';
  const report = { id: b.id, provinceId: prov, at: s.time, rounds: b.rounds, att: b.att, def: b.def, winner, ...(b.naval ? { naval: true } : {}) } as const;
  s.reports.push(report);
  if (s.reports.length > 150) s.reports.shift();
  for (const [side, won] of [[b.att, winner === 'att'], [b.def, winner === 'def']] as const) for (const o of side.owners) {
    if (winner !== 'draw') notify(s, o, won ? 'battleWon' : 'battleLost', { province: m.byId[prov].name, report: b.id }, prov);
    if (!won) for (const a of Object.values(s.armies)) if (a.owner === o && a.leg?.from === prov && a.leg.departAt === s.time) {
      if (rng() < B.army.generalDeathOnLoss) { leaderLost(s, a, 1); a.groups = a.groups.filter((g) => g.key !== 'general'); }
    }
  }
  if (winner !== 'draw') {
    const [win, lose] = winner === 'att' ? [b.att, b.def] : [b.def, b.att], size = (Object.values(lose.start) as number[]).reduce((n, x) => n + x, 0);
    for (const o of win.owners) if (isPlayer(s, o)) { const t = tallyOf(s.players[o]); t.won++; if (b.naval) t.sea++; }
    for (const o of lose.owners) if (isPlayer(s, o)) tallyOf(s.players[o]).lost++;
    for (const a of here) if (a.leader && win.owners.includes(a.owner)) promote({ s, m }, a, size >= B.leader.bigFoe ? 2 : 1, true);
  }
  if (b.naval && winner !== 'draw') { const [w, l] = winner === 'att' ? [b.att, b.def] : [b.def, b.att]; if (l.owners.some((o) => isPlayer(s, o))) news(s, 'seaBattle', { a: nameOf(s, w.owners[0]), b: nameOf(s, l.owners.find((o) => isPlayer(s, o))), province: m.byId[prov].name }); }
  recover({ s, m }, prov, b.att); recover({ s, m }, prov, b.def);
  for (const a of here) delete a.startHp;
}
/** โรงหมอรักษาคน อู่เรือกู้เรือ: ฝ่ายที่ยังยืนอยู่ได้กำลังคืนบางส่วน */
function recover({ s, m }: Pick<Sim, 's' | 'm'>, prov: ProvinceId, side: BattleSide) {
  const near = [prov, ...m.adj[prov].map((n) => n.to)].map((id) => s.provinces[id]);
  for (const o of side.owners) {
    const host = isPlayer(s, o) && armiesAt(s, prov).filter((a) => a.owner === o);
    if (!host || !host.length) continue;
    const best = (k: 'clinic' | 'shipyard') => Math.max(0, ...near.filter((p) => p.owner === o).map((p) => level(s, p, k)));
    const land = best('clinic') * B.support.clinic, boats = best('shipyard') * B.support.boatRepair;
    for (const k of Object.keys(side.losses) as UnitKey[]) {
      const isBoat = UNITS[k].cls === 'boat', n = k === 'general' ? 0 : Math.floor((side.losses[k]! * (isBoat ? boats : land)) / side.owners.length + 0.25);
      // คืนเข้ากองที่มีหน่วยนี้อยู่แล้วก่อน และไม่เอาเรือไปปนกับทัพบก
      const to = host.find((a) => a.groups.some((g) => g.key === k)) ?? host.find((a) => (isBoat ? boatsOf(a).length > 0 : !boatsOf(a).length));
      if (n > 0 && to) addGroups(to.groups, mkGroups({ [k]: n }));
    }
  }
}
export function combatTick(sim: Sim) {
  const { s, m, rng } = sim;
  for (const prov of Object.keys(s.battles)) {
    const sides = sidesAt(s, prov), b = s.battles[prov];
    if (!sides || !b) { onProvinceChanged(sim, prov); continue; }
    const before = [tally(sides.att), tally(sides.def)], p = s.provinces[prov];
    const ctx = battleCtx(s, m, prov, sides.def[0].owner);
    const r = fightRound(sides.att.map((a) => fighter(s, m, a, prov)), sides.def.map((a) => fighter(s, m, a, prov)), ctx, b.rounds === 0, rng);
    b.rounds++;
    if (r.water) b.naval = true;
    [[b.att, sides.att, before[0]], [b.def, sides.def, before[1]]].forEach(([side, list, was]) => {
      const now = tally(list as Army[]), w = was as Partial<Record<UnitKey, number>>;
      for (const k of Object.keys(w) as UnitKey[]) if (w[k]! - (now[k] ?? 0)) (side as BattleSide).losses[k] = ((side as BattleSide).losses[k] ?? 0) + w[k]! - (now[k] ?? 0);
    });
    if (r.siege && ctx.wallLevel) {
      p.wallDamage = (p.wallDamage ?? 0) + r.siege;
      while (p.wallDamage >= B.combat.wallHpPerLevel && (p.buildings.walls ?? 0) > 0) { p.wallDamage -= B.combat.wallHpPerLevel; p.buildings.walls!--; }
    }
    for (const [list, foes] of [[sides.att, sides.def], [sides.def, sides.att]]) for (const a of list) {
      if (a.groups.some((g) => g.key !== 'general')) continue;
      if (a.voyage) loot(s, a, foes[0]?.owner);
      removeArmy(s, a.id);
    }
    for (const a of [...sides.att, ...sides.def]) if (s.armies[a.id] && a.stance === 'retreatAt30' && a.startHp && armyHp(a) < a.startHp * B.combat.retreatAt) retreat(sim, a);
    onProvinceChanged(sim, prov);
  }
}
function loot(s: GameState, a: Army, winner?: string) {
  if (!a.voyage || !isPlayer(s, winner)) return;
  for (const k of Object.keys(a.voyage.cargo) as ResourceKey[]) gain(s, s.players[winner], k, a.voyage.cargo[k]! * B.trade.loot);
  s.players[winner].stock.coin += a.voyage.coin * B.trade.loot;
}
function retreat(sim: Sim, a: Army) {
  const { s, m } = sim, d = m.hops(a.at);
  const homes = provincesOf(s, a.owner).filter((p) => p.id !== a.at).sort((x, y) => d[x.id] - d[y.id]).slice(0, 6);
  for (const h of homes) { const r = findPath(s, m, a.id, h.id); if (r.ok) { setCourse(sim, a, r.value.path); return; } }
}

/** ผู้ที่กำลังจะยึดเมืองได้: มีทัพบกอยู่ และไม่มีศัตรูเหลือในเมือง */
function captor(s: GameState, prov: ProvinceId): string | undefined {
  const p = s.provinces[prov], here = armiesAt(s, prov);
  return here.sort((a, b) => a.arrivedAt - b.arrivedAt).find((a) => {
    if (!landCount(a) || a.owner === NEUTRAL || a.owner === p.owner) return false;
    if (a.owner === REBELS ? !p.owner : !canAttackProvince(s, a.owner, p)) return false;
    return !here.some((x) => hostileAt(s, p, a.owner, x.owner));
  })?.owner;
}
export function updateCapture({ s, m }: Sim, prov: ProvinceId) {
  if (m.byId[prov].terrain === 'sea') return;
  const p = s.provinces[prov], by = captor(s, prov);
  if (p.capture?.by === by) return;
  if (p.capture) { cancelEvent(s, p.capture.eventId); delete p.capture; }
  if (!by) return;
  const h = by === REBELS ? B.combat.rebelCaptureHours : p.buildings.palace ? B.combat.capitalCaptureHours : B.combat.captureHours, at = s.time + h * HOUR;
  p.capture = { by, at, eventId: schedule(s, at, 'capture', prov) };
}
export function capture(sim: Sim, prov: ProvinceId, eventId: string) {
  const { s, m } = sim, p = s.provinces[prov];
  if (p.capture?.eventId !== eventId) return;
  const by = p.capture.by, was = p.owner, name = m.byId[prov].name;
  delete p.capture;
  if (captor(s, prov) !== by) return updateCapture(sim, prov);
  damageOnCapture(p);
  if (p.build) { cancelEvent(s, p.build.id); delete p.build; }
  for (const r of p.recruits) cancelEvent(s, r.id);
  p.recruits = []; delete p.vassalOf; delete p.blockade; delete p.disabled; p.wallDamage = 0;
  if (by === REBELS) {
    // กบฏคืนเมืองให้เจ้าของเดิมถ้ายังอยู่ ไม่อย่างนั้นเป็นเมืองอิสระ
    const core = Object.values(s.players).find((x) => x.kingdom === m.byId[prov].coreOf && x.eliminatedAt === undefined && x.id !== was);
    if (core) p.owner = core.id; else delete p.owner;
    p.morale = B.morale.base + 10; delete p.occupiedSince;
    for (const a of armiesAt(s, prov)) if (a.owner === REBELS) a.owner = core?.id ?? NEUTRAL;
    news(s, 'rebelWin', { province: name, a: nameOf(s, was) });
  } else {
    p.owner = by; p.occupiedSince = s.time;
    p.morale = m.byId[prov].coreOf === s.players[by].kingdom ? B.morale.base : B.morale.afterCapture;
    news(s, 'captured', { a: nameOf(s, by), b: nameOf(s, was), province: name });
    notify(s, by, 'cityTaken', { province: name }, prov);
    tallyOf(s.players[by]).taken++;
    if (was && isPlayer(s, was) && !provincesOf(s, was).length) tallyOf(s.players[by]).felled++;
  }
  notify(s, was, 'cityLost', { province: name, enemy: nameOf(s, by) }, prov);
  if (isPlayer(s, was)) { tallyOf(s.players[was]).citiesLost++; onLoss(sim, was, prov); }
  onProvinceChanged(sim, prov);
}
function onLoss({ s, m }: Sim, pid: string, prov: ProvinceId) {
  const pl = s.players[pid], left = provincesOf(s, pid);
  if (!left.length) {
    pl.eliminatedAt = s.time;
    for (const a of Object.values(s.armies)) if (a.owner === pid) removeArmy(s, a.id);
    for (const sp of Object.values(s.spies)) if (sp.owner === pid) delete s.spies[sp.id];
    for (const o of Object.values(s.market)) if (o.player === pid) delete s.market[o.id];
    for (const o of Object.values(s.proposals)) if (o.from === pid || o.to === pid) delete s.proposals[o.id];
    delete pl.researching;
    news(s, 'eliminated', { a: nameOf(s, pid) });
    notify(s, pid, 'eliminated');
  } else if (pl.capital === prov) {
    // เสียเมืองหลวง: ราชสำนักย้ายไปเมืองที่คนมากที่สุด แต่ต้องจ่ายเงินสร้างวังใหม่เอง
    pl.capital = left.sort((a, b) => m.byId[b.id].points - m.byId[a.id].points || b.pop - a.pop)[0].id;
  }
}
/** กองเรือศึกที่จอดในน่านน้ำติดเมืองข้าศึกโดยไม่มีเรือของเจ้าบ้านมาขวาง = ปิดปากน้ำ และป้อมริมน้ำยิงเรือที่ไม่มีใครสู้ */
export function navalHour(sim: Sim) {
  const { s, m } = sim, fleets: Record<ProvinceId, Army[]> = {};
  for (const a of Object.values(s.armies)) {
    if (a.leg || !isPlayer(s, a.owner)) continue;
    const sea = m.byId[a.at].terrain === 'sea', boats = boatsOf(a).length > 0;
    if (sea && !s.battles[a.at] && landCount(a) > carryOf(a.groups)) { drown(a); if (!a.groups.some((g) => g.key !== 'general')) { removeArmy(s, a.id); continue; } }
    if (boats && !a.voyage) (fleets[a.at] ??= []).push(a);
  }
  for (const p of Object.values(s.provinces)) {
    if (!p.owner) { delete p.blockade; continue; }
    if (fleets[p.id] && !s.battles[p.id]) {
      const dmg = fortDamage({ fort: level(s, p, 'riverFort'), wallEffect: getModifier(s, p.owner, 'walls.effect').mult }), foes = fleets[p.id].filter((a) => hostileAt(s, p, p.owner!, a.owner));
      if (dmg && foes.length) {
        shell(foes.map((a) => fighter(s, m, a, p.id)), dmg);
        for (const o of new Set(foes.map((a) => a.owner))) notify(s, p.owner, 'fortFire', { province: m.byId[p.id].name, enemy: nameOf(s, o) }, p.id);
        for (const a of foes) if (!a.groups.some((g) => g.key !== 'general')) removeArmy(s, a.id);
        onProvinceChanged(sim, p.id);
      }
    }
    let by: string | undefined;
    for (const { to, edge } of m.adj[p.id]) {
      if (by || edge.kind !== 'sea' || !fleets[to] || s.battles[to] || fleets[to].some((a) => a.owner === p.owner)) continue;
      by = fleets[to].find((a) => canAttack(s, a.owner, p.owner!) && a.groups.some((g) => UNITS[g.key].cls === 'boat' && UNITS[g.key].gun))?.owner;
    }
    if (by) {
      if (p.blockade !== by) {
        const name = m.byId[p.id].name, worth = (p.buildings.market ?? 0) + (p.buildings.customs ?? 0) + (p.buildings.fishery ?? 0);
        p.blockade = by;
        if (worth) { notify(s, p.owner, 'blockaded', { province: name, enemy: nameOf(s, by) }, p.id); if (m.byId[p.id].points >= 5) news(s, 'blockade', { a: nameOf(s, by), b: nameOf(s, p.owner), province: name }); }
      }
      gain(s, s.players[by], 'coin', (B.naval.raid * (level(s, p, 'market') + level(s, p, 'customs'))) / 24);
    } else if (p.blockade) {
      delete p.blockade;
      if ((p.buildings.market ?? 0) + (p.buildings.customs ?? 0) + (p.buildings.fishery ?? 0)) notify(s, p.owner, 'blockadeEnd', { province: m.byId[p.id].name }, p.id);
    }
  }
}
/** ทัพกบฏและทัพอิสระที่ไม่มีหน้าที่แล้วกลับบ้าน */
export function spawnRebels(sim: Sim, prov: ProvinceId, count: number) {
  const { s, m } = sim;
  const a: Army = { id: newId(s, 'a'), owner: REBELS, groups: mkGroups({ levy: count }), at: prov, path: [], armyMorale: 70, stance: 'aggressive', arrivedAt: s.time };
  s.armies[a.id] = a;
  notify(s, s.provinces[prov].owner, 'rebellion', { province: m.byId[prov].name }, prov);
  news(s, 'rebellion', { province: m.byId[prov].name });
  onProvinceChanged(sim, prov);
}
export const totalAlive = (s: GameState) => alive(s).length;
export const sideNames = (s: GameState, x: BattleSide) => x.owners.map((o) => nameOf(s, o)).join(' ') || th.unknown;
