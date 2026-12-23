import { FEATS, type KingdomId } from 'shared';
/** เหรียญที่ได้แล้ว เก็บในเครื่องนี้ ไม่ผูกกับรอบที่เล่น */
export type Medals = Record<string, { kingdom: KingdomId; day: number; at: number }>;
const KEY = 'samo-medals';
export const readMedals = (): Medals => {
  try { const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Medals; return Object.fromEntries(FEATS.filter((f) => o?.[f.id] && typeof o[f.id].day === 'number').map((f) => [f.id, o[f.id]])); } catch { return {}; }
};
export const keepMedals = (m: Medals) => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* ไม่จำ */ } };
