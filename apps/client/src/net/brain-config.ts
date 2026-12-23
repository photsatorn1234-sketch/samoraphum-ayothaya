/** ตั้งค่าโมเดลภาษาที่เล่นเป็นกษัตริย์ AI คีย์อยู่ในเบราว์เซอร์นี้เท่านั้น และส่งตรงไปที่ผู้ให้บริการ ไม่ผ่านเซิร์ฟเวอร์ของเกม */
export type BrainModel = 'claude-opus-5-6' | 'claude-sonnet-5-6' | 'claude-haiku-5-5';
/** ราคา USD ต่อล้านโทเค็น */
export const BRAIN_MODELS: Record<BrainModel, { name: string; hint: string; in: number; out: number; cached: number; fallback: boolean }> = {
  'claude-opus-5-6': { name: 'Opus 5.6', hint: 'คิดลึกที่สุด แพงที่สุด', in: 4, out: 20, cached: 0.2, fallback: true },
  'claude-sonnet-5-6': { name: 'Sonnet 5.6', hint: 'สมดุล ราคาครึ่งหนึ่งของ Opus', in: 2, out: 10, cached: 0.1, fallback: true },
  'claude-haiku-5-5': { name: 'Haiku 5.5', hint: 'เร็วและถูกที่สุด คิดตื้นกว่า', in: 0.1, out: 0.5, cached: 0.01, fallback: false },
};
export type BrainConfig = { key: string; model: BrainModel; cap: number; spent: number };
export type BrainProblem = 'key' | 'access' | 'request' | 'busy' | 'network' | 'cap' | 'reply';
export type BrainStatus = { spent: number; thinking: string[]; writing: string[]; problem?: BrainProblem };
export const BRAIN_PROBLEM: Record<BrainProblem, string> = {
  key: 'คีย์ใช้ไม่ได้ ตรวจแล้วใส่ใหม่ในตั้งค่า', access: 'บัญชีนี้ใช้โมเดลที่เลือกไม่ได้ ลองเลือกโมเดลอื่น', request: 'ผู้ให้บริการไม่รับคำขอ ตรวจเครดิตคงเหลือในบัญชี หรือลองโมเดลอื่น',
  busy: 'ใช้ถี่เกินหรือผู้ให้บริการแน่น จะลองใหม่เอง', network: 'ต่ออินเทอร์เน็ตไปยังผู้ให้บริการไม่ได้ จะลองใหม่เอง', cap: 'ใช้ครบงบที่ตั้งไว้แล้ว', reply: 'คำตอบล่าสุดใช้ไม่ได้ จะลองใหม่เอง',
};
const KEY = 'samo-brain';
export const readBrain = (): BrainConfig | undefined => {
  try { const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as BrainConfig | null; return c && c.key && BRAIN_MODELS[c.model] && c.cap > 0 ? { ...c, spent: Number(c.spent) || 0 } : undefined; } catch { return undefined; }
};
export const keepBrain = (c?: BrainConfig) => { try { if (c) localStorage.setItem(KEY, JSON.stringify(c)); else localStorage.removeItem(KEY); } catch { /* ไม่จำ ใช้ได้จนปิดหน้า */ } };
