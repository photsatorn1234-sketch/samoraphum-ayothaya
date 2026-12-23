import { B, PORTS, UNITS } from '../balance.ts';
import { th } from '../i18n/th.ts';
import { DAY } from '../time.ts';
import type { Army, Cost, GameState, MarketOrder, PlayerId, PortId, ResourceKey } from '../types/index.ts';
import type { MapIndex } from './map.ts';
import { fail, gain, getModifier, level, newId, notify, ok, type Result, type Sim } from './core.ts';
import { canTrade } from './diplomacy.ts';
import { findPath, setCourse } from './movement.ts';

const T = B.trade;
export function placeOrder(sim: Sim, pid: PlayerId, side: 'buy' | 'sell', resource: ResourceKey, qty: number, pricePerUnit: number): Result {
  const { s } = sim, p = s.players[pid];
  if (resource === 'coin' || !Number.isInteger(qty) || qty < 1 || !(pricePerUnit > 0) || pricePerUnit > 1000) return fail(th.err.invalid);
  if (Object.values(s.market).filter((o) => o.player === pid).length >= T.maxOrders) return fail(th.err.tooMany);
  if (side === 'sell') { if (p.stock[resource] < qty) return fail(th.err.cost); p.stock[resource] -= qty; }
  else { if (p.stock.coin < qty * pricePerUnit) return fail(th.err.cost); p.stock.coin -= qty * pricePerUnit; }
  const id = newId(s, 'm');
  s.market[id] = { id, player: pid, side, resource, qty, pricePerUnit, createdAt: s.time };
  matchOrders(sim, resource);
  return ok;
}
const refund = (s: GameState, o: MarketOrder) => {
  const p = s.players[o.player];
  // คืนของที่กันไว้เต็มจำนวน ไม่ตัดตามความจุคลัง
  if (o.side === 'sell') p.stock[o.resource] += o.qty; else p.stock.coin += o.qty * o.pricePerUnit;
  delete s.market[o.id];
};
export function cancelOrder({ s }: Sim, pid: PlayerId, id: string): Result {
  const o = s.market[id];
  if (o?.player !== pid) return fail(th.err.invalid);
  refund(s, o);
  return ok;
}
const age = (a: MarketOrder, b: MarketOrder) => a.createdAt - b.createdAt || parseInt(a.id.slice(1), 36) - parseInt(b.id.slice(1), 36);
/** ราคาดีที่สุดก่อน เวลาก่อนก่อน ซื้อขายที่ราคาของคำสั่งที่ตั้งไว้ก่อน */
export function matchOrders({ s }: Sim, resource: ResourceKey) {
  for (;;) {
    const list = Object.values(s.market).filter((o) => o.resource === resource);
    const sells = list.filter((o) => o.side === 'sell').sort((a, b) => a.pricePerUnit - b.pricePerUnit || age(a, b));
    const buys = list.filter((o) => o.side === 'buy').sort((a, b) => b.pricePerUnit - a.pricePerUnit || age(a, b));
    let pair: [MarketOrder, MarketOrder] | undefined;
    for (const b of buys) { const x = sells.find((q) => q.pricePerUnit <= b.pricePerUnit && canTrade(s, b.player, q.player)); if (x) { pair = [b, x]; break; } }
    if (!pair) return;
    const [b, x] = pair, qty = Math.min(b.qty, x.qty), price = age(b, x) < 0 ? b.pricePerUnit : x.pricePerUnit;
    s.players[b.player].stock[resource] += qty;
    s.players[b.player].stock.coin += qty * (b.pricePerUnit - price);
    s.players[x.player].stock.coin += qty * price * (1 - T.fee);
    b.qty -= qty; x.qty -= qty;
    s.trades.push({ at: s.time, resource, qty, price });
    if (s.trades.length > 300) s.trades.shift();
    for (const [o, side] of [[b, 'ซื้อ'], [x, 'ขาย']] as const) {
      notify(s, o.player, 'marketTrade', { side, resource: th.resource[resource], qty, price: +price.toFixed(1) });
      if (!o.qty) delete s.market[o.id];
    }
  }
}
export function averagePrice(s: GameState, r: ResourceKey, window = DAY): number | undefined {
  const t = s.trades.filter((x) => x.resource === r && x.at > s.time - window), q = t.reduce((n, x) => n + x.qty, 0);
  return q ? t.reduce((n, x) => n + x.qty * x.price, 0) / q : undefined;
}

