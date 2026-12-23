import { describe, expect, it } from 'vitest';
import mapJson from '../src/maps/ayothaya-full.json';
import { advance, armiesOf, createRng, findPath, forecastAttack, isCaptured, loadMap, mkGroups, newGame, orderMove, provincesOf, unitCount, viewFor, type GameState, type KingdomId } from '../src/index.ts';

const map = loadMap(mapJson), game = (k: KingdomId, seed = 5) => newGame(map, seed, map.def.kingdoms.map((x) => ({ id: x === k ? 'me' : `ai-${x}`, name: x, kingdom: x, control: x === k ? ('human' as const) : ('ai' as const) })));
const main = (s: GameState) => armiesOf(s, 'me').sort((a, b) => unitCount(b) - unitCount(a))[0];
const free = (s: GameState) => Object.values(s.provinces).filter((p) => !p.owner && map.byId[p.id].terrain !== 'sea' && findPath(s, map, main(s).id, p.id).ok);

describe('ประเมินศึกก่อนยกทัพ', () => {
  it('ทุกอาณาจักรเริ่มเกมโดยมีเมืองอิสระที่ทัพหลักตีได้สบาย และไม่มีเมืองที่ยึดมาก่อน', () => {
    for (const k of map.def.kingdoms) {
      const s = game(k), v = viewFor(s, map, 'me'), best = Math.max(...free(s).map((p) => forecastAttack(v, map, [main(s).id], p.id)!.chance));
      expect(best, k).toBeGreaterThanOrEqual(0.9); expect(provincesOf(s, 'me').some((p) => isCaptured(map, s, p)), k).toBe(false);
    }
  });
  it('คำทำนายตรงกับผลรบจริงในเอนจิน', () => {
    let right = 0, all = 0;
    for (const k of ['ayu', 'hon', 'lan', 'lxg'] as KingdomId[]) for (const men of [2, 5, 9, 14]) {
      const s = game(k, 7 + men), a = main(s); a.groups = mkGroups({ levy: men }); a.armyMorale = 100;
      const t = free(s).sort((x, y) => map.hops(a.at)[x.id] - map.hops(a.at)[y.id])[0], f = forecastAttack(viewFor(s, map, 'me'), map, [a.id], t.id)!, r = findPath(s, map, a.id, t.id);
      if (!r.ok || (f.chance > 0.2 && f.chance < 0.8)) continue;
      orderMove({ s, m: map, rng: createRng(men) }, 'me', a.id, t.id); s.events = s.events.filter((e) => e.type !== 'aiThink');
      const end = advance(s, map, s.time + r.value.minutes + 3 * 1440);
      all++; if ((end.provinces[t.id].owner === 'me') === f.chance > 0.5) right++;
    }
    expect(all).toBeGreaterThan(8); expect(right / all).toBeGreaterThanOrEqual(0.85);
  });
  it('บอกเหตุผลที่แพ้หรือเสี่ยง และไม่รู้ในสิ่งที่มองไม่เห็น', () => {
    const s = game('ayu'), a = main(s), v = viewFor(s, map, 'me'), far = v.provinces[free(s)[0].id];
    // แกล้งทำเป็นมองไม่เห็นเมืองนี้
    far.hidden = true; for (const x of Object.values(v.armies)) if (x.at === far.id) delete v.armies[x.id];
    const f = forecastAttack(v, map, [a.id], far.id)!; expect(f.sure).toBe(false); expect(f.notes).toContain('unsure');
    a.groups = a.groups.filter((g) => g.key !== 'general'); a.armyMorale = 30;
    expect(forecastAttack(viewFor(s, map, 'me'), map, [a.id], far.id)!.notes).toEqual(expect.arrayContaining(['tired', 'noGeneral']));
    expect(forecastAttack(v, map, [a.id], s.players['ai-hon'].capital)).toBeUndefined();
  });
});
