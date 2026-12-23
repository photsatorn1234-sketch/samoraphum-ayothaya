import { B, BUILDINGS, RESOURCE_KEYS, UNITS } from '../balance.ts';
import { th } from '../i18n/th.ts';
import { toGameDay } from '../time.ts';
import type { ArmyId, BuildingKey, GameState, PlayerId, ProvinceState, ResourceKey, Stock, UnitKey } from '../types/index.ts';
import { leaderLost, leaderUpkeep } from './leaders.ts';
import type { MapIndex } from './map.ts';
import { armiesOf, gain, getModifier, isCaptured, level, notify, provincesOf, stockCap, type Sim } from './core.ts';
import { seasonMod } from './seasons.ts';

const zero = (): Stock => ({ rice: 0, timber: 0, iron: 0, elephant: 0, gunpowder: 0, forestGoods: 0, coin: 0 });
const E = B.economy;

/** ผลผลิตต่อวันของจังหวัดหนึ่ง (ก่อนหักค่าบำรุง) */
export function provinceOutput(s: GameState, m: MapIndex, p: ProvinceState, day = toGameDay(s.time)): Stock {
  const def = m.byId[p.id], out = zero();
  if (def.terrain === 'sea' || p.hidden) return out;
  const occupied = isCaptured(m, s, p) ? E.occupiedOutput + getModifier(s, p.owner, 'occupied.output').add : 1;
  const base = (E.moraleFloor + (1 - E.moraleFloor) * (p.morale / 100)) * occupied;
  const mul = (k: ResourceKey) => getModifier(s, p.owner, `production.${k}`).mult;
  def.resources.forEach((k, i) => {
    let v = (i === 0 ? E.basePrimary : E.baseSecondary) * base * mul(k);
    if (k === 'rice') v *= seasonMod('production.rice', def, day) * (1 + E.dikeRice * level(s, p, 'dike'));
    if (k === 'iron') v *= 1 + E.smithyIron * level(s, p, 'smithy') + E.mineIron * level(s, p, 'ironMine');
    if (k === 'timber') v *= 1 + E.sawmillTimber * level(s, p, 'sawmill');
    out[k] += v;
  });
  out.coin += E.baseTax * base * mul('coin') * (1 + E.marketCoin * level(s, p, 'market'));
  if (!p.blockade) { out.rice += E.fisheryRice * base * level(s, p, 'fishery'); out.coin += E.customsCoin * base * mul('coin') * level(s, p, 'customs'); }
  out.gunpowder += E.powder[level(s, p, 'powderWorks')];
  const kraal = level(s, p, 'kraal');
  if (kraal) out.elephant += (1 / E.kraalDays[kraal]) * mul('elephant');
  return out;
}

export type Income = { income: Stock; upkeep: Stock; tribute: Stock; net: Stock; manpower: number };
/** รายรับ รายจ่าย สุทธิต่อวัน แยกทรัพยากร — ใช้ทั้งในกฎและ UI */
export function computeDailyIncome(s: GameState, m: MapIndex, pid: PlayerId): Income {
  const income = zero(), upkeep = zero(), tribute = zero(), net = zero();
  let manpower = 0;
  for (const p of Object.values(s.provinces)) {
    if (p.owner === pid) {
      const o = provinceOutput(s, m, p);
      for (const k of RESOURCE_KEYS) income[k] += o[k];
      for (const b of Object.keys(p.buildings) as BuildingKey[]) if ((p.buildings[b] ?? 0) > 0 && !p.disabled?.includes(b))
        for (const k of Object.keys(BUILDINGS[b].upkeep) as ResourceKey[]) upkeep[k] += BUILDINGS[b].upkeep[k]!;
      manpower += p.pop * E.manpowerRate * (p.morale / 100) * (1 + E.barracksManpower * level(s, p, 'barracks'));
    } else if (!p.owner && p.vassalOf === pid && !p.hidden) {
      const o = provinceOutput(s, m, p);
      for (const k of RESOURCE_KEYS) tribute[k] += o[k] * B.diplomacy.tribute;
    }
  }
  for (const a of armiesOf(s, pid)) for (const g of a.groups) for (const k of Object.keys(UNITS[g.key].upkeep) as ResourceKey[]) upkeep[k] += UNITS[g.key].upkeep[k]! * g.count * (k === 'rice' ? leaderUpkeep(a) : 1);
  for (const sp of Object.values(s.spies)) if (sp.owner === pid) upkeep.coin += B.spy.wage;
  for (const r of Object.values(s.relations)) if (r.status === 'vassal' && r.suzerain && (r.a === pid || r.b === pid)) {
    const vassal = r.suzerain === r.a ? r.b : r.a;
    if (vassal === pid) for (const k of RESOURCE_KEYS) tribute[k] -= income[k] * (r.tributeRate ?? B.diplomacy.tribute);
  }
  for (const k of RESOURCE_KEYS) net[k] = income[k] + tribute[k] - upkeep[k];
  return { income, upkeep, tribute, net, manpower: manpower * getModifier(s, pid, 'manpower').mult };
}

