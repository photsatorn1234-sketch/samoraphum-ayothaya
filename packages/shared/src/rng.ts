/** mulberry32 — เก็บสถานะเป็นเลขตัวเดียวเพื่อบันทึกลง snapshot ได้ */
export type Rng = { (): number; state: number };

export function createRng(seed: number): Rng {
  const next = (() => {
    next.state = (next.state + 0x6d2b79f5) | 0;
    let t = next.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rng;
  next.state = seed | 0;
  return next;
}
export const range = (rng: Rng, lo: number, hi: number) => lo + (hi - lo) * rng();
