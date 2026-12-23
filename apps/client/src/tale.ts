/** ความคืบหน้าของโหมดเนื้อเรื่อง เก็บในเครื่องนี้ ด่านที่ผ่านแล้วดูจากเหรียญด้วย จึงตามบัญชีไปเครื่องอื่นได้ */
import { CHAPTERS, heroAfter, taleStars, type Leader, type PlayerView } from 'shared';
import type { Medals } from './medals.ts';
/** hero = แม่ทัพหลังจบด่าน ไม่มีค่า = สิ้นชีพ, lost = ชื่อคนที่จากไปแล้ว */
export type Cleared = { stars: number; day: number; hero?: Leader; lost: string[] };
export type TaleMemo = Record<string, Cleared>;
const KEY = 'samo-tale';
export const readTale = (): TaleMemo => { try { const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as TaleMemo; return Object.fromEntries(CHAPTERS.filter((c) => typeof o?.[c.id]?.stars === 'number' && Array.isArray(o[c.id].lost)).map((c) => [c.id, o[c.id]])); } catch { return {}; } };
export const keepTale = (t: TaleMemo) => { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* ไม่จำ */ } };
const before = (id: string) => CHAPTERS[CHAPTERS.findIndex((c) => c.id === id) - 1]?.id as string | undefined;
export const cleared = (id: string, t: TaleMemo, m: Medals) => !!t[id] || !!m[id];
export const unlocked = (id: string, t: TaleMemo, m: Medals) => { const b = before(id); return !b || cleared(b, t, m); };
/** แม่ทัพที่ตามมาจากด่านก่อนหน้า */
export const heroFor = (id: string, t: TaleMemo) => { const b = t[before(id) ?? '']; return { hero: b?.hero, lost: b?.lost ?? [] }; };
/** บันทึกผลเมื่อชนะ เก็บครั้งที่ได้ดาวมากกว่า ถ้าเท่ากันเก็บแม่ทัพที่เก่งกว่า */
export function record(v: PlayerView, t: TaleMemo): TaleMemo {
  const id = v.tale!.id, stars = taleStars(v, v.me), old = t[id];
  if (!stars) return t;
  const hero = heroAfter(v, v.me), was = heroFor(id, t).lost, now: Cleared = { stars, day: v.result!.day, ...(hero && { hero }), lost: hero ? was : [...was, v.tale!.hero] };
  if (old && (old.stars > stars || (old.stars === stars && (old.hero?.xp ?? -1) >= (hero?.xp ?? -1)))) return t;
  return { ...t, [id]: now };
}