/** ราคาต่อหน่วยที่ท่าค้าต่างแดน qty > 0 = เราซื้อ, qty < 0 = เราขาย (คิดราคาเฉลี่ยตลอดล็อต) */
export function quoteForeign(s: GameState, pid: PlayerId, port: PortId, r: ResourceKey, qty: number): number | undefined {
  const base = qty > 0 ? PORTS[port].sells[r] : PORTS[port].buys[r];
  if (!base) return undefined;
  const d = (s.ports[port][r] ?? 0) + qty / 2, k = getModifier(s, pid, 'foreign.price').mult;
  return base * (1 + T.demandSwing * Math.tanh(d / T.demandScale)) * (qty > 0 ? 1 / k : k);
}
const total = (c: Cost) => (Object.values(c) as number[]).reduce((a, b) => a + b, 0);
export const cargoCap = (a: Army) => (a.groups.find((g) => g.key === 'junk')?.count ?? 0) * T.cargoPerJunk;
/** พ่อค้าต่างชาติแวะเมืองชายทะเลที่มีท่าค้า หรือเมืองริมน้ำที่มีขนอน */
export const hasPort = (s: GameState, m: MapIndex, id: string) => !s.provinces[id].blockade && (level(s, s.provinces[id], 'customs') > 0 || (level(s, s.provinces[id], 'market') > 0 && m.adj[id].some((n) => n.edge.kind === 'sea')));

export function sendTradeVoyage(sim: Sim, pid: PlayerId, armyId: string, portId: PortId, cargo: Cost, buy: Cost): Result {
  const { s, m } = sim, a = s.armies[armyId], p = s.players[pid];
  if (a?.owner !== pid) return fail(th.err.notYourArmy);
  if (a.leg || a.voyage) return fail(th.err.moving);
  if (!cargoCap(a) || a.groups.some((g) => UNITS[g.key].cls !== 'boat')) return fail(th.err.needJunk);
  if (s.provinces[a.at].owner !== pid || !hasPort(s, m, a.at)) return fail(s.provinces[a.at].blockade ? th.err.blockaded : th.err.needPort);
  if (total(cargo) > cargoCap(a) || total(buy) > cargoCap(a)) return fail(th.err.cargo);
  for (const k of Object.keys(cargo) as ResourceKey[]) if (!PORTS[portId].buys[k] || cargo[k]! < 0 || p.stock[k] < cargo[k]!) return fail(th.err.cost);
  for (const k of Object.keys(buy) as ResourceKey[]) if (!PORTS[portId].sells[k] || buy[k]! < 0) return fail(th.err.invalid);
  if (!total(cargo) && !total(buy)) return fail(th.err.nothing);
  const need = (Object.keys(buy) as ResourceKey[]).reduce((n, k) => n + buy[k]! * (quoteForeign(s, pid, portId, k, buy[k]!) ?? 0) * 1.1, 0);
  const sale = (Object.keys(cargo) as ResourceKey[]).reduce((n, k) => n + cargo[k]! * (quoteForeign(s, pid, portId, k, -cargo[k]!) ?? 0), 0);
  const coin = Math.max(0, Math.ceil(need - sale));
  if (p.stock.coin < coin) return fail(th.err.cost);
  const r = findPath(s, m, armyId, m.def.foreignPorts.find((f) => f.id === portId)!.seaProvinceId);
  if (!r.ok) return r;
  for (const k of Object.keys(cargo) as ResourceKey[]) p.stock[k] -= cargo[k]!;
  p.stock.coin -= coin;
  a.voyage = { portId, home: a.at, phase: 'out', cargo: { ...cargo }, buy: { ...buy }, coin };
  setCourse(sim, a, r.value.path);
  return ok;
}
/** เรือถึงจุดหมาย: ค้าขายแล้วกลับ หรือขนของขึ้นฝั่ง */
export function voyageArrived(sim: Sim, a: Army) {
  const { s, m } = sim, v = a.voyage;
  if (!v || a.leg || !isAlive(s, a.owner)) return;
  const port = m.def.foreignPorts.find((f) => f.id === v.portId)!;
  if (v.phase === 'out' && a.at === port.seaProvinceId) {
    const book = s.ports[v.portId];
    let earned = 0;
    for (const k of Object.keys(v.cargo) as ResourceKey[]) { const q = v.cargo[k]!; earned += q * (quoteForeign(s, a.owner, v.portId, k, -q) ?? 0); book[k] = (book[k] ?? 0) - q; }
    v.coin += earned; v.cargo = {};
    for (const k of Object.keys(v.buy) as ResourceKey[]) {
      const price = quoteForeign(s, a.owner, v.portId, k, v.buy[k]!) ?? Infinity, q = Math.min(v.buy[k]!, Math.floor(v.coin / price));
      if (q > 0) { v.coin -= q * price; v.cargo[k] = q; book[k] = (book[k] ?? 0) + q; }
    }
    v.phase = 'back';
    notify(s, a.owner, 'voyageTraded', { port: port.name, coin: Math.round(earned) }, a.at);
    const r = findPath(s, m, a.id, v.home);
    if (r.ok) setCourse(sim, a, r.value.path); else delete a.voyage;
  } else if (s.provinces[a.at].owner === a.owner) {
    for (const k of Object.keys(v.cargo) as ResourceKey[]) gain(s, s.players[a.owner], k, v.cargo[k]!);
    gain(s, s.players[a.owner], 'coin', v.coin);
    delete a.voyage;
    notify(s, a.owner, 'voyageHome', { province: m.byId[a.at].name }, a.at);
  } else if (!a.path.length && !s.battles[a.at]) {
    // ถูกขัดกลางทาง หรือบ้านเปลี่ยนมือ: เดินทางต่อหรือปลดภารกิจ
    const r = findPath(s, m, a.id, v.phase === 'out' ? port.seaProvinceId : v.home);
    if (r.ok) setCourse(sim, a, r.value.path); else delete a.voyage;
  }
}
const isAlive = (s: GameState, id: string) => !!s.players[id] && s.players[id].eliminatedAt === undefined;
export function dailyTrade(sim: Sim) {
  const { s } = sim;
  for (const p of Object.values(s.ports)) for (const k of Object.keys(p) as ResourceKey[]) p[k] = p[k]! * (1 - T.demandDecay);
  for (const o of Object.values(s.market)) if (s.time - o.createdAt >= T.orderDays * DAY) refund(s, o);
  for (const a of Object.values(s.armies)) if (a.voyage && !a.leg) voyageArrived(sim, a);
}

