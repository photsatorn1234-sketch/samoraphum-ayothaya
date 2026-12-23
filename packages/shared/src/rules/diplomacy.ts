import { B } from '../balance.ts';
import { th } from '../i18n/th.ts';
import { DAY } from '../time.ts';
import {
  NEUTRAL, REBELS, type Cost, type GameState, type PlayerId, type Proposal, type ProposalKind, type ProvinceState, type Relation, type RelationRecord, type ResourceKey,
} from '../types/index.ts';
import type { MapIndex } from './map.ts';
import { addEffect, alive, armiesAt, canPay, fail, gain, getModifier, hasFeature, isPlayer, nameOf, newId, news, notify, ok, pay, provincesOf, type Result, type Sim } from './core.ts';
import { armyPower } from './power.ts';

const D = B.diplomacy;
const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const getRelation = (s: GameState, a: PlayerId, b: PlayerId): RelationRecord =>
  s.relations[key(a, b)] ?? { a: a < b ? a : b, b: a < b ? b : a, status: 'peace', since: 0 };
export const status = (s: GameState, a: PlayerId, b: PlayerId) => getRelation(s, a, b).status;
export const sameCoalition = (s: GameState, a: PlayerId, b: PlayerId) => !!s.players[a]?.coalition && s.players[a].coalition === s.players[b]?.coalition;
export const canAttack = (s: GameState, a: PlayerId, b: PlayerId) => a !== b && status(s, a, b) === 'war';
export const canPass = (s: GameState, a: PlayerId, b: PlayerId) => a === b || ['war', 'passage', 'sharedIntel', 'vassal'].includes(status(s, a, b)) || sameCoalition(s, a, b);
export const canTrade = (s: GameState, a: PlayerId, b: PlayerId) => a !== b && !['war', 'embargo'].includes(status(s, a, b));
export const sharesVision = (s: GameState, a: PlayerId, b: PlayerId) => a === b || status(s, a, b) === 'sharedIntel' || sameCoalition(s, a, b);
export const warsOf = (s: GameState, pid: PlayerId) => alive(s).filter((p) => p.id !== pid && status(s, pid, p.id) === 'war');

/** ฝ่ายใดเป็นศัตรูกันในจังหวัดนี้ (รวมเมืองอิสระและกบฏ) */
export function hostileAt(s: GameState, prov: ProvinceState, x: string, y: string): boolean {
  if (x === y) return false;
  if (x === REBELS || y === REBELS) return x !== NEUTRAL && y !== NEUTRAL;
  if (x === NEUTRAL || y === NEUTRAL) {
    const pl = x === NEUTRAL ? y : x;
    return !prov.vassalOf || (prov.vassalOf !== pl && canAttack(s, pl, prov.vassalOf));
  }
  return canAttack(s, x, y);
}
export const canAttackProvince = (s: GameState, pid: PlayerId, p: ProvinceState) =>
  p.owner ? canAttack(s, pid, p.owner) : !p.vassalOf || (p.vassalOf !== pid && canAttack(s, pid, p.vassalOf));

export function setRelation(s: GameState, a: PlayerId, b: PlayerId, st: Relation, more: Partial<RelationRecord> = {}) {
  s.relations[key(a, b)] = { a: a < b ? a : b, b: a < b ? b : a, status: st, since: s.time, ...more };
}
const treaty = (s: GameState, a: PlayerId, b: PlayerId, st: Relation) => {
  news(s, 'treaty', { a: nameOf(s, a), b: nameOf(s, b), relation: th.relation[st] });
  for (const [x, y] of [[a, b], [b, a]]) notify(s, x, 'relationChanged', { player: nameOf(s, y), relation: th.relation[st] });
};

/** สิ่งที่ทำได้ฝ่ายเดียว: ประกาศสงคราม ห้ามค้า กลับเป็นปกติ และประกาศแข็งเมือง */
export function declareRelation({ s }: Sim, a: PlayerId, b: PlayerId, want: 'war' | 'embargo' | 'peace'): Result {
  if (a === b || !isPlayer(s, b) || s.players[b].eliminatedAt !== undefined) return fail(th.err.invalid);
  const r = getRelation(s, a, b);
  if (r.status === want) return fail(th.err.done);
  if (want === 'war') {
    if (sameCoalition(s, a, b)) leaveCoalition({ s }, a);
    const rebelling = r.status === 'vassal' && r.suzerain === b;
    const betray = !rebelling && ['passage', 'sharedIntel', 'vassal', 'truce'].includes(r.status);
    setRelation(s, a, b, 'war');
    if (rebelling) {
      addEffect(s, { kind: 'freedom', playerId: a, value: D.freedomMorale, until: s.time + D.freedomDays * DAY });
      news(s, 'freedom', { a: nameOf(s, a), b: nameOf(s, b) });
    } else if (betray) {
      addEffect(s, { kind: 'betrayal', playerId: a, value: -D.betrayalMorale, until: s.time + D.betrayalDays * DAY });
      news(s, 'betrayal', { a: nameOf(s, a), b: nameOf(s, b) });
      for (const p of alive(s)) if (p.id !== a) p.trust[a] = Math.max(0, (p.trust[a] ?? 60) - 30);
    } else news(s, 'war', { a: nameOf(s, a), b: nameOf(s, b) });
    s.players[b].trust[a] = Math.max(0, (s.players[b].trust[a] ?? 60) - 20);
    notify(s, b, 'warDeclared', { player: nameOf(s, a) });
    return ok;
  }
  if (r.status === 'war' || r.status === 'truce' || r.status === 'vassal') return fail(th.err.relation);
  setRelation(s, a, b, want);
  treaty(s, a, b, want);
  return ok;
}

