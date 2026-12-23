import { B } from '../balance.ts';
import { lunarMonth, season } from '../time.ts';
import type { Province } from '../types/index.ts';

export type SeasonModKind = 'production.rice' | 'move.land' | 'move.boat' | 'attrition' | 'attackerAtk';
/** ตัวคูณฤดูกาลทุกชนิด ระบบอื่นห้ามเช็คเดือนเอง */
export function seasonMod(kind: SeasonModKind, p: Province, day: number): number {
  const s = season(day), S = B.seasons, wet = s === 'flood' && p.floodable;
  switch (kind) {
    case 'production.rice': return s === 'dry' ? (S.dry.harvestMonths.includes(lunarMonth(day)) ? S.dry.harvest : S.dry.rice) : S[s].rice;
    case 'move.land': return wet ? S.flood.land : s === 'earlyRain' && (p.terrain === 'forest' || p.terrain === 'mountain') ? S.earlyRain.rough : 1;
    case 'move.boat': return wet ? S.flood.boat : 1;
    case 'attrition': return wet ? S.flood.attrition : 0;
    case 'attackerAtk': return wet ? S.flood.attackerAtk : 1;
  }
}
