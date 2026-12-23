/** เหตุการณ์สุ่มให้เลือก: ผลทั้งหมดเป็นข้อมูล หน้าจอจึงแสดงผลจริงก่อนกดได้ตรงกับที่กติกาใช้ */
import { B, UNITS } from '../balance.ts';
import { EVENT_TEXT } from '../i18n/events.ts';
import { th } from '../i18n/th.ts';
import type { Rng } from '../rng.ts';
import { DAY, HOUR, season, toGameDay } from '../time.ts';
import type { GameState, ModTarget, PendingEvent, PlayerId, PlayerState, ProvinceState, ResourceKey, UnitKey } from '../types/index.ts';
import { addGroups, createArmy, landCount, mkGroups } from './armies.ts';
import { spawnRebels } from './conquest.ts';
import { addEffect, armiesAt, armiesOf, cancelEvent, fail, gain, nameOf, newId, notify, ok, provincesOf, schedule, tallyOf, type Result, type Sim } from './core.ts';
import type { MapIndex } from './map.ts';
import { promote } from './leaders.ts';

export const eventGaps = (s: GameState) => (s.pace ? B[s.pace].events : B.events);
export type Outcome =
  | { k: 'stock'; r: ResourceKey; n: number } | { k: 'manpower'; n: number } | { k: 'pop'; pct: number }
  | { k: 'morale'; on: 'city' | 'all'; n: number } | { k: 'army'; n: number } | { k: 'troops'; unit: UnitKey; n: number }
  | { k: 'output'; target: ModTarget; mult: number; days: number } | { k: 'trust'; n: number } | { k: 'rebels'; n: number } | { k: 'xp'; n: number } | { k: 'study'; hours: number }
  | { k: 'luck'; p: number; good: Outcome[]; bad: Outcome[] };
export type EventDef = { key: string; when: (c: { s: GameState; m: MapIndex; p: PlayerState; own: ProvinceState[]; rng: Rng }) => { provinceId?: string; other?: PlayerId } | undefined; choices: Outcome[][] };

const st = (r: ResourceKey, n: number): Outcome => ({ k: 'stock', r, n }), city = (n: number): Outcome => ({ k: 'morale', on: 'city', n }), all = (n: number): Outcome => ({ k: 'morale', on: 'all', n });
const luck = (p: number, good: Outcome[], bad: Outcome[]): Outcome => ({ k: 'luck', p, good, bad });
const one = <T>(rng: Rng, l: T[]): T | undefined => l[Math.floor(rng() * l.length)];
const at = (p?: ProvinceState) => p && { provinceId: p.id };
const wet = (m: MapIndex, p: ProvinceState) => m.adj[p.id].some((n) => n.edge.kind === 'sea');
const dayOf = (s: GameState) => toGameDay(s.time);

