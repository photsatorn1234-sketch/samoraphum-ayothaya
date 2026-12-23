import { loadMap, newGame, createRng, type Army, type GameState, type Sim, type UnitKey, mkGroups, createArmy, NEUTRAL } from '../src/index.ts';
import { test12 } from '../src/maps/test-12.ts';
export const map = loadMap(test12);
/** สองผู้เล่นจริง ไม่มี AI คิดเอง และไม่มีทัพเริ่มต้น */
export function fresh(over: (s: GameState) => void = () => {}): GameState {
  const s = newGame(map, 42, [{ id: 'A', name: 'A', kingdom: 'ayu', control: 'human' }, { id: 'B', name: 'B', kingdom: 'hon', control: 'human' }]);
  s.armies = {}; s.events = s.events.filter((e) => e.type !== 'aiThink');
  for (const p of Object.values(s.players)) { p.lastSeen = 1e9; p.stock = { rice: 2000, timber: 2000, iron: 1000, elephant: 10, gunpowder: 500, forestGoods: 1000, coin: 5000 }; }
  over(s);
  return s;
}
export const sim = (s: GameState): Sim => ({ s, m: map, rng: createRng(1) });
export const army = (s: GameState, owner: string, at: string, u: Partial<Record<UnitKey, number>>): Army => { const a = createArmy(s, owner, at, mkGroups(u), 'aggressive'); a.armyMorale = 100; return a; };
export { NEUTRAL };