export function propose({ s, m }: Sim, from: PlayerId, to: PlayerId, kind: ProposalKind, terms: Proposal['terms'] = {}): Result {
  if (from === to || !isPlayer(s, to) || s.players[to].eliminatedAt !== undefined) return fail(th.err.invalid);
  if (Object.values(s.proposals).some((p) => p.from === from && p.to === to && p.kind === kind)) return fail(th.err.done);
  const st = status(s, from, to), me = s.players[from];
  const need: Partial<Record<ProposalKind, Relation[]>> = {
    peace: ['war', 'truce'], truce: ['war'], passage: ['peace', 'embargo'], sharedIntel: ['peace', 'passage', 'embargo'], becomeVassal: ['war', 'truce', 'peace', 'passage', 'sharedIntel', 'embargo'], demandVassal: ['war', 'truce', 'peace', 'passage', 'sharedIntel', 'embargo'],
  };
  if (need[kind] && !need[kind]!.includes(st)) return fail(th.err.relation);
  if (terms.tributeRate !== undefined) {
    const suz = s.players[kind === 'demandVassal' ? from : to];
    terms = { ...terms, tributeRate: hasFeature(suz, 'tributeRate') ? Math.min(D.tributeMax, Math.max(D.tributeMin, terms.tributeRate)) : D.tribute };
  }
  if (kind === 'gift') {
    const c = terms.resources ?? {};
    if (!Object.keys(c).length || !canPay(me, c)) return fail(th.err.cost);
    pay(me, c);
    for (const k of Object.keys(c) as ResourceKey[]) gain(s, s.players[to], k, c[k]!);
    s.players[to].trust[from] = Math.min(100, (s.players[to].trust[from] ?? 60) + Math.min(20, (c.coin ?? 0) / 25 + 2));
    notify(s, to, 'proposal', { player: nameOf(s, from), what: `${th.proposal.gift} ${costText(c)}` });
    return ok;
  }
  if (kind === 'cedeProvince') {
    const p = terms.provinceId ? s.provinces[terms.provinceId] : undefined;
    if (!p || p.owner !== from) return fail(th.err.notYours);
    if (me.capital === p.id) return fail(th.err.capital);
  }
  if (kind === 'coalition') {
    const c = me.coalition ? s.coalitions[me.coalition] : undefined;
    if (c && c.members.length >= D.coalitionMax) return fail(th.err.tooMany);
    if (st === 'war' || s.players[to].coalition) return fail(th.err.coalition);
  }
  const id = newId(s, 'o');
  s.proposals[id] = { id, from, to, kind, terms, expiresAt: s.time + D.proposalDays * DAY };
  const what = th.proposal[kind] + (terms.provinceId ? ` ${m.byId[terms.provinceId].name}` : '');
  notify(s, to, 'proposal', { player: nameOf(s, from), what });
  return ok;
}
export const costText = (c: Cost) => (Object.keys(c) as ResourceKey[]).filter((k) => c[k]).map((k) => `${th.resource[k]} ${Math.round(c[k]!)}`).join(' ');

