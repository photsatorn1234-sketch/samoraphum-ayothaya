/** วาดแผนที่ด้วย Canvas 2D เป็นสองชั้น: พื้นภูมิประเทศ (ครั้งเดียว) และชั้นการเมือง (เมื่อเจ้าของ หมอก หรือฤดูเปลี่ยน) */
import { KINGDOMS, createRng, isFlooded, type MapDef, type PlayerView, type Province, type Pt } from 'shared';

export const COLORS = { sea: '#1d3a5c', seaDeep: '#152c48', land: '#c9b37c', forest: '#6f8f5b', mountain: '#a08a6c', coast: '#cdbb8a', lowland: '#b9bd77', ink: '#2c1a16', river: '#3f7ea6', gold: '#e2b04a' };
type Ctx = CanvasRenderingContext2D;
const path = (c: Ctx, p: Pt[], close = true) => { c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); if (close) c.closePath(); };
const inside = (p: Pt, r: Pt[]) => { let k = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i].y > p.y !== r[j].y > p.y && p.x < ((r[j].x - r[i].x) * (p.y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) k = !k; return k; };
export const contains = inside;

function waves(c: Ctx, w: number, h: number) {
  c.strokeStyle = 'rgba(150,190,215,.16)'; c.lineWidth = 0.9;
  for (let y = 0, row = 0; y < h + 14; y += 7, row++) for (let x = (row % 2) * 12 - 12; x < w + 14; x += 24) for (const r of [11, 7, 3.2]) { c.beginPath(); c.arc(x, y, r, Math.PI, 0); c.stroke(); }
}
function rock(c: Ctx, x: number, y: number, s: number) {
  // เขามอแบบจิตรกรรมไทย: ก้อนหินซ้อนเป็นชั้น
  for (const [dx, dy, k, col] of [[-5, 1, 0.75, '#8a7258'], [5, 1.5, 0.65, '#957d61'], [0, 0, 1, '#7a634c']] as const) {
    const w = 7 * s * k, h = 11 * s * k, X = x + dx * s, Y = y + dy * s;
    c.beginPath(); c.moveTo(X - w, Y); c.bezierCurveTo(X - w, Y - h * 0.5, X - w * 0.6, Y - h * 0.6, X - w * 0.35, Y - h * 0.8); c.bezierCurveTo(X - w * 0.1, Y - h * 1.15, X + w * 0.3, Y - h, X + w * 0.4, Y - h * 0.65); c.bezierCurveTo(X + w * 0.9, Y - h * 0.55, X + w, Y - h * 0.3, X + w, Y); c.closePath();
    c.fillStyle = col; c.fill(); c.strokeStyle = 'rgba(44,26,22,.55)'; c.lineWidth = 0.7; c.stroke();
    c.beginPath(); c.moveTo(X - w * 0.1, Y - h * 0.85); c.quadraticCurveTo(X - w * 0.3, Y - h * 0.4, X - w * 0.1, Y - 1); c.strokeStyle = 'rgba(240,220,180,.35)'; c.stroke();
  }
}
function tree(c: Ctx, x: number, y: number, s: number, i: number) {
  c.strokeStyle = 'rgba(60,40,30,.7)'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 4 * s); c.stroke();
  for (const [dx, dy, r] of [[-2.6, -4.6, 2.6], [2.6, -4.8, 2.6], [0, -7, 3]]) { c.beginPath(); c.arc(x + dx * s, y + dy * s, r * s, 0, 7); c.fillStyle = i % 3 ? '#47704b' : '#5b8250'; c.fill(); c.strokeStyle = 'rgba(28,50,34,.5)'; c.lineWidth = 0.5; c.stroke(); }
}
function city(c: Ctx, p: Province) {
  const { x, y } = p.center, big = p.points === 10, mid = p.points === 5, s = big ? 1.5 : mid ? 1.05 : 0;
  if (!s) { c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.fillStyle = '#f5e9c9'; c.fill(); c.strokeStyle = COLORS.ink; c.lineWidth = 1; c.stroke(); return; }
  // เจดีย์
  c.beginPath(); c.moveTo(x, y - 13 * s); c.bezierCurveTo(x + 0.6 * s, y - 7 * s, x + 1.4 * s, y - 6 * s, x + 2.6 * s, y - 4 * s); c.bezierCurveTo(x + 4 * s, y - 2 * s, x + 4 * s, y - s, x + 4.2 * s, y); c.lineTo(x + 6 * s, y); c.lineTo(x + 6 * s, y + 2 * s); c.lineTo(x - 6 * s, y + 2 * s); c.lineTo(x - 6 * s, y); c.lineTo(x - 4.2 * s, y); c.bezierCurveTo(x - 4 * s, y - s, x - 4 * s, y - 2 * s, x - 2.6 * s, y - 4 * s); c.bezierCurveTo(x - 1.4 * s, y - 6 * s, x - 0.6 * s, y - 7 * s, x, y - 13 * s); c.closePath();
  c.fillStyle = big ? COLORS.gold : '#f5e9c9'; c.fill(); c.strokeStyle = COLORS.ink; c.lineWidth = 1.1; c.stroke();
}
export function paintBase(c: Ctx, m: MapDef) {
  const g = c.createLinearGradient(0, 0, 0, m.height); g.addColorStop(0, COLORS.sea); g.addColorStop(1, COLORS.seaDeep);
  c.fillStyle = g; c.fillRect(0, 0, m.width, m.height); waves(c, m.width, m.height);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const land = m.provinces.filter((p) => p.terrain !== 'sea'), rng = createRng(11);
  // ขอบน้ำตื้นรอบแผ่นดิน
  for (const [w, col] of [[16, 'rgba(98,150,176,.28)'], [8, 'rgba(140,186,196,.38)']] as const) { c.strokeStyle = col; c.lineWidth = w; for (const p of land) { path(c, p.polygon); c.stroke(); } for (const i of m.decor?.islands ?? []) { path(c, i); c.stroke(); } }
  for (const i of m.decor?.islands ?? []) { path(c, i); c.fillStyle = '#8f8a6c'; c.fill(); c.strokeStyle = 'rgba(44,26,22,.5)'; c.lineWidth = 0.8; c.stroke(); }
  for (const p of land) { path(c, p.polygon); c.fillStyle = COLORS[p.terrain as 'forest']; c.fill(); c.strokeStyle = c.fillStyle; c.lineWidth = 1; c.stroke(); }
  c.strokeStyle = COLORS.river;
  for (const r of m.decor?.rivers ?? []) { const major = /Mekong|Lancang|Ayeyarwady|Irrawaddy|Chao|Salween|Nu/.test(r.name); path(c, r.line, false); c.strokeStyle = 'rgba(230,222,180,.5)'; c.lineWidth = major ? 4.4 : 2.8; c.stroke(); c.strokeStyle = COLORS.river; c.lineWidth = major ? 2.8 : 1.5; c.stroke(); }
  for (const p of land) {
    const xs = p.polygon.map((q) => q.x), ys = p.polygon.map((q) => q.y), x0 = Math.min(...xs), y0 = Math.min(...ys), W = Math.max(...xs) - x0, H = Math.max(...ys) - y0;
    const n = Math.min(26, Math.round((W * H) / (p.terrain === 'lowland' ? 330 : 420))), pts: Pt[] = [];
    for (let i = 0; i < n * 3 && pts.length < n; i++) { const q = { x: x0 + rng() * W, y: y0 + rng() * H }; if (Math.hypot(q.x - p.center.x, (q.y - p.center.y) * 1.2) > 22 && [[-8, 2], [8, 2], [0, -10]].every(([a, b]) => inside({ x: q.x + a, y: q.y + b }, p.polygon)) && pts.every((o) => Math.hypot(o.x - q.x, o.y - q.y) > 11)) pts.push(q); }
    pts.sort((a, b) => a.y - b.y).forEach((q, i) => {
      if (p.terrain === 'mountain') { if (i % 3 === 2) tree(c, q.x, q.y, 0.8, i); else rock(c, q.x, q.y, 0.7 + rng() * 0.4); }
      else if (p.terrain === 'forest') tree(c, q.x, q.y, 0.9 + rng() * 0.3, i);
      else if (p.terrain === 'lowland') { c.strokeStyle = 'rgba(96,110,48,.6)'; c.lineWidth = 0.8; for (let k = -1; k < 2; k++) { c.beginPath(); c.moveTo(q.x + k * 2.4, q.y); c.quadraticCurveTo(q.x + k * 2.6, q.y - 3, q.x + k * 3.8, q.y - 4.4); c.stroke(); } }
      else if (i % 2) tree(c, q.x, q.y, 0.75, i);
    });
  }
}
type Seg = { a: Pt; b: Pt; ids: string[] };
let segs: Seg[] | undefined;
const borders = (m: MapDef) => {
  if (segs) return segs;
  const o = new Map<string, Seg>();
  for (const p of m.provinces) if (p.terrain !== 'sea') p.polygon.forEach((a, i) => { const b = p.polygon[(i + 1) % p.polygon.length], k = [`${a.x},${a.y}`, `${b.x},${b.y}`].sort().join('|'), s = o.get(k); if (s) s.ids.push(p.id); else o.set(k, { a, b, ids: [p.id] }); });
  return (segs = [...o.values()]);
};
export function paintPolitical(c: Ctx, m: MapDef, v: PlayerView) {
  c.clearRect(0, 0, m.width, m.height); c.lineJoin = 'round'; c.lineCap = 'round';
  const color = (id?: string) => { const p = id ? v.provinces[id] : undefined, o = p?.owner ?? p?.vassalOf; return o ? KINGDOMS[v.players[o].kingdom].color : undefined; };
  const mine = new Map<string, Seg[]>();
  for (const s of borders(m)) if (s.ids.length < 2 || color(s.ids[0]) !== color(s.ids[1])) for (const id of s.ids) mine.set(id, [...(mine.get(id) ?? []), s]);
  // หมอกในทะเลวาดก่อน แล้วลบส่วนที่ทับแผ่นดินออก เพราะเขตน่านน้ำเป็นรูปหยาบที่คร่อมชายฝั่ง
  c.fillStyle = 'rgb(10,18,32)'; for (const p of m.provinces) if (p.terrain === 'sea' && v.provinces[p.id].hidden) { path(c, p.polygon); c.fill(); }
  c.globalCompositeOperation = 'destination-out'; c.fillStyle = 'rgba(0,0,0,.68)'; c.fillRect(0, 0, m.width, m.height);
  c.fillStyle = '#000'; for (const p of m.provinces) if (p.terrain !== 'sea') { path(c, p.polygon); c.fill(); }
  c.globalCompositeOperation = 'source-over';
  for (const p of m.provinces) {
    if (p.terrain === 'sea') continue;
    const st = v.provinces[p.id], col = color(p.id);
    path(c, p.polygon);
    if (col) { c.globalAlpha = st.vassalOf ? 0.2 : 0.46; c.fillStyle = col; c.fill(); c.globalAlpha = 1; }
    if (isFlooded(p, v.time)) {
      c.fillStyle = 'rgba(52,112,150,.42)'; c.fill(); c.save(); c.clip(); c.strokeStyle = 'rgba(190,224,232,.5)'; c.lineWidth = 0.9;
      const ys = p.polygon.map((q) => q.y), xs = p.polygon.map((q) => q.x);
      for (let y = Math.min(...ys); y < Math.max(...ys); y += 8) for (let x = Math.min(...xs) + ((y * 7) % 13); x < Math.max(...xs); x += 26) { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 4, y - 3, x + 8, y); c.quadraticCurveTo(x + 12, y + 3, x + 16, y); c.stroke(); }
      c.restore();
    }
    const b = mine.get(p.id);
    if (col && b) { c.save(); path(c, p.polygon); c.clip(); c.strokeStyle = col; c.globalAlpha = 0.85; c.lineWidth = 8; c.beginPath(); for (const s of b) { c.moveTo(s.a.x, s.a.y); c.lineTo(s.b.x, s.b.y); } c.stroke(); c.restore(); }
    if (st.hidden) { path(c, p.polygon); c.fillStyle = 'rgba(24,22,34,.36)'; c.fill(); }
  }
  c.strokeStyle = 'rgba(44,26,22,.42)'; c.lineWidth = 0.8; c.beginPath(); for (const s of borders(m)) { c.moveTo(s.a.x, s.a.y); c.lineTo(s.b.x, s.b.y); } c.stroke();
  c.strokeStyle = 'rgba(44,26,22,.95)'; c.lineWidth = 1.6; c.beginPath(); for (const s of borders(m)) if (s.ids.length < 2 || color(s.ids[0]) !== color(s.ids[1])) { c.moveTo(s.a.x, s.a.y); c.lineTo(s.b.x, s.b.y); } c.stroke();
  for (const p of m.provinces) if (p.terrain !== 'sea') city(c, p);
}
export const politicalKey = (m: MapDef, v: PlayerView) => m.provinces.map((p) => { const s = v.provinces[p.id]; return `${s.owner ?? ''}${s.vassalOf ?? ''}${s.hidden ? '~' : ''}`; }).join() + (m.provinces.some((p) => isFlooded(p, v.time)) ? 'F' : '');
