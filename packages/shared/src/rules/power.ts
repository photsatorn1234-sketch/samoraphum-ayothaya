import { UNITS } from '../balance.ts';
import type { Army, UnitGroup } from '../types/index.ts';
/** กำลังรบคร่าว ๆ สำหรับ UI และ AI */
export const groupsPower = (g: UnitGroup[]) => g.reduce((n, x) => n + Math.sqrt(((UNITS[x.key].atk + UNITS[x.key].def) / 2) * UNITS[x.key].hp) * x.count, 0);
export const armyPower = (a: Army) => (a.approx ? { small: 30, medium: 90, large: 200 }[a.approx] : groupsPower(a.groups) * (0.5 + a.armyMorale / 200));
export const unitCount = (a: Army) => a.groups.reduce((n, g) => n + (g.key === 'general' ? 0 : g.count), 0);
export const armyHp = (a: Army) => a.groups.reduce((n, g) => n + g.hpPool, 0);
