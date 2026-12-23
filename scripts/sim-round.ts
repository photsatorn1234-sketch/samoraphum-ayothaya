/** รัน AI 8 ตัวเต็มรอบ: pnpm sim:round [จำนวนรอบ] [seed เริ่ม] [short|full] [ayothaya-full|india] */
import { readFileSync, writeFileSync } from 'node:fs';
import { DAY, boatsOf, advance, loadMap, newGame, th, toGameDay, type BuildingKey, type UnitKey } from 'shared';
const map = loadMap(JSON.parse(readFileSync(new URL(`../packages/shared/src/maps/${process.argv[5] ?? 'ayothaya-full'}.json`, import.meta.url), 'utf8')));
const rounds = Number(process.argv[2] ?? 20), seed0 = Number(process.argv[3] ?? 1);
const sea = { ศึกทางน้ำ: 0, ปิดปากน้ำ: 0, ยึดทางน้ำ: 0 }, built: Record<string, number> = {};
const wins: Record<string, number> = {}, days: number[] = [], units: Partial<Record<UnitKey, number>> = {}, rows: string[] = ['seed,winner,reason,day,top,captures,longestDeficitHours'];
for (let i = 0; i < rounds; i++) {
  let s = newGame(map, seed0 + i, [], 'normal', process.argv[4] === 'short' ? 'short' : undefined), captures = 0, worst = 0;
  const t0 = performance.now(), seen = new Set<string>();
  while (!s.result && toGameDay(s.time) <= 62) {
    s = advance(s, map, s.time + DAY, (e, x) => { if (e.type === 'capture' && x.provinces[e.ref].occupiedSince === x.time && Object.values(x.armies).some((a) => a.at === e.ref && !a.leg && a.owner === x.provinces[e.ref].owner && boatsOf(a).length)) sea.ยึดทางน้ำ++; if (e.type === 'hour') for (const p of Object.values(x.players)) worst = Math.max(worst, ...Object.values(p.deficitHours).map(Number), 0); });
    for (const p of Object.values(s.provinces)) for (const r of p.recruits) if (!seen.has(r.id)) { seen.add(r.id); units[r.key] = (units[r.key] ?? 0) + r.count; }
    for (const n of s.news.at(-1)?.items ?? []) if (n.kind === 'seaBattle') sea.ศึกทางน้ำ++; else if (n.kind === 'blockade') sea.ปิดปากน้ำ++;
    captures += s.news.at(-1)?.items.filter((n) => n.kind === 'captured').length ?? 0;
  }
  for (const p of Object.values(s.provinces)) if (p.owner) for (const k of Object.keys(p.buildings) as BuildingKey[]) built[th.building[k]] = (built[th.building[k]] ?? 0) + (p.buildings[k] ?? 0);
  const r = s.result!, w = th.kingdom[s.players[r.winners[0]].kingdom];
  wins[w] = (wins[w] ?? 0) + 1; days.push(r.day);
  rows.push([seed0 + i, w, r.reason, r.day, r.ranking[0].points, captures, worst].join());
  console.log(`รอบ ${i + 1}: ${w} (${r.reason}) วันที่ ${r.day} | ${r.ranking.map((x) => `${s.players[x.player].kingdom}:${x.points}`).join(' ')} | ยึด ${captures} เมือง | คลังติดลบนานสุด ${worst} ชม. | ${((performance.now() - t0) / 1000).toFixed(1)}s`);
}
console.log('\nอัตราชนะ'); console.table(Object.fromEntries(Object.entries(wins).map(([k, v]) => [k, `${Math.round((v / rounds) * 100)}%`])));
console.log('วันที่จบเฉลี่ย', (days.reduce((a, b) => a + b, 0) / days.length).toFixed(1));
console.table(Object.fromEntries(Object.entries(units).sort((a, b) => b[1] - a[1]).map(([k, v]) => [th.unit[k as UnitKey], v])));
console.log('# ทางน้ำต่อรอบ', JSON.stringify(Object.fromEntries(Object.entries(sea).map(([k, v]) => [k, +(v / rounds).toFixed(1)]))));
console.log('# ระดับสิ่งก่อสร้างตอนจบต่อรอบ', JSON.stringify(Object.fromEntries(Object.entries(built).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v / rounds)]))));
writeFileSync('sim-round.csv', rows.join('\n'));