export function respond(sim: Sim, pid: PlayerId, id: string, accept: boolean): Result {
  const { s } = sim, p = s.proposals[id];
  if (!p || p.to !== pid) return fail(th.err.invalid);
  delete s.proposals[id];
  const note = { player: nameOf(s, pid), what: th.proposal[p.kind] };
  if (!accept) { notify(s, p.from, 'proposalRejected', note); return ok; }
  const { from, to } = p, st = status(s, from, to);
  const vassalise = (vassal: PlayerId, suzerain: PlayerId) => {
    // ประเทศราชมีเจ้าประเทศราชได้ฝ่ายเดียว
    for (const o of Object.values(s.relations)) if (o.status === 'vassal' && o.suzerain !== vassal && (o.a === vassal || o.b === vassal)) setRelation(s, o.a, o.b, 'peace');
    setRelation(s, from, to, 'vassal', { suzerain, tributeRate: p.terms.tributeRate ?? D.tribute });
    treaty(s, from, to, 'vassal');
  };
  switch (p.kind) {
    case 'peace': if (st !== 'war' && st !== 'truce') return fail(th.err.relation); setRelation(s, from, to, 'peace'); treaty(s, from, to, 'peace'); break;
    case 'truce': if (st !== 'war') return fail(th.err.relation); setRelation(s, from, to, 'truce', { truceUntil: s.time + D.truceDays * DAY }); treaty(s, from, to, 'truce'); break;
    case 'passage': case 'sharedIntel': if (!['peace', 'passage', 'embargo'].includes(st)) return fail(th.err.relation); setRelation(s, from, to, p.kind); treaty(s, from, to, p.kind); break;
    case 'becomeVassal': vassalise(from, to); break;
    case 'demandVassal': vassalise(to, from); break;
    case 'cedeProvince': {
      const pr = s.provinces[p.terms.provinceId!];
      if (pr?.owner !== from || s.players[from].capital === pr.id) return fail(th.err.invalid);
      pr.owner = to; pr.recruits = []; delete pr.build; delete pr.capture; break;
    }
    case 'coalition': {
      const r = joinCoalition(sim, from, to);
      if (!r.ok) return r;
      break;
    }
    case 'gift': break;
  }
  notify(s, from, 'proposalAccepted', note);
  return ok;
}
function joinCoalition({ s }: { s: GameState }, host: PlayerId, guest: PlayerId): Result {
  const g = s.players[guest], h = s.players[host];
  if (g.coalition || (g.leftCoalitionAt !== undefined && s.time - g.leftCoalitionAt < D.rejoinDays * DAY)) return fail(th.err.coalition);
  if (!h.coalition) {
    const id = newId(s, 'c');
    s.coalitions[id] = { id, name: `สหพันธ์${th.kingdom[h.kingdom]}`, members: [host] };
    h.coalition = id;
  }
  const c = s.coalitions[h.coalition!];
  if (c.members.length >= D.coalitionMax || c.members.some((x) => status(s, x, guest) === 'war')) return fail(th.err.coalition);
  for (const x of c.members) if (status(s, x, guest) !== 'vassal') setRelation(s, x, guest, 'sharedIntel');
  c.members.push(guest); g.coalition = c.id;
  news(s, 'coalition', { a: nameOf(s, guest), name: c.name });
  return ok;
}
export function leaveCoalition({ s }: { s: GameState }, pid: PlayerId): Result {
  const p = s.players[pid], c = p.coalition ? s.coalitions[p.coalition] : undefined;
  if (!c) return fail(th.err.nothing);
  c.members = c.members.filter((x) => x !== pid);
  delete p.coalition; p.leftCoalitionAt = s.time;
  if (c.members.length < 2) { for (const x of c.members) delete s.players[x].coalition; delete s.coalitions[c.id]; }
  return ok;
}

/** ชักชวนเมืองอิสระเป็นประเทศราช: ใช้กำลังข่ม หรือเงินกำนัล */
export function vassalizeCity({ s, m }: Sim, pid: PlayerId, provinceId: string, gift: number): Result {
  const p = s.provinces[provinceId], me = s.players[pid];
  if (!p || p.owner || m.byId[provinceId].terrain === 'sea') return fail(th.err.invalid);
  if (p.vassalOf) return fail(th.err.done);
  const mine = Object.values(s.provinces).filter((x) => x.vassalOf === pid).length;
  if (mine >= D.vassalMax + getModifier(s, pid, 'vassal.max').add) return fail(th.err.tooMany);
  if (gift > 0 && me.stock.coin < gift) return fail(th.err.cost);
  if (gift < D.freeCityGift && !overawes(s, m, pid, provinceId)) return fail(th.err.cityRefuse);
  me.stock.coin -= gift;
  p.vassalOf = pid;
  news(s, 'cityVassal', { a: nameOf(s, pid), province: m.byId[provinceId].name });
  return ok;
}
export function overawes(s: GameState, m: MapIndex, pid: PlayerId, provinceId: string) {
  const near = m.hops(provinceId);
  const mine = Object.values(s.armies).filter((a) => a.owner === pid && near[a.at] <= D.freeCityRadius).reduce((n, a) => n + armyPower(a), 0);
  const theirs = armiesAt(s, provinceId).filter((a) => a.owner === NEUTRAL).reduce((n, a) => n + armyPower(a), 0);
  return mine > 0 && mine >= theirs * D.freeCityPowerRatio;
}
export function dailyDiplomacy({ s }: Sim) {
  for (const p of Object.values(s.proposals)) if (p.expiresAt <= s.time) delete s.proposals[p.id];
  for (const r of Object.values(s.relations)) if (r.status === 'truce' && (r.truceUntil ?? 0) <= s.time) setRelation(s, r.a, r.b, 'peace');
  for (const p of Object.values(s.provinces)) if (p.vassalOf && (p.owner || s.players[p.vassalOf]?.eliminatedAt !== undefined || !provincesOf(s, p.vassalOf).length)) delete p.vassalOf;
}
