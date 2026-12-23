/** ภารกิจและเหรียญ: คำนวณจากสิ่งที่ผู้เล่นมองเห็น ไม่มีผลต่อกติกา */
import type { KingdomId, PlayerView, UnitKey } from '../types/index.ts';
import { toGameDay } from '../time.ts';
import { RESEARCH, KINGDOMS } from '../balance.ts';
import { armiesOf, isCaptured, provincesOf } from './core.ts';
import type { MapIndex } from './map.ts';
import { leaderLevel } from './leaders.ts';

export type Feat = { id: string; tier: 1 | 2 | 3; /** ได้จากการผ่านด่านนี้ในโหมดเนื้อเรื่องเท่านั้น */ tale?: string; /** ทำได้เฉพาะอาณาจักรนี้ */ kingdom?: KingdomId; /** วัดตอนจบรอบ */ end?: boolean; /** ได้เฉพาะรอบเต็ม */ full?: boolean; progress: (v: PlayerView, m: MapIndex) => [number, number] };
const flag = (x: unknown): [number, number] => [x ? 1 : 0, 1];
const won = (v: PlayerView) => !!v.result?.winners.includes(v.me), me = (v: PlayerView) => v.players[v.me], own = (v: PlayerView) => provincesOf(v, v.me);
const units = (v: PlayerView, ...k: UnitKey[]) => armiesOf(v, v.me).reduce((n, a) => n + a.groups.reduce((x, g) => x + (k.includes(g.key) ? g.count : 0), 0), 0);
const seat = (v: PlayerView, m: MapIndex, k: KingdomId) => own(v).some((p) => m.byId[p.id].isCapitalOf === k);
const on = (v: PlayerView, m: MapIndex, t: string) => own(v).filter((p) => m.byId[p.id].terrain === t).length;
const win = (k: KingdomId): Feat => ({ id: `win-${k}`, tier: 2, kingdom: k, end: true, progress: (v) => flag(won(v)) });
const top = (v: PlayerView) => Math.max(me(v).tally?.best?.level ?? 0, ...armiesOf(v, v.me).map((a) => (a.leader ? leaderLevel(a.leader) : 0)));

export const FEATS: Feat[] = [
  ...(Object.keys(KINGDOMS) as KingdomId[]).map(win),
  { id: 'own-ayu', tier: 2, kingdom: 'ayu', progress: (v, m) => flag(seat(v, m, 'hon')) },
  { id: 'own-hon', tier: 2, kingdom: 'hon', progress: (v, m) => flag(seat(v, m, 'ayu')) },
  { id: 'own-ava', tier: 2, kingdom: 'ava', progress: (v, m) => [on(v, m, 'mountain'), 8] },
  { id: 'own-lan', tier: 2, kingdom: 'lan', progress: (v) => [own(v).reduce((n, p) => n + (p.buildings.temple ?? 0), 0), 10] },
  { id: 'own-lxg', tier: 2, kingdom: 'lxg', progress: (v) => [units(v, 'warElephant', 'gunElephant'), 10] },
  { id: 'own-kam', tier: 2, kingdom: 'kam', progress: (v) => [me(v).tally?.sea ?? 0, 3] },
  { id: 'own-nst', tier: 2, kingdom: 'nst', progress: (v, m) => flag(seat(v, m, 'pat')) },
  { id: 'own-pat', tier: 2, kingdom: 'pat', progress: (v) => [Math.floor(me(v).stock.coin), 5000] },
  { id: 'own-mug', tier: 2, kingdom: 'mug', progress: (v, m) => flag(seat(v, m, 'raj')) },
  { id: 'own-raj', tier: 2, kingdom: 'raj', progress: (v) => [units(v, 'cavalry'), 12] },
  { id: 'own-guj', tier: 2, kingdom: 'guj', progress: (v) => [Math.floor(me(v).stock.coin), 5000] },
  { id: 'own-ahm', tier: 2, kingdom: 'ahm', progress: (v, m) => [on(v, m, 'mountain'), 6] },
  { id: 'own-gol', tier: 2, kingdom: 'gol', progress: (v) => [units(v, 'musketeer', 'cannon'), 10] },
  { id: 'own-vij', tier: 2, kingdom: 'vij', progress: (v) => [units(v, 'warElephant', 'gunElephant'), 10] },
  { id: 'own-ben', tier: 2, kingdom: 'ben', progress: (v, m) => [own(v).filter((p) => m.byId[p.id].riverside).length, 15] },
  // เกาะลังกาเป็นเมืองตั้งต้นทั้งหมด เมืองที่ยึดมาได้จึงอยู่บนแผ่นดินใหญ่เสมอ
  { id: 'own-slk', tier: 2, kingdom: 'slk', progress: (v, m) => [own(v).filter((p) => isCaptured(m, v, p)).length, 3] },
  { id: 'firstWin', tier: 1, progress: (v) => [me(v).tally?.won ?? 0, 1] },
  { id: 'fiveCities', tier: 1, progress: (v, m) => [own(v).filter((p) => isCaptured(m, v, p)).length, 5] },
  { id: 'judge', tier: 1, progress: (v) => [me(v).tally?.events ?? 0, 8] },
  { id: 'hero', tier: 1, progress: (v) => [top(v), 2] },
  { id: 'legend', tier: 3, progress: (v) => [top(v), 4] },
  { id: 'seaLord', tier: 2, progress: (v) => [me(v).tally?.sea ?? 0, 5] },
  { id: 'felled', tier: 2, progress: (v) => [me(v).tally?.felled ?? 0, 1] },
  { id: 'empire', tier: 2, progress: (v) => [own(v).length, 25] },
  { id: 'scholar', tier: 2, progress: (v) => [Math.max(0, ...me(v).research.map((k) => RESEARCH[k].tier)), 4] },
  { id: 'veteran', tier: 2, progress: (v) => [me(v).tally?.won ?? 0, 30] },
  { id: 'survivor', tier: 1, end: true, full: true, progress: (v) => [me(v).eliminatedAt === undefined ? Math.min(toGameDay(v.time), v.result ? 30 : 29) : 0, 30] },
  { id: 'swift', tier: 3, end: true, full: true, progress: (v) => flag(won(v) && v.result!.day <= 35) },
  { id: 'untouched', tier: 3, end: true, progress: (v) => flag(won(v) && !(me(v).tally?.citiesLost ?? 0) && !!me(v).tally) },
  { id: 'allies', tier: 2, end: true, progress: (v) => flag(won(v) && v.result!.reason === 'coalition') },
  { id: 'winNormal', tier: 2, end: true, progress: (v) => flag(won(v) && v.startedDifficulty !== 'easy') },
  { id: 'winShort', tier: 1, end: true, progress: (v) => flag(won(v) && v.pace === 'short') },
  { id: 'winHard', tier: 3, end: true, progress: (v) => flag(won(v) && v.startedDifficulty === 'hard') },
  ...[1, 2, 3, 4, 5].map((n): Feat => ({ id: `tale${n}`, tier: n === 5 ? 3 : n > 2 ? 2 : 1, tale: `tale${n}`, end: true, progress: (v) => flag(won(v)) })),
];
export const featDone = (f: Feat, v: PlayerView, m: MapIndex) => { if (f.tale !== v.tale?.id) return false; if (f.kingdom && f.kingdom !== me(v).kingdom) return false; if (f.full && v.pace) return false; const [a, b] = f.progress(v, m); return a >= b; };
