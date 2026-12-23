import { B, RESOURCE_KEYS, UNITS } from '../balance.ts';
import type { Army, GameState, PlayerId, PlayerState, PlayerView, ProvinceId, Stock } from '../types/index.ts';
import type { MapIndex } from './map.ts';
import { level } from './core.ts';
import { sharesVision } from './diplomacy.ts';
import { unitCount } from './power.ts';

/** จังหวัดที่เห็นเต็ม ที่เหลือทั้งหมดคือเห็นบางส่วน (เจ้าของและภูมิประเทศ) */
export function visibleSet(s: GameState, m: MapIndex, pid: PlayerId): { full: Set<ProvinceId>; near: Set<ProvinceId> } {
  const full = new Set<ProvinceId>(), near = new Set<ProvinceId>();
  const add = (from: ProvinceId, r: number, set: Set<ProvinceId>) => {
    let ring = [from]; set.add(from);
    const seen = new Set(ring);
    for (let i = 0; i < r; i++) { const nx: string[] = []; for (const x of ring) for (const n of m.adj[x]) if (!seen.has(n.to)) { seen.add(n.to); set.add(n.to); nx.push(n.to); } ring = nx; }
  };
  const friends = new Set(Object.keys(s.players).filter((o) => sharesVision(s, pid, o)));
  for (const p of Object.values(s.provinces)) {
    if (p.owner && friends.has(p.owner)) { add(p.id, 1 + level(s, p, 'outpost'), full); add(p.id, 1, near); }
    else if (p.vassalOf === pid) add(p.id, 1, full);
  }
  for (const a of Object.values(s.armies)) if (friends.has(a.owner)) {
    add(a.at, a.groups.some((g) => UNITS[g.key].cls === 'cavalry') ? B.fog.cavalrySight : B.fog.armySight, full); add(a.at, 1, near);
  }
  for (const e of Object.values(s.effects)) if (e.kind === 'scout' && e.playerId && friends.has(e.playerId) && e.until > s.time && e.provinceId) { add(e.provinceId, e.value, full); add(e.provinceId, e.value, near); }
  for (const x of Object.values(s.spies)) if (x.owner === pid && !x.travel) full.add(x.location);
  return { full, near };
}
const zero = Object.fromEntries(RESOURCE_KEYS.map((k) => [k, 0])) as Stock;
const publicPlayer = (p: PlayerState): PlayerState => ({
  id: p.id, name: p.name, kingdom: p.kingdom, control: p.control, difficulty: p.difficulty, capital: p.capital, stock: zero, manpower: 0, deficitHours: {}, research: [], points: p.points, lastSeen: 0, trust: {},
  ...(p.eliminatedAt !== undefined ? { eliminatedAt: p.eliminatedAt } : {}), ...(p.coalition ? { coalition: p.coalition } : {}),
});
const pick = <T>(o: Record<string, T>, f: (x: T) => boolean) => { const r: Record<string, T> = {}; for (const k in o) if (f(o[k])) r[k] = o[k]; return r; };

