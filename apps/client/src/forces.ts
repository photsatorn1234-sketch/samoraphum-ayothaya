import { UNITS, type Army, type PlayerView, type UnitKey } from 'shared';

/** ชนิดกำลังที่ทำให้ศึกดูและฟังต่างกัน */
export type Arm = 'bow' | 'gun' | 'cannon' | 'horse' | 'elephant' | 'blade';
const ARM: Partial<Record<UnitKey, Arm[]>> = { archer: ['bow'], musketeer: ['gun'], cannon: ['cannon'], cavalry: ['horse'], warElephant: ['elephant'], gunElephant: ['elephant', 'gun'], levy: ['blade'], swordsman: ['blade'], mercenary: ['blade', 'gun'] };
/** กำลังที่รบอยู่ในเขตนั้นเท่าที่เรามองเห็น ทัพที่เห็นไม่ชัดนับเป็นทหารราบ */
export function armsAt(v: PlayerView, id: string): Arm[] {
  const out = new Set<Arm>(['blade']);
  for (const a of Object.values(v.armies)) if (a.at === id && !a.leg) for (const g of a.groups) for (const k of ARM[g.key] ?? []) out.add(k);
  return [...out].sort();
}
export type Corps = 'foot' | 'horse' | 'elephant' | 'fleet';
/** เสียงประจำทัพ: เรือก่อน แล้วช้าง แล้วม้าเมื่อเป็นกำลังส่วนใหญ่ */
export function corpsOf(a: Army): Corps {
  const n = (cls: string) => a.groups.reduce((x, g) => x + (UNITS[g.key].cls === cls ? g.count : 0), 0);
  return n('boat') ? 'fleet' : n('elephant') ? 'elephant' : n('cavalry') > n('infantry') + n('ranged') ? 'horse' : 'foot';
}
