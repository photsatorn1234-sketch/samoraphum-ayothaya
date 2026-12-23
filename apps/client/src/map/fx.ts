import type Phaser from 'phaser';
import { KINGDOMS, positionAt, season, toGameDay, type PlayerView } from 'shared';
import { map } from '../store.ts';
import { contains } from './paint.ts';

type G = Phaser.GameObjects.Graphics;
type Burst = { id: string; color: number; at: number; kind: 'taken' | 'done' | 'shot' };
const LIFE = { taken: 1700, done: 1300, shot: 1500 };
/** เขตที่กำลังรบกันบนน้ำ */
export const isNaval = (v: PlayerView, id: string) => map.byId[id].terrain === 'sea' || !!v.battles[id]?.naval;
/** เลขสุ่มคงที่จากลำดับ ทำให้ไม่ต้องเก็บสถานะของละอองแต่ละเม็ด */
const rnd = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const color = (s: string) => parseInt(s.slice(1), 16);

/** ภาพเคลื่อนไหวบนแผนที่ วาดจากเวลาอย่างเดียว ไม่แตะกติกาเกม */
export class Fx {
  private low: G; private high: G;
  private waves: { x: number; y: number; k: number }[] = [];
  private bursts: Burst[] = [];
  private owners?: Record<string, string | undefined>;
  private seen?: Set<string>;
  private last = 0;
  constructor(private scene: Phaser.Scene) {
    this.low = scene.add.graphics().setDepth(3); this.high = scene.add.graphics().setDepth(10);
    const land = map.def.provinces.filter((p) => p.terrain !== 'sea'), sea = map.def.provinces.filter((p) => p.terrain === 'sea');
    for (let i = 0; i < 700 && this.waves.length < 220; i++) {
      const q = { x: rnd(i) * map.def.width, y: rnd(i + 5000) * map.def.height }, clear = [-16, 0, 16].map((d) => ({ x: q.x + d, y: q.y }));
      if (sea.some((p) => contains(q, p.polygon)) && !land.some((p) => clear.some((c) => contains(c, p.polygon)))) this.waves.push({ ...q, k: i });
    }
  }
  /** เทียบกับภาพก่อนหน้าเพื่อหาเมืองที่เปลี่ยนมือและงานที่เพิ่งเสร็จ */
  watch(v: PlayerView, on: boolean) {
    const t = this.scene.time.now, owners: Record<string, string | undefined> = {};
    for (const p of Object.values(v.provinces)) {
      // เมืองในหมอกไม่รู้เจ้าของล่าสุด จึงคงค่าเดิมไว้
      owners[p.id] = p.hidden ? this.owners?.[p.id] : p.owner;
      if (on && this.owners && !p.hidden && this.owners[p.id] !== p.owner && p.owner && v.players[p.owner]) this.bursts.push({ id: p.id, color: color(KINGDOMS[v.players[p.owner].kingdom].color), at: t, kind: 'taken' });
    }
    if (on && this.seen) for (const n of v.notifications) if (!this.seen.has(n.id) && n.provinceId && (n.kind === 'buildDone' || n.kind === 'recruitDone' || n.kind === 'fortFire')) this.bursts.push({ id: n.provinceId, color: 0xf6d26b, at: t, kind: n.kind === 'fortFire' ? 'shot' : 'done' });
    this.owners = owners; this.seen = new Set(v.notifications.map((n) => n.id)); this.bursts = this.bursts.slice(-24);
  }
  clear() { this.low.clear(); this.high.clear(); this.bursts = []; }
  /** ลูกปืนใหญ่: แสงปากกระบอก วิถีโค้ง และน้ำกระจายตอนตก u เดินจาก 0 ถึง 1 */
  private ball(x0: number, y0: number, x1: number, y1: number, u: number, z: number) {
    const hi = this.high;
    if (u < 0.12) hi.fillStyle(0xffd45e, 1).fillCircle(x0, y0, (7 - u * 30) / z);
    hi.fillStyle(0xf1e8d8, Math.max(0, 0.5 - u * 0.6)).fillCircle(x0, y0 - (u * 14) / z, (4 + u * 9) / z);
    if (u < 0.55) { const k = u / 0.55; hi.fillStyle(0x1c1a22, 1).fillCircle(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k - (Math.sin(k * Math.PI) * 14) / z, 2.3 / z); return; }
    const k = (u - 0.55) / 0.45;
    hi.lineStyle(1.6 / z, 0xe4f3fa, (1 - k) * 0.9).strokeEllipse(x1, y1, (6 + k * 20) / z, (3 + k * 8) / z);
    for (let i = -2; i <= 2; i++) hi.fillStyle(0xe4f3fa, 1 - k).fillCircle(x1 + (i * 4 * (0.4 + k)) / z, y1 - (Math.sin(Math.min(1, k * 1.1) * Math.PI) * (15 - Math.abs(i) * 4)) / z, (2.4 - k * 1.2) / z);
  }
  /** ศึกทางน้ำ: เรือสองฝั่งยิงสลับกันข้ามคลื่น */
  private broadside(c: { x: number; y: number }, t: number, z: number) {
    for (let i = 0; i < 4; i++) {
      const n = t / 1900 + i / 4, r = Math.floor(n) * 7 + i, side = i % 2 ? 1 : -1, y = (rnd(r) - 0.5) * 16;
      this.ball(c.x - (side * 26) / z, c.y + y / z, c.x + (side * (14 + rnd(r + 3) * 14)) / z, c.y + (y * 0.6 + 6) / z, n % 1, z);
    }
  }
  draw(v: PlayerView, now: number) {
    const t = this.scene.time.now, cam = this.scene.cameras.main, z = cam.zoom, w = cam.worldView, lo = this.low, hi = this.high;
    if (t - this.last < 32) return; // ราว 30 ภาพต่อวินาทีพอ และประหยัดแบต
    this.last = t; lo.clear(); hi.clear();
    const seen = (x: number, y: number, m = 60) => x > w.x - m && x < w.right + m && y > w.y - m && y < w.bottom + m;
    for (const { x, y, k } of this.waves) {
      if (!seen(x, y)) continue;
      const u = (t / (3600 + rnd(k) * 2600) + rnd(k + 9)) % 1, a = Math.sin(u * Math.PI) * 0.5, X = x + (u - 0.5) * 12;
      lo.lineStyle(1.3, 0xbfe0ee, a).beginPath().moveTo(X - 7, y).lineTo(X - 3.5, y - 2).lineTo(X, y).lineTo(X + 3.5, y - 2).lineTo(X + 7, y).strokePath();
    }
    for (const a of Object.values(v.armies)) {
      if (!a.leg) continue;
      const p = positionAt(map, a, now); if (!seen(p.x, p.y)) continue;
      const to = map.byId[a.leg.to], d = Math.hypot(to.center.x - p.x, to.center.y - p.y) || 1, ux = (to.center.x - p.x) / d, uy = (to.center.y - p.y) / d, boat = to.terrain === 'sea' || map.byId[a.at].terrain === 'sea';
      for (let i = 0; i < 5; i++) { const u = (t / 900 + i / 5) % 1, s = (rnd(i + 3) - 0.5) * 9; lo.fillStyle(boat ? 0xe4f3fa : 0xe9d5a6, (1 - u) * 0.7).fillCircle(p.x + (-ux * u * 24 - uy * s) / z, p.y + (-uy * u * 24 + ux * s - (boat ? 0 : u * 7)) / z, (2 + u * 4.5) / z); }
    }
    for (const id of Object.keys(v.battles)) {
      const c = map.byId[id].center; if (!seen(c.x, c.y)) continue;
      if (isNaval(v, id)) { this.broadside(c, t, z); continue; }
      for (let i = 0; i < 9; i++) {
        const n = t / 1500 + i / 9, u = n % 1, r = Math.floor(n) * 13 + i, side = i % 2 ? 1 : -1, x = c.x + (side * (9 + rnd(r) * 15)) / z, y = c.y + (8 - rnd(r + 40) * 15) / z;
        if (u < 0.13) hi.fillStyle(0xffd45e, 1).fillCircle(x, y, (6 - u * 22) / z);
        hi.fillStyle(0xf1e8d8, (1 - u) * 0.55).fillCircle(x + (side * u * 7) / z, y - (u * 24) / z, (3 + u * 9) / z);
      }
    }
    this.bursts = this.bursts.filter((b) => t - b.at < LIFE[b.kind]);
    for (const b of this.bursts) {
      const p = map.byId[b.id], c = p.center, u = (t - b.at) / LIFE[b.kind], e = 1 - (1 - u) ** 3; if (!seen(c.x, c.y, 150)) continue;
      if (b.kind === 'taken') {
        lo.fillStyle(b.color, (1 - u) * 0.75).fillPoints(p.polygon as Phaser.Math.Vector2[], true);
        hi.lineStyle((5 * (1 - u) + 1) / z, 0xf6d26b, 1 - u).strokeCircle(c.x, c.y, (12 + e * 70) / z);
      } else if (b.kind === 'shot') { for (let i = 0; i < 3; i++) { const k = Math.min(1, Math.max(0, u * 1.6 - i * 0.22)); if (k > 0 && k < 1) this.ball(c.x, c.y - 10 / z, c.x + (34 + i * 9) / z, c.y + (10 + i * 6) / z, k, z); } }
      else for (let i = 0; i < 9; i++) { const g = (i / 9) * Math.PI * 2, R = (10 + e * 26) / z; hi.fillStyle(b.color, 1 - u).fillCircle(c.x + Math.cos(g) * R, c.y + Math.sin(g) * R * 0.7 - (e * 16) / z, (3.2 * (1 - u) + 0.6) / z); }
    }
    const s = season(toGameDay(now));
    if (s === 'dry') return;
    // ฝนเบาในต้นฝน หนาขึ้นในฤดูน้ำหลาก
    const n = Math.round((s === 'flood' ? 110 : 55) * Math.min(1, this.scene.scale.width / 1000 + 0.3));
    hi.lineStyle(1.2 / z, 0xd6e8f2, s === 'flood' ? 0.42 : 0.32);
    for (let i = 0; i < n; i++) { const u = (t / (620 + rnd(i) * 380) + rnd(i + 77)) % 1, x = w.x + rnd(i + 200) * w.width * 1.1 - u * 0.05 * w.width, y = w.y - 20 / z + u * (w.height + 40 / z); hi.lineBetween(x, y, x - 3.5 / z, y + 15 / z); }
  }
}