/** ทางเลือกสุดท้ายของทุกเหตุการณ์ต้องไม่ใช้ของ เพราะเป็นผลเมื่อปล่อยเวลาหมด */
export const EVENTS: EventDef[] = [
  { key: 'plague', when: ({ own, rng }) => at(one(rng, own.filter((p) => p.pop > 3000))), choices: [[st('coin', -200), { k: 'pop', pct: -2 }, city(6)], [st('forestGoods', -90), luck(0.5, [{ k: 'pop', pct: -2 }], [{ k: 'pop', pct: -12 }, city(-6)])], [{ k: 'pop', pct: -8 }, city(-12)]] },
  { key: 'merchant', when: ({ m, own, rng }) => at(one(rng, own.filter((p) => wet(m, p)))), choices: [[st('coin', -200), st('gunpowder', 130)], [st('forestGoods', -110), st('coin', 330)], [st('coin', 90)]] },
  { key: 'schemer', when: ({ s, own, p, rng }) => at(one(rng, own.filter((x) => x.id !== p.capital && !s.battles[x.id]))), choices: [[st('coin', -160), city(8)], [st('coin', 220), city(-18)], [luck(0.6, [city(10)], [{ k: 'rebels', n: 3 }])]] },
  { key: 'harvest', when: ({ s }) => (season(dayOf(s)) === 'dry' ? {} : undefined), choices: [[st('rice', 420)], [st('coin', 240)], [all(6), st('rice', 100)]] },
  { key: 'refugees', when: ({ own, rng }) => at(one(rng, own)), choices: [[st('rice', -180), { k: 'manpower', n: 700 }, city(-4)], [st('coin', -130), { k: 'pop', pct: 12 }], [all(-3)]] },
  { key: 'whiteElephant', when: ({ m, own, rng, s }) => (dayOf(s) >= 6 ? at(one(rng, own.filter((p) => ['forest', 'mountain'].includes(m.byId[p.id].terrain)))) : undefined), choices: [[st('coin', -260), all(12)], [{ k: 'trust', n: 25 }, all(3)], [st('elephant', 5)]] },
  { key: 'fire', when: ({ own, rng, s }) => at(one(rng, own.filter((p) => (p.buildings.market ?? 0) > 0 && !s.battles[p.id]))), choices: [[st('timber', -140), st('coin', -80), city(8)], [{ k: 'manpower', n: -400 }, city(2)], [city(-12), { k: 'output', target: 'production.coin', mult: 0.9, days: 3 }]] },
  { key: 'deserters', when: ({ s, p }) => (armiesOf(s, p.id).some((a) => a.armyMorale < 75) ? {} : undefined), choices: [[st('coin', -180), { k: 'army', n: 14 }], [{ k: 'army', n: 7 }, all(-5)], [{ k: 'army', n: -8 }]] },
  { key: 'smith', when: ({ p }) => ((p.stock.iron < 900) ? {} : undefined), choices: [[st('coin', -180), st('iron', 190)], [st('timber', -110), { k: 'output', target: 'production.iron', mult: 1.35, days: 6 }], [{ k: 'troops', unit: 'swordsman', n: 1 }]] },
  { key: 'comet', when: () => ({}), choices: [[st('coin', -200), all(7)], [luck(0.5, [all(9), { k: 'army', n: 8 }], [all(-8)])], [all(-4)]] },
  { key: 'dam', when: ({ s, m, own, rng }) => (season(dayOf(s)) !== 'dry' ? at(one(rng, own.filter((p) => m.byId[p.id].terrain === 'lowland'))) : undefined), choices: [[st('timber', -120), { k: 'manpower', n: -200 }], [st('rice', 160), { k: 'output', target: 'production.rice', mult: 0.75, days: 4 }], [st('rice', -220), city(-5)]] },
  { key: 'bandits', when: ({ m, own, rng }) => at(one(rng, own.filter((p) => ['forest', 'mountain'].includes(m.byId[p.id].terrain)))), choices: [[st('coin', -150), { k: 'troops', unit: 'archer', n: 3 }], [{ k: 'manpower', n: -250 }, luck(0.7, [st('coin', 220), city(6)], [city(-8)])], [{ k: 'output', target: 'production.coin', mult: 0.85, days: 4 }]] },
  { key: 'veteran', when: ({ s, p }) => (armiesOf(s, p.id).some((a) => a.leader) ? {} : undefined), choices: [[st('coin', -130), { k: 'xp', n: 2 }], [st('rice', -70), { k: 'troops', unit: 'levy', n: 3 }], [{ k: 'army', n: 5 }]] },
  { key: 'monks', when: ({ own, rng }) => at(one(rng, own)), choices: [[st('timber', -100), city(14)], [st('rice', -120), all(4)], [{ k: 'army', n: 3 }]] },
  { key: 'envoy', when: ({ s, p, rng }) => { const o = one(rng, Object.values(s.players).filter((x) => x.id !== p.id && x.eliminatedAt === undefined)); return o && { other: o.id }; }, choices: [[st('forestGoods', -90), { k: 'trust', n: 25 }], [st('coin', 170), { k: 'trust', n: -10 }], [{ k: 'trust', n: 5 }]] },
  { key: 'tax', when: () => ({}), choices: [[{ k: 'output', target: 'production.coin', mult: 0.8, days: 4 }, all(9)], [{ k: 'manpower', n: 450 }, all(-3)], [all(-6), st('coin', 120)]] },
  { key: 'wreck', when: ({ m, own, rng }) => at(one(rng, own.filter((p) => wet(m, p)))), choices: [[st('coin', -70), st('gunpowder', 70), city(6)], [st('coin', 230), city(-7)], [st('timber', 90)]] },
  { key: 'scholar', when: ({ p }) => (p.researching ? {} : undefined), choices: [[st('coin', -140), { k: 'study', hours: 14 }], [st('rice', -90), all(3)], [{ k: 'study', hours: 3 }]] },
  { key: 'festival', when: ({ s }) => (dayOf(s) >= 5 ? {} : undefined), choices: [[st('rice', -150), st('coin', -100), all(10)], [st('coin', 130), all(-2)], [{ k: 'army', n: 6 }]] },
  { key: 'guild', when: ({ own, rng }) => at(one(rng, own)), choices: [[st('coin', -170), { k: 'output', target: 'production.coin', mult: 1.2, days: 6 }], [st('timber', -90), { k: 'output', target: 'production.timber', mult: 1.4, days: 6 }], [st('coin', 60)]] },
];
export const eventDef = (key: string) => EVENTS.find((e) => e.key === key);