/** พ่อค้าต่างชาติที่แวะท่าค้าระดับ 1: ไม่ต้องใช้เรือสำเภา แต่ราคาแย่กว่าไปค้าเองที่ท่าต่างแดน qty > 0 = ซื้อ, qty < 0 = ขาย */
export function quoteAtPort(s: GameState, pid: PlayerId, r: ResourceKey, qty: number): { port: PortId; price: number } | undefined {
  const sell = qty < 0;
  if (r === 'rice' && !sell) return { port: 'malacca', price: PORTS.malacca.buys.rice! * T.visitBuy };
  return (Object.keys(PORTS) as PortId[]).map((port) => ({ port, price: (quoteForeign(s, pid, port, r, qty) ?? NaN) * (sell ? T.visitSell : T.visitBuy) }))
    .filter((x) => !Number.isNaN(x.price)).sort((a, b) => (sell ? b.price - a.price : a.price - b.price))[0];
}
export function portTrade({ s, m }: Sim, pid: PlayerId, provinceId: string, r: ResourceKey, qty: number): Result {
  const p = s.players[pid];
  if (s.provinces[provinceId]?.owner !== pid) return fail(th.err.notYours);
  if (!hasPort(s, m, provinceId)) return fail(s.provinces[provinceId].blockade ? th.err.blockaded : th.err.needPort);
  const q = quoteAtPort(s, pid, r, qty);
  if (!q || !qty || Math.abs(qty) > T.visitMax) return fail(th.err.invalid);
  if (qty < 0 ? p.stock[r] < -qty : p.stock.coin < qty * q.price) return fail(th.err.cost);
  if (qty < 0) { p.stock[r] += qty; gain(s, p, 'coin', -qty * q.price); } else { p.stock.coin -= qty * q.price; gain(s, p, r, qty); }
  s.ports[q.port][r] = (s.ports[q.port][r] ?? 0) + qty;
  return ok;
}
