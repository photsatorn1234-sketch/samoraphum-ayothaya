/** แม่ทัพ: ชื่อ ความสามารถ เลื่อนขั้นเมื่อชนะศึก และตายหรือหนีรอดเมื่อทัพแตก ชื่อทั้งหมดแต่งขึ้น */
import { B } from '../balance.ts';
import { LEADER_NAMES } from '../i18n/leaders.ts';
import { createRng, type Rng } from '../rng.ts';
import type { Army, GameState, Leader, LeaderSkill, PlayerId, ProvinceId } from '../types/index.ts';
import { isPlayer, nameOf, news, newId, notify } from './core.ts';
import type { MapIndex } from './map.ts';

const L = B.leader;
export const SKILLS: LeaderSkill[] = ['charger', 'guardian', 'breaker', 'ranger', 'admiral', 'swift', 'beloved', 'frugal'];
export const leaderLevel = (l: Pick<Leader, 'xp'>) => L.xp.filter((x) => l.xp >= x).length;
/** พลังของความสามารถประจำตัว ณ ขั้นนี้ เช่น 0.08 = 8% */
export const skillPower = (l: Leader) => L.skill + L.skillPerLevel * (leaderLevel(l) - 1);
export const leaderTitle = (s: GameState, owner: PlayerId, l: Leader) => { const t = LEADER_NAMES[s.players[owner].kingdom].ranks; return `${t[leaderLevel(l) - 1]}${l.name}`; };

export function leaderMorale(a: Pick<Army, 'leader'>) { return a.leader?.skill === 'beloved' ? L.morale + L.moralePerLevel * (leaderLevel(a.leader) - 1) : 0; }
export const leaderSpeed = (a: Pick<Army, 'leader'>) => (a.leader?.skill === 'swift' ? 1 + 2 * skillPower(a.leader) : 1);
export const leaderUpkeep = (a: Pick<Army, 'leader'>) => (a.leader?.skill === 'frugal' ? 1 - 2 * skillPower(a.leader) : 1);
/** โบนัสรบที่บวกเพิ่มจากโบนัสพื้นฐานของแม่ทัพ ขึ้นกับที่รบ */
export function leaderBonus(s: GameState, m: MapIndex, a: Army, prov: ProvinceId): number {
  const l = a.leader;
  if (!l) return 0;
  const p = s.provinces[prov], t = m.byId[prov].terrain, home = p.owner === a.owner || p.vassalOf === a.owner;
  const on = { charger: !home, guardian: home, breaker: !home && (p.buildings.walls ?? 0) > 0, ranger: t === 'forest' || t === 'mountain', admiral: t === 'sea' || a.groups.some((g) => g.key !== 'general' && ['raftBoat', 'fireRaft', 'warGalley', 'gunship', 'junk'].includes(g.key)), swift: false, beloved: false, frugal: false }[l.skill];
  // ความสามารถที่ใช้ได้เฉพาะบางที่แรงกว่าแบบที่ใช้ได้บ่อย
  return L.perLevel * (leaderLevel(l) - 1) + (on ? skillPower(l) * (['breaker', 'ranger', 'admiral'].includes(l.skill) ? 1.5 : 1) : 0);
}

const pick = <T>(rng: Rng, list: readonly T[]) => list[Math.floor(rng() * list.length)];
export function makeLeader(s: GameState, owner: PlayerId, rng: Rng): Leader {
  const names = LEADER_NAMES[s.players[owner].kingdom].names, p = s.players[owner];
  const used = new Set([...Object.values(s.armies).filter((a) => a.owner === owner).map((a) => a.leader?.name), ...(p.bench ?? []).map((l) => l.name), ...(p.fallen ?? []).map((l) => l.name)]);
  const free = names.filter((n) => !used.has(n));
  return { id: newId(s, 'g'), name: pick(rng, free.length ? free : names), skill: pick(rng, SKILLS), xp: 0, wins: 0 };
}
/** คนเก่งที่สุดที่รออยู่ก่อน ถ้าไม่มีจึงได้คนใหม่ */
export function takeLeader(s: GameState, owner: PlayerId, rng: Rng): Leader {
  const bench = s.players[owner].bench, back = bench?.sort((a, b) => b.xp - a.xp).shift();
  return back ?? makeLeader(s, owner, rng);
}
/** ตั้งชื่อแม่ทัพที่ยังไม่มีตัวตน ใช้ตอนเริ่มเกมและกับเซฟเก่า */
export function nameLeaders(s: GameState) {
  for (const a of Object.values(s.armies)) {
    if (!isPlayer(s, a.owner) || a.leader || !a.groups.some((g) => g.key === 'general')) continue;
    a.leader = makeLeader(s, a.owner, createRng(s.rng ^ Math.imul(s.nextId + 1, 0x9e3779b1)));
  }
}
const remember = (s: GameState, owner: PlayerId, l: Leader) => {
  const p = s.players[owner], t = (p.tally ??= { won: 0, lost: 0, sea: 0, taken: 0, citiesLost: 0, felled: 0, events: 0 }), level = leaderLevel(l);
  if (!t.best || level > t.best.level || (level === t.best.level && l.wins > t.best.wins)) t.best = { name: leaderTitle(s, owner, l), level, wins: l.wins };
};
export function promote({ s }: { s: GameState; m: MapIndex }, a: Army, xp: number, won = false) {
  const l = a.leader;
  if (!l || !isPlayer(s, a.owner)) return;
  const was = leaderLevel(l);
  l.xp += xp; if (won) l.wins++;
  remember(s, a.owner, l);
  if (leaderLevel(l) > was) notify(s, a.owner, 'leaderUp', { name: leaderTitle(s, a.owner, l), level: leaderLevel(l) }, a.at);
}
/** ทัพแตกหรือแพ้ศึก: แม่ทัพหนีรอดไปรอคุมทัพใหม่ หรือสิ้นชีพ ผลขึ้นกับตัวแม่ทัพและเวลา ไม่ใช้ rng ของเกม */
export function leaderLost(s: GameState, a: Army | undefined, deadly = 1 - L.escape) {
  const l = a?.leader;
  if (!a || !l) return;
  delete a.leader;
  const p = isPlayer(s, a.owner) ? s.players[a.owner] : undefined;
  if (!p || p.eliminatedAt !== undefined) return;
  const title = leaderTitle(s, a.owner, l);
  let h = Math.floor(s.time); for (const ch of l.id) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  if (createRng(h)() >= deadly) { (p.bench ??= []).push(l); notify(s, a.owner, 'leaderFled', { name: title }, p.capital); return; }
  (p.fallen ??= []).push({ name: title, level: leaderLevel(l), wins: l.wins, at: s.time, provinceId: a.at });
  if (p.fallen.length > 20) p.fallen.shift();
  notify(s, a.owner, 'leaderFell', { name: title, wins: l.wins }, a.at);
  if (leaderLevel(l) >= 3) news(s, 'leaderFell', { name: title, a: nameOf(s, a.owner) });
}