const amount = (n: number, size: number) => { const x = n * size; return Math.abs(x) >= 20 ? Math.round(x / 10) * 10 : Math.round(x) || Math.sign(n); };
/** ค่าที่ใช้จริงหลังคูณขนาดอาณาจักร ทั้งหน้าจอและกติกาอ่านจากตรงนี้ */
export function scaled(o: Outcome, size: number): Outcome {
  if (o.k === 'stock' || o.k === 'manpower') return { ...o, n: amount(o.n, size) };
  if (o.k === 'luck') return { ...o, good: o.good.map((x) => scaled(x, size)), bad: o.bad.map((x) => scaled(x, size)) };
  return o;
}
export const choicesOf = (e: PendingEvent) => (eventDef(e.key)?.choices ?? []).map((c) => c.map((o) => scaled(o, e.size)));
const short = (p: PlayerState, list: Outcome[]) => list.find((o) => (o.k === 'stock' && o.n < 0 && p.stock[o.r] < -o.n) || (o.k === 'manpower' && o.n < 0 && p.manpower < -o.n));
/** เลือกข้อนี้ได้ไหม ข้อสุดท้ายเลือกได้เสมอ */
export function canChoose(s: GameState, pid: PlayerId, i: number): Result {
  const e = s.players[pid].event, list = e && choicesOf(e)[i];
  if (!e || !list) return fail(th.err.invalid);
  const o = i < choicesOf(e).length - 1 ? short(s.players[pid], list) : undefined;
  return o ? fail(`${o.k === 'stock' ? th.resource[o.r] : 'ไพร่พล'}ไม่พอ`) : ok;
}
const main = (s: GameState, pid: PlayerId) => armiesOf(s, pid).filter((a) => a.leader).sort((a, b) => landCount(b) - landCount(a))[0];