/** โอนบรรณาการระหว่างผู้เล่นเป็นรายชั่วโมงให้ตรงกับตัวเลขสุทธิที่แสดง */
export function applyHourlyEconomy(sim: Sim) {
  const { s, m } = sim;
  const lost: ArmyId[] = [];
  const paidTribute: { to: PlayerId; amount: Stock }[] = [];
  for (const pl of Object.values(s.players)) {
    if (pl.eliminatedAt !== undefined) continue;
    const inc = computeDailyIncome(s, m, pl.id), cap = stockCap(s, pl.id);
    for (const r of Object.values(s.relations)) if (r.status === 'vassal' && r.suzerain && r.suzerain !== pl.id && (r.a === pl.id || r.b === pl.id)) {
      const amount = zero();
      for (const k of RESOURCE_KEYS) amount[k] = (inc.income[k] * (r.tributeRate ?? B.diplomacy.tribute)) / 24;
      paidTribute.push({ to: r.suzerain, amount });
    }
    for (const k of RESOURCE_KEYS) {
      let v = pl.stock[k] + inc.net[k] / 24;
      if (v > cap[k]) v = Math.max(cap[k], Math.min(v, pl.stock[k]));
      if (v < 0) {
        v = 0;
        if (E.resourceCanDeficit.includes(k)) {
          if (!pl.deficitHours[k]) notify(s, pl.id, 'shortage', { resource: th.resource[k] });
          pl.deficitHours[k] = (pl.deficitHours[k] ?? 0) + 1;
        }
      } else if (v > 0) delete pl.deficitHours[k];
      pl.stock[k] = v;
    }
    pl.manpower = Math.min(E.manpowerCap, pl.manpower + inc.manpower / 24);
    if (pl.deficitHours.rice) for (const a of armiesOf(s, pl.id)) {
      for (const g of a.groups) if (UNITS[g.key].upkeep.rice) hurt(g, E.starvationHp);
      a.armyMorale = Math.max(0, a.armyMorale - B.army.starveMoralePerDay / 24);
      if (!prune(a.groups)) lost.push(a.id);
    }
    if ((pl.deficitHours.coin ?? 0) >= 24) for (const a of armiesOf(s, pl.id)) {
      const n = a.groups.length;
      a.groups = a.groups.filter((g) => g.key !== 'mercenary');
      if (a.groups.length < n) notify(s, pl.id, 'mercLeft');
      if (!prune(a.groups)) lost.push(a.id);
    }
  }
  for (const t of paidTribute) if (s.players[t.to]) for (const k of RESOURCE_KEYS) gain(s, s.players[t.to], k, t.amount[k]);
  for (const id of lost) { leaderLost(s, s.armies[id]); delete s.armies[id]; }
}
export const hurt = (g: { key: keyof typeof UNITS; count: number; hpPool: number }, frac: number) => {
  g.hpPool *= 1 - frac;
  if (UNITS[g.key].hp > 0) g.count = Math.ceil(g.hpPool / UNITS[g.key].hp - 1e-9);
};
/** ตัดกลุ่มที่หมดแล้วออก คืน false ถ้าเหลือแต่แม่ทัพหรือไม่เหลือใคร */
export const prune = (groups: { key: keyof typeof UNITS; count: number }[]) => {
  for (let i = groups.length - 1; i >= 0; i--) if (groups[i].count <= 0) groups.splice(i, 1);
  return groups.some((g) => g.key !== 'general');
};
export const ownsAny = (s: GameState, pid: PlayerId) => provincesOf(s, pid).length > 0;

