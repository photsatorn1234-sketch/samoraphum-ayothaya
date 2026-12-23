import Phaser from 'phaser';
import { KINGDOMS, NEUTRAL, REBELS, boatsOf, findPath, positionAt, season, th, toGameDay, unitCount, type Army, type Province } from 'shared';
import { thunder } from '../sound.ts';
import { gameNow, map, useGame } from '../store.ts';
import { Fx, isNaval } from './fx.ts';
import { Trails } from './trails.ts';
import { contains, paintBase, paintPolitical, politicalKey } from './paint.ts';

type Flag = { box: Phaser.GameObjects.Container; cloth: Phaser.GameObjects.Graphics; text: Phaser.GameObjects.Text; who: Phaser.GameObjects.Text; key: string; w: number; col: number; mine: boolean; picked: boolean; boat: boolean; seed: number };
type Path = { pts: { x: number; y: number }[]; col: number; a: number };
const hex = (s: string) => Phaser.Display.Color.HexStringToColor(s).color;
let def = map.def;
const HULL = [[-17, -4], [-10, 1], [10, 1], [17, -4], [12, 7], [-12, 7]].map(([x, y]) => new Phaser.Math.Vector2(x, y));

export class MapScene extends Phaser.Scene {
  private political!: Phaser.Textures.CanvasTexture;
  private res = 2;
  private polKey = '';
  private flags = new Map<string, Flag>();
  private labels: { p: Province; t: Phaser.GameObjects.Text }[] = [];
  private lines!: Phaser.GameObjects.Graphics;
  private marks!: Phaser.GameObjects.Graphics;
  private guide!: Phaser.GameObjects.Graphics;
  private drag?: { x: number; y: number; sx: number; sy: number; moved: boolean; box: boolean };
  private pinch = 0;
  private unsub: (() => void)[] = [];
  private lastPos = '';
  private fx!: Fx;
  private trails!: Trails;
  private paths: Path[] = [];
  private waved = 0;
  private stormAt = 0;