function run(sim: Sim, p: PlayerState, e: PendingEvent, list: Outcome[], done: Outcome[]) {
  const { s, m, rng } = sim, days = B.events.moraleDays * DAY, here = e.provinceId ? s.provinces[e.provinceId] : undefined, mine = here?.owner === p.id ? here : undefined;
  for (const o of list) {
    if (o.k === 'luck') { run(sim, p, e, rng() < o.p ? o.good : o.bad, done); continue; }
    done.push(o);
    if (o.k === 'stock') { if (o.n > 0) gain(s, p, o.r, o.n); else p.stock[o.r] = Math.max(0, p.stock[o.r] + o.n); }
    if (o.k === 'manpower') p.manpower = Math.max(0, p.manpower + o.n);
    if (o.k === 'pop' && mine) mine.pop = Math.max(500, Math.round(mine.pop * (1 + o.pct / 100)));
    if (o.k === 'morale') {
      // เปลี่ยนทันทีและดึงเป้าขวัญไว้ด้วย ไม่อย่างนั้นวันถัดไปจะไหลกลับหมด
      const targets = o.on === 'all' ? provincesOf(s, p.id) : mine ? [mine] : [];
      for (const x of targets) x.morale = Math.min(100, Math.max(0, x.morale + o.n));
      if (targets.length) addEffect(s, { kind: 'event', playerId: p.id, ...(o.on === 'city' ? { provinceId: mine!.id } : {}), value: o.n, until: s.time + days });
    }
    if (o.k === 'army') for (const a of armiesOf(s, p.id)) a.armyMorale = Math.min(100, Math.max(10, a.armyMorale + o.n));
    if (o.k === 'output') addEffect(s, { kind: 'output', target: o.target, playerId: p.id, value: o.mult, until: s.time + o.days * DAY });
    if (o.k === 'trust') { const others = e.other ? [s.players[e.other]] : Object.values(s.players).filter((x) => x.id !== p.id); for (const x of others) x.trust[p.id] = Math.min(100, Math.max(0, (x.trust[p.id] ?? 60) + (e.other ? o.n : o.n / 2))); }
    if (o.k === 'xp') { const a = main(s, p.id); if (a) promote({ s, m }, a, o.n); }
    if (o.k === 'study' && p.researching) {
      cancelEvent(s, p.researching.eventId);
      const finishAt = Math.max(s.time + 1, p.researching.finishAt - o.hours * HOUR);
      p.researching = { ...p.researching, finishAt, eventId: schedule(s, finishAt, 'researchDone', p.id) };
    }
    if (o.k === 'troops') {
      const cap = s.provinces[p.capital], to = cap?.owner === p.id ? cap.id : provincesOf(s, p.id)[0]?.id;
      if (to) { const host = armiesAt(s, to).find((a) => a.owner === p.id && !a.voyage && landCount(a) > 0 && !a.groups.some((g) => UNITS[g.key].cls === 'boat')); if (host) addGroups(host.groups, mkGroups({ [o.unit]: o.n })); else createArmy(s, p.id, to, mkGroups({ [o.unit]: o.n })); }
    }
    if (o.k === 'rebels' && mine && !armiesAt(s, mine.id).some((a) => a.owner === 'rebels')) spawnRebels(sim, mine.id, o.n);
  }
}
/** ให้ผลที่ไม่ผูกกับเหตุการณ์ใด เช่น รางวัลของเป้าหมาย */
export const applyOutcomes = (sim: Sim, p: PlayerState, list: Outcome[]) => run(sim, p, { id: '', key: '', at: 0, expiresAt: 0, size: 1 }, list, []);
const pct = (n: number) => `${Math.round(Math.abs(n))}%`, sign = (n: number) => (n > 0 ? '+' : '−') + Math.abs(n).toLocaleString('th-TH');
/** ข้อความของผลหนึ่งอย่าง และบอกว่าดีหรือเสีย */
export function outcomeText(o: Outcome): { text: string; good: boolean } {
  switch (o.k) {
    case 'stock': return { text: `${th.resource[o.r]} ${sign(o.n)}`, good: o.n > 0 };
    case 'manpower': return { text: `ไพร่พล ${sign(o.n)}`, good: o.n > 0 };
    case 'pop': return { text: `ราษฎร ${sign(o.pct)}%`, good: o.pct > 0 };
    case 'morale': return { text: `ขวัญ${o.on === 'all' ? 'ทุกเมือง' : 'เมืองนี้'} ${sign(o.n)}`, good: o.n > 0 };
    case 'army': return { text: `ขวัญทัพ ${sign(o.n)}`, good: o.n > 0 };
    case 'troops': return { text: `${th.unit[o.unit]} +${o.n} กอง`, good: true };
    case 'output': { const r = th.resource[o.target.replace('production.', '') as ResourceKey]; return { text: `รายได้${r}${o.mult > 1 ? 'เพิ่ม' : 'ลด'} ${pct((o.mult - 1) * 100)} นาน ${o.days} วัน`, good: o.mult > 1 }; }
    case 'trust': return { text: `ไมตรีกับเพื่อนบ้าน ${sign(o.n)}`, good: o.n > 0 };
    case 'rebels': return { text: `เกิดกบฏ ${o.n} กอง`, good: false };
    case 'xp': return { text: `แม่ทัพได้ประสบการณ์ +${o.n}`, good: true };
    case 'study': return { text: `เรียนตำราเร็วขึ้น ${o.hours} ชม.`, good: true };
    case 'luck': return { text: `โอกาส ${pct(o.p * 100)}`, good: true };
  }
}
function settle(sim: Sim, p: PlayerState, e: PendingEvent, i: number) {
  const done: Outcome[] = [];
  delete p.event; p.nextEvent = toGameDay(sim.s.time) + eventGaps(sim.s).gapMin + Math.floor(sim.rng() * (eventGaps(sim.s).gapMax - eventGaps(sim.s).gapMin + 1));
  tallyOf(p).events++;
  run(sim, p, e, choicesOf(e)[i], done);
  notify(sim.s, p.id, 'eventDone', { title: EVENT_TEXT[e.key].title, result: done.map((o) => outcomeText(o).text).join(' ') || 'ไม่มีอะไรเปลี่ยน' }, e.provinceId);
}
export function decide(sim: Sim, pid: PlayerId, id: string, i: number): Result {
  const p = sim.s.players[pid], e = p.event;
  if (!e || e.id !== id) return fail(th.err.invalid);
  const c = canChoose(sim.s, pid, i);
  if (!c.ok) return c;
  settle(sim, p, e, i);
  return ok;
}
/** ค่าคร่าว ๆ ของผล ใช้ให้ AI เลือก */
function worth(o: Outcome, cities: number, p: PlayerState, crisis: boolean): number {
  switch (o.k) {
    case 'stock': { const v = o.n * ({ rice: 0.7, timber: 0.8, iron: 1.1, elephant: 45, gunpowder: 1.3, forestGoods: 0.8, coin: 1 } as Record<ResourceKey, number>)[o.r]; return o.n < 0 && p.stock[o.r] + o.n < 150 ? v * 4 : v; }
    case 'manpower': return o.n * 0.12;
    case 'pop': return o.pct * 14;
    case 'morale': return o.n * (o.on === 'all' ? 4 + cities * 1.5 : 7) * (crisis ? 1.6 : 1);
    case 'army': return o.n * 8;
    case 'troops': return o.n * 60;
    case 'output': { const r = o.target.replace('production.', '') as ResourceKey; return (o.mult - 1) * o.days * 160 * (o.mult < 1 && (p.deficitHours[r] || p.stock[r] < 400) ? 4 : 1); }
    case 'trust': return o.n * 3;
    case 'rebels': return -90 * o.n;
    case 'xp': return o.n * 60;
    case 'study': return o.hours * 11;
    case 'luck': return o.p * o.good.reduce((n, x) => n + worth(x, cities, p, crisis), 0) + (1 - o.p) * o.bad.reduce((n, x) => n + worth(x, cities, p, crisis), 0);
  }
}
/** เลือกเหตุการณ์ใหม่ ไม่ซ้ำกับที่เพิ่งเจอ */
export function rollEvent({ s, m, rng }: Sim, p: PlayerState): PendingEvent | undefined {
  const own = provincesOf(s, p.id), recent = p.lastEvents ?? [], pool = EVENTS.filter((e) => !recent.includes(e.key));
  while (pool.length && own.length) {
    const d = pool.splice(Math.floor(rng() * pool.length), 1)[0], hit = d.when({ s, m, p, own, rng });
    if (!hit) continue;
    p.lastEvents = [...recent, d.key].slice(-9);
    return { id: newId(s, 'v'), key: d.key, at: s.time, expiresAt: s.time + B.events.expireDays * DAY, size: +(1 + B.events.perCity * Math.max(0, own.length - 6)).toFixed(2), ...hit };
  }
}
export function dailyEvents(sim: Sim) {
  const { s, m } = sim, day = toGameDay(s.time);
  for (const p of Object.values(s.players)) {
    if (p.eliminatedAt !== undefined || s.result) { delete p.event; continue; }
    if (p.event) {
      const gone = p.event.provinceId && s.provinces[p.event.provinceId].owner !== p.id;
      if (gone) delete p.event; else if (s.time >= p.event.expiresAt) settle(sim, p, p.event, choicesOf(p.event).length - 1);
      continue;
    }
    p.nextEvent ??= Math.max(eventGaps(s).firstDay, day + (day > 1 ? 1 : 0)) + Math.floor(sim.rng() * 2);
    if (day < p.nextEvent) continue;
    const e = rollEvent(sim, p);
    if (!e) continue;
    p.event = e;
    if (p.control === 'human') { notify(s, p.id, 'event', { title: EVENT_TEXT[e.key].title, province: e.provinceId ? m.byId[e.provinceId].name : '' }, e.provinceId); continue; }
    const own = provincesOf(s, p.id), low = own.some((x) => x.morale < 35), list = choicesOf(e);
    const best = list.map((c, i) => ({ i, v: c.reduce((n, o) => n + worth(o, own.length, p, low), 0) })).filter((x) => canChoose(s, p.id, x.i).ok).sort((a, b) => b.v - a.v)[0];
    settle(sim, p, e, best.i);
  }
}
/** หัวเรื่อง เนื้อความ และชื่อทางเลือก เติมชื่อเมืองหรืออาณาจักรให้แล้ว */
export function eventText(s: GameState, m: MapIndex, e: PendingEvent) {
  const t = EVENT_TEXT[e.key], f = (x: string) => x.replace('{city}', e.provinceId ? m.byId[e.provinceId].name : 'เมืองหลวง').replace('{other}', e.other ? nameOf(s, e.other) : 'เพื่อนบ้าน');
  return { title: f(t.title), text: f(t.text), choices: t.choices.map(f) };
}