/** ที่มาหรือที่ไปหนึ่งรายการของทรัพยากร n คือจำนวนเมือง หน่วยทหาร หรือคน */
export type LedgerLine = { kind: 'land' | 'building' | 'tribute' | 'unit' | 'care' | 'spy'; key?: BuildingKey | UnitKey; n: number; amount: number };
/** แจกแจงรายวันของทรัพยากรหนึ่ง ผลรวม gain ลบ use ต้องเท่ากับ computeDailyIncome เสมอ */
export function dailyLedger(s: GameState, m: MapIndex, pid: PlayerId, k: ResourceKey | 'manpower'): { gain: LedgerLine[]; use: LedgerLine[] } {
  const gain = new Map<string, LedgerLine>(), use = new Map<string, LedgerLine>();
  const put = (to: Map<string, LedgerLine>, kind: LedgerLine['kind'], amount: number, n = 1, key?: LedgerLine['key']) => {
    if (Math.abs(amount) < 1e-9) return;
    const id = `${kind}:${key ?? ''}`, l = to.get(id) ?? { kind, key, n: 0, amount: 0 };
    l.n += n; l.amount += amount; to.set(id, l);
  };
  const own = provincesOf(s, pid), inc = computeDailyIncome(s, m, pid);
  // โบนัสของสิ่งก่อสร้างแต่ละชนิดบวกกันตรง ๆ จึงหาส่วนของมันได้จากผลต่างเมื่อมีกับไม่มี
  const split = (p: ProvinceState, f: (x: ProvinceState) => number) => {
    const bare = f({ ...p, buildings: {} });
    put(gain, 'land', bare);
    for (const b of Object.keys(p.buildings) as BuildingKey[]) if (p.buildings[b]) put(gain, 'building', f({ ...p, buildings: { [b]: p.buildings[b] } }) - bare, 1, b);
  };
  if (k === 'manpower') {
    const mult = getModifier(s, pid, 'manpower').mult;
    for (const p of own) split(p, (x) => x.pop * E.manpowerRate * (x.morale / 100) * (1 + E.barracksManpower * level(s, x, 'barracks')) * mult);
  } else {
    for (const p of own) {
      split(p, (x) => provinceOutput(s, m, x)[k]);
      for (const b of Object.keys(p.buildings) as BuildingKey[]) if ((p.buildings[b] ?? 0) > 0 && !p.disabled?.includes(b)) put(use, 'care', BUILDINGS[b].upkeep[k] ?? 0);
    }
    for (const a of armiesOf(s, pid)) for (const g of a.groups) put(use, 'unit', (UNITS[g.key].upkeep[k] ?? 0) * g.count * (k === 'rice' ? leaderUpkeep(a) : 1), g.count, g.key);
    if (k === 'coin') for (const sp of Object.values(s.spies)) if (sp.owner === pid) put(use, 'spy', B.spy.wage);
    put(inc.tribute[k] > 0 ? gain : use, 'tribute', Math.abs(inc.tribute[k]));
  }
  const sorted = (x: Map<string, LedgerLine>) => [...x.values()].sort((a, b) => b.amount - a.amount);
  return { gain: sorted(gain), use: sorted(use) };
}
