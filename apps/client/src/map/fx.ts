import type Phaser from 'phaser';
import { KINGDOMS, positionAt, season, toGameDay, type GameNotification, type PlayerView } from 'shared';
import { armsAt } from '../forces.ts';
import { map } from '../store.ts';
import { contains } from './paint.ts';

type G = Phaser.GameObjects.Graphics;
type Kind = 'taken' | 'done' | 'shot' | 'won' | 'beaten' | 'muster' | 'lotus' | 'war' | 'order';
type Burst = { id: string; color: number; at: number; kind: Kind };
const LIFE: Record<Kind, number> = { taken: 1700, done: 1300, shot: 1500, won: 2200, beaten: 2000, muster: 1300, lotus: 2200, war: 1800, order: 900 };
/** เหตุการณ์ที่เกิดกับเรา: ภาพที่วาด สี และคำลอยเหนือเมือง ไม่ระบุเมืองคือเกิดที่เมืองหลวง */
const SHOW: Partial<Record<GameNotification['kind'], [Kind, number, ((p: GameNotification['params']) => string)?]>> = {
  buildDone: ['done', 0xf6d26b, (p) => `${p.building} ${p.level}`], recruitDone: ['muster', 0xf3e7c6, (p) => `+${p.count} ${p.unit}`], fortFire: ['shot', 0xf6d26b],
  battleWon: ['won', 0xf6d26b, () => 'ชนะศึก'], battleLost: ['beaten', 0x3a3035, () => 'พ่ายศึก'], cityTaken: ['won', 0xf6d26b, () => 'ยึดเมืองได้'], cityLost: ['beaten', 0x3a3035, () => 'เสียเมือง'], rebellion: ['war', 0xd8402a, () => 'กบฏ'],
  researchDone: ['lotus', 0xf0a9b4, () => 'เรียนสำเร็จ'], warDeclared: ['war', 0xd8402a, () => 'สงคราม'], proposalAccepted: ['lotus', 0xf6d26b], voyageHome: ['done', 0xf6d26b, () => 'สำเภากลับถึง'],
};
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
  private dest?: Record<string, string>;
  private fires: Record<string, number> = {};
  private taps: { x: number; y: number; at: number; sea: boolean }[] = [];
  private words: Phaser.GameObjects.Text[] = [];
  private bolt = -9999;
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
    if (on && this.seen) for (const n of v.notifications) {
      const show = SHOW[n.kind]; if (!show || this.seen.has(n.id)) continue;
      const id = n.provinceId ?? v.players[v.me].capital; this.bursts.push({ id, color: show[1], at: t, kind: show[0] });
      if (show[2]) this.say(id, show[2](n.params), show[0] === 'beaten' || show[0] === 'war');
      if (n.kind === 'cityLost' || n.kind === 'cityTaken' || n.kind === 'rebellion') { this.fires[id] = t + 6000; const c = map.byId[id].center; if (this.scene.cameras.main.worldView.contains(c.x, c.y)) this.scene.cameras.main.shake(240, 0.003); }
    }
    // ปลายทางใหม่ของทัพเรา: วงแหวนหุบเข้าหาเมือง บอกว่ารับคำสั่งแล้ว
    const dest: Record<string, string> = {}; for (const a of Object.values(v.armies)) { const to = a.path.at(-1) ?? a.leg?.to; if (a.owner === v.me && to) { dest[a.id] = to; if (on && this.dest && this.dest[a.id] !== to) this.bursts.push({ id: to, color: 0xf6d26b, at: t, kind: 'order' }); } }
    this.dest = dest;
    this.owners = owners; this.seen = new Set(v.notifications.map((n) => n.id)); this.bursts = this.bursts.slice(-24);
  }
  clear() { this.low.clear(); this.high.clear(); this.bursts = []; this.taps = []; this.fires = {}; this.words.forEach((w) => w.destroy()); this.words = []; }
  tap(x: number, y: number, sea: boolean) { this.taps = [...this.taps.slice(-3), { x, y, at: this.scene.time.now, sea }]; }
  lightning() { this.bolt = this.scene.time.now; }
  /** คำลอยขึ้นเหนือเมือง ขึ้นพร้อมกันได้ไม่เกินหกคำ */
  private say(id: string, text: string, bad: boolean) {
    const c = map.byId[id].center, z = this.scene.cameras.main.zoom, up = this.words.filter((w) => w.getData('id') === id).length * 20; if (this.words.length > 5) return;
    const w = this.scene.add.text(c.x, c.y - (34 + up) / z, text, { fontFamily: 'Sarabun', fontSize: '16px', fontStyle: 'bold', color: bad ? '#ffd9cc' : '#fff3c4', stroke: bad ? '#7d1c12' : '#4d2a08', strokeThickness: 5, padding: { top: 6, bottom: 4 } }).setOrigin(0.5, 1).setDepth(11).setScale(0.4 / z).setResolution(Math.min(2, devicePixelRatio)).setData('id', id); this.words.push(w);
    const end = () => { this.words = this.words.filter((x) => x !== w); w.destroy(); };
    this.scene.tweens.add({ targets: w, scale: 1 / z, duration: 220, ease: 'Back.easeOut' }); this.scene.tweens.add({ targets: w, y: w.y - 34 / z, alpha: { from: 1, to: 0, delay: 1300, duration: 700 }, duration: 2000, ease: 'Sine.easeOut', onComplete: end });
  }
  private flames(x: number, y: number, t: number, z: number, k: number, a = 1) {
    const hi = this.high;
    for (let i = 0; i < 4; i++) { const u = (t / 1700 + rnd(k + i)) % 1; hi.fillStyle(0x3a3035, (1 - u) * 0.4 * a).fillCircle(x + (Math.sin(t / 700 + i) * 4 + u * 9) / z, y - (8 + u * 40) / z, (3 + u * 9) / z); }
    for (const [i, col, s] of [[0, 0xd8402a, 1], [1, 0xf08a2c, 0.72], [2, 0xffd45e, 0.42]] as const) for (const q of [-1, 0, 1]) { const h = (15 + 5 * Math.sin(t / 95 + q * 2 + k + i)) * s * (q ? 0.7 : 1), w = 5 * s, X = x + (q * 6) / z; hi.fillStyle(col, 0.9 * a).fillTriangle(X - w / z, y, X + w / z, y, X + (Math.sin(t / 130 + q + k) * 2.4) / z, y - h / z); }
    for (let i = 0; i < 4; i++) { const u = (t / 900 + rnd(k + i + 20)) % 1; hi.fillStyle(0xffd45e, (1 - u) * a).fillCircle(x + ((rnd(k + i + 9) - 0.5) * 22 + Math.sin(u * 9 + i) * 3) / z, y - (10 + u * 34) / z, 1.3 / z); }
  }
  /** ศึกบนบก วาดตามกำลังที่อยู่ในสนามจริง: ธนู ปืน ปืนใหญ่ ม้า ช้าง */
  private melee(v: PlayerView, id: string, t: number, z: number) {
    const hi = this.high, c = map.byId[id].center, arms = armsAt(v, id), has = (k: (typeof arms)[number]) => arms.includes(k);
    for (let i = 0; i < 6; i++) { const u = (t / 1300 + i / 6) % 1, x = c.x + ((rnd(i + 5) - 0.5) * 46) / z; hi.fillStyle(0xe0c795, (1 - u) * 0.5).fillCircle(x, c.y + (10 - u * 9) / z, (3 + u * 8) / z); }
    for (let i = 0; i < 3; i++) { const n = t / 520 + i / 3, u = n % 1, r = Math.floor(n) * 5 + i, x = c.x + ((rnd(r) - 0.5) * 30) / z, y = c.y + ((rnd(r + 9) - 0.6) * 20) / z, R = (3 + u * 8) / z; if (u < 0.5) for (let k = 0; k < 4; k++) { const g = (k / 4) * Math.PI * 2 + r; hi.lineStyle(1.8 / z, 0xfff6d8, 1 - u * 2).lineBetween(x + (Math.cos(g) * R) / 3, y + (Math.sin(g) * R) / 3, x + Math.cos(g) * R, y + Math.sin(g) * R); } }
    if (has('gun')) for (let i = 0; i < 6; i++) { const n = t / 1500 + i / 6, u = n % 1, r = Math.floor(n) * 13 + i, side = i % 2 ? 1 : -1, x = c.x + (side * (11 + rnd(r) * 15)) / z, y = c.y + (8 - rnd(r + 40) * 15) / z; if (u < 0.13) hi.fillStyle(0xffd45e, 1).fillCircle(x, y, (6 - u * 22) / z); hi.fillStyle(0xf1e8d8, (1 - u) * 0.55).fillCircle(x + (side * u * 7) / z, y - (u * 24) / z, (3 + u * 9) / z); }
    if (has('bow')) for (let i = 0; i < 10; i++) {
      const wave = t / 1700 + (i % 2) / 2, u = (wave % 1) * 1.5 - rnd(i) * 0.25, side = i % 2 ? 1 : -1; if (u <= 0 || u >= 1) continue;
      const at = (q: number): [number, number] => [c.x + (side * (34 - q * 60) + rnd(i + 60) * 8) / z, c.y + (4 + (rnd(i + 30) - 0.5) * 16 - Math.sin(q * Math.PI) * 30) / z], [x, y] = at(u), [X, Y] = at(Math.min(1, u + 0.11)); hi.lineStyle(1.7 / z, 0x2c1a16, 0.95).lineBetween(x, y, X, Y).fillStyle(0xfff0d0, 1).fillCircle(X, Y, 1.4 / z);
    }
    if (has('cannon')) for (let i = 0; i < 2; i++) { const n = t / 2300 + i / 2, r = Math.floor(n) * 3 + i, side = i ? 1 : -1; this.ball(c.x - (side * 34) / z, c.y + 6 / z, c.x + (side * (8 + rnd(r) * 18)) / z, c.y + (rnd(r + 2) * 12) / z, n % 1, z, 0xc9a56b); }
    if (has('horse')) for (let i = 0; i < 2; i++) { const u = (t / 1100 + i / 2) % 1, side = i ? 1 : -1, x = c.x + (side * (u * 70 - 35)) / z, y = c.y + (14 + i * 5) / z; for (let k = 0; k < 5; k++) hi.fillStyle(0xe9d5a6, Math.sin(u * Math.PI) * (0.6 - k * 0.1)).fillCircle(x - (side * k * 6) / z, y - (k * 1.5) / z, (2 + k) / z); }
    if (has('elephant')) { const u = (t / 850) % 1; hi.lineStyle((3 * (1 - u) + 0.6) / z, 0xe0c795, 1 - u).strokeEllipse(c.x, c.y + 11 / z, (14 + u * 62) / z, (6 + u * 24) / z); }
    if (map.byId[id].terrain !== 'sea' && v.battles[id].rounds > 1) this.flames(c.x + 2 / z, c.y - 4 / z, t, z, id.length + c.x);
  }
  /** ลูกปืนใหญ่: แสงปากกระบอก วิถีโค้ง และน้ำกระจายตอนตก u เดินจาก 0 ถึง 1 */
  private ball(x0: number, y0: number, x1: number, y1: number, u: number, z: number, spray = 0xe4f3fa) {
    const hi = this.high;
    if (u < 0.12) hi.fillStyle(0xffd45e, 1).fillCircle(x0, y0, (7 - u * 30) / z);
    hi.fillStyle(0xf1e8d8, Math.max(0, 0.5 - u * 0.6)).fillCircle(x0, y0 - (u * 14) / z, (4 + u * 9) / z);
    if (u < 0.55) { const k = u / 0.55; hi.fillStyle(0x1c1a22, 1).fillCircle(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k - (Math.sin(k * Math.PI) * 14) / z, 2.3 / z); return; }
    const k = (u - 0.55) / 0.45;
    hi.lineStyle(1.6 / z, spray, (1 - k) * 0.9).strokeEllipse(x1, y1, (6 + k * 20) / z, (3 + k * 8) / z);
    for (let i = -2; i <= 2; i++) hi.fillStyle(spray, 1 - k).fillCircle(x1 + (i * 4 * (0.4 + k)) / z, y1 - (Math.sin(Math.min(1, k * 1.1) * Math.PI) * (15 - Math.abs(i) * 4)) / z, (2.4 - k * 1.2) / z);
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
      this.melee(v, id, t, z);
    }
    for (const id in this.fires) { const left = this.fires[id] - t; if (left <= 0) { delete this.fires[id]; continue; } const c = map.byId[id].center; if (seen(c.x, c.y)) { const a = Math.min(1, left / 1500); this.flames(c.x - 13 / z, c.y + 4 / z, t, z, 3, a); this.flames(c.x + 15 / z, c.y, t, z, 8, a); } }
    // เมืองที่กำลังก่อสร้าง: ฝุ่นงานและประกายค้อน
    for (const p of Object.values(v.provinces)) {
      if (p.hidden) continue; const def = map.byId[p.id], c = def.center; if (def.terrain === 'sea' || !seen(c.x, c.y)) continue;
      if (p.build) { const n = t / 700 + c.x, u = n % 1, x = c.x + 15 / z, y = c.y + 2 / z; for (let i = 0; i < 5; i++) { const g = -Math.PI * (0.15 + i * 0.17); hi.lineStyle(1.5 / z, 0xffe08a, 1 - u).lineBetween(x + (Math.cos(g) * u * 7) / z, y + (Math.sin(g) * u * 7) / z, x + (Math.cos(g) * (u * 12 + 2)) / z, y + (Math.sin(g) * (u * 12 + 2)) / z); } hi.fillStyle(0xe0c795, (1 - u) * 0.6).fillCircle(x, y + 3 / z, (2 + u * 7) / z); }
      // ควันไฟหุงข้าวของเมืองใหญ่ เห็นเมื่อซูมเข้า
      if (def.points >= 5 && z > 1.1 && !v.battles[p.id]) for (let i = 0; i < 4; i++) { const u = (t / 5200 + i / 4 + rnd(c.x)) % 1; hi.fillStyle(0xf3ead8, Math.sin(u * Math.PI) * 0.28).fillCircle(c.x - (9 - u * 12 - Math.sin(u * 5 + c.y) * 2) / z, c.y - (9 + u * 26) / z, (1.6 + u * 4.5) / z); }
    }
    this.taps = this.taps.filter((q) => t - q.at < 600);
    for (const q of this.taps) for (const d of q.sea ? [0, 0.25] : [0]) { const u = (t - q.at) / 600 - d; if (u > 0) hi.lineStyle(2 / z, q.sea ? 0xe4f3fa : 0xf6d26b, 1 - u).strokeEllipse(q.x, q.y, (8 + u * 44) / z, (q.sea ? 4 + u * 20 : 8 + u * 44) / z); }
    this.bursts = this.bursts.filter((b) => t - b.at < LIFE[b.kind]);
    for (const b of this.bursts) {
      const p = map.byId[b.id], c = p.center, u = (t - b.at) / LIFE[b.kind], e = 1 - (1 - u) ** 3; if (!seen(c.x, c.y, 150)) continue;
      if (b.kind === 'taken') {
        lo.fillStyle(b.color, (1 - u) * 0.75).fillPoints(p.polygon as Phaser.Math.Vector2[], true);
        hi.lineStyle((5 * (1 - u) + 1) / z, 0xf6d26b, 1 - u).strokeCircle(c.x, c.y, (12 + e * 70) / z);
      } else if (b.kind === 'shot') { for (let i = 0; i < 3; i++) { const k = Math.min(1, Math.max(0, u * 1.6 - i * 0.22)); if (k > 0 && k < 1) this.ball(c.x, c.y - 10 / z, c.x + (34 + i * 9) / z, c.y + (10 + i * 6) / z, k, z); } }
      else if (b.kind === 'won') {
        for (let i = 0; i < 12; i++) { const g = (i / 12) * Math.PI * 2 + u * 0.5, r0 = (16 + e * 14) / z, r1 = (16 + e * 48) / z; hi.lineStyle(3 / z, b.color, (1 - u) * 0.9).lineBetween(c.x + Math.cos(g) * r0, c.y + Math.sin(g) * r0, c.x + Math.cos(g) * r1, c.y + Math.sin(g) * r1); }
        // พลุสามดอก
        for (let f = 0; f < 3; f++) { const k = (u - f * 0.16) / 0.55; if (k <= 0 || k >= 1) continue; const X = c.x + ((f - 1) * 36) / z, Y = c.y - (46 + (f % 2) * 16) / z, R = (1 - (1 - k) ** 3) * 24; for (let i = 0; i < 12; i++) { const g = (i / 12) * Math.PI * 2; hi.fillStyle([0xf6d26b, 0xf0a9b4, 0x8fe0b8][f], 1 - k).fillCircle(X + (Math.cos(g) * R) / z, Y + (Math.sin(g) * R + k * k * 14) / z, (2.6 - k * 1.4) / z); } }
      } else if (b.kind === 'beaten') { for (let i = 0; i < 10; i++) { const k = Math.min(1, u * (0.8 + rnd(i) * 0.5)); hi.fillStyle(b.color, (1 - k) * 0.55).fillCircle(c.x + ((rnd(i + 4) - 0.5) * 50) / z, c.y + (8 - k * 46) / z, (5 + k * 12) / z); } }
      else if (b.kind === 'war') { for (const d of [0, 0.18, 0.36]) { const k = (u - d) / 0.64; if (k > 0 && k < 1) hi.lineStyle((5 * (1 - k) + 1) / z, b.color, 1 - k).strokeCircle(c.x, c.y, (14 + k * 95) / z); } }
      else if (b.kind === 'order') { const R = (44 - e * 28) / z; hi.lineStyle(2.6 / z, b.color, 1 - u * u).strokeCircle(c.x, c.y, R); for (let i = 0; i < 4; i++) { const g = (i / 4) * Math.PI * 2 + Math.PI / 4; hi.lineBetween(c.x + Math.cos(g) * R, c.y + Math.sin(g) * R, c.x + Math.cos(g) * (R + 9 / z), c.y + Math.sin(g) * (R + 9 / z)); } }
      else if (b.kind === 'muster') { for (let i = 0; i < 5; i++) { const x = c.x + ((i - 2) * 9) / z, h = Math.min(1, Math.max(0, u * 4 - i * 0.3)) * 24, y = c.y + 6 / z; if (h > 0) hi.lineStyle(2 / z, 0x5a2f1c, 1 - u * u).lineBetween(x, y, x, y - h / z).fillStyle(b.color, 1 - u * u).fillTriangle(x - 2.6 / z, y - h / z, x + 2.6 / z, y - h / z, x, y - (h + 7) / z); } }
      else if (b.kind === 'lotus') { const a = u < 0.7 ? 1 : (1 - u) / 0.3; for (const [n, L, s] of [[8, 30, 0], [6, 20, 0.3]]) for (let i = 0; i < n; i++) { const g = (i / n) * Math.PI * 2 + s, l = (L * e) / z, q = 0.24; hi.fillStyle(b.color, a * (s ? 1 : 0.75)).lineStyle(1 / z, 0xfff3d6, a); const P = [[0, 0], [l * 0.6, -q], [l, 0], [l * 0.6, q]].map(([r, d]) => ({ x: c.x + Math.cos(g + d) * r, y: c.y + Math.sin(g + d) * r })) as Phaser.Math.Vector2[]; hi.fillPoints(P, true).strokePoints(P, true); } hi.fillStyle(0xf6d26b, a).fillCircle(c.x, c.y, (6 * e) / z); }
      else for (let i = 0; i < 9; i++) { const g = (i / 9) * Math.PI * 2, R = (10 + e * 26) / z; hi.fillStyle(b.color, 1 - u).fillCircle(c.x + Math.cos(g) * R, c.y + Math.sin(g) * R * 0.7 - (e * 16) / z, (3.2 * (1 - u) + 0.6) / z); }
    }
    const s = season(toGameDay(now));
    if (s === 'dry') {
      // ฝูงนกบินข้ามจอเป็นรูปหัวลูกศร แล้วเว้นช่วง
      for (let f = 0; f < 2; f++) { const n = t / 26000 + f * 0.47, u = (n % 1) * 1.6 - 0.1, r = Math.floor(n) * 3 + f; if (u > 1.1) continue; const X = w.x + u * w.width, Y = w.y + (0.15 + rnd(r) * 0.55 - u * 0.12) * w.height; for (let i = 0; i < 7; i++) { const k = Math.ceil(i / 2), x = X - (k * 13) / z, y = Y + ((i % 2 ? -1 : 1) * k * 8) / z, h = (Math.sin(t / 130 + i) * 3.4 + 1) / z, q = 5.5 / z; hi.lineStyle(1.7 / z, 0x2c1a16, 0.75).beginPath().moveTo(x - q, y - h).lineTo(x, y).lineTo(x + q, y - h).strokePath(); } }
      return;
    }
    // ฟ้าแลบจาง ๆ ครั้งเดียว ไม่กะพริบถี่
    const bolt = (t - this.bolt) / 520; if (bolt >= 0 && bolt < 1) hi.fillStyle(0xdfeaff, 0.24 * (1 - bolt)).fillRect(w.x - 9, w.y - 9, w.width + 18, w.height + 18);
    for (let i = 0; i < (s === 'flood' ? 34 : 16); i++) { const k = t / 700 + rnd(i + 400), u = k % 1, r = Math.floor(k) * 31 + i; hi.lineStyle(1 / z, 0xd6e8f2, (1 - u) * 0.55).strokeEllipse(w.x + rnd(r) * w.width, w.y + rnd(r + 7) * w.height, (2 + u * 11) / z, (1 + u * 5) / z); }
    // ฝนเบาในต้นฝน หนาขึ้นในฤดูน้ำหลาก
    const n = Math.round((s === 'flood' ? 110 : 55) * Math.min(1, this.scene.scale.width / 1000 + 0.3));
    hi.lineStyle(1.2 / z, 0xd6e8f2, s === 'flood' ? 0.42 : 0.32);
    for (let i = 0; i < n; i++) { const u = (t / (620 + rnd(i) * 380) + rnd(i + 77)) % 1, x = w.x + rnd(i + 200) * w.width * 1.1 - u * 0.05 * w.width, y = w.y - 20 / z + u * (w.height + 40 / z); hi.lineBetween(x, y, x - 3.5 / z, y + 15 / z); }
  }
}
