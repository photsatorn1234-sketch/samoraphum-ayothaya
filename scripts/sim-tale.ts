/** ลองเล่นทุกด่านในโหมดเนื้อเรื่อง: pnpm sim:tale [รอบต่อด่าน] [ด่าน] เทียบผู้เล่นที่ทำตามคำใบ้แบบง่าย ๆ กับคนที่ไม่สั่งอะไรเลย */
import { readFileSync } from 'node:fs';
import { CHAPTERS, DAY, HOUR, advance, applyCommand, armiesOf, canRecruit, forecastAttack, heroFell, loadMap, newTale, taleGoals, taleStars, viewFor, type Command, type Difficulty, type GameState, type UnitKey } from 'shared';
const map = loadMap(JSON.parse(readFileSync(new URL('../packages/shared/src/maps/ayothaya-full.json', import.meta.url), 'utf8'))), rounds = Number(process.argv[2] ?? 8);
const AIM: Record<string, string[]> = { tale2: ['p144', 'p145'], tale3: ['p003', 'p008', 'p002'], tale5: ['p020', 'p012', 'p017', 'p011'] }, HOLD: Record<string, string> = { tale1: 'p007', tale4: 'p001' };
function play(s: GameState, id: string): GameState {
  const go = (c: Command) => { const r = applyCommand(s, map, 'me', c); s = r.state; return r.result.ok; };
  const cap = s.players.me.capital, buy: [UnitKey, number][] = [['swordsman', 3], ['archer', 3], ['levy', 4]];
  for (const [k, n] of buy) if (s.provinces[cap].recruits.length < 3 && canRecruit(s, map, 'me', cap, k, n).ok) go({ type: 'recruit', provinceId: cap, unit: k, count: n });
  const idle = () => armiesOf(s, 'me').filter((a) => !a.leg && !s.battles[a.at] && !s.provinces[a.at].capture), spots = new Set(idle().map((a) => a.at));
  for (const at of spots) { const l = idle().filter((a) => a.at === at); if (l.length > 1) go({ type: 'mergeArmies', ids: l.sort((a, b) => +!!b.leader - +!!a.leader).map((a) => a.id) }); }
  const main = armiesOf(s, 'me').sort((a, b) => +!!b.leader - +!!a.leader || b.groups.length - a.groups.length)[0], hold = HOLD[id];
  if (!main) return s;
  if (hold) { for (const a of idle()) if (a.at !== hold && (a.at === cap || id === 'tale4')) go({ type: 'moveArmy', armyId: a.id, target: hold }); return s; }
  if (main.leg || !idle().some((a) => a.id === main.id)) return s;
  const to = AIM[id].find((x) => s.provinces[x].owner !== 'me');
  if (to && (forecastAttack(viewFor(s, map, 'me'), map, [main.id], to)?.chance ?? 0) >= 0.7) go({ type: 'moveArmy', armyId: main.id, target: to });
  else if (main.at !== cap) for (const a of idle()) if (a.id !== main.id && a.at === cap && id !== 'tale3') go({ type: 'moveArmy', armyId: a.id, target: main.at });
  return s;
}
for (const ch of CHAPTERS) if (!process.argv[3] || process.argv[3] === ch.id) for (const diff of ['easy', 'normal', 'hard'] as Difficulty[]) for (const idle of [false, true]) {
  let won = 0, stars = 0, fell = 0; const days: number[] = [], miss: string[] = [];
  for (let i = 0; i < (idle ? 3 : rounds); i++) {
    let s = newTale(map, 100 + i, ch.id, { id: 'me', name: 'me', kingdom: 'ayu', control: 'human' }, diff);
    while (!s.result) { if (!idle) s = play(s, ch.id); s = advance(s, map, s.time + 6 * HOUR); s.players.me.lastSeen = s.time; }
    const w = s.result.winners.includes('me'); won += +w; stars += taleStars(s, 'me'); fell += +heroFell(s, 'me'); days.push(+(s.time / DAY).toFixed(1));
    if (!w) miss.push(taleGoals(s, 'me')!.goals.filter((g) => !g.done).map((g) => g.text).join('+') + (s.provinces.p001.owner === 'me' ? '' : ' (เสียอยุธยา)'));
  }
  console.log(ch.id, diff, idle ? 'ยืนเฉย' : 'เล่น  ', `ชนะ ${won}/${days.length} ดาว ${(stars / days.length).toFixed(1)} วัน ${days.join(' ')} แม่ทัพตาย ${fell}`, [...new Set(miss)].slice(0, 2).join(' | '));
}