/** ข้อมูลชุดเดียวที่ส่งออกจากเซิร์ฟเวอร์ได้ ห้ามส่ง GameState ตรง ๆ */
export function viewFor(s: GameState, m: MapIndex, pid: PlayerId): PlayerView {
  const { full, near } = visibleSet(s, m, pid), provinces: PlayerView['provinces'] = {}, armies: PlayerView['armies'] = {};
  for (const p of Object.values(s.provinces)) {
    if (p.owner === pid) provinces[p.id] = p;
    else if (full.has(p.id)) provinces[p.id] = { id: p.id, morale: p.morale, pop: p.pop, buildings: p.buildings, recruits: [], ...(p.owner ? { owner: p.owner } : {}), ...(p.vassalOf ? { vassalOf: p.vassalOf } : {}), ...(p.capture ? { capture: p.capture } : {}), ...(p.blockade ? { blockade: p.blockade } : {}), ...(p.occupiedSince !== undefined ? { occupiedSince: p.occupiedSince } : {}) };
    else provinces[p.id] = { id: p.id, morale: 50, pop: 0, buildings: {}, recruits: [], hidden: true, ...(p.owner ? { owner: p.owner } : {}), ...(p.vassalOf ? { vassalOf: p.vassalOf } : {}) };
  }
  for (const a of Object.values(s.armies)) {
    if (a.owner === pid) { armies[a.id] = a; continue; }
    const seen = a.leg ? full.has(a.leg.to) || full.has(a.leg.from) : full.has(a.at);
    if (!seen) continue;
    const clear = near.has(a.at) || (a.leg && near.has(a.leg.to)) || sharesVision(s, pid, a.owner), n = unitCount(a);
    const base: Army = { id: a.id, owner: a.owner, at: a.at, ...(a.leg ? { leg: a.leg } : {}), path: [], armyMorale: a.armyMorale, stance: 'defensive', arrivedAt: a.arrivedAt, groups: a.groups, ...(a.leader ? { leader: a.leader } : {}) };
    armies[a.id] = clear ? base : { ...base, leader: undefined, groups: [], armyMorale: 80, approx: n <= B.fog.approx[0] ? 'small' : n <= B.fog.approx[1] ? 'medium' : 'large' };
  }
  const me = s.players[pid], players: PlayerView['players'] = {};
  for (const p of Object.values(s.players)) players[p.id] = p.id === pid ? p : publicPlayer(p);
  return {
    me: pid, visible: [...full], mapId: s.mapId, time: s.time, rng: 0, nextId: 0, startedDifficulty: s.startedDifficulty, ...(s.pace && { pace: s.pace }), players, provinces, armies, events: [],
    relations: s.relations, proposals: pick(s.proposals, (p) => p.to === pid || p.from === pid), coalitions: s.coalitions, market: s.market, trades: s.trades, ports: s.ports,
    spies: pick(s.spies, (x) => x.owner === pid),
    effects: pick(s.effects, (e) => (e.kind === 'scout' ? e.playerId === pid : e.playerId === pid || (!!e.provinceId && s.provinces[e.provinceId].owner === pid))),
    battles: pick(s.battles, (b) => full.has(b.provinceId)),
    reports: s.reports.filter((r) => r.att.owners.includes(pid) || r.def.owners.includes(pid)).slice(-40),
    notifications: s.notifications.filter((n) => n.playerId === pid), news: s.news.slice(-14), pendingNews: [],
    chat: s.chat.filter((c) => c.to === 'all' || c.from === pid || c.to === pid || (c.to === 'coalition' && !!me.coalition && s.players[c.from]?.coalition === me.coalition)).slice(-100),
    ...(s.result ? { result: s.result } : {}), ...(s.tale ? { tale: { ...s.tale, waves: [], fired: [] } } : {}),
  };
}

export type ViewDelta = Record<string, unknown>;
const TABLES = ['players', 'provinces', 'armies', 'relations', 'proposals', 'coalitions', 'market', 'spies', 'effects', 'battles'] as const;
/** ส่งเฉพาะส่วนที่เปลี่ยน ตารางเทียบทีละแถว ที่เหลือเทียบทั้งก้อน */
export function diffView(prev: PlayerView, next: PlayerView): ViewDelta {
  const d: ViewDelta = {};
  for (const k of new Set([...Object.keys(next), ...Object.keys(prev)]) as Set<keyof PlayerView>) {
    if ((TABLES as readonly string[]).includes(k)) {
      const a = prev[k] as Record<string, unknown>, b = next[k] as Record<string, unknown>, t: Record<string, unknown> = {};
      for (const id in b) if (JSON.stringify(a[id]) !== JSON.stringify(b[id])) t[id] = b[id];
      for (const id in a) if (!(id in b)) t[id] = null;
      if (Object.keys(t).length) d[k] = t;
    } else if (JSON.stringify(prev[k]) !== JSON.stringify(next[k])) d[k] = next[k] ?? null;
  }
  return d;
}
export function applyDelta(v: PlayerView, d: ViewDelta): PlayerView {
  const out = { ...v } as Record<string, unknown>;
  for (const k in d) {
    if ((TABLES as readonly string[]).includes(k)) {
      const t = { ...(out[k] as Record<string, unknown>) }, x = d[k] as Record<string, unknown>;
      for (const id in x) if (x[id] === null) delete t[id]; else t[id] = x[id];
      out[k] = t;
    } else if (d[k] === null) delete out[k]; else out[k] = d[k];
  }
  return out as PlayerView;
}