  constructor() { super('map'); }
  create() {
    const max = (this.renderer as Phaser.Renderer.WebGL.WebGLRenderer).getMaxTextureSize?.() ?? 4096;
    this.res = Math.min(innerWidth < 700 ? 1.4 : 2, max / Math.max(def.width, def.height));
    const mk = (key: string) => { const t = this.textures.createCanvas(key, Math.ceil(def.width * this.res), Math.ceil(def.height * this.res))!; t.context.scale(this.res, this.res); return t; };
    const base = mk('base'); paintBase(base.context, def); base.refresh();
    this.political = mk('political');
    for (const k of ['base', 'political']) this.add.image(0, 0, k).setOrigin(0).setScale(1 / this.res);
    this.fx = new Fx(this); this.trails = new Trails(this); this.lines = this.add.graphics().setDepth(5); this.marks = this.add.graphics().setDepth(4); this.guide = this.add.graphics().setDepth(30);
    for (const p of def.provinces) {
      const sea = p.terrain === 'sea', t = this.add.text(p.center.x, p.center.y + (sea ? 0 : 8), p.name, { fontFamily: p.points === 10 ? 'Charm' : 'Sarabun', fontSize: p.points === 10 ? '21px' : p.points === 5 ? '15px' : '13px', fontStyle: p.points >= 5 ? 'bold' : sea ? 'italic' : 'normal', color: sea ? '#a9c6d8' : '#2c1a16', stroke: sea ? '#1d3a5c' : '#f3e7c6', strokeThickness: sea ? 2 : 3.5, padding: { top: 5, bottom: 3 } });
      t.setOrigin(0.5, 0).setResolution(Math.min(2, devicePixelRatio)).setDepth(6);
      this.labels.push({ p, t });
    }
    const cam = this.cameras.main;
    cam.setBackgroundColor('#152c48');
    this.input.addPointer(1);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => { this.drag = { x: p.x, y: p.y, sx: cam.scrollX, sy: cam.scrollY, moved: false, box: !!(p.event as MouseEvent).shiftKey }; });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.move(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.up(p));
    this.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => this.zoomAt(p.x, p.y, cam.zoom * Math.exp(-dy * 0.0012)));
    this.game.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.scale.on('resize', () => this.clamp());
    this.unsub.push(useGame.subscribe((s, o) => {
      if (s.focus !== o.focus && s.focus) this.look(s.focus.id);
      if (s.view !== o.view || s.armies !== o.armies || s.province !== o.province || s.target !== o.target) this.sync();
      if (!s.trails && o.trails) this.trails.hide();
      if (s.motion !== o.motion) { this.fx.clear(); this.lastPos = ''; for (const f of this.flags.values()) this.cloth(f, 0, 0); }
    }));
    this.events.once('destroy', () => this.unsub.forEach((f) => f()));
    const v = useGame.getState().view;
    cam.setZoom(innerWidth < 700 ? 1.15 : 1.35);
    if (v) { const c = map.byId[v.players[v.me].capital].center; cam.centerOn(c.x, c.y); }
    this.clamp(); this.sync();
    // ฟอนต์ไทยโหลดช้ากว่าฉาก ให้วาดป้ายใหม่เมื่อพร้อม
    void Promise.all(['16px Sarabun', 'bold 16px Sarabun', 'bold 20px Charm'].map((f) => document.fonts.load(f, 'อยุธยา'))).then(() => { if (this.scene?.isActive()) for (const l of this.labels) l.t.setText('').setText(l.p.name); });
  }
  private zoomAt(x: number, y: number, z: number) {
    const cam = this.cameras.main, a = cam.getWorldPoint(x, y);
    cam.setZoom(Phaser.Math.Clamp(z, Math.max(this.scale.width / def.width, this.scale.height / def.height, 0.35), 3.2));
    cam.preRender();
    const b = cam.getWorldPoint(x, y);
    cam.scrollX += a.x - b.x; cam.scrollY += a.y - b.y; this.clamp();
  }
  private clamp() {
    const c = this.cameras.main, w = this.scale.width / c.zoom, h = this.scale.height / c.zoom, cx = c.scrollX + this.scale.width / 2, cy = c.scrollY + this.scale.height / 2, m = 60;
    const k = (v: number, half: number, size: number) => (half * 2 > size + m * 2 ? size / 2 : Phaser.Math.Clamp(v, half - m, size - half + m));
    c.centerOn(k(cx, w / 2, def.width), k(cy, h / 2, def.height));
  }
  private look(id: string) {
    const p = map.byId[id].center, c = this.cameras.main;
    // บนมือถือแผงอยู่ครึ่งล่าง จึงเลื่อนจุดสนใจขึ้นด้านบน
    const dy = this.scale.width < 700 ? (this.scale.height * 0.22) / c.zoom : 0;
    c.pan(p.x, p.y + dy, useGame.getState().motion ? 450 : 0, 'Sine.easeInOut', true, (_c, k) => { if (k === 1) this.clamp(); });
  }
  private move(p: Phaser.Input.Pointer) {
    const [a, b] = [this.input.pointer1, this.input.pointer2], cam = this.cameras.main;
    if (a.isDown && b.isDown) {
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinch) this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (cam.zoom * d) / this.pinch);
      this.pinch = d; if (this.drag) this.drag.moved = true;
      return;
    }
    this.pinch = 0;
    if (!this.drag || !p.isDown) return;
    const dx = p.x - this.drag.x, dy = p.y - this.drag.y;
    if (!this.drag.moved && Math.hypot(dx, dy) < 7) return;
    this.drag.moved = true;
    if (this.drag.box) return;
    cam.scrollX = this.drag.sx - dx / cam.zoom; cam.scrollY = this.drag.sy - dy / cam.zoom; this.clamp();
  }
  private provinceAt(x: number, y: number) {
    return def.provinces.find((p) => p.terrain !== 'sea' && contains({ x, y }, p.polygon)) ?? def.provinces.find((p) => p.terrain === 'sea' && contains({ x, y }, p.polygon));
  }
  private up(p: Phaser.Input.Pointer) {
    const d = this.drag, s = useGame.getState(), cam = this.cameras.main, w = cam.getWorldPoint(p.x, p.y);
    if (this.input.pointer1.isDown || this.input.pointer2.isDown) return;
    this.drag = undefined; this.pinch = 0;
    if (!d || !s.view) return;
    if (d.moved) {
      if (!d.box) return;
      const o = cam.getWorldPoint(d.x, d.y), r = new Phaser.Geom.Rectangle(Math.min(o.x, w.x), Math.min(o.y, w.y), Math.abs(o.x - w.x), Math.abs(o.y - w.y));
      s.pickArmies([...this.flags].filter(([id, f]) => s.view!.armies[id]?.owner === s.view!.me && r.contains(f.box.x, f.box.y)).map(([id]) => id));
      return;
    }
    const hit = p.rightButtonReleased() ? undefined : this.flagAt(w.x, w.y);
    if (hit) { const a = s.view.armies[hit]; if (a.owner === s.view.me) { s.pickArmies([hit], (p.event as MouseEvent).shiftKey); return; } }
    const prov = this.provinceAt(w.x, w.y);
    if (!prov) return;
    if (s.motion) this.fx.tap(w.x, w.y, prov.terrain === 'sea');
    if (s.armies.length) {
      if (p.rightButtonReleased()) { for (const id of s.armies) void s.send({ type: 'moveArmy', armyId: id, target: prov.id }); s.setTarget(undefined); return; }
      const only = s.view.armies[s.armies[0]];
      if (only && prov.id !== only.at) { s.setTarget(prov.id); return; }
    }
    if (!p.rightButtonReleased()) s.pickProvince(prov.id);
  }
  private flagAt(x: number, y: number) {
    const z = this.cameras.main.zoom; let best: string | undefined, bd = 24 / z;
    for (const [id, f] of this.flags) { const d = Math.hypot(f.box.x - x + 0, f.box.y - 14 / z - y); if (d < bd) { bd = d; best = id; } }
    return best;
  }
  private sync() {
    const { view: v, motion } = useGame.getState();
    if (!v) return;
    this.fx.watch(v, motion);
    const k = politicalKey(def, v);
    if (k !== this.polKey) { this.polKey = k; paintPolitical(this.political.context, def, v); this.political.refresh(); }
    for (const [id, f] of this.flags) if (!v.armies[id]) { f.box.destroy(); this.flags.delete(id); }
    for (const a of Object.values(v.armies)) this.flag(a);
    this.lastPos = '';
  }
  private flag(a: Army) {
    const { view: v, armies: sel } = useGame.getState(), picked = sel.includes(a.id);
    let f = this.flags.get(a.id);
    if (!f) {
      const cloth = this.add.graphics(), text = this.add.text(5, -21, '', { fontFamily: 'Sarabun', fontSize: '13px', fontStyle: 'bold', color: '#fff6df' }).setOrigin(0, 0.5).setResolution(Math.min(2, devicePixelRatio));
      // ชื่ออาณาจักรใต้ธง ขึ้นเฉพาะทัพของผู้อื่นที่กำลังเดิน
      const col = '#' + Trails.color(v!, a.owner).toString(16).padStart(6, '0'), who = this.add.text(0, 4, a.owner === REBELS ? 'กบฏ' : v!.players[a.owner] ? th.kingdom[v!.players[a.owner].kingdom].replace('กรุงศรี', '') : '', { fontFamily: 'Sarabun', fontSize: '12px', fontStyle: 'bold', color: '#fff6df', stroke: col, strokeThickness: 4, padding: { top: 4, bottom: 2 } }).setOrigin(0.5, 0).setResolution(Math.min(2, devicePixelRatio)).setVisible(false);
      f = { cloth, text, who, box: this.add.container(0, 0, [cloth, text, who]).setDepth(8), key: '', w: 24, col: 0, mine: false, picked: false, boat: false, seed: Math.random() * 6 }; this.flags.set(a.id, f);
    }
    const label = a.approx ? { small: 'น้อย', medium: 'กลาง', large: 'ใหญ่' }[a.approx] : String(unitCount(a)), boat = boatsOf(a).length > 0 || map.byId[a.at].terrain === 'sea' || (!!a.leg && map.byId[a.leg.to].terrain === 'sea'), key = `${label}${a.owner}${picked}${!!a.voyage}${boat}`;
    if (f.key === key) return;
    f.key = key; f.text.setText(label);
    const col = a.owner === NEUTRAL ? '#77705f' : a.owner === REBELS ? '#2b2b2b' : KINGDOMS[v!.players[a.owner].kingdom].color;
    f.w = Math.max(24, f.text.width + 16); f.col = hex(col); f.mine = a.owner === v!.me; f.picked = picked; f.boat = boat;
    this.cloth(f, 0, 0); f.box.setDepth(f.mine ? 9 : 8);
  }
  /** ธงชายแฉก ผืนธงพลิ้วแรงขึ้นไปทางปลาย hop คือจังหวะก้าวตอนเดินทัพ */
  private cloth(f: Flag, phase: number, amp: number, hop = 0) {
    const g = f.cloth, w = f.w, y = (x: number) => amp * (x / w) * Math.sin(phase - x * 0.16);
    g.clear(); g.y = -hop; f.text.y = -21 - hop + y(w / 2);
    if (f.picked) g.fillStyle(0xf6d26b, 0.35).fillCircle(0, 0, 15).lineStyle(2, 0xf6d26b, 1).strokeCircle(0, 0, 15);
    g.lineStyle(2.5, 0x2c1a16, 1).lineBetween(0, 3, 0, -33);
    const pts = [[1, -31], [w / 3, -31], [(w * 2) / 3, -31], [w, -31], [w - 6, -21], [w, -11], [(w * 2) / 3, -11], [w / 3, -11], [1, -11]].map(([x, t]) => new Phaser.Math.Vector2(x, t + y(x)));
    g.fillStyle(f.col, 1).fillPoints(pts, true).lineStyle(f.mine ? 2 : 1.2, f.mine ? 0xf6d26b : 0x2c1a16, 1).strokePoints(pts, true);
    g.fillStyle(0xe2b04a, 1).fillCircle(0, -34, 2.6);
    // กองเรือมีลำเรือรองใต้เสาธง หัวและท้ายงอน
    if (f.boat) g.fillStyle(0x5a2f1c, 1).lineStyle(1.4, 0xf3e7c6, 1).fillPoints(HULL, true).strokePoints(HULL, true);
  }
  override update() {
    const s = useGame.getState(), v = s.view, cam = this.cameras.main;
    if (!v) return;
    const now = gameNow(s.clock), z = cam.zoom, stack: Record<string, number> = {}, moving = Object.values(v.armies).some((a) => a.leg), pos = `${moving ? now : ''}|${z}|${s.target}`;
    if (pos !== this.lastPos) {
      this.lastPos = pos;
      for (const [id, f] of this.flags) {
        const a = v.armies[id]; if (!a) continue;
        const p = positionAt(map, a, now);
        let dx = 0, dy = 0;
        if (!a.leg) { const n = (stack[a.at] = (stack[a.at] ?? -1) + 1); dx = (n * 13 - 4) / z; dy = ((n % 2) * 7 - 6) / z; if (v.battles[a.at]) { const left = v.battles[a.at].att.owners.includes(a.owner); dx = ((left ? -44 : 24) + (left ? -1 : 1) * n * 5) / z; } }
        f.who.setVisible(!!a.leg && a.owner !== v.me && z > 0.6);
        f.box.setPosition(p.x + dx, p.y + dy).setScale(1 / z);
      }
      for (const { p, t } of this.labels) { const on = p.points === 10 || (p.points === 5 && z > 0.65) || (p.terrain === 'sea' ? z > 0.8 : z > 1.2); t.setVisible(on); if (on) t.setScale(1 / z).setY(p.center.y + (p.terrain === 'sea' ? 0 : (p.points === 10 ? 3 : 2) + 3 / z)); }
      this.paths = this.routes(v, now); if (!s.motion) this.dashes(z, 0);
    }
    // ฟ้าแลบก่อน แล้วฟ้าร้องตามมา
    if (this.time.now > this.stormAt) { const rain = season(toGameDay(now)); if (this.stormAt && rain !== 'dry' && !document.hidden) { if (s.motion) this.fx.lightning(); thunder(0.7); } this.stormAt = this.time.now + (rain === 'flood' ? 9000 : 18000) * (0.7 + Math.random()); }
    if (s.trails) this.trails.draw(v, now, s.motion);
    if (s.motion) {
      this.fx.draw(v, now); this.dashes(z, this.time.now / 45);
      if (this.time.now - this.waved > 50) {
        this.waved = this.time.now; const w = cam.worldView;
        for (const [id, f] of this.flags) { const { x, y } = f.box, go = !!v.armies[id]?.leg; if (x > w.x - 60 / z && x < w.right + 20 / z && y > w.y - 10 / z && y < w.bottom + 45 / z) this.cloth(f, this.time.now / (go ? 120 : 260) + f.seed, go ? 3.2 : 2.2, go ? Math.abs(Math.sin(this.time.now / 150 + f.seed)) * 3 : 0); }
      }
    }
    this.marks.clear(); this.guide.clear();
    const beat = s.motion ? 0.5 + 0.5 * Math.sin(this.time.now / 260) : 0.5;
    for (const id of Object.keys(v.battles)) { const c = map.byId[id].center; this.marks.lineStyle(3 / z, 0xd8402a, 0.5 + beat * 0.5).strokeCircle(c.x, c.y, (20 + beat * 5) / z); if (isNaval(v, id) && s.motion) continue; this.marks.lineStyle(3 / z, 0xfff0d0, 1); for (const q of [-1, 1]) this.marks.lineBetween(c.x - (q * 8) / z, c.y + 26 / z, c.x + (q * 8) / z, c.y + 12 / z); }
    // ปากน้ำที่ถูกปิด: สายโซ่สีของผู้ปิดล้อมเมือง
    for (const p of Object.values(v.provinces)) if (p.blockade && v.players[p.blockade]) { const c = map.byId[p.id].center, R = 17 / z, col = hex(KINGDOMS[v.players[p.blockade].kingdom].color); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; this.marks.lineStyle(4.5 / z, 0xf3e7c6, 1).strokeCircle(c.x + Math.cos(a) * R, c.y + Math.sin(a) * R, 3 / z).lineStyle(2.4 / z, col, 1).strokeCircle(c.x + Math.cos(a) * R, c.y + Math.sin(a) * R, 3 / z); } }
    // บทสอนชี้เมืองนี้: วงทองบีบเข้าหา และลูกศรเด้งอยู่เหนือเมือง
    if (s.mark && map.byId[s.mark]) { const c = map.byId[s.mark].center, u = s.motion ? (this.time.now / 1100) % 1 : 0.6, y = c.y - (44 + (s.motion ? Math.abs(Math.sin(this.time.now / 300)) * 9 : 0)) / z; this.guide.lineStyle(4 / z, 0x2c1a16, 0.5).strokeCircle(c.x, c.y, 27 / z).lineStyle(2.6 / z, 0xf6d26b, 1).strokeCircle(c.x, c.y, 27 / z).lineStyle(3 / z, 0xf6d26b, u).strokeCircle(c.x, c.y, (58 - u * 31) / z); this.guide.fillStyle(0xf6d26b, 1).lineStyle(2 / z, 0x2c1a16, 1); const tri = [[-11, -9], [11, -9], [0, 7]].map(([a, b]) => new Phaser.Math.Vector2(c.x + a / z, y + b / z)); this.guide.fillPoints(tri, true).strokePoints(tri, true); }
    if (s.province) { const p = map.byId[s.province]; this.marks.lineStyle(2.6 / Math.sqrt(z), 0xf6d26b, 1).strokePoints(p.polygon.map((q) => new Phaser.Math.Vector2(q.x, q.y)), true); }
    if (this.drag?.box && this.drag.moved) { const a = cam.getWorldPoint(this.drag.x, this.drag.y), b = cam.getWorldPoint(this.input.activePointer.x, this.input.activePointer.y); this.marks.lineStyle(2 / z, 0xf6d26b, 1).strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y)); }
  }
  /** เส้นประไหลไปทางปลายทาง */
  private dashes(z: number, flow: number) {
    const g = this.lines, D = 9 / z; g.clear();
    for (const { pts, col, a } of this.paths) {
      g.lineStyle(3 / z, col, a); let carry = D * 2 - ((flow / z) % (D * 2));
      for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i], L = Math.hypot(q.x - p.x, q.y - p.y); for (let t = -carry; t < L; t += D * 2) { const u = Math.max(0, t) / L, w = Math.min(L, t + D) / L; if (w > u) g.lineBetween(p.x + (q.x - p.x) * u, p.y + (q.y - p.y) * u, p.x + (q.x - p.x) * w, p.y + (q.y - p.y) * w); } carry = (L + carry) % (D * 2); }
    }
  }
  private routes(v: NonNullable<ReturnType<typeof useGame.getState>['view']>, now: number) {
    const s = useGame.getState(), out: Path[] = [], dash = (pts: Path['pts'], col: number, a: number) => out.push({ pts, col, a });
    for (const a of Object.values(v.armies)) if (a.leg && a.owner === v.me) dash([positionAt(map, a, now), map.byId[a.leg.to].center, ...a.path.map((id) => map.byId[id].center)], 0xfff0d0, s.armies.includes(a.id) ? 1 : 0.55);
    if (s.target) for (const id of s.armies) { const r = findPath(v, map, id, s.target); if (r.ok) dash([positionAt(map, v.armies[id], now), ...(v.armies[id].leg ? [map.byId[v.armies[id].leg!.to].center] : []), ...r.value.path.map((x) => map.byId[x].center)], 0xf6d26b, 1); }
    return out;
  }
}
export const startMap = (parent: HTMLElement) => { def = map.def; return new Phaser.Game({ type: Phaser.WEBGL, parent, scene: MapScene, backgroundColor: '#152c48', scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' }, banner: false, audio: { noAudio: true }, disableContextMenu: true, antialias: true }); };
