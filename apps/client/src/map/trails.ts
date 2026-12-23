import type Phaser from 'phaser';
import { KINGDOMS, REBELS, type Army, type Leg, type PlayerView } from 'shared';
import { map } from '../store.ts';

type Step = { leg: Leg; until: number };
type Trail = { color: number; lane: number; steps: Step[] };
type Print = { halo: Phaser.GameObjects.Image; ink: Phaser.GameObjects.Image };
/** รอยจางหมดใน 1 วันครึ่งของเกม */
const LIFE = 36 * 60, MAX = 700, TALL = 44;
const KEYS = Object.keys(KINGDOMS) as (keyof typeof KINGDOMS)[];

/** วาดรอยหันขึ้นบน grow คือความหนาของขอบอ่อนรอบรอย */
function stamp(scene: Phaser.Scene, key: string, boat: boolean, grow: number) {
  if (scene.textures.exists(key)) return;
  const t = scene.textures.createCanvas(key, 30, TALL)!, c = t.context; c.fillStyle = c.strokeStyle = '#fff'; c.lineCap = c.lineJoin = 'round';
  const dot = (x: number, y: number, rx: number, ry = rx) => { c.beginPath(); c.ellipse(x, y, rx + grow, ry + grow, 0, 0, Math.PI * 2); c.fill(); };
  if (boat) { c.lineWidth = 5 + grow * 2; for (const y of [12, 27]) { c.beginPath(); c.moveTo(6, y + 9); c.lineTo(15, y); c.lineTo(24, y + 9); c.stroke(); } }
  else { dot(15, 18, 6, 7.5); dot(16.5, 26, 4, 7); dot(16, 35, 4.6, 5); dot(9, 7.5, 2.9); dot(14, 5.8, 2.2); dot(18, 6.6, 2); dot(21.4, 8.8, 1.8); dot(23.6, 12, 1.5); }
  t.refresh();
}
/** รอยเท้าทัพ สีตามเจ้าของ จำเฉพาะช่วงที่ผู้เล่นมองเห็น จึงไม่เปิดเผยอะไรเกินหมอกสงคราม */
export class Trails {
  private trails = new Map<string, Trail>();
  private pool: Print[] = [];
  private used = 0; private last = 0;
  constructor(private scene: Phaser.Scene) { for (const b of [false, true]) { stamp(scene, b ? 'wake' : 'foot', b, 0); stamp(scene, b ? 'wake-halo' : 'foot-halo', b, 2.2); } }
  static color(v: PlayerView, owner: string) { return owner === REBELS || !v.players[owner] ? 0x2b2b2b : parseInt(KINGDOMS[v.players[owner].kingdom].color.slice(1), 16); }
  private note(v: PlayerView, a: Army, now: number) {
    const t = this.trails.get(a.id), prev = t?.steps.at(-1);
    // ถึงเมืองแล้วระหว่างสองภาพ ให้รอยเต็มช่วง
    if (prev && (a.leg ? a.leg.from : a.at) === prev.leg.to && a.leg?.departAt !== prev.leg.departAt) prev.until = prev.leg.arriveAt;
    if (!a.leg) return;
    if (prev && prev.leg.departAt === a.leg.departAt && prev.leg.to === a.leg.to) { prev.until = Math.min(now, a.leg.arriveAt); prev.leg = a.leg; return; }
    const step = { leg: a.leg, until: Math.min(now, a.leg.arriveAt) };
    if (t) t.steps.push(step);
    else this.trails.set(a.id, { color: Trails.color(v, a.owner), lane: v.players[a.owner] ? KEYS.indexOf(v.players[a.owner].kingdom) - 3.5 : 0, steps: [step] });
  }
  hide() { for (const p of this.pool) { p.halo.setVisible(false); p.ink.setVisible(false); } this.last = 0; }
  draw(v: PlayerView, now: number, motion: boolean) {
    const time = this.scene.time.now; if (time - this.last < 70) return;
    this.last = time; this.used = 0;
    for (const a of Object.values(v.armies)) this.note(v, a, now);
    const z = this.scene.cameras.main.zoom, gap = 2 ** Math.round(Math.log2(17 / z)); // ระยะก้าวคงที่ในแต่ละช่วงซูม รอยจึงไม่เลื่อนตามกล้อง
    for (const [id, t] of this.trails) {
      t.steps = t.steps.filter((s) => now - s.until < LIFE);
      if (!t.steps.length) { this.trails.delete(id); continue; }
      for (const { leg, until } of t.steps) this.walk(leg, t, gap, z, (at) => (at <= until ? 0.95 * Math.max(0, 1 - (now - at) / LIFE) : 0));
      // ทัพของผู้อื่น: รอยจาง ๆ ล่วงหน้าไปถึงเมืองที่กำลังมุ่งหน้า ทัพของเราใช้เส้นประเดิม
      const a = v.armies[id], leg = a?.leg;
      if (leg && a.owner !== v.me) this.walk(leg, t, gap, z, (at, i) => (at > now ? (motion ? 0.4 + 0.3 * Math.max(0, Math.sin(time / 220 - i * 0.9)) : 0.5) : 0));
    }
    for (let i = this.used; i < this.pool.length; i++) { this.pool[i].halo.setVisible(false); this.pool[i].ink.setVisible(false); }
  }
  private walk(leg: Leg, t: Trail, gap: number, z: number, alpha: (at: number, i: number) => number) {
    const f = map.byId[leg.from].center, g = map.byId[leg.to].center, L = Math.hypot(g.x - f.x, g.y - f.y) || 1, ux = (g.x - f.x) / L, uy = (g.y - f.y) / L, w = this.scene.cameras.main.worldView;
    const boat = leg.kind === 'sea' || map.byId[leg.to].terrain === 'sea', turn = Math.atan2(uy, ux) + Math.PI / 2, step = boat ? gap * 1.5 : gap;
    for (let i = 0, d = step * 0.7; d < L; i++, d += step) {
      const a = alpha(leg.departAt + (leg.arriveAt - leg.departAt) * (d / L), i); if (a < 0.03) continue;
      const side = ((boat ? 0 : i % 2 ? 4.6 : -4.6) + t.lane * 1.4) / z, x = f.x + ux * d - uy * side, y = f.y + uy * d + ux * side;
      if (x < w.x - 20 || x > w.right + 20 || y < w.y - 20 || y > w.bottom + 20) continue;
      if (this.used >= MAX) return;
      const p = (this.pool[this.used] ??= { halo: this.scene.add.image(0, 0, 'foot-halo').setDepth(3.4), ink: this.scene.add.image(0, 0, 'foot').setDepth(3.5) }); this.used++;
      const k = (boat ? 19 : 20) / TALL / z;
      p.halo.setTexture(boat ? 'wake-halo' : 'foot-halo').setTint(0xfff3d2).setAlpha(a * 0.85); p.ink.setTexture(boat ? 'wake' : 'foot').setTint(t.color).setAlpha(a);
      for (const o of [p.halo, p.ink]) o.setVisible(true).setPosition(x, y).setRotation(turn).setScale(i % 2 ? k : -k, k);
    }
  }
}
