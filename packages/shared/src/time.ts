import type { GameTime, Season } from './types/index.ts';

export const HOUR = 60;
export const DAY = 24 * HOUR;
export const MONTHS_PER_YEAR = 12;

/** speed 1 = 24 ชม.จริงต่อวันในเกม; โหมดเล่นคนเดียวใช้ค่าที่สูงกว่า 8 ได้ */
export type GameClock = { startedAtReal: number; speed: number; pausedAt?: number };
export const nowGameTime = (c: GameClock, realNow: number): GameTime =>
  Math.max(0, (((c.pausedAt ?? realNow) - c.startedAtReal) / 60000) * c.speed);
/** วันแรกของรอบคือวันที่ 1 */
export const toGameDay = (t: GameTime) => Math.floor(t / DAY) + 1;
export const toGameHour = (t: GameTime) => Math.floor((t % DAY) / HOUR);
/** 1 = เดือนอ้าย ... 12 = เดือนสิบสอง */
export const lunarMonth = (day: number) => ((day - 1) % MONTHS_PER_YEAR) + 1;
export const season = (day: number): Season => {
  const m = lunarMonth(day);
  return m <= 5 ? 'dry' : m <= 9 ? 'earlyRain' : 'flood';
};
